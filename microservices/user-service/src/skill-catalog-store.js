// SQL of the skill catalog versions (spec 021 US6, migration 003). Every write runs in ONE transaction under a transaction-level advisory
// lock, so two admins (or an admin and the seed script) never interleave; publishing also moves the setting `skills.catalog_version`
// (and leaves its history row) in the same transaction. Only the `draft` row is ever updated in place: a published or retired row keeps
// its content for good, which is what lets the other services cache a version by its id forever.
const crypto = require("node:crypto");
const { withTransaction } = require("@jobportal/service-kit");
const { setValue } = require("./runtime-settings-store");
const { canonicalize, catalogId, problem } = require("./skill-catalog-content");

const POINTER_KEY = "skills.catalog_version"; // id of the published version; written only here
const SYSTEM_USER = "00000000-0000-0000-0000-000000000000"; // history needs a user: the seed script is "nobody"
const LOCK = "SELECT pg_advisory_xact_lock(hashtext('skill_catalog.versions'))";
const COLUMNS = "id, status, content, based_on, created_by, created_at, published_by, published_at";
const META = "id, status, based_on, created_by, created_at, published_by, published_at, jsonb_array_length(content->'skills') AS skill_count";

// Thrown inside a transaction (so it rolls back) and turned into the HTTP answer by the route.
class CatalogError extends Error {
  constructor(detail) { super(detail.code); this.problem = detail; }
}

/** Published and draft rows (with content) and the list of every version (without content), newest first. */
async function getOverview(db) {
  const [live, versions] = await Promise.all([
    db.query(`SELECT ${COLUMNS} FROM skill_catalog_versions WHERE status IN ('draft', 'published')`),
    db.query(`SELECT ${META} FROM skill_catalog_versions ORDER BY COALESCE(published_at, created_at) DESC, id LIMIT 100`),
  ]);
  return { published: live.rows.find((row) => row.status === "published") ?? null, draft: live.rows.find((row) => row.status === "draft") ?? null, versions: versions.rows };
}

/** A published or retired version by id (a draft is never handed out: its content still changes). */
async function getVersion(db, id) {
  const { rows } = await db.query("SELECT id, status, content FROM skill_catalog_versions WHERE id = $1 AND status <> 'draft'", [id]);
  return rows[0] ?? null;
}

const draftOf = async (client) => (await client.query(`SELECT ${COLUMNS} FROM skill_catalog_versions WHERE status = 'draft' FOR UPDATE`)).rows[0];

/** A copy of the published version, for the admin to edit. */
function createDraft(pool, { userId }) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    if (await draftOf(client)) throw new CatalogError(problem("draft_exists", 409));
    const published = (await client.query("SELECT id, content FROM skill_catalog_versions WHERE status = 'published'")).rows[0];
    if (!published) throw new CatalogError(problem("no_published_version", 409));
    const { rows } = await client.query(
      `INSERT INTO skill_catalog_versions (id, status, content, based_on, created_by) VALUES ($1, 'draft', $2::jsonb, $3, $4) RETURNING ${COLUMNS}`,
      [`draft-${crypto.randomUUID()}`, JSON.stringify(published.content), published.id, userId]);
    return rows[0];
  });
}

/** `apply(content)` -> { content } | { error } (skill-catalog-edit.js). An error rolls back and is thrown as CatalogError. */
function editDraft(pool, apply) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    const draft = await draftOf(client);
    if (!draft) throw new CatalogError(problem("no_draft", 409));
    const out = apply(draft.content);
    if (out.error) throw new CatalogError(out.error);
    return (await client.query(`UPDATE skill_catalog_versions SET content = $2::jsonb WHERE id = $1 RETURNING ${COLUMNS}`, [draft.id, JSON.stringify(out.content)])).rows[0];
  });
}

function discardDraft(pool) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    const draft = await draftOf(client);
    if (!draft) throw new CatalogError(problem("no_draft", 409));
    await client.query("DELETE FROM skill_catalog_versions WHERE id = $1", [draft.id]);
  });
}

/**
 * The draft becomes the published version: its id is the hash of its content, the old published one is retired, and
 * `skills.catalog_version` points at the new id. A draft with the same content as the live version is refused (no_changes). A draft equal to
 * an OLDER version (a change that was undone) makes that version live again instead of adding a duplicate row (the id is the primary key).
 */
function publishDraft(pool, { userId, requestId }) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    const draft = await draftOf(client);
    if (!draft) throw new CatalogError(problem("no_draft", 409));
    const id = catalogId(draft.content);
    // Compared by content, not by id: the id of v1 is the hash of the YAML file, the id of every later version hashes the canonical JSON.
    const live = (await client.query("SELECT content FROM skill_catalog_versions WHERE status = 'published'")).rows[0];
    if (live && catalogId(live.content) === id) throw new CatalogError(problem("no_changes", 409));
    const same = (await client.query("SELECT status FROM skill_catalog_versions WHERE id = $1", [id])).rows[0];
    await client.query("UPDATE skill_catalog_versions SET status = 'retired' WHERE status = 'published'"); // frees the single published slot
    if (same) {
      await client.query("DELETE FROM skill_catalog_versions WHERE id = $1", [draft.id]);
      await client.query("UPDATE skill_catalog_versions SET status = 'published', published_by = $2, published_at = now() WHERE id = $1", [id, userId]);
    } else {
      await client.query(
        "UPDATE skill_catalog_versions SET id = $2, status = 'published', content = $3::jsonb, published_by = $4, published_at = now() WHERE id = $1",
        [draft.id, id, JSON.stringify(canonicalize(draft.content)), userId]);
    }
    await setValue(client, { key: POINTER_KEY, value: id, userId, requestId });
    return { id, based_on: draft.based_on };
  });
}

/** First version (scripts/seed-skill-catalog-v1.js): published straight away under `id`. Skipped when a version is already published. */
function seedPublished(pool, { id, content, requestId }) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    const live = (await client.query("SELECT id FROM skill_catalog_versions WHERE status = 'published'")).rows[0];
    if (live) return { seeded: false, id: live.id };
    if ((await client.query("SELECT 1 FROM skill_catalog_versions WHERE id = $1", [id])).rowCount) return { seeded: false, id };
    await client.query("INSERT INTO skill_catalog_versions (id, status, content, published_at) VALUES ($1, 'published', $2::jsonb, now())", [id, JSON.stringify(content)]);
    await setValue(client, { key: POINTER_KEY, value: id, userId: SYSTEM_USER, requestId });
    return { seeded: true, id };
  });
}

module.exports = { getOverview, getVersion, createDraft, editDraft, discardDraft, publishDraft, seedPublished, CatalogError, POINTER_KEY };
