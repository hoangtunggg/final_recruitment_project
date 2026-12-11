-- Manual rollback of 003 (never run by the migration runner or the test kit: sub-folder).
-- Run BEFORE reverting resume-service code below 003:  psql -v ON_ERROR_STOP=1 -f 003_resume_review_scope.down.sql
-- The scope_key column and both CHECKs are kept: old code writes the default 'resume', which satisfies them.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE resume_document_reviews IN ACCESS EXCLUSIVE MODE;   -- first: a section row committed during the script must not survive the DELETE
DELETE FROM resume_document_reviews WHERE scope_key <> 'resume';   -- section rows would collide on the old key
ALTER TABLE resume_document_reviews DROP CONSTRAINT IF EXISTS resume_document_reviews_cache_key;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'resume_document_reviews'::regclass
                  AND conname = 'resume_document_reviews_document_id_document_revision_jd_ha_key') THEN
    ALTER TABLE resume_document_reviews ADD CONSTRAINT resume_document_reviews_document_id_document_revision_jd_ha_key
      UNIQUE (document_id, document_revision, jd_hash, review_version, ui_language);
  END IF;
  -- Roll-forward must re-apply 003, else new code meets the old key.
  IF to_regclass('schema_migrations') IS NOT NULL THEN DELETE FROM schema_migrations WHERE version = '003_resume_review_scope.sql'; END IF;
END $$;
COMMIT;
