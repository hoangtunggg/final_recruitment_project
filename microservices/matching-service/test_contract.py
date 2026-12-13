from pathlib import Path


def test_vector_dimension_contract():
    migration = (Path(__file__).parent / "migrations/002_e5_vectors.sql").read_text()
    assert "embedding vector(384) NOT NULL" in migration


def test_requirement_evidence_vectors_are_version_and_role_isolated():
    migration = (Path(__file__).parent / "migrations/003_e5_embedding_parts.sql").read_text()
    assert "e5_embedding_parts" in migration
    assert "embedding_role" in migration
    assert "model_version_id" in migration
    assert "document_hash" in migration
    assert "embedding vector(384) NOT NULL" in migration
    assert "DROP TABLE" not in migration.upper()


def test_deletion_events_invalidate_document_and_part_embeddings():
    source = (Path(__file__).parent / "app.py").read_text()
    assert "UPDATE e5_embeddings SET invalidated_at=now()" in source
    assert "UPDATE e5_embedding_parts SET invalidated_at=now()" in source


def test_scoring_and_calibration_changes_isolate_cached_results():
    source = (Path(__file__).parent / "app.py").read_text()
    assert "matcher.SCORING_VERSION" in source
    assert "calibration_fingerprint()" in source
    assert '"calibration_sha256":calibration_fingerprint()' in source
