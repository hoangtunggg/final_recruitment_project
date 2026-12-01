import json
from pathlib import Path

import numpy as np
import pytest

from e5_model import EMBEDDING_DIMENSIONS, normalize_text


def test_unicode_normalization_preserves_vietnamese_and_symbols():
    assert normalize_text("Vie\u0323̂t Nam  C++\r\n.NET") == "Việt Nam C++\n.NET"


def test_e5_contract_is_384_dimensions():
    assert EMBEDDING_DIMENSIONS == 384


def test_locked_v4_requires_explicit_flag():
    source = Path(__file__).with_name("e5_evaluate.py").read_text()
    assert "--allow-locked-v4" in source
    assert "Refusing locked-v4" in source


def test_non_destructive_pgvector_migration():
    migration = (Path(__file__).parents[1] / "microservices/matching-service/migrations/002_e5_vectors.sql").read_text()
    assert "vector(384)" in migration
    assert "CREATE TABLE IF NOT EXISTS e5_embeddings" in migration
    assert "DROP TABLE" not in migration.upper()
    assert "DELETE FROM" not in migration.upper()
