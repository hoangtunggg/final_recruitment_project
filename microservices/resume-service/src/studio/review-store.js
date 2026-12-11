// Cached CV reviews, written only by interview-service through the internal route.
const { withTransaction } = require("@jobportal/service-kit");
const { fail } = require("./api-error");
const { requireConsent } = require("./consent-store");

const KEY_COLUMNS = "document_id, document_revision, scope_key, jd_hash, review_version, ui_language";

async function saveReview(pool, review) {
  return withTransaction(pool, async (client) => {
    await requireConsent(client, review.user_id);
    const doc = await client.query("SELECT revision FROM resume_documents WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR SHARE", [review.document_id, review.user_id]);
    if (!doc.rowCount) fail(404, "document_not_found", "Document not found");
    if (doc.rows[0].revision !== review.document_revision) {
      fail(409, "document_revision_conflict", "Document was changed", { current_revision: doc.rows[0].revision });
    }
    // Only a non-degraded review may replace a degraded one for the same key; never the reverse.
    const upsert = await client.query(
      `INSERT INTO resume_document_reviews (document_id, document_revision, scope_key, jd_hash, job_id, review_version, ui_language, degraded, result)
       VALUES ($1, $2, $9, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (${KEY_COLUMNS}) DO UPDATE SET degraded = false, result = EXCLUDED.result, job_id = EXCLUDED.job_id, created_at = now()
       WHERE resume_document_reviews.degraded AND NOT EXCLUDED.degraded
       RETURNING id`,
      [review.document_id, review.document_revision, review.jd_hash, review.job_id, review.review_version, review.ui_language, review.degraded, JSON.stringify(review.result), review.scope_key ?? "resume"],
    );
    if (upsert.rows[0]) return { review_id: upsert.rows[0].id, replaced: true };
    // Nothing was written: hand back the row that was kept, so the caller shows that one under its id.
    const existing = await client.query(
      `SELECT id, degraded, result FROM resume_document_reviews WHERE (${KEY_COLUMNS}) = ($1, $2, $6, $3, $4, $5)`,
      [review.document_id, review.document_revision, review.jd_hash, review.review_version, review.ui_language, review.scope_key ?? "resume"],
    );
    const kept = existing.rows[0];
    return { review_id: kept.id, replaced: false, degraded: kept.degraded, result: kept.result };
  });
}

// Exact cache-key lookup. Reading needs no consent: no AI call is involved.
async function findReviewByKey(pool, key) {
  const { rows } = await pool.query(
    `SELECT r.id AS review_id, r.document_revision, r.degraded, r.result
       FROM resume_document_reviews r JOIN resume_documents d ON d.id = r.document_id
      WHERE d.id = $1 AND d.user_id = $2 AND d.deleted_at IS NULL
        AND r.document_revision = $3 AND r.jd_hash = $4 AND r.review_version = $5 AND r.ui_language = $6 AND r.scope_key = $7`,
    [key.document_id, key.user_id, key.document_revision, key.jd_hash, key.review_version, key.ui_language, key.scope_key ?? "resume"],
  );
  return rows[0] || null;
}

// Public latest: whole CV by default; a section/item scope only when asked for explicitly.
async function latestReview(pool, { userId, documentId, jdHash, uiLanguage, scopeKey = "resume" }) {
  const doc = await pool.query("SELECT revision FROM resume_documents WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL", [documentId, userId]);
  if (!doc.rowCount) return { documentFound: false };
  const { rows } = await pool.query(
    `SELECT id, document_revision, jd_hash, review_version, ui_language, degraded, result, created_at
       FROM resume_document_reviews WHERE document_id = $1 AND jd_hash = $2 AND ($3::text IS NULL OR ui_language = $3) AND scope_key = $4
      ORDER BY document_revision DESC, degraded ASC, created_at DESC LIMIT 1`,
    [documentId, jdHash, uiLanguage, scopeKey],
  );
  return { documentFound: true, review: rows[0] || null, currentRevision: doc.rows[0].revision };
}

// Internal latest review of a document for one JD: by job_id (any jd_hash of that job) or by exact jd_hash. Reading needs no
// consent (no AI call). Same order as the public route: newest revision, complete before degraded, newest first.
async function latestReviewForJd(pool, { userId, documentId, jdHash, jobId, uiLanguage }) {
  const doc = await pool.query("SELECT revision FROM resume_documents WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL", [documentId, userId]);
  if (!doc.rowCount) return { documentFound: false };
  const byJob = jobId !== null;
  const { rows } = await pool.query(
    `SELECT id, document_revision, jd_hash, job_id, review_version, ui_language, degraded, result, created_at
       FROM resume_document_reviews WHERE document_id = $1 AND ${byJob ? "job_id = $2" : "jd_hash = $2"} AND ($3::text IS NULL OR ui_language = $3) AND scope_key = 'resume'
      ORDER BY document_revision DESC, degraded ASC, created_at DESC LIMIT 1`,
    [documentId, byJob ? jobId : jdHash, uiLanguage],
  );
  return { documentFound: true, review: rows[0] || null, currentRevision: doc.rows[0].revision };
}

// Internal handoff lookup by review id: only the interview_handoff subtree of the result leaves this service. No consent
// needed (reading); interview-service checks the consents itself.
async function findHandoffReview(pool, { userId, reviewId }) {
  const { rows } = await pool.query(
    `SELECT r.id AS review_id, r.document_id, r.document_revision, d.revision AS current_revision, r.jd_hash, r.job_id,
            r.review_version, r.degraded, r.result -> 'interview_handoff' AS interview_handoff
       FROM resume_document_reviews r JOIN resume_documents d ON d.id = r.document_id
      WHERE r.id = $1 AND d.user_id = $2 AND d.deleted_at IS NULL AND r.scope_key = 'resume'`,
    [reviewId, userId],
  );
  return rows[0] || null;
}

module.exports = { findHandoffReview, saveReview, findReviewByKey, latestReview, latestReviewForJd };
