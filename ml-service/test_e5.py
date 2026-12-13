import json
from pathlib import Path

import numpy as np
import pytest

from e5_model import EMBEDDING_DIMENSIONS, normalize_text
from e5_requirements import extract_atomic_requirements, extract_evidence_chunks, requirement_match
from e5_constraints import constraint_evidence, role_similarity, stated_years


def test_unicode_normalization_preserves_vietnamese_and_symbols():
    assert normalize_text("Vie\u0323̂t Nam  C++\r\n.NET") == "Việt Nam C++\n.NET"


def test_e5_contract_is_384_dimensions():
    assert EMBEDDING_DIMENSIONS == 384


def test_locked_v4_requires_explicit_flag():
    source = Path(__file__).with_name("e5_evaluate.py").read_text()
    assert "--allow-locked-v4" in source
    assert "Refusing locked-v4" in source
    assert 'r"locked[-_]v(\\d+)\\.jsonl"' in source


def test_non_destructive_pgvector_migration():
    migration = (Path(__file__).parents[1] / "microservices/matching-service/migrations/002_e5_vectors.sql").read_text()
    assert "vector(384)" in migration
    assert "CREATE TABLE IF NOT EXISTS e5_embeddings" in migration
    assert "DROP TABLE" not in migration.upper()
    assert "DELETE FROM" not in migration.upper()


def test_atomic_requirements_preserve_explicit_importance_and_constraints():
    jd = {"requirements": "Required: Python, AWS\nPreferred: Kubernetes\nAt least 3 years experience",
          "skills": "Python,AWS,Kubernetes", "experience": "Senior"}
    rows = extract_atomic_requirements(jd)
    by_text = {row["text"]: row for row in rows}
    assert by_text["Python"]["importance"] == "required"
    assert by_text["Kubernetes"]["importance"] == "preferred"
    assert any(row["kind"] == "experience" and "3 years" in row["text"] for row in rows)


def test_evidence_chunks_preserve_offsets_sections_and_hashes():
    cv = "Skills:\nPython and SQL\nProjects:\nBuilt a bilingual search service."
    chunks = extract_evidence_chunks(cv)
    assert [chunk.section for chunk in chunks] == ["skills", "projects"]
    assert all(cv[chunk.start:chunk.end] == chunk.text for chunk in chunks)
    assert all(len(chunk.content_hash) == 64 for chunk in chunks)


def test_requirement_retrieval_does_not_turn_similarity_into_satisfaction():
    class FakeEmbedder:
        def encode_texts(self, texts):
            vectors = []
            for text in texts:
                vectors.append([1.0, 0.0] if "Python" in text else [.9, .1])
            values = np.asarray(vectors, dtype=np.float32)
            return values / np.linalg.norm(values, axis=1, keepdims=True)
    result = requirement_match(FakeEmbedder(), "Skills:\nPython tutorials only", "Required: Python",
                               lambda cv, req: {"status": "partial", "evidence": cv})
    assert result["requirements"][0]["status"] == "partial"
    assert result["requirements"][0]["adjustedScore"] < result["requirements"][0]["semanticScore"]


def test_seniority_gap_is_mandatory_unmet_for_relevant_it_role():
    jd = "Backend Engineer\nSenior\nRequired: Python"
    cv = "Full Stack Engineer\nJunior\n0 years experience\nBuilt Python APIs."
    result = constraint_evidence(cv, jd)
    assert result["roleSimilarity"] >= .5
    assert result["mandatoryUnmet"] is True
    assert result["constraints"][0]["status"] == "contradicted"


def test_zero_years_for_explicit_junior_role_is_not_confirmed_failure():
    result = constraint_evidence("Data Analyst\nJunior\n0 years experience", "BI Analyst\nJunior\nRequired: SQL")
    assert result["mandatoryUnmet"] is False
    assert result["constraints"][0]["status"] == "partial"


def test_overqualified_non_it_candidate_is_not_penalized():
    jd = {"title": "Financial Analyst", "experience": "Mid", "requirements": "At least 3 years"}
    cv = "FP&A Analyst\nSenior\n6 years experience\nDelivered forecasts and variance analysis."
    result = constraint_evidence(cv, jd)
    assert result["mandatoryUnmet"] is False
    assert all(item["status"] == "matched" for item in result["constraints"])


def test_vietnamese_cross_language_role_and_relevant_experience():
    jd = {"title": "Kỹ sư phần mềm", "experience": "cao cấp", "requirements": "Ít nhất 5 năm"}
    cv = "Software Engineer\nSenior\n6 years experience\nĐã xây dựng và triển khai hệ thống thanh toán."
    result = constraint_evidence(cv, jd)
    assert result["roleSimilarity"] >= .5
    assert result["relevantYears"] == 6
    assert result["mandatoryUnmet"] is False


def test_missing_experience_stays_unverified():
    result = constraint_evidence("Data Analyst\nSkills: SQL", "BI Analyst\nSenior\nRequired: SQL")
    assert result["mandatoryUnmet"] is False
    assert result["constraints"][0]["status"] == "unverified"


def test_explicit_experience_limitation_is_a_hard_contradiction():
    cv = ("Backend Engineer\nJunior\n0 years experience\n"
          "Backend Engineer with 8 years of experience.\nEntry-level exposure only.")
    result = constraint_evidence(cv, "Backend Engineer\nSenior\nRequired: Python")
    assert result["explicitExperienceLimitation"] is True
    assert result["hardContradiction"] is True
    assert result["mandatoryUnmet"] is True
    assert result["constraints"][0]["status"] == "contradicted"


def test_runtime_applies_the_same_hard_constraint_cap_as_evaluator():
    server_source = Path(__file__).with_name("e5_server.py").read_text()
    evaluator_source = Path(__file__).with_name("e5_evaluate.py").read_text()
    expected = 'constraint_result["hardContradiction"] and "hard_constraint_cap" in CALIBRATION'
    assert expected in server_source
    assert 'constraints["hardContradiction"] and "hard_constraint_cap" in calibration' in evaluator_source


def test_overlapping_employment_periods_are_not_double_counted():
    assert stated_years("Role A 2019-2023\nRole B 2021-2025") == 6
