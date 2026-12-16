-- Versioned skill catalog (spec 021 US6, data-model.md "skill_catalog_versions"). One row per version:
--   draft      the one working copy an admin edits; id is a throwaway "draft-<uuid>"
--   published  the version services use (its id is also saved in the runtime setting `skills.catalog_version`)
--   retired    a version that was published once; kept as it was (immutable) because old results point at its id
-- A published / retired id is the sha256 of the catalog content (v1: sha256 of skill_dictionary.yaml, see scripts/seed-skill-catalog-v1.js),
-- so a hex id can never look like a draft id. At most ONE draft and ONE published row exist at any time: the partial unique indexes
-- below enforce it even if two admins publish at the same moment. Idempotent (IF NOT EXISTS): rerunning is harmless.
CREATE TABLE IF NOT EXISTS skill_catalog_versions (
  id varchar(64) PRIMARY KEY,
  status varchar(16) NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
  content jsonb NOT NULL,                    -- { skills: [{ slug, name, aliases[], group, active, merged_into? }] }
  based_on varchar(64),                      -- the published version a draft was copied from (kept on the version it became)
  created_by uuid,                           -- NULL: created by the seed script
  created_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid,
  published_at timestamptz,
  CHECK ((status = 'draft') = (id LIKE 'draft-%')),
  CHECK ((status = 'draft') = (published_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_skill_catalog_one_draft ON skill_catalog_versions (status) WHERE status = 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS ux_skill_catalog_one_published ON skill_catalog_versions (status) WHERE status = 'published';
