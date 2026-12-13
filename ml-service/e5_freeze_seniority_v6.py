"""Freeze targeted seniority development and locked-v6 sets before V2 changes."""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path


KINDS = {"published_positive", "same_role_partial_positive",
         "constructed_hard_negative", "seniority_gap_negative"}


def serialize(groups, ids):
    rows = [row for group_id in ids for row in groups[group_id] if row.get("label_kind") in KINDS]
    return rows, "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--dev-output", required=True)
    parser.add_argument("--locked-output", required=True)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--skip-groups", type=int, default=224)
    parser.add_argument("--dev-groups", type=int, default=24)
    parser.add_argument("--locked-groups", type=int, default=48)
    args = parser.parse_args()
    groups = defaultdict(list)
    for line in Path(args.data).open(encoding="utf-8"):
        row = json.loads(line); groups[row["jd_group"]].append(row)
    ordered = sorted(groups, key=lambda value: hashlib.sha256(value.encode()).hexdigest())
    eligible = [group_id for group_id in ordered[args.skip_groups:]
                if any(row.get("label_kind") == "seniority_gap_negative" for row in groups[group_id])]
    dev_ids = eligible[:args.dev_groups]
    locked_ids = eligible[args.dev_groups:args.dev_groups + args.locked_groups]
    dev_rows, dev_payload = serialize(groups, dev_ids)
    locked_rows, locked_payload = serialize(groups, locked_ids)
    Path(args.dev_output).write_text(dev_payload, encoding="utf-8")
    Path(args.locked_output).write_text(locked_payload, encoding="utf-8")
    manifest = {
        "frozen_on": date.today().isoformat(),
        "source": str(Path(args.data)),
        "source_sha256": hashlib.sha256(Path(args.data).read_bytes()).hexdigest(),
        "selection": "SHA-256 JD-group order, unused after train/dev/locked-v5; groups must contain seniority_gap_negative",
        "rubric": {"positive": "published or explicit relevant/partial evidence per retained source label",
                   "negative": "explicit lower seniority/zero-experience or source hard-negative",
                   "unknown": "not converted to negative"},
        "provenance": "retained MIT-declared synthetic source plus rule-authored v3 variants",
        "human_reviewed": False,
        "dev": {"file": Path(args.dev_output).name, "groups": len(dev_ids), "cases": len(dev_rows),
                "sha256": hashlib.sha256(dev_payload.encode()).hexdigest(),
                "labels": dict(Counter(row["label_kind"] for row in dev_rows))},
        "locked": {"file": Path(args.locked_output).name, "groups": len(locked_ids), "cases": len(locked_rows),
                   "sha256": hashlib.sha256(locked_payload.encode()).hexdigest(),
                   "labels": dict(Counter(row["label_kind"] for row in locked_rows)),
                   "opened": False, "evaluations": 0},
        "limitations": ["Engineering-authored synthetic labels; no human review is claimed.",
                        "Zero-year synthetic gaps are easier than many real CV timelines."]}
    Path(args.manifest).write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
