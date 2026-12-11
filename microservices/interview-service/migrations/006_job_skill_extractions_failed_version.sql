-- CV Studio phase 08 review: a failed row also keeps the extractor version it failed under, so that a new version re-queues it.
-- `ready` still needs a version (and a result); the other states may carry one. Rerunnable.
-- The strict check of 005 is unnamed (Postgres chose the name), so it is found by what it constrains: every CHECK of the
-- table that mentions extractor_version, except the one this migration creates.
DO $$
DECLARE old_check record;
BEGIN
  FOR old_check IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'job_skill_extractions'::regclass AND contype = 'c'
       AND conname <> 'job_skill_extractions_ready_has_version'
       AND pg_get_constraintdef(oid) LIKE '%extractor_version%'
  LOOP
    EXECUTE format('ALTER TABLE job_skill_extractions DROP CONSTRAINT %I', old_check.conname);
  END LOOP;
END $$;
ALTER TABLE job_skill_extractions DROP CONSTRAINT IF EXISTS job_skill_extractions_ready_has_version;
ALTER TABLE job_skill_extractions
  ADD CONSTRAINT job_skill_extractions_ready_has_version CHECK (status <> 'ready' OR extractor_version IS NOT NULL);
