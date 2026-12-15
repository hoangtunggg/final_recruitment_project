-- Runtime settings (spec 021): a version per setting row (the admin screen sends the version it saw; a mismatch is a 409)
-- and an append-only history of every save / reset. Runtime keys are system_settings rows whose `category` has a dot
-- ("cv_studio.daily_limit"), value {"v": ...}; the six legacy tabs keep their dot-free categories and are not touched.
-- Idempotent (IF NOT EXISTS): rerunning is harmless.
ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS system_settings_history (
  id bigserial PRIMARY KEY,
  key varchar(128) NOT NULL,
  action varchar(16) NOT NULL CHECK (action IN ('set', 'reset')),
  old_value jsonb,                       -- NULL: the key had no row before
  new_value jsonb,                       -- NULL: reset
  changed_by uuid NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  request_id varchar(128)                -- groups the keys of one save
);
CREATE INDEX IF NOT EXISTS idx_system_settings_history_key_changed ON system_settings_history (key, changed_at DESC);
