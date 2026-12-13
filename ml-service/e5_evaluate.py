"""Reproducible E5 neural/rule/hybrid evaluation; locked-v4 needs explicit consent."""
from __future__ import annotations

import argparse
import json
import os
import re
import statistics
import time
from collections import defaultdict
from pathlib import Path

import numpy as np
import psutil
from scipy.stats import spearmanr
from sklearn.metrics import classification_report, confusion_matrix, ndcg_score

from e5_model import E5Embedder, sha256
from e5_requirements import requirement_match
from e5_constraints import constraint_evidence
from server import skill_evidence


def required_skills(row: dict) -> list[str]:
    if row.get("required"):
        return row["required"]
    match = re.search(r"(?im)^(?:Required|Bắt buộc):\s*(.*)$", row["jd"])
    return [part.strip() for part in match[1].split(",") if part.strip()] if match else []


def rule_score(row: dict) -> tuple[float, int]:
    required = required_skills(row)
    evidence = [skill_evidence(row["cv"], skill) for skill in required]
    matched = sum(item["status"] == "matched" for item in evidence)
    contradicted = sum(item["status"] == "contradicted" for item in evidence)
    return (matched / len(required) if required else 0.0), contradicted


def safe_spearman(labels, scores):
    if len(labels) < 2 or len(set(labels)) < 2 or len(set(scores)) < 2:
        return None
    value = spearmanr(labels, scores).statistic
    return None if not np.isfinite(value) else float(value)


def summarize(rows: list[dict], score_key: str, threshold: float) -> dict:
    binary = all(row["label"] in (0, 1) for row in rows)
    y = [int(row["label"] >= (1 if binary else 2)) for row in rows]
    scores = [row[score_key] for row in rows]
    pred = [int(score >= threshold) for score in scores]
    report = classification_report(y, pred, output_dict=True, zero_division=0)
    return {
        "threshold": threshold,
        "macro_f1": report["macro avg"]["f1-score"],
        "positive_f1": report.get("1", {}).get("f1-score", 0.0),
        "positive_precision": report.get("1", {}).get("precision", 0.0),
        "positive_recall": report.get("1", {}).get("recall", 0.0),
        "confusion_matrix": confusion_matrix(y, pred, labels=[0, 1]).tolist(),
        "spearman": safe_spearman([row.get("grade", row["label"]) for row in rows], scores),
    }


def ranking_metrics(rows: list[dict], score_key: str) -> dict:
    groups = defaultdict(list)
    for row in rows:
        groups[row.get("ranking_group", row.get("jd_group", row.get("role", "all")))].append(row)
    ndcgs, pairwise, recalls, reciprocals = [], [], defaultdict(list), []
    eligible_groups = 0
    for group in groups.values():
        if len(group) < 2:
            continue
        eligible_groups += 1
        labels = [float(row.get("grade", row["label"])) for row in group]
        scores = [row[score_key] for row in group]
        if max(labels) != min(labels):
            ndcgs.append(float(ndcg_score([labels], [scores])))
        for i, left in enumerate(group):
            for right in group[i + 1:]:
                left_grade = float(left.get("grade", left["label"]))
                right_grade = float(right.get("grade", right["label"]))
                if left_grade != right_grade:
                    product = (left[score_key] - right[score_key]) * (left_grade - right_grade)
                    pairwise.append(1.0 if product > 0 else (0.5 if product == 0 else 0.0))
        ranked = sorted(group, key=lambda row: row[score_key], reverse=True)
        relevant = {row["id"] for row in group if row["label"] >= (1 if all(x["label"] in (0, 1) for x in group) else 2)}
        if relevant:
            for k in (1, 3, 5, 10):
                recalls[k].append(len(relevant & {row["id"] for row in ranked[:k]}) / len(relevant))
            first = next((i for i, row in enumerate(ranked, 1) if row["id"] in relevant), None)
            reciprocals.append(1 / first if first else 0.0)
    return {
        "ndcg": statistics.mean(ndcgs) if ndcgs else None,
        "pairwise_accuracy": statistics.mean(pairwise) if pairwise else None,
        "recall_at_k": {str(k): statistics.mean(v) for k, v in recalls.items()},
        "mrr": statistics.mean(reciprocals) if reciprocals else None,
        "groups": eligible_groups,
    }


def find_best_threshold(rows: list[dict], key: str) -> float:
    values = sorted({float(row[key]) for row in rows})
    candidates = ([values[0] - 1e-12] + [(left + right) / 2 for left, right in zip(values, values[1:])] +
                  [values[-1] + 1e-12])
    return float(max(candidates, key=lambda threshold: summarize(rows, key, float(threshold))["macro_f1"]))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", required=True)
    parser.add_argument("--model", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--calibration")
    parser.add_argument("--calibrate", action="store_true")
    parser.add_argument("--allow-locked-v4", action="store_true")
    parser.add_argument("--allow-locked-test", action="store_true")
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args()
    dataset = Path(args.dataset).resolve()
    locked_match = re.fullmatch(r"locked[-_]v(\d+)\.jsonl", dataset.name)
    if locked_match and locked_match.group(1) == "4" and not args.allow_locked_v4:
        raise SystemExit("Refusing locked-v4 without --allow-locked-v4")
    if locked_match and locked_match.group(1) != "4" and not args.allow_locked_test:
        raise SystemExit("Refusing locked test without --allow-locked-test")
    calibration = json.loads(Path(args.calibration).read_text()) if args.calibration else {}
    start = time.perf_counter()
    process = psutil.Process(os.getpid())
    embedder = E5Embedder(args.model, threads=args.threads)
    load_seconds = time.perf_counter() - start
    rows, latencies, coverages = [], [], []
    for index, source in enumerate(dataset.open(encoding="utf-8")):
        row = json.loads(source)
        tick = time.perf_counter()
        neural, coverage = embedder.similarity(row["cv"], row["jd"])
        requirement = requirement_match(embedder, row["cv"], row["jd"], skill_evidence)
        requirement_score = requirement["score"] if requirement["score"] is not None else neural
        constraints = constraint_evidence(row["cv"], row["jd"])
        constraint_score = constraints["score"] if constraints["score"] is not None else .5
        rule, contradicted = rule_score(row)
        weights = calibration.get("component_weights")
        if weights:
            hybrid = (float(weights["global"]) * neural +
                      float(weights["requirement"]) * requirement_score +
                      float(weights["rule"]) * rule +
                      float(weights.get("constraint", 0.0)) * constraint_score)
        else:
            weight = float(calibration.get("hybrid_neural_weight", 0.7))
            hybrid = weight * neural + (1 - weight) * rule
        if contradicted:
            hybrid = min(hybrid, float(calibration.get("contradiction_cap", 0.49)))
        if constraints["mandatoryUnmet"] and "mandatory_constraint_cap" in calibration:
            hybrid = min(hybrid, float(calibration["mandatory_constraint_cap"]))
        if constraints["hardContradiction"] and "hard_constraint_cap" in calibration:
            hybrid = min(hybrid, float(calibration["hard_constraint_cap"]))
        latencies.append((time.perf_counter() - tick) * 1000)
        coverages.append(coverage)
        rows.append({
            "id": row.get("id", row.get("source_id", str(index))), "label": row["label"],
            "grade": row.get("grade", row["label"]), "scenario": row.get("scenario", row.get("label_kind", "unknown")),
            "language": row.get("language", "source_english"), "role": row.get("role", "unknown"),
            "ranking_group": row.get("ranking_group", row.get("jd_group", "all")),
            "neural": neural, "requirement": requirement_score, "rule": rule,
            "constraint": constraint_score, "hybrid": hybrid, "contradicted": contradicted,
            "mandatory_unmet": constraints["mandatoryUnmet"],
            "hard_constraint": constraints["hardContradiction"],
            "requirement_coverage": requirement["coverage"],
        })
    if args.calibrate:
        calibration = {
            "neural_threshold": find_best_threshold(rows, "neural"),
            "rule_threshold": find_best_threshold(rows, "rule"),
            "hybrid_threshold": find_best_threshold(rows, "hybrid"),
            "hybrid_neural_weight": float(calibration.get("hybrid_neural_weight", 0.7)),
            "contradiction_cap": float(calibration.get("contradiction_cap", 0.49)),
            "calibrated_on": dataset.name,
        }
    output = {
        "dataset": dataset.name, "cases": len(rows), "model_load_seconds": load_seconds,
        "model_sha256": sha256(Path(args.model) / "model.safetensors"),
        "calibration": calibration,
        "neural": summarize(rows, "neural", float(calibration.get("neural_threshold", 0.8))),
        "rule": summarize(rows, "rule", float(calibration.get("rule_threshold", 0.5))),
        "hybrid": summarize(rows, "hybrid", float(calibration.get("hybrid_threshold", 0.65))),
        "requirement": summarize(rows, "requirement", float(calibration.get("requirement_threshold", 0.5))),
        "constraint": summarize(rows, "constraint", float(calibration.get("constraint_threshold", 0.5))),
        "ranking": {key: ranking_metrics(rows, key) for key in ("neural", "requirement", "constraint", "rule", "hybrid")},
        "by_language": {
            language: summarize([row for row in rows if row["language"] == language], "hybrid", float(calibration.get("hybrid_threshold", 0.65)))
            for language in sorted({row["language"] for row in rows})
        },
        "by_role": {
            role: summarize([row for row in rows if row["role"] == role], "hybrid", float(calibration.get("hybrid_threshold", 0.65)))
            for role in sorted({row["role"] for row in rows})
        },
        "by_scenario": {
            scenario: summarize([row for row in rows if row["scenario"] == scenario], "hybrid", float(calibration.get("hybrid_threshold", 0.65)))
            for scenario in sorted({row["scenario"] for row in rows})
        },
        "seniority_experience": summarize(
            [row for row in rows if any(token in row["scenario"].casefold() for token in ("seniority", "experience"))],
            "hybrid", float(calibration.get("hybrid_threshold", 0.65))
        ) if any(any(token in row["scenario"].casefold() for token in ("seniority", "experience")) for row in rows) else None,
        "negation_accuracy": statistics.mean(
            row["hybrid"] < float(calibration.get("hybrid_threshold", 0.65))
            for row in rows if "negation" in row["scenario"]
        ) if any("negation" in row["scenario"] for row in rows) else None,
        "evidence": {"mean_requirement_coverage": statistics.mean(row["requirement_coverage"] for row in rows)},
        "coverage": {
            "processed": len(rows), "skipped": 0,
            "mean_selected_ratio": statistics.mean((item["cv"]["coverage"] + item["jd"]["coverage"]) / 2 for item in coverages),
        },
        "runtime": {
            "p50_ms": float(np.percentile(latencies, 50)), "p95_ms": float(np.percentile(latencies, 95)),
            "p99_ms": float(np.percentile(latencies, 99)), "rss_mb": process.memory_info().rss / 1024 / 1024,
        },
        "predictions": rows,
    }
    Path(args.output).write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({key: output[key] for key in ("dataset", "cases", "neural", "requirement", "constraint", "rule", "hybrid", "ranking", "runtime")}, indent=2))


if __name__ == "__main__":
    main()
