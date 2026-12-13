"""Evaluate cached development predictions against unchanged mandatory gates."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from e5_metrics_v2 import evaluate, safe_spearman, validate_output_schema


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--development", required=True)
    parser.add_argument("--calibration", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    root = Path(args.development)
    calibration = json.loads(Path(args.calibration).read_text(encoding="utf-8"))
    models = {}
    for name in ("T0", "T1", "T2", "T3"):
        source = json.loads((root / f"{name}-dev.json").read_text(encoding="utf-8"))
        metrics = evaluate(source["predictions"], calibration)
        validate_output_schema(metrics)
        rows = source["predictions"]
        neural_spearman = safe_spearman([float(row["grade"]) for row in rows], [float(row["neural"]) for row in rows])
        gates = {
            "hybrid_macro_f1_gte_0_90": metrics["classification"]["macro_f1"] >= .90,
            "tie_aware_pairwise_accuracy_gte_0_90": metrics["ranking"]["tie_aware_pairwise_accuracy"] >= .90,
            "seniority_gap_accuracy_gte_0_90": metrics["seniority_gap"]["accuracy"] >= .90,
            "neural_spearman_gte_0_60": neural_spearman is not None and neural_spearman >= .60,
            "full_metric_and_subgroup_coverage": metrics["validation"]["valid"],
        }
        models[name] = {**metrics, "neural_spearman": neural_spearman, "gates": gates,
                        "all_model_quality_gates_pass": all(gates.values())}
    output = {
        "scope": "development-only; no locked artifacts read",
        "quality_gate_thresholds_changed": False,
        "models": models,
        "candidate_proposal_allowed": any(model["all_model_quality_gates_pass"] for model in models.values()),
        "non_model_preconditions": {
            "production_http_p95_lte_500_ms": "MUST_BE_VERIFIED_SEPARATELY",
            "peak_inference_rss_lt_1024_mib": "MUST_BE_VERIFIED_SEPARATELY",
            "authorization_and_cache_isolation": "MUST_BE_VERIFIED_SEPARATELY",
        },
    }
    Path(args.output).write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps({name: {"macro_f1": value["classification"]["macro_f1"],
                                  "pairwise": value["ranking"]["tie_aware_pairwise_accuracy"],
                                  "seniority": value["seniority_gap"], "gates": value["gates"]}
                      for name, value in models.items()}, indent=2))


if __name__ == "__main__":
    main()
