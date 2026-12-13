"""Bounded development-side dataset diversity, leakage and coverage audit."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path


VIETNAMESE = re.compile(r"[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]", re.I)
TOKEN = re.compile(r"[\w+#.]+", re.UNICODE)
IT_CUES = {"software", "developer", "backend", "frontend", "full stack", "data scientist", "devops", "engineer"}
FAMILIES = {
    "software": ("software", "backend", "frontend", "full stack", "developer", "lập trình"),
    "data": ("data analyst", "data scientist", "bi analyst", "dữ liệu"),
    "project_product": ("project manager", "product manager", "program manager", "dự án", "sản phẩm"),
    "support_sales": ("support", "customer service", "sales", "account executive", "chăm sóc", "kinh doanh"),
    "finance": ("financial", "accountant", "finance", "kế toán", "tài chính"),
    "marketing": ("marketing", "content marketer", "tiếp thị"),
    "operations": ("operations", "operation specialist", "vận hành"),
}


def normalize(value: str) -> str:
    return " ".join(TOKEN.findall(str(value).casefold()))


def tokens(value: str) -> set[str]:
    return set(normalize(value).split())


def jaccard(left: str, right: str) -> float:
    a, b = tokens(left), tokens(right)
    return len(a & b) / len(a | b) if a or b else 1.0


def percentile(values: list[int], fraction: float) -> int:
    ordered = sorted(values)
    return ordered[max(0, min(len(ordered) - 1, int(fraction * len(ordered)) - 1))]


def text_stats(rows: list[dict]) -> dict:
    result = {}
    for field in ("anchor", "positive", "negative"):
        lengths = [len(row[field]) for row in rows]
        result[field] = {"p50_chars": statistics.median(lengths), "p95_chars": percentile(lengths, .95),
                         "max_chars": max(lengths), "vietnamese_cue_rows": sum(bool(VIETNAMESE.search(row[field])) for row in rows)}
    return result


def cross_split_similarity(train: list[dict], dev: list[dict], field: str) -> dict:
    exact, above_80, above_90, maximum = 0, 0, 0, 0.0
    exact_pairs = set()
    for left in train:
        left_normal = normalize(left[field])
        for right in dev:
            right_normal = normalize(right[field])
            if left_normal == right_normal:
                exact += 1; exact_pairs.add((left.get("id"), right.get("id"))); value = 1.0
            else:
                value = jaccard(left[field], right[field])
            maximum = max(maximum, value)
            above_80 += value >= .8
            above_90 += value >= .9
    return {"comparisons": len(train) * len(dev), "exact_pairs": exact, "unique_exact_id_pairs": len(exact_pairs),
            "jaccard_gte_0_80_pairs": above_80, "jaccard_gte_0_90_pairs": above_90, "maximum": maximum}


def role_coverage(rows: list[dict]) -> dict:
    families, it = Counter(), 0
    for row in rows:
        title = row["anchor"].splitlines()[0].casefold()
        matched = next((family for family, cues in FAMILIES.items() if any(cue in title for cue in cues)), "other")
        families[matched] += 1
        it += any(cue in title for cue in IT_CUES)
    return {"families": dict(families), "it_cue_groups": it, "non_it_or_unclassified_groups": len(rows) - it}


def digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1048576), b""):
            value.update(block)
    return value.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--run", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    root, run = Path(args.data), Path(args.run)
    datasets = {}
    loaded = {}
    for task in ("document", "requirement", "multitask"):
        for split in ("train", "dev"):
            name = f"{task}-{split}.jsonl"; path = root / name
            rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
            loaded[(task, split)] = rows
            datasets[name] = {"sha256": digest(path), "examples": len(rows),
                              "groups": len({row["source_group"] for row in rows}),
                              "tasks": dict(Counter(row["task"] for row in rows)),
                              "negative_statuses": dict(Counter(row["negative_status"] for row in rows)),
                              "text": text_stats(rows)}
    leakage = {}
    for task in ("document", "requirement"):
        train, dev = loaded[(task, "train")], loaded[(task, "dev")]
        leakage[task] = {
            "group_overlap": len({row["source_group"] for row in train} & {row["source_group"] for row in dev}),
            "fields": {field: cross_split_similarity(train, dev, field) for field in ("anchor", "positive", "negative")},
        }
    training = {}
    for name in ("T1", "T2", "T3"):
        manifest = json.loads((run / "checkpoints" / name / "artifact_manifest.json").read_text(encoding="utf-8"))
        item = manifest["training"]
        training[name] = {
            "available_examples": item["sampling"]["available_examples"],
            "selected_examples": item["sampling"]["selected_examples"],
            "available_groups": item["sampling"]["available_groups"],
            "selected_groups": item["sampling"]["selected_groups"],
            "selected_tasks": item["sampling"]["selected_tasks"],
            "epochs": item["actual_epochs"], "examples_seen": item["examples_seen"],
            "repetition_factor_selected_set": item["examples_seen"] / item["sampling"]["selected_examples"],
            "optimizer_steps": item["optimizer_steps"], "truncation": item["truncation"],
        }
    document_train = loaded[("document", "train")]
    output = {
        "scope": "training/development only; no locked artifacts read",
        "datasets": datasets, "train_dev_leakage": leakage,
        "document_role_coverage": role_coverage(document_train),
        "training_sampling": training,
        "label_audit": {
            "human_reviewed": False,
            "source": "synthetic and rule-authored according to DATASET.md",
            "demographic_labels_available": False,
            "fairness_conclusion": "Not measurable from these artifacts; no demographic fairness PASS claim is possible.",
        },
        "verified_findings": {
            "T2_uses_fraction_of_available_requirement_examples": training["T2"]["selected_examples"] / training["T2"]["available_examples"],
            "T3_requirement_fraction": training["T3"]["selected_tasks"].get("requirement", 0) / training["T3"]["selected_examples"],
            "same_selected_set_repeated_each_epoch": all(item["repetition_factor_selected_set"] == item["epochs"] for item in training.values()),
            "group_disjoint": all(value["group_overlap"] == 0 for value in leakage.values()),
        },
    }
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps({"sampling": training, "leakage": leakage, "roles": output["document_role_coverage"],
                      "findings": output["verified_findings"]}, indent=2))


if __name__ == "__main__":
    main()
