"""Prepare compact same-role seniority hard negatives from training groups only."""
import argparse
import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

YEARS = re.compile(r"\b\d{1,2}(?:\.\d)?\s*(years?|yrs?|năm)\b", re.I)


def main():
    parser = argparse.ArgumentParser(); parser.add_argument("--data", required=True)
    parser.add_argument("--output", required=True); parser.add_argument("--audit", required=True)
    parser.add_argument("--training-groups", type=int, default=128)
    args = parser.parse_args()
    groups = defaultdict(list)
    for line in Path(args.data).open(encoding="utf-8"):
        row=json.loads(line); groups[row["jd_group"]].append(row)
    ordered=sorted(groups,key=lambda value:hashlib.sha256(value.encode()).hexdigest())[:args.training_groups]
    output=[]; skipped=0
    for group_id in ordered:
        rows=groups[group_id]
        positive=next((row for row in rows if row.get("label_kind")=="published_positive"),None)
        negative=next((row for row in rows if row.get("label_kind")=="seniority_gap_negative"),None)
        if not positive or not negative or (max([float(m.group(0).split()[0]) for m in YEARS.finditer(positive["cv"])] or [0]) == 0):
            skipped+=1; continue
        corrected=YEARS.sub(lambda m:"0 năm" if m.group(1).casefold()=="năm" else "0 years",negative["cv"])
        jd_lines=[line for line in positive["jd"].splitlines() if line.strip()]
        anchor="; ".join(jd_lines[:2]+[next((x for x in jd_lines if x.lower().startswith(("required:","yêu cầu:"))),"")])
        output.append({"id":group_id+":seniority", "source_group":group_id, "anchor":anchor,
                       "positive":positive["cv"], "negative":corrected,
                       "negative_status":"explicit_zero_relevant_experience"})
    payload="".join(json.dumps(row,ensure_ascii=False)+"\n" for row in output)
    Path(args.output).write_text(payload,encoding="utf-8")
    audit={"source":args.data,"training_group_boundary":args.training_groups,"triplets":len(output),
           "skipped":skipped,"human_reviewed":False,
           "method":"same JD/role; retained published positive vs corrected explicit zero-experience variant",
           "sha256":hashlib.sha256(payload.encode()).hexdigest()}
    Path(args.audit).write_text(json.dumps(audit,indent=2),encoding="utf-8");print(json.dumps(audit,indent=2))

if __name__=="__main__":main()
