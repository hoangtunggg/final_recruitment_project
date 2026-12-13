"""Select semantic/rule weight and thresholds using development predictions only."""
import argparse
import json
from pathlib import Path

import numpy as np


def best_threshold(labels, scores):
    unique = sorted(set(float(score) for score in scores))
    values = np.asarray([unique[0] - 1e-12] +
                        [(left + right) / 2 for left, right in zip(unique, unique[1:])] +
                        [unique[-1] + 1e-12])
    labels = np.asarray(labels, dtype=bool)[:, None]
    predictions = np.asarray(scores)[:, None] >= values[None, :]
    tp = np.sum(predictions & labels, axis=0); fp = np.sum(predictions & ~labels, axis=0)
    fn = np.sum(~predictions & labels, axis=0); tn = np.sum(~predictions & ~labels, axis=0)
    positive = np.divide(2 * tp, 2 * tp + fp + fn, out=np.zeros_like(tp, dtype=float), where=(2 * tp + fp + fn) != 0)
    negative = np.divide(2 * tn, 2 * tn + fp + fn, out=np.zeros_like(tn, dtype=float), where=(2 * tn + fp + fn) != 0)
    macro = (positive + negative) / 2
    index = int(np.argmax(macro))
    return float(values[index]), float(macro[index])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluation", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    source = json.loads(Path(args.evaluation).read_text())
    rows = source["predictions"]
    binary = all(row["label"] in (0, 1) for row in rows)
    labels = np.asarray([int(row["label"] >= (1 if binary else 2)) for row in rows])
    neural_threshold, neural_macro = best_threshold(labels, [row["neural"] for row in rows])
    requirement_threshold, requirement_macro = best_threshold(labels, [row["requirement"] for row in rows])
    constraint_threshold, constraint_macro = best_threshold(labels, [row["constraint"] for row in rows])
    rule_threshold, rule_macro = best_threshold(labels, [row["rule"] for row in rows])
    trials = []
    # Small predefined simplex search. It includes the requested .20/.50/.30 start
    # and the old global/rule boundary while avoiding unconstrained tuning.
    grid = [value / 10 for value in range(11)]
    for global_weight in grid:
        for requirement_weight in grid:
            for constraint_weight in grid:
                rule_weight = 1 - global_weight - requirement_weight - constraint_weight
                if rule_weight < -1e-9 or abs(rule_weight * 10 - round(rule_weight * 10)) > 1e-8:
                    continue
                scores = []
                for row in rows:
                    value = (global_weight * row["neural"] + requirement_weight * row["requirement"] +
                             constraint_weight * row["constraint"] + rule_weight * row["rule"])
                    if row["contradicted"]: value = min(value, .49)
                    if row.get("hard_constraint"): value = min(value, .35)
                    scores.append(value)
                threshold, macro = best_threshold(labels, scores)
                semantic_signal = global_weight + requirement_weight
                trials.append((macro, semantic_signal, constraint_weight, requirement_weight,
                               global_weight, rule_weight, threshold))
    hybrid_macro, _, constraint_weight, requirement_weight, global_weight, rule_weight, hybrid_threshold = max(trials)
    output = {
        "neural_threshold": neural_threshold, "requirement_threshold": requirement_threshold,
        "constraint_threshold": constraint_threshold,
        "rule_threshold": rule_threshold, "hybrid_threshold": hybrid_threshold,
        "component_weights": {"global": global_weight, "requirement": requirement_weight,
                              "constraint": constraint_weight, "rule": rule_weight},
        "contradiction_cap": .49, "calibrated_on": source["dataset"],
        "hard_constraint_cap": .35,
        "selection": "maximum macro F1 on all development data; grouped-CV estimate must be reported separately",
        "development_macro_f1": {"neural": neural_macro, "requirement": requirement_macro,
                                 "constraint": constraint_macro,
                                 "rule": rule_macro, "hybrid": hybrid_macro},
        "search": {"step": .1, "initial_candidate": {"global": 0, "requirement": .5,
                                                       "constraint": .2, "rule": .3}},
    }
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
