import math

import pytest

from e5_metrics_v2 import (classification, evaluate, ranking, safe_spearman,
                            validate_output_schema)


def test_classification_expected_metrics_are_independently_calculated():
    rows = [{"label": 0, "score": .1}, {"label": 0, "score": .8},
            {"label": 1, "score": .9}, {"label": 1, "score": .2}]
    result = classification(rows, .5)
    assert result["confusion_matrix"] == [[1, 1], [1, 1]]
    assert result["macro_f1"] == .5
    assert result["positive_precision"] == .5
    assert result["positive_recall"] == .5


def test_tie_aware_pairwise_and_ndcg_have_manual_expectations():
    rows = [
        {"ranking_group": "g", "grade": 3, "score": .9},
        {"ranking_group": "g", "grade": 2, "score": .5},
        {"ranking_group": "g", "grade": 0, "score": .5},
    ]
    result = ranking(rows)
    assert result["tie_aware_pairwise_accuracy"] == pytest.approx((1 + 1 + .5) / 3)
    actual_dcg = 3 / math.log2(2) + 1 * (1 / math.log2(3) + 1 / math.log2(4))
    ideal_dcg = 3 / math.log2(2) + 2 / math.log2(3)
    assert result["ndcg"] == pytest.approx(actual_dcg / ideal_dcg)


def test_ndcg_penalizes_a_manually_misordered_grade():
    rows = [
        {"ranking_group": "g", "grade": 3, "score": .9},
        {"ranking_group": "g", "grade": 2, "score": .1},
        {"ranking_group": "g", "grade": 0, "score": .5},
    ]
    result = ranking(rows)
    actual_dcg = 3 / math.log2(2) + 0 / math.log2(3) + 2 / math.log2(4)
    ideal_dcg = 3 / math.log2(2) + 2 / math.log2(3)
    assert result["tie_aware_pairwise_accuracy"] == pytest.approx(2 / 3)
    assert result["ndcg"] == pytest.approx(actual_dcg / ideal_dcg)


def test_spearman_handles_ties_and_undefined_values():
    assert safe_spearman([0, 1, 2], [0, 1, 2]) == pytest.approx(1.0)
    assert safe_spearman([0, 1, 2], [2, 1, 0]) == pytest.approx(-1.0)
    assert safe_spearman([1, 1], [0, 1]) is None


def _complete_rows():
    scenarios = (
        "alias_practical_positive", "bilingual_project_positive", "constructed_easy_negative",
        "constructed_hard_negative", "explicit_contradiction_negative", "keyword_stuffing_negative",
        "learning_only_negative", "long_relevant_positive", "published_positive",
        "same_role_partial_positive", "seniority_gap_negative",
    )
    rows = []
    for index, scenario in enumerate(scenarios):
        positive = scenario.endswith("positive")
        rows.append({"id": str(index), "label": int(positive), "grade": float(positive),
                     "scenario": scenario, "ranking_group": "g", "neural": .8,
                     "requirement": .8 if positive else .1, "rule": 1.0 if positive else 0.0,
                     "constraint": 1.0 if positive else 0.0, "contradicted": 0,
                     "hard_constraint": scenario == "seniority_gap_negative"})
    return rows


def test_seniority_metric_and_output_schema_are_mandatory():
    calibration = {"component_weights": {"global": 0.0, "requirement": .6, "rule": .4, "constraint": 0.0},
                   "hybrid_threshold": .42, "contradiction_cap": .49, "hard_constraint_cap": .35}
    output = evaluate(_complete_rows(), calibration)
    validate_output_schema(output)
    assert output["seniority_gap"] == {"cases": 1, "accuracy": 1.0, "fp": 0, "fn": 0}


def test_missing_predefined_seniority_slice_fails_before_candidate_proposal():
    calibration = {"component_weights": {"global": 0.0, "requirement": .6, "rule": .4, "constraint": 0.0},
                   "hybrid_threshold": .42, "hard_constraint_cap": .35}
    rows = [row for row in _complete_rows() if row["scenario"] != "seniority_gap_negative"]
    with pytest.raises(ValueError, match="missing_required_scenarios"):
        evaluate(rows, calibration)


def test_schema_validator_rejects_missing_ranking_metric():
    calibration = {"component_weights": {"global": 0.0, "requirement": .6, "rule": .4, "constraint": 0.0},
                   "hybrid_threshold": .42, "hard_constraint_cap": .35}
    output = evaluate(_complete_rows(), calibration)
    output["ranking"]["ndcg"] = None
    with pytest.raises(ValueError, match="Mandatory development metric"):
        validate_output_schema(output)
