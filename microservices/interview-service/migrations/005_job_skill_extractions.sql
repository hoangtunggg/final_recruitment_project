-- CV Studio phase 08: the structured JD of each job, extracted at most once per (content_hash, extractor_version).
-- No JD text is stored: only the SHA-256 of the selected job fields and ai-service's structured result (jd_structured).
CREATE TABLE IF NOT EXISTS job_skill_extractions (
  job_id uuid PRIMARY KEY,
  content_hash char(64) NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  extractor_version varchar(128),                 -- version of `result` (ready); 006: a failed row keeps the one it failed under
  source_updated_at timestamptz,                  -- newest job updatedAt seen (event or live fetch)
  status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
  result jsonb,                                   -- canonical jd_structured (jd-hash.js), only when ready
  error_code varchar(64),                         -- only when failed
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),   -- AI calls for the current content_hash
  lease_token uuid,                               -- holder of the lease (worker or request)
  lease_until timestamptz,                        -- lease expiry; with lease_token NULL = retry not before (backoff)
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'ready') = (result IS NOT NULL)),
  CHECK ((status = 'ready') = (extractor_version IS NOT NULL)),
  CHECK ((status = 'failed') = (error_code IS NOT NULL)),
  CHECK (lease_token IS NULL OR lease_until IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_job_skill_extractions_due
  ON job_skill_extractions (source_updated_at DESC NULLS LAST) WHERE status = 'pending';

-- Global daily cap of worker AI calls (all replicas) and the lease-reclaim indicator (possible double charge).
CREATE TABLE IF NOT EXISTS job_skill_worker_days (
  day date PRIMARY KEY,
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
  reclaims integer NOT NULL DEFAULT 0 CHECK (reclaims >= 0)
);

-- Event de-duplication for the service's single consumer (shared createEventConsumer).
CREATE TABLE IF NOT EXISTS processed_events (
  event_id uuid PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
