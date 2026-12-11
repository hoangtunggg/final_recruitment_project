-- CV Studio phase 09: interview handoff. A session is 'none' or 'focus' once checked (NULL = legacy / flag off / not checked yet).
ALTER TABLE interview_sessions
  ADD COLUMN IF NOT EXISTS session_kind varchar(8),
  ADD COLUMN IF NOT EXISTS handoff_review_id uuid,             -- the review asked for; cleared on revocation
  ADD COLUMN IF NOT EXISTS handoff_document_id uuid,           -- known after the review lookup; written by the lock (Q4)
  ADD COLUMN IF NOT EXISTS cv_studio_notice_version varchar(32),
  ADD COLUMN IF NOT EXISTS cv_studio_granted_at timestamptz,
  ADD COLUMN IF NOT EXISTS handoff_notice_version varchar(32),
  ADD COLUMN IF NOT EXISTS handoff_granted_at timestamptz,
  ADD COLUMN IF NOT EXISTS handoff_revoked_at timestamptz,     -- consent revoked after this session was bound to a review
  ADD COLUMN IF NOT EXISTS handoff_reconciled_at timestamptz,  -- last reconciliation pass
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz;            -- quota given back; the row is kept (kind stays locked)
ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_kind_check;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_kind_check CHECK (session_kind IS NULL OR session_kind IN ('none', 'focus'));
ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_none_has_no_ref;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_none_has_no_ref
  CHECK (session_kind IS DISTINCT FROM 'none' OR (handoff_review_id IS NULL AND handoff_document_id IS NULL));
ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_focus_is_complete;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_focus_is_complete
  CHECK (session_kind IS DISTINCT FROM 'focus' OR handoff_revoked_at IS NOT NULL OR (handoff_review_id IS NOT NULL AND handoff_document_id IS NOT NULL
         AND cv_studio_notice_version IS NOT NULL AND cv_studio_granted_at IS NOT NULL AND handoff_notice_version IS NOT NULL AND handoff_granted_at IS NOT NULL));
-- Only a session whose kind was locked (= ai-service may have been called) is kept as refunded; an unchecked one is deleted.
ALTER TABLE interview_sessions DROP CONSTRAINT IF EXISTS interview_sessions_refund_needs_kind;
ALTER TABLE interview_sessions ADD CONSTRAINT interview_sessions_refund_needs_kind CHECK (refunded_at IS NULL OR session_kind IS NOT NULL);
CREATE INDEX IF NOT EXISTS idx_interview_sessions_live_handoff ON interview_sessions (handoff_reconciled_at NULLS FIRST)
  WHERE handoff_review_id IS NOT NULL AND handoff_revoked_at IS NULL;
