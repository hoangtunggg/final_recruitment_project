CREATE TABLE saved_items (
 user_id uuid PRIMARY KEY,
 jobs jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(jobs)='array'),
 companies jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(companies)='array'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
