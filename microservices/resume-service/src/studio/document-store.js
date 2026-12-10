// CV Studio documents. Lock order everywhere: consent -> source CV -> document.
const { withTransaction } = require("@jobportal/service-kit");
const { fail } = require("./api-error");
const { requireConsent } = require("./consent-store");

const MAX_DOCUMENTS_PER_USER = 20;
const SUMMARY_COLUMNS = "id, title, source_resume_id, schema_version, revision, created_at, updated_at";
const FULL_COLUMNS = `${SUMMARY_COLUMNS}, content, extraction_info`;

async function createDocument(pool, userId, input) {
  return withTransaction(pool, async (client) => {
    await requireConsent(client, userId);
    if (input.source_resume_id) {
      // Locks the source CV so a concurrent DELETE /:id either finished first (we see it deleted) or deletes our document too.
      const own = await client.query("SELECT id FROM resumes WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE", [input.source_resume_id, userId]);
      if (!own.rowCount) fail(404, "resume_not_found", "Source resume not found");
    }
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 7))", [userId]);
    const { rows: [{ n }] } = await client.query("SELECT count(*)::int AS n FROM resume_documents WHERE user_id = $1 AND deleted_at IS NULL", [userId]);
    if (n >= MAX_DOCUMENTS_PER_USER) fail(409, "document_limit_reached", "You can keep at most 20 documents");
    const { rows } = await client.query(
      `INSERT INTO resume_documents (user_id, source_resume_id, title, schema_version, content, extraction_info)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb) RETURNING ${FULL_COLUMNS}`,
      [userId, input.source_resume_id, input.title, input.content.schema_version, JSON.stringify(input.content), JSON.stringify(input.extraction_info)],
    );
    return rows[0];
  });
}

async function updateDocument(pool, userId, id, input) {
  return withTransaction(pool, async (client) => {
    await requireConsent(client, userId);
    const { rows } = await client.query(
      `UPDATE resume_documents SET title = $4, content = $5::jsonb, revision = revision + 1, updated_at = now()
        WHERE id = $1 AND user_id = $2 AND revision = $3 AND deleted_at IS NULL RETURNING ${FULL_COLUMNS}`,
      [id, userId, input.revision, input.title, JSON.stringify(input.content)],
    );
    if (rows[0]) return rows[0];
    const current = await client.query("SELECT revision FROM resume_documents WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL", [id, userId]);
    if (!current.rowCount) fail(404, "document_not_found", "Document not found");
    return fail(409, "document_revision_conflict", "Document was changed elsewhere", { current_revision: current.rows[0].revision });
  });
}

async function listDocuments(pool, userId) {
  const { rows } = await pool.query(`SELECT ${SUMMARY_COLUMNS} FROM resume_documents WHERE user_id = $1 AND deleted_at IS NULL ORDER BY updated_at DESC`, [userId]);
  return rows;
}

async function getDocument(db, userId, id) {
  const { rows } = await db.query(`SELECT ${FULL_COLUMNS} FROM resume_documents WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`, [id, userId]);
  return rows[0] || null;
}

// The single deletion path (user delete, delete-all, source CV delete): drops content and title and the reviews,
// all inside the caller's transaction. Selects live documents by id and/or source CV; neither = all of the user's.
async function deleteDocuments(client, { userId, id = null, sourceResumeId = null }) {
  const { rows } = await client.query(
    `UPDATE resume_documents SET content = NULL, title = '', deleted_at = now(), updated_at = now()
      WHERE user_id = $1 AND deleted_at IS NULL AND ($2::uuid IS NULL OR id = $2) AND ($3::uuid IS NULL OR source_resume_id = $3)
      RETURNING id`,
    [userId, id, sourceResumeId],
  );
  const ids = rows.map((row) => row.id);
  if (ids.length) await client.query("DELETE FROM resume_document_reviews WHERE document_id = ANY($1::uuid[])", [ids]);
  return ids.length;
}

const deleteInTransaction = (pool, args) => withTransaction(pool, (client) => deleteDocuments(client, args));

module.exports = { MAX_DOCUMENTS_PER_USER, createDocument, updateDocument, listDocuments, getDocument, deleteDocuments, deleteInTransaction };
