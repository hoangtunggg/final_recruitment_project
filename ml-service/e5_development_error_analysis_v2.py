"""Development-only score compression and ranking-error analysis over cached predictions."""
from __future__ import annotations

import argparse
import json
import math
import statistics
from collections import Counter, defaultdict
from pathlib import Path

from e5_metrics_v2 import safe_spearman, score_row


def distribution(values: list[float]) -> dict:
    ordered = sorted(values)
    def pct(fraction: float) -> float:
        return ordered[max(0, min(len(ordered) - 1, int(fraction * len(ordered)) - 1))]
    return {"mean": statistics.mean(values), "std": statistics.pstdev(values),
            "p10": pct(.10), "p50": statistics.median(values), "p90": pct(.90),
            "p90_minus_p10": pct(.90) - pct(.10)}


def component_analysis(rows: list[dict]) -> dict:
    result = {}
    grades = [float(row["grade"]) for row in rows]
    for key in ("neural", "requirement", "rule", "constraint", "score"):
        values = [float(row[key]) for row in rows]
        negative = [float(row[key]) for row in rows if row["label"] < 1]
        positive = [float(row[key]) for row in rows if row["label"] >= 1]
        pooled = math.sqrt((statistics.pvariance(negative) + statistics.pvariance(positive)) / 2)
        result[key] = {"all": distribution(values), "negative": distribution(negative), "positive": distribution(positive),
                       "positive_minus_negative_mean": statistics.mean(positive) - statistics.mean(negative),
                       "cohen_d": (statistics.mean(positive) - statistics.mean(negative)) / pooled if pooled else None,
                       "spearman_grade": safe_spearman(grades, values)}
    return result


def pairwise_analysis(rows: list[dict]) -> dict:
    groups = defaultdict(list)
    for row in rows:
        groups[row["ranking_group"]].append(row)
    outcomes, by_gap = [], defaultdict(list)
    for group in groups.values():
        for index, left in enumerate(group):
            for right in group[index + 1:]:
                grade_delta = float(left["grade"]) - float(right["grade"])
                if not grade_delta:
                    continue
                score_delta = float(left["score"]) - float(right["score"])
                product = grade_delta * score_delta
                outcome = 1.0 if product > 0 else (.5 if product == 0 else 0.0)
                item = {"outcome": outcome, "abs_score_margin": abs(score_delta), "grade_gap": abs(grade_delta),
                        "scenarios": sorted((left["scenario"], right["scenario"]))}
                outcomes.append(item); by_gap[str(abs(grade_delta))].append(item)
    def summarize(items: list[dict]) -> dict:
        margins = [item["abs_score_margin"] for item in items]
        return {"pairs": len(items), "tie_aware_accuracy": statistics.mean(item["outcome"] for item in items),
                "wrong": sum(item["outcome"] == 0 for item in items), "ties": sum(item["outcome"] == .5 for item in items),
                "margin_lt_0_01": sum(value < .01 for value in margins),
                "margin_lt_0_02": sum(value < .02 for value in margins),
                "margin_lt_0_05": sum(value < .05 for value in margins),
                "margin": distribution(margins)}
    scenario_errors = Counter(" <> ".join(item["scenarios"]) for item in outcomes if item["outcome"] < 1)
    return {**summarize(outcomes), "by_grade_gap": {gap: summarize(items) for gap, items in by_gap.items()},
            "top_error_scenario_pairs": dict(scenario_errors.most_common(12))}


def errors(rows: list[dict], threshold: float) -> dict:
    false_positive = Counter(row["scenario"] for row in rows if row["label"] < 1 and row["score"] >= threshold)
    false_negative = Counter(row["scenario"] for row in rows if row["label"] >= 1 and row["score"] < threshold)
    scenarios = {}
    for name in sorted({row["scenario"] for row in rows}):
        subset = [row for row in rows if row["scenario"] == name]
        scenarios[name] = {key: statistics.mean(float(row[key]) for row in subset)
                           for key in ("neural", "requirement", "rule", "constraint", "score")}
    return {"false_positives": dict(false_positive), "false_negatives": dict(false_negative),
            "scenario_component_means": scenarios}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--development", required=True)
    parser.add_argument("--calibration", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    root = Path(args.development);calibration = json.loads(Path(args.calibration).read_text())
    output = {"scope": "development-only; cached predictions verified by model hashes", "models": {}}
    for name in ("T0", "T1", "T2", "T3"):
        source = json.loads((root / f"{name}-dev.json").read_text())
        rows = [{**row, "score": score_row(row, calibration)} for row in source["predictions"]]
        output["models"][name] = {"components": component_analysis(rows), "pairwise": pairwise_analysis(rows),
                                   "errors": errors(rows, float(calibration["hybrid_threshold"]))}
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps({name: {"neural_range": value["components"]["neural"]["all"]["p90_minus_p10"],
                                    "neural_d": value["components"]["neural"]["cohen_d"],
                                    "hybrid_d": value["components"]["score"]["cohen_d"],
                                    "pairwise": {key: value["pairwise"][key] for key in ("pairs", "tie_aware_accuracy", "wrong", "ties", "margin_lt_0_02")},
                                    "errors": {key: value["errors"][key] for key in ("false_positives", "false_negatives")}}
                      for name, value in output["models"].items()}, indent=2))


if __name__ == "__main__":
    main()
