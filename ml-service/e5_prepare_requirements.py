"""Build leakage-preserving requirement/evidence triplets from retained groups."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from server import skill_evidence


def requirements(text: str) -> list[str]:
    match = re.search(r"(?im)^\s*(?:required|bắt buộc|yêu cầu)\s*:\s*(.+)$", text)
    return [value.strip() for value in re.split(r"\s*[,;]\s*", match.group(1)) if value.strip()] if match else []


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--audit", required=True)
    parser.add_argument("--max-groups", type=int, default=128)
    args = parser.parse_args()
    groups = defaultdict(list)
    for line in Path(args.data).open(encoding="utf-8"):
        row = json.loads(line); groups[row["jd_group"]].append(row)
    ordered = sorted(groups, key=lambda value: hashlib.sha256(value.encode()).hexdigest())[:args.max_groups]
    output, statuses = [], Counter()
    for group_id in ordered:
        rows = groups[group_id]
        for requirement in requirements(rows[0]["jd"]):
            evidence = [(row, skill_evidence(row["cv"], requirement)) for row in rows]
            positive = next(((row, item) for row, item in evidence if item["status"] == "matched" and item.get("evidence")), None)
            negatives = [(row, item) for row, item in evidence
                         if item["status"] in {"contradicted", "partial", "unverified"} and item.get("evidence")]
            if not positive or not negatives:
                continue
            negative = min(negatives, key=lambda pair: ({"contradicted": 0, "partial": 1, "unverified": 2}[pair[1]["status"]],
                                                        -float(pair[0].get("grade", 0))))
            statuses[negative[1]["status"]] += 1
            output.append({"id": f"{group_id}:{requirement}", "source_group": group_id,
                           "anchor": requirement, "positive": positive[1]["evidence"],
                           "negative": negative[1]["evidence"], "negative_status": negative[1]["status"],
                           "positive_source": positive[0].get("cv_group"),
                           "negative_source": negative[0].get("cv_group")})
    destination = Path(args.output); destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in output), encoding="utf-8")
    audit = {"source": str(Path(args.data)), "source_sha256": hashlib.sha256(Path(args.data).read_bytes()).hexdigest(),
             "groups_considered": len(ordered), "triplets": len(output), "negative_statuses": dict(statuses),
             "label_method": "deterministic explicit skill evidence; no arbitrary unpaired negatives",
             "human_reviewed": False,
             "limitations": ["Synthetic/rule-authored evidence labels are engineering evidence, not recruitment validation."]}
    Path(args.audit).write_text(json.dumps(audit, indent=2), encoding="utf-8")
    print(json.dumps(audit, indent=2))


if __name__ == "__main__":
    main()
