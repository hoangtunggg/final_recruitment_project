-- Versioned requirement/evidence vectors; keeps document vectors and BiGRU rows untouched.
CREATE TABLE IF NOT EXISTS e5_embedding_parts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 entity_type varchar(16) NOT NULL CHECK(entity_type IN ('resume','job')),
 entity_id uuid NOT NULL,
 owner_user_id uuid,
 part_type varchar(16) NOT NULL CHECK(part_type IN ('requirement','evidence')),
 embedding_role varchar(16) NOT NULL CHECK(embedding_role IN ('query','passage')),
 ordinal integer NOT NULL CHECK(ordinal >= 0),
 model_version_id uuid NOT NULL REFERENCES model_versions(id),
 document_hash char(64) NOT NULL,
 content_hash char(64) NOT NULL,
 embedding vector(384) NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}',
 embedded_at timestamptz NOT NULL DEFAULT now(),
 invalidated_at timestamptz,
 UNIQUE(entity_type,entity_id,part_type,embedding_role,ordinal,model_version_id,document_hash)
);
CREATE INDEX IF NOT EXISTS idx_e5_embedding_parts_entity
 ON e5_embedding_parts(entity_type,entity_id,part_type,model_version_id)
 WHERE invalidated_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_e5_embedding_parts_hash
 ON e5_embedding_parts(content_hash,embedding_role,model_version_id)
 WHERE invalidated_at IS NULL;
