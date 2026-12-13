"""Correct internally contradictory year claims in synthetic seniority variants."""
import argparse
import hashlib
import json
import re
from pathlib import Path


YEARS = re.compile(r"\b\d{1,2}(?:\.\d)?\s*(years?|yrs?|năm)\b", re.I)


def correct(source, destination):
    rows = [json.loads(line) for line in Path(source).open(encoding="utf-8")]
    changed = conflicts = 0
    for row in rows:
        if row.get("label_kind") != "seniority_gap_negative":
            continue
        claims = YEARS.findall(row["cv"])
        values = [float(match.group(0).split()[0]) for match in YEARS.finditer(row["cv"])]
        if len(set(values)) > 1: conflicts += 1
        updated = YEARS.sub(lambda match: "0 năm" if match.group(1).casefold() == "năm" else "0 years", row["cv"])
        changed += updated != row["cv"]
        row["cv"] = updated
        row["label_provenance"] = "v2 correction: all duration claims in retained synthetic seniority-gap variant set to zero"
    payload = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
    Path(destination).write_text(payload, encoding="utf-8")
    return {"source": str(source), "output": str(destination), "cases": len(rows),
            "gap_rows_changed": changed, "contradictory_gap_rows_before": conflicts,
            "sha256": hashlib.sha256(payload.encode()).hexdigest()}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dev", required=True); parser.add_argument("--locked", required=True)
    parser.add_argument("--dev-output", required=True); parser.add_argument("--locked-output", required=True)
    parser.add_argument("--manifest", required=True)
    args = parser.parse_args()
    manifest = {"method": "bounded rule-authored correction of contradictory synthetic duration claims",
                "human_reviewed": False, "dev": correct(args.dev, args.dev_output),
                "locked": {**correct(args.locked, args.locked_output), "opened": False, "evaluations": 0},
                "limitations": ["Synthetic engineering evidence only.",
                                "Does not model overlapping real employment timelines."]}
    Path(args.manifest).write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__": main()
