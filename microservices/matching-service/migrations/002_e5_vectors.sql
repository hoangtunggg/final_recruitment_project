-- Non-destructive E5 sidecar storage. Existing BiGRU vector(128) rows remain intact.
ALTER TABLE model_versions DROP CONSTRAINT IF EXISTS model_versions_architecture_check;
ALTER TABLE model_versions DROP CONSTRAINT IF EXISTS model_versions_vector_dimensions_check;
ALTER TABLE model_versions ADD CONSTRAINT model_versions_architecture_check
  CHECK (architecture IN ('siamese_bigru_attention', 'multilingual_e5_small'));
ALTER TABLE model_versions ADD CONSTRAINT model_versions_vector_dimensions_check
  CHECK ((architecture = 'siamese_bigru_attention' AND vector_dimensions = 128)
      OR (architecture = 'multilingual_e5_small' AND vector_dimensions = 384));

CREATE TABLE IF NOT EXISTS e5_embeddings(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 entity_type varchar(16) NOT NULL CHECK(entity_type IN ('resume','job')),
 entity_id uuid NOT NULL,
 owner_user_id uuid,
 model_version_id uuid NOT NULL REFERENCES model_versions(id),
 content_hash char(64) NOT NULL,
 embedding vector(384) NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}',
 embedded_at timestamptz NOT NULL DEFAULT now(),
 invalidated_at timestamptz,
 UNIQUE(entity_type,entity_id,model_version_id,content_hash)
);
CREATE INDEX IF NOT EXISTS idx_e5_embeddings_entity
 ON e5_embeddings(entity_type,entity_id,model_version_id) WHERE invalidated_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_e5_embeddings_metadata ON e5_embeddings USING gin(metadata);
-- Exact cosine search remains intentional; corpus benchmarks do not yet justify HNSW.
