-- Interview history: finished interviews keep the AI report and the candidate's own answers so they can be
-- opened later (GET /api/interviews/history). Sessions without a report are listed as "not finished".
ALTER TABLE interview_sessions
  ADD COLUMN report jsonb,
  ADD COLUMN duration_s integer,
  ADD COLUMN end_reason varchar(64),
  ADD COLUMN job_title varchar(200);

CREATE TABLE interview_answers (
  session_id varchar(128) NOT NULL REFERENCES interview_sessions(session_id) ON DELETE CASCADE,
  turn_number integer NOT NULL,
  question text,
  answer text NOT NULL,
  answer_source varchar(16),
  turn_score numeric(4,2),
  PRIMARY KEY (session_id, turn_number)
);
