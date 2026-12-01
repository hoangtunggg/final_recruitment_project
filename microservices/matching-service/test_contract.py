from pathlib import Path


def test_vector_dimension_contract():
    migration = (Path(__file__).parent / "migrations/002_e5_vectors.sql").read_text()
    assert "embedding vector(384) NOT NULL" in migration
