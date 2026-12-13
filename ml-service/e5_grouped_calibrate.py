"""Development-only grouped calibration audit for cached E5 predictions.

This script never loads an encoder or any held-out benchmark.  It evaluates a
single high-precision deterministic cap and estimates threshold performance
with JD-group-disjoint folds before fitting the portable full-development
threshold.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import resource
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from scipy.stats import spearmanr

from e5_constraints import constraint_evidence


def macro_f1(rows, score_key, threshold):
    labels = [row["label"] >= 1 for row in rows]
    predictions = [row[score_key] >= threshold for row in rows]
    values = []
    for target in (False, True):
        tp = sum(label == target and prediction == target for label, prediction in zip(labels, predictions))
        fp = sum(label != target and prediction == target for label, prediction in zip(labels, predictions))
        fn = sum(label == target and prediction != target for label, prediction in zip(labels, predictions))
        denominator = 2 * tp + fp + fn
        values.append(2 * tp / denominator if denominator else 0.0)
    return sum(values) / 2


def best_threshold(rows, score_key):
    values = sorted({float(row[score_key]) for row in rows})
    candidates = ([values[0] - 1e-12] + [(left + right) / 2 for left, right in zip(values, values[1:])] +
                  [values[-1] + 1e-12])
    return max(candidates, key=lambda value: (macro_f1(rows, score_key, value), -value))


def classification(rows, score_key, threshold):
    labels = [row["label"] >= 1 for row in rows]
    predictions = [row[score_key] >= threshold for row in rows]
    tn = sum(not label and not prediction for label, prediction in zip(labels, predictions))
    fp = sum(not label and prediction for label, prediction in zip(labels, predictions))
    fn = sum(label and not prediction for label, prediction in zip(labels, predictions))
    tp = sum(label and prediction for label, prediction in zip(labels, predictions))
    return {"threshold": threshold, "macro_f1": macro_f1(rows, score_key, threshold),
            "confusion_matrix": [[tn, fp], [fn, tp]]}


def ranking(rows, score_key):
    groups = defaultdict(list)
    for row in rows:
        groups[row["ranking_group"]].append(row)
    pairwise = []
    for group in groups.values():
        for index, left in enumerate(group):
            for right in group[index + 1:]:
                grade_delta = float(left["grade"]) - float(right["grade"])
                if grade_delta == 0:
                    continue
                product = (left[score_key] - right[score_key]) * grade_delta
                pairwise.append(1.0 if product > 0 else (0.5 if product == 0 else 0.0))
    labels = [float(row["grade"]) for row in rows]
    scores = [float(row[score_key]) for row in rows]
    statistic = spearmanr(labels, scores).statistic if len(set(scores)) > 1 else np.nan
    return {"pairwise_accuracy_tie_aware": float(np.mean(pairwise)),
            "spearman": None if not np.isfinite(statistic) else float(statistic)}


def grouped_oof(rows, score_key, folds):
    group_ids = sorted({row["ranking_group"] for row in rows},
                       key=lambda value: hashlib.sha256(value.encode()).hexdigest())
    group_fold = {group: index % folds for index, group in enumerate(group_ids)}
    output, details = [], []
    for fold in range(folds):
        train = [row for row in rows if group_fold[row["ranking_group"]] != fold]
        test = [dict(row) for row in rows if group_fold[row["ranking_group"]] == fold]
        threshold = best_threshold(train, score_key)
        for row in test:
            row["oof_margin"] = row[score_key] - threshold
        output.extend(test)
        details.append({"fold": fold, "train_groups": len({row["ranking_group"] for row in train}),
                        "test_groups": len({row["ranking_group"] for row in test}), "cases": len(test),
                        "threshold": threshold, "macro_f1": macro_f1(test, score_key, threshold)})
    return {"macro_f1": macro_f1(output, "oof_margin", 0.0), "folds": details}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluation", required=True)
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--folds", type=int, default=8)
    parser.add_argument("--bootstrap", type=int, default=2000)
    args = parser.parse_args()
    started = time.perf_counter()
    source = json.loads(Path(args.evaluation).read_text(encoding="utf-8"))
    data = [json.loads(line) for line in Path(args.dataset).open(encoding="utf-8")]
    rows = [dict(row) for row in source["predictions"]]
    if len(rows) != len(data):
        raise SystemExit("Prediction/source count mismatch")
    for prediction, raw in zip(rows, data):
        source_id = raw.get("id", raw.get("source_id"))
        if prediction["id"] != source_id:
            raise SystemExit(f"Prediction/source order mismatch at {source_id}")
        evidence = constraint_evidence(raw["cv"], raw["jd"])
        prediction["hard_constraint"] = evidence["hardContradiction"]
        prediction["candidate"] = min(prediction["hybrid"], .35) if evidence["hardContradiction"] else prediction["hybrid"]
    baseline_threshold = float(source["calibration"]["hybrid_threshold"])
    candidate_threshold = best_threshold(rows, "candidate")
    groups = defaultdict(list)
    for row in rows:
        groups[row["ranking_group"]].append(row)
    rng = random.Random(42); ids = sorted(groups); deltas = []
    for _ in range(args.bootstrap):
        sample = [row for group in (rng.choice(ids) for _ in ids) for row in groups[group]]
        deltas.append(macro_f1(sample, "candidate", baseline_threshold) -
                      macro_f1(sample, "hybrid", baseline_threshold))
    deltas.sort()
    by_scenario = {}
    for scenario in sorted({row["scenario"] for row in rows}):
        subset = [row for row in rows if row["scenario"] == scenario]
        by_scenario[scenario] = {"cases": len(subset), "positives": sum(row["label"] >= 1 for row in subset),
                                 "hard_constraints": sum(row["hard_constraint"] for row in subset),
                                 "baseline_errors": sum((row["hybrid"] >= baseline_threshold) != (row["label"] >= 1) for row in subset),
                                 "candidate_errors": sum((row["candidate"] >= baseline_threshold) != (row["label"] >= 1) for row in subset)}
    output = {
        "scope": "development-only; no held-out benchmark accessed", "cases": len(rows),
        "groups": len(groups), "fold_assignment": "sha256(group_id) modulo folds", "folds": args.folds,
        "baseline": {"classification": classification(rows, "hybrid", baseline_threshold),
                     "ranking": ranking(rows, "hybrid"), "grouped_oof": grouped_oof(rows, "hybrid", args.folds)},
        "candidate": {"rule": "cap at 0.35 only for explicit experience-limitation contradiction",
                      "hard_constraint_cases": sum(row["hard_constraint"] for row in rows),
                      "classification_fixed_t0_threshold": classification(rows, "candidate", baseline_threshold),
                      "full_development_threshold": candidate_threshold,
                      "classification_refit_threshold": classification(rows, "candidate", candidate_threshold),
                      "ranking": ranking(rows, "candidate"), "grouped_oof": grouped_oof(rows, "candidate", args.folds)},
        "paired_group_bootstrap": {"resamples": args.bootstrap, "seed": 42,
            "fixed_threshold_macro_f1_delta": float(macro_f1(rows, "candidate", baseline_threshold) -
                                                     macro_f1(rows, "hybrid", baseline_threshold)),
            "ci95": [float(np.percentile(deltas, 2.5)), float(np.percentile(deltas, 97.5))]},
        "by_scenario": by_scenario,
        "resource": {"seconds": time.perf_counter() - started,
                     "peak_rss_mb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024},
        "scenario_is_not_a_scoring_feature": True,
    }
    Path(args.output).write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"baseline": output["baseline"]["classification"],
                      "candidate": output["candidate"]["classification_fixed_t0_threshold"],
                      "oof": {"baseline": output["baseline"]["grouped_oof"]["macro_f1"],
                              "candidate": output["candidate"]["grouped_oof"]["macro_f1"]},
                      "bootstrap": output["paired_group_bootstrap"], "resource": output["resource"]}, indent=2))


if __name__ == "__main__":
    main()
