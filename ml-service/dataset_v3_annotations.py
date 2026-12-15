"""Human annotation import, validation, adjudication and agreement for Dataset V3."""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

REQUIRED = {
    "pair_id", "group_id", "cv_id", "jd_id", "reviewer_id", "relevance_grade", "mandatory_status",
    "seniority_status", "evidence_spans_json", "requirement_evidence_json", "uncertainty", "insufficient_evidence", "review_status",
}
FORBIDDEN = {"model_score", "prediction", "existing_label", "suggested_grade"}
GRADES = {"0", "1", "2", "3"}
STATUSES = {"MET", "PARTIAL", "NOT_MET", "UNKNOWN", "NOT_APPLICABLE"}
ADJUDICATION_REQUIRED = {"pair_id", "adjudicator_id", "final_relevance_grade", "final_mandatory_status",
                         "final_seniority_status", "decision_evidence_json", "final_requirement_evidence_json", "adjudication_status"}


def weighted_cohen_kappa(left: list[int], right: list[int], maximum: int = 3) -> float | None:
    if len(left) != len(right) or not left:
        return None
    observed = Counter(zip(left, right))
    left_counts, right_counts = Counter(left), Counter(right)
    n = len(left)
    observed_disagreement = sum(((a - b) / maximum) ** 2 * count for (a, b), count in observed.items()) / n
    expected_disagreement = sum(
        ((a - b) / maximum) ** 2 * left_counts[a] * right_counts[b] / (n * n)
        for a in range(maximum + 1) for b in range(maximum + 1)
    )
    if expected_disagreement == 0:
        return 1.0 if observed_disagreement == 0 else None
    return 1 - observed_disagreement / expected_disagreement


def validate_rows(rows: list[dict]) -> tuple[list[str], dict]:
    failures: list[str] = []
    grouped: dict[str, list[dict]] = defaultdict(list)
    for index, row in enumerate(rows, 2):
        missing = REQUIRED - set(row)
        if missing:
            failures.append(f"row {index}: missing columns {sorted(missing)}")
        leaked = FORBIDDEN & set(row)
        if leaked:
            failures.append(f"row {index}: prediction columns forbidden {sorted(leaked)}")
        if row.get("relevance_grade") not in GRADES:
            failures.append(f"row {index}: relevance_grade must be 0..3")
        for field in ("mandatory_status", "seniority_status"):
            if row.get(field) not in STATUSES:
                failures.append(f"row {index}: invalid {field}")
        for field in ("uncertainty", "insufficient_evidence"):
            if str(row.get(field, "")).casefold() not in {"true", "false"}:
                failures.append(f"row {index}: {field} must be true/false")
        try:
            spans = json.loads(row.get("evidence_spans_json", "[]"))
            if not isinstance(spans, list):
                raise ValueError
        except (json.JSONDecodeError, ValueError):
            failures.append(f"row {index}: evidence_spans_json must be a JSON list")
        try:
            requirements = json.loads(row.get("requirement_evidence_json", "[]"))
            if not isinstance(requirements, list) or any(not isinstance(item, dict) or not {"requirement_id", "status", "evidence_text"} <= set(item) for item in requirements):
                raise ValueError
        except (json.JSONDecodeError, ValueError):
            failures.append(f"row {index}: requirement_evidence_json must contain requirement_id/status/evidence_text objects")
        if row.get("review_status") != "COMPLETED":
            failures.append(f"row {index}: only COMPLETED reviewer rows can be imported")
        grouped[row.get("pair_id", "")].append(row)
    for pair_id, values in grouped.items():
        reviewers = {row.get("reviewer_id") for row in values}
        if len(values) != 2 or len(reviewers) != 2:
            failures.append(f"pair {pair_id}: requires exactly two distinct reviewers")
        if len({(row.get("group_id"), row.get("cv_id"), row.get("jd_id")) for row in values}) != 1:
            failures.append(f"pair {pair_id}: reviewer metadata mismatch")
        if any(row.get("group_id") != row.get("jd_id") for row in values):
            failures.append(f"pair {pair_id}: group_id must equal jd_id")
    paired = [values for values in grouped.values() if len(values) == 2 and len({r.get('reviewer_id') for r in values}) == 2]
    left = [int(sorted(values, key=lambda r: r["reviewer_id"])[0]["relevance_grade"]) for values in paired]
    right = [int(sorted(values, key=lambda r: r["reviewer_id"])[1]["relevance_grade"]) for values in paired]
    conflicts = sum(a != b for a, b in zip(left, right))
    report = {"rows": len(rows), "pairs": len(grouped), "valid_double_annotated_pairs": len(paired),
              "grade_conflicts": conflicts, "quadratic_weighted_cohen_kappa": weighted_cohen_kappa(left, right)}
    return failures, report


def import_labels(review_rows: list[dict], adjudication_rows: list[dict]) -> tuple[list[str], list[dict], dict]:
    failures, review_report = validate_rows(review_rows)
    grouped: dict[str, list[dict]] = defaultdict(list)
    for row in review_rows:
        grouped[row.get("pair_id", "")].append(row)
    adjudications = {}
    for index, row in enumerate(adjudication_rows, 2):
        missing = ADJUDICATION_REQUIRED - set(row)
        if missing:
            failures.append(f"adjudication row {index}: missing columns {sorted(missing)}")
        pair_id = row.get("pair_id", "")
        if pair_id in adjudications:
            failures.append(f"adjudication row {index}: duplicate pair_id {pair_id}")
        if pair_id not in grouped:
            failures.append(f"adjudication row {index}: unknown pair_id {pair_id}")
        if row.get("adjudication_status") != "COMPLETED":
            failures.append(f"adjudication row {index}: status must be COMPLETED")
        if row.get("final_relevance_grade") not in GRADES:
            failures.append(f"adjudication row {index}: final_relevance_grade must be 0..3")
        for field in ("final_mandatory_status", "final_seniority_status"):
            if row.get(field) not in STATUSES:
                failures.append(f"adjudication row {index}: invalid {field}")
        try:
            evidence = json.loads(row.get("decision_evidence_json", "[]"))
            if not isinstance(evidence, list):
                raise ValueError
        except (json.JSONDecodeError, ValueError):
            failures.append(f"adjudication row {index}: decision_evidence_json must be a JSON list")
        try:
            requirement_evidence = json.loads(row.get("final_requirement_evidence_json", "[]"))
            if not isinstance(requirement_evidence, list) or any(not isinstance(item, dict) or not {"requirement_id", "status", "evidence_text"} <= set(item) for item in requirement_evidence):
                raise ValueError
        except (json.JSONDecodeError, ValueError):
            failures.append(f"adjudication row {index}: invalid final_requirement_evidence_json")
        adjudications[pair_id] = row
    approved = []
    conflicts = []
    for pair_id, values in sorted(grouped.items()):
        if len(values) != 2:
            continue
        values = sorted(values, key=lambda row: row["reviewer_id"])
        fields = ("relevance_grade", "mandatory_status", "seniority_status", "requirement_evidence_json")
        conflict_fields = [field for field in fields if values[0].get(field) != values[1].get(field)]
        base = {key: values[0][key] for key in ("pair_id", "group_id", "cv_id", "jd_id")}
        if conflict_fields:
            conflicts.append({"pair_id": pair_id, "conflict_fields": conflict_fields})
            decision = adjudications.get(pair_id)
            if not decision:
                failures.append(f"pair {pair_id}: conflict requires completed adjudication")
                continue
            approved.append({**base, "relevance_grade": int(decision["final_relevance_grade"]),
                "mandatory_status": decision["final_mandatory_status"], "seniority_status": decision["final_seniority_status"],
                "decision_evidence_json": decision["decision_evidence_json"],
                "requirement_evidence": json.loads(decision["final_requirement_evidence_json"]),
                "label_origin": "HUMAN_ADJUDICATED", "review_status": "APPROVED"})
        else:
            approved.append({**base, "relevance_grade": int(values[0]["relevance_grade"]),
                "mandatory_status": values[0]["mandatory_status"], "seniority_status": values[0]["seniority_status"],
                "decision_evidence_json": values[0]["evidence_spans_json"],
                "requirement_evidence": json.loads(values[0]["requirement_evidence_json"]),
                "label_origin": "HUMAN_DOUBLE_REVIEW_CONSENSUS", "review_status": "APPROVED"})
    unused = sorted(set(adjudications) - {item["pair_id"] for item in conflicts})
    if unused:
        failures.append(f"adjudication supplied for non-conflict pairs: {unused}")
    return failures, approved, {**review_report, "conflicts": conflicts, "approved_pairs": len(approved),
                                "adjudicated_pairs": sum(row["label_origin"] == "HUMAN_ADJUDICATED" for row in approved)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--adjudication", type=Path)
    parser.add_argument("--approved-output", type=Path)
    args = parser.parse_args()
    with args.input.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    adjudication_rows = []
    if args.adjudication:
        with args.adjudication.open(encoding="utf-8", newline="") as handle:
            adjudication_rows = list(csv.DictReader(handle))
    failures, approved, report = import_labels(rows, adjudication_rows)
    report.update({"valid": not failures, "failures": failures})
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if failures:
        raise SystemExit("annotation validation failed")
    if args.approved_output:
        args.approved_output.parent.mkdir(parents=True, exist_ok=True)
        with args.approved_output.open("w", encoding="utf-8") as handle:
            for row in approved:
                handle.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
