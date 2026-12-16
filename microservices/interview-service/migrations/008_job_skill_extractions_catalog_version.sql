-- Spec 021 US6 (T041): the skill catalog version a ready JD result was extracted with (sha256 hex, the id of a skill_catalog_versions row in
-- user-service). NULL = not known: the row was extracted before this column existed, or ai-service named no version. Set together with the
-- result (saveReady) and cleared wherever the result is cleared, so it always describes the stored `result`. Nullable, rerunnable.
ALTER TABLE job_skill_extractions
  ADD COLUMN IF NOT EXISTS catalog_version varchar(64) CHECK (catalog_version ~ '^[0-9a-f]{64}$');
