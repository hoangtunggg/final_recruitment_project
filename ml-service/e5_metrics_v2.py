"""Development-only metric primitives with explicit ranking and subgroup contracts."""
from __future__ import annotations

import math
import statistics
from collections import defaultdict


SCHEMA_VERSION = "e5-development-metrics-v2"
REQUIRED_SCENARIOS = (
    "alias_practical_positive", "bilingual_project_positive", "constructed_easy_negative",
    "constructed_hard_negative", "explicit_contradiction_negative", "keyword_stuffing_negative",
    "learning_only_negative", "long_relevant_positive", "published_positive",
    "same_role_partial_positive", "seniority_gap_negative",
)


def _average_ranks(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=lambda index: values[index])
    ranks = [0.0] * len(values)
    start = 0
    while start < len(order):
        end = start + 1
        while end < len(order) and values[order[end]] == values[order[start]]:
            end += 1
        rank = (start + 1 + end) / 2
        for position in range(start, end):
            ranks[order[position]] = rank
        start = end
    return ranks


def safe_spearman(labels: list[float], scores: list[float]) -> float | None:
    if len(labels) < 2 or len(set(labels)) < 2 or len(set(scores)) < 2:
        return None
    left, right = _average_ranks(labels), _average_ranks(scores)
    left_mean, right_mean = statistics.mean(left), statistics.mean(right)
    numerator = sum((a - left_mean) * (b - right_mean) for a, b in zip(left, right))
    denominator = math.sqrt(sum((a - left_mean) ** 2 for a in left) * sum((b - right_mean) ** 2 for b in right))
    return numerator / denominator if denominator else None


def classification(rows: list[dict], threshold: float, score_key: str = "score") -> dict:
    labels = [bool(row["label"] >= 1) for row in rows]
    predictions = [bool(row[score_key] >= threshold) for row in rows]
    tn = sum(not y and not p for y, p in zip(labels, predictions))
    fp = sum(not y and p for y, p in zip(labels, predictions))
    fn = sum(y and not p for y, p in zip(labels, predictions))
    tp = sum(y and p for y, p in zip(labels, predictions))
    def f1(true_positive: int, false_positive: int, false_negative: int) -> float:
        denominator = 2 * true_positive + false_positive + false_negative
        return 2 * true_positive / denominator if denominator else 0.0
    positive_f1 = f1(tp, fp, fn)
    negative_f1 = f1(tn, fn, fp)
    return {
        "threshold": threshold, "macro_f1": (positive_f1 + negative_f1) / 2,
        "positive_f1": positive_f1, "positive_precision": tp / (tp + fp) if tp + fp else 0.0,
        "positive_recall": tp / (tp + fn) if tp + fn else 0.0,
        "confusion_matrix": [[tn, fp], [fn, tp]], "fp": fp, "fn": fn,
    }


def _dcg(grades: list[float]) -> float:
    return sum(grade / math.log2(index + 2) for index, grade in enumerate(grades))


def _tie_averaged_dcg(group: list[dict], score_key: str) -> float:
    ordered = sorted(group, key=lambda item: float(item[score_key]), reverse=True)
    total, start = 0.0, 0
    while start < len(ordered):
        end = start + 1
        while end < len(ordered) and float(ordered[end][score_key]) == float(ordered[start][score_key]):
            end += 1
        mean_gain = statistics.mean(float(ordered[index]["grade"]) for index in range(start, end))
        total += mean_gain * sum(1 / math.log2(position + 2) for position in range(start, end))
        start = end
    return total


def ranking(rows: list[dict], score_key: str = "score") -> dict:
    groups: dict[str, list[dict]] = defaultdict(list)
    for row in rows:
        groups[row["ranking_group"]].append(row)
    pairwise, ndcgs = [], []
    for group in groups.values():
        grades = [float(row["grade"]) for row in group]
        if len(group) < 2 or len(set(grades)) < 2:
            continue
        for index, left in enumerate(group):
            for right in group[index + 1:]:
                grade_delta = float(left["grade"]) - float(right["grade"])
                if grade_delta:
                    score_delta = float(left[score_key]) - float(right[score_key])
                    product = score_delta * grade_delta
                    pairwise.append(1.0 if product > 0 else (0.5 if product == 0 else 0.0))
        ideal = sorted(grades, reverse=True)
        denominator = _dcg(ideal)
        if denominator:
            ndcgs.append(_tie_averaged_dcg(group, score_key) / denominator)
    labels = [float(row["grade"]) for row in rows]
    scores = [float(row[score_key]) for row in rows]
    return {
        "groups": len(groups), "eligible_groups": len(ndcgs),
        "tie_aware_pairwise_accuracy": statistics.mean(pairwise) if pairwise else None,
        "ndcg": statistics.mean(ndcgs) if ndcgs else None,
        "spearman": safe_spearman(labels, scores),
    }


def score_row(row: dict, calibration: dict) -> float:
    weights = calibration["component_weights"]
    components = []
    for key, weight_key in (("neural", "global"), ("requirement", "requirement"),
                            ("rule", "rule"), ("constraint", "constraint")):
        weight = float(weights.get(weight_key, 0.0))
        if row.get(key) is not None and weight:
            components.append((float(row[key]), weight))
    total = sum(weight for _, weight in components)
    value = sum(component * weight for component, weight in components) / total if total else float(row["neural"])
    if row.get("contradicted"):
        value = min(value, float(calibration.get("contradiction_cap", .49)))
    if row.get("hard_constraint"):
        value = min(value, float(calibration["hard_constraint_cap"]))
    return value


def validate_predictions(rows: list[dict], required_scenarios: tuple[str, ...] = REQUIRED_SCENARIOS) -> dict:
    required = {"id", "label", "grade", "scenario", "ranking_group", "neural", "requirement", "rule", "constraint"}
    failures = []
    for index, row in enumerate(rows):
        missing = sorted(required - row.keys())
        if missing:
            failures.append({"index": index, "missing": missing})
        for key in required & row.keys() - {"id", "scenario", "ranking_group"}:
            if not math.isfinite(float(row[key])):
                failures.append({"index": index, "non_finite": key})
    ids = [row.get("id") for row in rows]
    if len(ids) != len(set(ids)):
        failures.append({"duplicate_ids": len(ids) - len(set(ids))})
    scenario_counts = {scenario: sum(row.get("scenario") == scenario for row in rows) for scenario in required_scenarios}
    missing_scenarios = [scenario for scenario, count in scenario_counts.items() if count == 0]
    if missing_scenarios:
        failures.append({"missing_required_scenarios": missing_scenarios})
    return {"valid": not failures, "failures": failures, "scenario_counts": scenario_counts,
            "cases": len(rows), "groups": len({row.get("ranking_group") for row in rows})}


def evaluate(rows: list[dict], calibration: dict) -> dict:
    validation = validate_predictions(rows)
    if not validation["valid"]:
        raise ValueError(f"Incomplete development predictions: {validation['failures']}")
    scored = [{**row, "score": score_row(row, calibration)} for row in rows]
    threshold = float(calibration["hybrid_threshold"])
    subgroups = {}
    for scenario, count in validation["scenario_counts"].items():
        subset = [row for row in scored if row["scenario"] == scenario]
        metrics = classification(subset, threshold)
        correct = metrics["confusion_matrix"][0][0] + metrics["confusion_matrix"][1][1]
        subgroups[scenario] = {"cases": count, "accuracy": correct / count, "fp": metrics["fp"], "fn": metrics["fn"]}
    seniority = subgroups["seniority_gap_negative"]
    return {
        "schema_version": SCHEMA_VERSION, "validation": validation,
        "classification": classification(scored, threshold), "ranking": ranking(scored),
        "subgroups": subgroups,
        "seniority_gap": {"cases": seniority["cases"], "accuracy": seniority["accuracy"],
                          "fp": seniority["fp"], "fn": seniority["fn"]},
    }


def validate_output_schema(output: dict) -> None:
    required = {"schema_version", "validation", "classification", "ranking", "subgroups", "seniority_gap"}
    if output.keys() < required or output.get("schema_version") != SCHEMA_VERSION:
        raise ValueError("Invalid development metric output schema")
    mandatory = (output["classification"].get("macro_f1"), output["ranking"].get("tie_aware_pairwise_accuracy"),
                 output["ranking"].get("ndcg"), output["ranking"].get("spearman"),
                 output["seniority_gap"].get("accuracy"))
    if any(value is None or not math.isfinite(float(value)) for value in mandatory):
        raise ValueError("Mandatory development metric is missing or non-finite")
