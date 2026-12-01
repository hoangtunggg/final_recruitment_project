"""Audit the retained synthetic data and create leakage-safe E5 train/dev splits."""
import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path


def digest(row):
    return hashlib.sha256((row["cv"] + "\0" + row["jd"]).encode()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--evaluation", action="append", default=[])
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--train-groups", type=int, default=128)
    parser.add_argument("--dev-groups", type=int, default=64)
    args = parser.parse_args()
    rows = [json.loads(line) for line in Path(args.data).open(encoding="utf-8")]
    eval_rows = [json.loads(line) for path in args.evaluation for line in Path(path).open(encoding="utf-8")]
    eval_hashes = {digest(row) for row in eval_rows}
    groups = defaultdict(list)
    for row in rows:
        groups[row["jd_group"]].append(row)
    # Deterministic hash ordering avoids role/time ordering artifacts.
    ordered = sorted(groups, key=lambda value: hashlib.sha256(value.encode()).hexdigest())
    train_ids = ordered[:args.train_groups]
    dev_ids = ordered[args.train_groups:args.train_groups + args.dev_groups]
    train = [row for group in train_ids for row in groups[group] if digest(row) not in eval_hashes]
    dev = [row for group in dev_ids for row in groups[group] if digest(row) not in eval_hashes]
    destination = Path(args.output_dir)
    destination.mkdir(parents=True, exist_ok=True)
    for name, values in (("train.jsonl", train), ("dev.jsonl", dev)):
        (destination / name).write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in values), encoding="utf-8")
    pair_hashes = [digest(row) for row in rows]
    cv_hashes = Counter(hashlib.sha256(row["cv"].encode()).hexdigest() for row in rows)
    jd_hashes = Counter(hashlib.sha256(row["jd"].encode()).hexdigest() for row in rows)
    report = {
        "source": str(Path(args.data)), "source_sha256": hashlib.sha256(Path(args.data).read_bytes()).hexdigest(),
        "pairs": len(rows), "groups": len(groups), "labels": dict(Counter(str(row["label"]) for row in rows)),
        "label_kinds": dict(Counter(row.get("label_kind", "unknown") for row in rows)),
        "exact_pair_duplicates": len(pair_hashes) - len(set(pair_hashes)),
        "repeated_cv_documents": sum(count - 1 for count in cv_hashes.values() if count > 1),
        "repeated_jd_documents": sum(count - 1 for count in jd_hashes.values() if count > 1),
        "evaluation_exact_pair_overlap": sum(value in eval_hashes for value in set(pair_hashes)),
        "train": {"groups": len(train_ids), "pairs": len(train)},
        "dev": {"groups": len(dev_ids), "pairs": len(dev)},
        "train_dev_group_overlap": len(set(train_ids) & set(dev_ids)),
        "limitations": [
            "Published positives and constructed negatives are synthetic labels, not hiring outcomes.",
            "Repeated JD documents are expected inside ranking groups.",
            "Unknown CV-JD pairs are never converted to confirmed negatives.",
        ],
    }
    (destination / "data_audit.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
