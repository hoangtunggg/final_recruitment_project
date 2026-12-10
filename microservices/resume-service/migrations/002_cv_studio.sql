-- CV Studio: per-purpose consent, editable Resume JSON documents, cached reviews, event dedup.
-- Additive only: the existing resumes table is not touched.
CREATE TABLE IF NOT EXISTS cv_studio_consents (
  user_id uuid NOT NULL,
  purpose varchar(32) NOT NULL CHECK (purpose IN ('cv_studio', 'interview_handoff')),
  notice_version varchar(32) NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, purpose, notice_version)
);

CREATE TABLE IF NOT EXISTS resume_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  source_resume_id uuid REFERENCES resumes(id),
  title varchar(200) NOT NULL,
  schema_version varchar(16) NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  content jsonb,
  extraction_info jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  -- A deleted document keeps no content and no title (the title may contain a name).
  CHECK ((deleted_at IS NULL AND content IS NOT NULL) OR (deleted_at IS NOT NULL AND content IS NULL AND title = ''))
);
CREATE INDEX IF NOT EXISTS idx_resume_documents_owner ON resume_documents (user_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_resume_documents_source ON resume_documents (source_resume_id) WHERE source_resume_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS resume_document_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES resume_documents(id) ON DELETE CASCADE,
  document_revision integer NOT NULL CHECK (document_revision >= 1),
  jd_hash varchar(64) NOT NULL DEFAULT '',
  job_id uuid,
  review_version varchar(128) NOT NULL,
  ui_language varchar(8) NOT NULL,
  degraded boolean NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, document_revision, jd_hash, review_version, ui_language)
);

CREATE TABLE IF NOT EXISTS processed_events (
  event_id uuid PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
