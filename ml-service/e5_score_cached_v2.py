"""Compare frozen V1 and V2 scoring on cached identical E5 predictions."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from e5_evaluate import ranking_metrics, summarize


def macro_f1(labels, predictions):
    scores = []
    for value in (False, True):
        tp = sum(label == value and prediction == value for label, prediction in zip(labels, predictions))
        fp = sum(label != value and prediction == value for label, prediction in zip(labels, predictions))
        fn = sum(label == value and prediction != value for label, prediction in zip(labels, predictions))
        denominator = 2 * tp + fp + fn
        scores.append(2 * tp / denominator if denominator else 0.0)
    return sum(scores) / 2


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluation", required=True)
    parser.add_argument("--calibration", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--bootstrap", type=int, default=1000)
    args = parser.parse_args()
    source = json.loads(Path(args.evaluation).read_text())
    calibration = json.loads(Path(args.calibration).read_text())
    rows = source["predictions"]; weights = calibration["component_weights"]
    for row in rows:
        value = (weights["global"] * row["neural"] + weights["requirement"] * row["requirement"] +
                 weights["constraint"] * row["constraint"] + weights["rule"] * row["rule"])
        if row["contradicted"]: value = min(value, calibration["contradiction_cap"])
        if row.get("hard_constraint"): value = min(value, calibration["hard_constraint_cap"])
        row["v2"] = value
        old = .6 * row["requirement"] + .4 * row["rule"]
        row["v1"] = min(old, .49) if row["contradicted"] else old
    metrics = {
        "v1": {"classification": summarize(rows, "v1", .4216027202606201), "ranking": ranking_metrics(rows, "v1")},
        "v2": {"classification": summarize(rows, "v2", calibration["hybrid_threshold"]), "ranking": ranking_metrics(rows, "v2")},
    }
    scenario = {}
    for name in sorted({row["scenario"] for row in rows}):
        subset = [row for row in rows if row["scenario"] == name]
        scenario[name] = {"cases": len(subset),
                          "v1_accuracy": np.mean([(row["v1"] >= .4216027202606201) == (row["label"] >= 1) for row in subset]),
                          "v2_accuracy": np.mean([(row["v2"] >= calibration["hybrid_threshold"]) == (row["label"] >= 1) for row in subset])}
    groups = defaultdict(list)
    for row in rows: groups[row["ranking_group"]].append(row)
    ids = sorted(groups); rng = np.random.default_rng(42); deltas = []
    for _ in range(args.bootstrap):
        sample = [row for group in rng.choice(ids, len(ids), replace=True) for row in groups[group]]
        labels = [row["label"] >= 1 for row in sample]
        old = [row["v1"] >= .4216027202606201 for row in sample]
        new = [row["v2"] >= calibration["hybrid_threshold"] for row in sample]
        deltas.append(macro_f1(labels, new) - macro_f1(labels, old))
    output = {"dataset": source["dataset"], "cases": len(rows), "metrics": metrics, "scenario": scenario,
              "paired_group_bootstrap": {"resamples": args.bootstrap, "seed": 42,
                  "v2_minus_v1_macro_f1": {"estimate": metrics["v2"]["classification"]["macro_f1"] - metrics["v1"]["classification"]["macro_f1"],
                                             "ci95": [float(np.percentile(deltas, 2.5)), float(np.percentile(deltas, 97.5))]}}}
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps(output, indent=2))


if __name__ == "__main__": main()
