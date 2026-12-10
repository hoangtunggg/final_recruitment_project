-- CV Studio phase 08 review: a failed row also keeps the extractor version it failed under, so that a new version re-queues it.
-- `ready` still needs a version (and a result); the other states may carry one. Rerunnable.
ALTER TABLE job_skill_extractions DROP CONSTRAINT IF EXISTS job_skill_extractions_check1;
ALTER TABLE job_skill_extractions DROP CONSTRAINT IF EXISTS job_skill_extractions_ready_has_version;
ALTER TABLE job_skill_extractions
  ADD CONSTRAINT job_skill_extractions_ready_has_version CHECK (status <> 'ready' OR extractor_version IS NOT NULL);
