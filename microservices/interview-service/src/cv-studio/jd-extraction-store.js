// All SQL on interview_db.job_skill_extractions: the extraction state of each job (migration 005).
// Every write of a lease holder is `WHERE job_id AND lease_token AND content_hash`: a holder whose lease expired or whose
// job changed in the meantime can never overwrite the newer state. No JD text is stored, only hashes and the result.
const { withTransaction } = require("@jobportal/service-kit");

const RESET = `status = 'pending', result = NULL, extractor_version = NULL, catalog_version = NULL, error_code = NULL, attempts = 0, updated_at = now()`;
// A held lease is left alone (the holder's save then fails on the hash); a free one stops delaying the retry.
const KEEP_LEASE = `lease_until = CASE WHEN lease_token IS NULL THEN NULL ELSE lease_until END`;

async function getRow(db, jobId) {
  const { rows } = await db.query("SELECT * FROM job_skill_extractions WHERE job_id = $1", [jobId]);
  return rows[0] || null;
}

async function deleteRow(db, jobId) {
  const { rowCount } = await db.query("DELETE FROM job_skill_extractions WHERE job_id = $1", [jobId]);
  return rowCount > 0;
}

/** Applies one job.created / job.updated fact set (run inside the consumer's transaction). DB only, no AI. */
async function applyJobEvent(client, facts) {
  const { jobId, hash, updatedAt, version } = facts;
  const { rows } = await client.query(
    `SELECT content_hash, status, extractor_version, error_code, (source_updated_at > $2::timestamptz) AS newer
       FROM job_skill_extractions WHERE job_id = $1 FOR UPDATE`, [jobId, updatedAt]);
  const row = rows[0];
  if (!row && !facts.usable) return "skipped_unusable";
  if (row?.newer) return "ignored_older";
  if (!row) {
    const status = facts.lengthError ? "failed" : "pending";
    const { rowCount } = await client.query(
      `INSERT INTO job_skill_extractions (job_id, content_hash, source_updated_at, status, error_code)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (job_id) DO NOTHING`, [jobId, hash, updatedAt, status, facts.lengthError]);
    return rowCount ? (facts.lengthError ? "failed" : "inserted") : applyJobEvent(client, facts); // raced: now it exists
  }
  const changed = row.content_hash !== hash;
  // A new extractor version re-queues ready rows and rows that failed in the AI (not those that failed on the job's length).
  const redoable = row.status === "ready" || (row.status === "failed" && row.error_code === "extraction_failed");
  const staleVersion = redoable && version && row.extractor_version !== version;
  if (facts.lengthError) {
    await client.query(
      `UPDATE job_skill_extractions SET content_hash = $2, source_updated_at = GREATEST(source_updated_at, $3), status = 'failed',
         error_code = $4, result = NULL, extractor_version = NULL, catalog_version = NULL, attempts = 0, ${KEEP_LEASE}, updated_at = now() WHERE job_id = $1`,
      [jobId, hash, updatedAt, facts.lengthError]);
    return "failed";
  }
  if (changed || staleVersion) {
    await client.query(
      `UPDATE job_skill_extractions SET content_hash = $2, source_updated_at = GREATEST(source_updated_at, $3), ${RESET}, ${KEEP_LEASE}
        WHERE job_id = $1`, [jobId, hash, updatedAt]);
    return "repointed";
  }
  await client.query("UPDATE job_skill_extractions SET source_updated_at = GREATEST(source_updated_at, $2) WHERE job_id = $1", [jobId, updatedAt]);
  return "touched";
}

/** Worker: leases the next due pending row, newest job first; concurrent workers never get the same row. */
async function claimNext(db, { token, leaseSeconds = 60 }) {
  const { rows } = await db.query(
    `WITH next AS (
       SELECT job_id, lease_token IS NOT NULL AS reclaimed FROM job_skill_extractions
        WHERE status = 'pending' AND (lease_until IS NULL OR lease_until <= now())
        ORDER BY source_updated_at DESC NULLS LAST, job_id LIMIT 1
        FOR UPDATE SKIP LOCKED)
     UPDATE job_skill_extractions e SET lease_token = $1, lease_until = now() + make_interval(secs => $2), updated_at = now()
       FROM next WHERE e.job_id = next.job_id
     RETURNING e.job_id, e.content_hash, e.attempts, next.reclaimed`, [token, leaseSeconds]);
  const row = rows[0];
  return row ? { jobId: row.job_id, contentHash: row.content_hash, attempts: row.attempts, reclaimed: row.reclaimed } : null;
}

/** Request: serves a ready result for the live hash + version, or leases the row for this request's own extraction. */
function claimJob(db, { jobId, hash, version, updatedAt, token, leaseSeconds = 60 }) {
  return withTransaction(db, async (client) => {
    await client.query(
      "INSERT INTO job_skill_extractions (job_id, content_hash, source_updated_at) VALUES ($1, $2, $3) ON CONFLICT (job_id) DO NOTHING",
      [jobId, hash, updatedAt]);
    const { rows } = await client.query(
      `SELECT *, (lease_token IS NOT NULL AND lease_until > now()) AS leased, (source_updated_at > $2::timestamptz) AS newer
         FROM job_skill_extractions WHERE job_id = $1 FOR UPDATE SKIP LOCKED`, [jobId, updatedAt]);
    const row = rows[0];
    if (!row) return { state: "busy" };
    if (row.newer) return { state: "outdated" };
    if (row.status === "ready" && row.content_hash === hash && row.extractor_version === version) return { state: "ready", result: row.result };
    if (row.leased) return { state: "busy" };
    await client.query(
      `UPDATE job_skill_extractions SET content_hash = $2, source_updated_at = GREATEST(source_updated_at, $3), status = 'pending',
         result = NULL, extractor_version = NULL, catalog_version = NULL, error_code = NULL, attempts = CASE WHEN content_hash = $2 THEN attempts ELSE 0 END,
         lease_token = $4, lease_until = now() + make_interval(secs => $5), updated_at = now() WHERE job_id = $1`,
      [jobId, hash, updatedAt, token, leaseSeconds]);
    return { state: "claimed", reclaimed: row.lease_token !== null };
  });
}

/** Counts one AI call for the current hash; null when the lease is lost. */
async function recordAttempt(db, { jobId, token, hash }) {
  const { rows } = await db.query(
    `UPDATE job_skill_extractions SET attempts = attempts + 1, updated_at = now()
      WHERE job_id = $1 AND lease_token = $2 AND content_hash = $3 RETURNING attempts`, [jobId, token, hash]);
  return rows[0]?.attempts ?? null;
}

/** A request or worker call that never reached ai-service did no work: give the attempt back. */
async function undoAttempt(db, { jobId, token, hash }) {
  await db.query(
    `UPDATE job_skill_extractions SET attempts = GREATEST(attempts - 1, 0), updated_at = now()
      WHERE job_id = $1 AND lease_token = $2 AND content_hash = $3`, [jobId, token, hash]);
}

/** `catalogVersion`: the skill catalog version ai-service says it used (spec 021 US6), or null when it named none. */
async function saveReady(db, { jobId, token, hash, version, result, catalogVersion = null }) {
  const { rowCount } = await db.query(
    `UPDATE job_skill_extractions SET status = 'ready', result = $5, extractor_version = $4, catalog_version = $6, error_code = NULL,
       lease_token = NULL, lease_until = NULL, updated_at = now() WHERE job_id = $1 AND lease_token = $2 AND content_hash = $3`,
    [jobId, token, hash, version, JSON.stringify(result), catalogVersion]);
  return rowCount === 1;
}

/** Retry later with backoff 30 s * 4^(attempts-1), or failed for good after maxAttempts. */
async function afterFailure(db, { jobId, token, hash, maxAttempts = 3, code = "extraction_failed", version = null }) {
  const { rows } = await db.query(
    `UPDATE job_skill_extractions SET
       status = CASE WHEN attempts >= $4 THEN 'failed' ELSE 'pending' END,
       error_code = CASE WHEN attempts >= $4 THEN $5 ELSE NULL END,
       extractor_version = CASE WHEN attempts >= $4 THEN $6::text ELSE extractor_version END, -- the version it failed under
       lease_token = NULL,
       lease_until = CASE WHEN attempts >= $4 THEN NULL ELSE now() + make_interval(secs => 30 * power(4, GREATEST(attempts - 1, 0))) END,
       updated_at = now()
     WHERE job_id = $1 AND lease_token = $2 AND content_hash = $3 RETURNING status`, [jobId, token, hash, maxAttempts, code, version]);
  if (rows[0]) return rows[0].status;
  await release(db, { jobId, token });
  return "lost";
}

/** Clears the lease only (status untouched); retryInSeconds delays the next claim. */
async function release(db, { jobId, token, retryInSeconds = null }) {
  await db.query(
    `UPDATE job_skill_extractions SET lease_token = NULL, updated_at = now(),
       lease_until = CASE WHEN $3::float8 IS NULL THEN NULL ELSE now() + make_interval(secs => $3::float8) END
      WHERE job_id = $1 AND lease_token = $2`, [jobId, token, retryInSeconds]);
}

/** Worker: the live content hash differs from the claimed one: point the row at it without calling AI. */
async function repoint(db, { jobId, token, hash, updatedAt }) {
  const { rowCount } = await db.query(
    `UPDATE job_skill_extractions SET content_hash = $3, source_updated_at = GREATEST(source_updated_at, $4), ${RESET},
       lease_token = NULL, lease_until = NULL WHERE job_id = $1 AND lease_token = $2 AND content_hash <> $3`, [jobId, token, hash, updatedAt]);
  return rowCount === 1;
}

/** Worker: the live content (liveHash) is too long / too short. `hash` is the CLAIMED one: a row an event re-pointed since is left alone. */
async function markFailed(db, { jobId, token, hash, liveHash, code }) {
  const { rowCount } = await db.query(
    `UPDATE job_skill_extractions SET content_hash = $5, status = 'failed', error_code = $4, result = NULL, extractor_version = NULL, catalog_version = NULL,
       attempts = 0, lease_token = NULL, lease_until = NULL, updated_at = now() WHERE job_id = $1 AND lease_token = $2 AND content_hash = $3`,
    [jobId, token, hash, code, liveHash]);
  return rowCount === 1;
}

async function deleteLeased(db, { jobId, token, hash }) {
  const { rowCount } = await db.query("DELETE FROM job_skill_extractions WHERE job_id = $1 AND lease_token = $2 AND content_hash = $3", [jobId, token, hash]);
  return rowCount === 1;
}

module.exports = {
  getRow, deleteRow, applyJobEvent, claimNext, claimJob, recordAttempt, undoAttempt, saveReady, afterFailure, release, repoint, markFailed, deleteLeased,
};
