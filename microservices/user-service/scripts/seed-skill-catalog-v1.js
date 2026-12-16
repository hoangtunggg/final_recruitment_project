// Creates the first skill catalog version (spec 021 US6, T037): the dictionary ai-service has always used, now a published row.
//   node scripts/seed-skill-catalog-v1.js        (DATABASE_URL of user_db; run after migration 003; safe to run again)
//
// Source: data/skill_dictionary.v1.yaml, a copy of apps/data-pipeline/data/seeds/skill_dictionary.yaml of the AI repo (the same bytes as
// apps/ai-service/app/matching/skill_dictionary.yaml; line endings do not matter, the hash reads CRLF as LF). It is bundled rather than read
// from a path because this runs inside the user-service image, where the AI repo does not exist, and because a copy pinned to V1_ID can
// not drift unnoticed: the file must NOT be edited (not even a header comment: the id is the hash of its bytes).
//
// The id of v1 is the sha256 of that file, exactly what ai-service reports as `skill_dictionary_version()`, so "results with the v1
// snapshot equal results with the file" (SC-006) can be checked by comparing ids. Later versions have no YAML: their id hashes the
// canonical JSON of the content (skill-catalog-content.js).
// Terms are read as ai-service reads them (`str(...).strip()` on slug / name, `str(...)` on aliases): FAILSAFE_SCHEMA keeps every scalar
// a string, so `yes`, `no` or `1.5` as an alias stay text.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const yaml = require("js-yaml");
const { canonicalize, checkContent } = require("../src/skill-catalog-content");

const YAML_PATH = path.join(__dirname, "../data/skill_dictionary.v1.yaml");
const V1_ID = "77797357e6986a7b33771f72e2745d44c83eaea09736e5eaa05a570fd3d9f6ca";

const yamlVersion = (bytes) => crypto.createHash("sha256").update(Buffer.from(Buffer.from(bytes).toString("latin1").replaceAll("\r\n", "\n"), "latin1")).digest("hex"); // byte-safe CRLF -> LF

/** { id, content } of the dictionary in `bytes`. Throws when an entry breaks a catalog rule (a duplicate alias, a bad slug). */
function buildV1(bytes = fs.readFileSync(YAML_PATH)) {
  const entries = yaml.load(Buffer.from(bytes).toString("utf8"), { schema: yaml.FAILSAFE_SCHEMA });
  if (!Array.isArray(entries)) throw new Error("skill dictionary: a list of skills was expected");
  const skills = entries.map((entry) => ({
    slug: String(entry.slug).trim(), name: String(entry.name).trim(), aliases: (entry.aliases || []).map(String), group: entry.group, active: true,
  }));
  const broken = checkContent({ skills });
  if (broken) throw new Error(`skill dictionary breaks a catalog rule: ${JSON.stringify(broken)}`);
  return { id: yamlVersion(bytes), content: canonicalize({ skills }) };
}

async function main() {
  const { createPool } = require("@jobportal/service-kit");
  const { seedPublished } = require("../src/skill-catalog-store");
  const { id, content } = buildV1();
  if (id !== V1_ID) throw new Error(`data/skill_dictionary.v1.yaml changed (sha256 ${id}); v1 is pinned to ${V1_ID}`);
  const pool = createPool("seed-skill-catalog");
  try {
    const out = await seedPublished(pool, { id, content, requestId: "seed-skill-catalog-v1" });
    console.log(out.seeded ? `skill catalog v1 published: ${id} (${content.skills.length} skills)` : `skill catalog already has a published version (${out.id}); nothing to do`);
  } finally { await pool.end(); }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exit(1); });

module.exports = { buildV1, yamlVersion, V1_ID };
