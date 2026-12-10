-- Daily budget of CV Studio AI attempts (parse, review, rewrite) per user; see src/cv-studio/usage-store.js.
CREATE TABLE IF NOT EXISTS cv_studio_usage (
  user_id uuid NOT NULL,
  day date NOT NULL,
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
  PRIMARY KEY (user_id, day)
);
