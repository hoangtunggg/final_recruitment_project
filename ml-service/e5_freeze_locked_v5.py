"""Freeze an unused group-disjoint synthetic engineering test before scoring."""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--skip-groups", type=int, default=192)
    parser.add_argument("--groups", type=int, default=32)
    args = parser.parse_args()
    grouped = defaultdict(list)
    for line in Path(args.data).open(encoding="utf-8"):
        row = json.loads(line); grouped[row["jd_group"]].append(row)
    ordered = sorted(grouped, key=lambda value: hashlib.sha256(value.encode()).hexdigest())
    selected_ids = ordered[args.skip_groups:args.skip_groups + args.groups]
    rows = [row for group_id in selected_ids for row in grouped[group_id]]
    payload = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
    destination = Path(args.output); destination.write_text(payload, encoding="utf-8")
    manifest = {"name": destination.name, "frozen_on": date.today().isoformat(),
                "sha256": hashlib.sha256(payload.encode()).hexdigest(), "cases": len(rows),
                "jd_groups": len(selected_ids), "selection": "SHA-256 group order after 128 train + 64 development groups",
                "label_kinds": dict(Counter(row.get("label_kind", "unknown") for row in rows)),
                "human_reviewed": False, "opened": False, "evaluations": 0,
                "purpose": "independent synthetic engineering evidence only; not real-world recruitment validation"}
    Path(args.manifest).write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
