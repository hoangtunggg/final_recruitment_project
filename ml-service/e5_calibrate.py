"""Select semantic/rule weight and thresholds using development predictions only."""
import argparse
import json
from pathlib import Path

import numpy as np
from sklearn.metrics import f1_score


def best_threshold(labels, scores):
    values = np.linspace(min(scores), max(scores), 201)
    threshold = max(values, key=lambda value: f1_score(labels, np.asarray(scores) >= value, average="macro"))
    return float(threshold), float(f1_score(labels, np.asarray(scores) >= threshold, average="macro"))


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
    rule_threshold, rule_macro = best_threshold(labels, [row["rule"] for row in rows])
    trials = []
    for weight in np.linspace(0, 1, 21):
        scores = [min(weight * row["neural"] + (1 - weight) * row["rule"], .49)
                  if row["contradicted"] else weight * row["neural"] + (1 - weight) * row["rule"]
                  for row in rows]
        threshold, macro = best_threshold(labels, scores)
        trials.append((macro, float(weight), threshold))
    hybrid_macro, weight, hybrid_threshold = max(trials, key=lambda trial: (trial[0], trial[1]))
    output = {
        "neural_threshold": neural_threshold, "rule_threshold": rule_threshold,
        "hybrid_threshold": hybrid_threshold, "hybrid_neural_weight": weight,
        "contradiction_cap": .49, "calibrated_on": source["dataset"],
        "selection": "maximum macro F1 on group-disjoint development data; ties prefer more neural signal",
        "development_macro_f1": {"neural": neural_macro, "rule": rule_macro, "hybrid": hybrid_macro},
    }
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
