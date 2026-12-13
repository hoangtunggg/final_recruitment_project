"""Rescore cached development predictions for E0-E4 and paired uncertainty."""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
from sklearn.metrics import f1_score

from e5_evaluate import ranking_metrics, summarize


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluation", required=True)
    parser.add_argument("--calibration", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--bootstrap", type=int, default=1000)
    args = parser.parse_args()
    source = json.loads(Path(args.evaluation).read_text())
    calibration = json.loads(Path(args.calibration).read_text())
    rows = source["predictions"]
    weights = calibration["component_weights"]
    for row in rows:
        old = .6 * row["neural"] + .4 * row["rule"]
        selected = (weights["global"] * row["neural"] + weights["requirement"] * row["requirement"] +
                    weights["rule"] * row["rule"])
        row["old_hybrid"] = min(old, .49) if row["contradicted"] else old
        row["selected_hybrid"] = min(selected, .49) if row["contradicted"] else selected
    definitions = {
        "E0_rule_only": ("rule", calibration["rule_threshold"]),
        "E1_pretrained_global": ("neural", calibration["neural_threshold"]),
        "E2_existing_hybrid": ("old_hybrid", .6319022698402406),
        "E3_pretrained_requirement": ("requirement", calibration["requirement_threshold"]),
        "E4_evidence_aware_hybrid": ("selected_hybrid", calibration["hybrid_threshold"]),
    }
    experiments = {name: {"classification": summarize(rows, key, threshold),
                          "ranking": ranking_metrics(rows, key)}
                   for name, (key, threshold) in definitions.items()}
    scenario_quality = {}
    selected_threshold = calibration["hybrid_threshold"]
    for scenario in sorted({row["scenario"] for row in rows}):
        subset = [row for row in rows if row["scenario"] == scenario]
        scenario_quality[scenario] = {
            "cases": len(subset),
            "accuracy": sum((row["selected_hybrid"] >= selected_threshold) == (row["label"] >= 1)
                            for row in subset) / len(subset),
        }
    groups = defaultdict(list)
    for row in rows: groups[row["ranking_group"]].append(row)
    group_ids = sorted(groups); rng = np.random.default_rng(42); deltas = []
    for _ in range(args.bootstrap):
        sampled = [row for group_id in rng.choice(group_ids, len(group_ids), replace=True) for row in groups[group_id]]
        labels = np.asarray([int(row["label"] >= 1) for row in sampled])
        rule = np.asarray([row["rule"] >= calibration["rule_threshold"] for row in sampled])
        selected = np.asarray([row["selected_hybrid"] >= calibration["hybrid_threshold"] for row in sampled])
        deltas.append(float(f1_score(labels, selected, average="macro") - f1_score(labels, rule, average="macro")))
    output = {"dataset": source["dataset"], "cases": len(rows), "experiments": experiments,
              "scenario_quality": scenario_quality,
              "paired_group_bootstrap": {"resamples": args.bootstrap, "seed": 42,
                 "e4_minus_e0_macro_f1": {"estimate": experiments["E4_evidence_aware_hybrid"]["classification"]["macro_f1"] - experiments["E0_rule_only"]["classification"]["macro_f1"],
                                           "ci95": [float(np.percentile(deltas, 2.5)), float(np.percentile(deltas, 97.5))]},
                 "claim": "engineering uncertainty on synthetic JD groups; not real-world statistical significance"}}
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
