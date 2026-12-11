-- CV Studio phase 13: reviews are cached per scope ("resume" | "section:<s>" | "item:<s>:<id>"). Existing rows are whole-CV reviews.
-- Re-runnable; the migration runner owns the transaction (no BEGIN/COMMIT here).
SET LOCAL lock_timeout = '5s';   -- fail fast instead of queueing an ACCESS EXCLUSIVE lock behind a long transaction
ALTER TABLE resume_document_reviews ADD COLUMN IF NOT EXISTS scope_key varchar(96) NOT NULL DEFAULT 'resume';   -- PG 11+: no rewrite

-- Duplicates on the NEW key abort the whole file (nothing changes). Impossible while the old key exists: guards hand-edited databases.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM resume_document_reviews GROUP BY document_id, document_revision, scope_key, jd_hash, review_version, ui_language HAVING count(*) > 1)
  THEN RAISE EXCEPTION 'resume_document_reviews: duplicate cache keys, 003 not applied'; END IF;
END $$;

-- The old key, found by its columns (its generated name is never assumed).
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT con.conname FROM pg_constraint con
            WHERE con.conrelid = 'resume_document_reviews'::regclass AND con.contype = 'u'
              AND (SELECT array_agg(a.attname::text COLLATE "C" ORDER BY a.attname::text COLLATE "C") FROM pg_attribute a
                    WHERE a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey))
                  = ARRAY['document_id', 'document_revision', 'jd_hash', 'review_version', 'ui_language']
  LOOP EXECUTE format('ALTER TABLE resume_document_reviews DROP CONSTRAINT %I', c.conname); END LOOP;
END $$;

ALTER TABLE resume_document_reviews DROP CONSTRAINT IF EXISTS resume_document_reviews_cache_key;
ALTER TABLE resume_document_reviews ADD CONSTRAINT resume_document_reviews_cache_key
  UNIQUE (document_id, document_revision, scope_key, jd_hash, review_version, ui_language);
ALTER TABLE resume_document_reviews DROP CONSTRAINT IF EXISTS resume_document_reviews_scope_key_format;
ALTER TABLE resume_document_reviews ADD CONSTRAINT resume_document_reviews_scope_key_format
  CHECK (scope_key ~ '^(resume|section:[a-z_]{1,32}|item:[a-z_]{1,32}:[a-z0-9][a-z0-9_-]{0,63})$');
ALTER TABLE resume_document_reviews DROP CONSTRAINT IF EXISTS resume_document_reviews_section_has_no_jd;
ALTER TABLE resume_document_reviews ADD CONSTRAINT resume_document_reviews_section_has_no_jd
  CHECK (scope_key = 'resume' OR (jd_hash = '' AND job_id IS NULL));   -- JD paths can never meet a section row
