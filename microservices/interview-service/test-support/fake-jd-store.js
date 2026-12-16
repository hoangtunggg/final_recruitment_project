// In-memory twin of src/cv-studio/jd-extraction-store.js (request-path subset) for route tests without a database.
// Every method is synchronous inside, so each is atomic like the SQL version.
// What a jsonb column does to an object: JSON round trip with keys by length, then bytes (Postgres order), at every level.
const bytes = (a, b) => (a.length - b.length) || (a < b ? -1 : a > b ? 1 : 0);
function jsonb(value) {
  if (Array.isArray(value)) return value.map(jsonb);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort(bytes).map((key) => [key, jsonb(value[key])]));
}
const roundTrip = (value) => (value === undefined || value === null ? null : jsonb(JSON.parse(JSON.stringify(value))));

function fakeJdStore() {
  const rows = new Map();
  const store = { rows };
  const held = (row) => row.lease_token !== null && row.lease_until > Date.now();
  const mine = (row, jobId, token, hash) => row && row.lease_token === token && (hash === undefined || row.content_hash === hash) && jobId === row.job_id;

  store.getRow = async (_db, jobId) => rows.get(jobId) || null;
  store.seed = (jobId, over = {}) => rows.set(jobId, {
    job_id: jobId, content_hash: "0".repeat(64), extractor_version: null, catalog_version: null, source_updated_at: null, status: "pending",
    error_code: null, attempts: 0, lease_token: null, lease_until: null, ...over, result: roundTrip(over.result), // stored like jsonb
  }).get(jobId);
  store.claimJob = async (_db, { jobId, hash, version, updatedAt, token, leaseSeconds = 60 }) => {
    const row = rows.get(jobId) || store.seed(jobId, { content_hash: hash, source_updated_at: updatedAt });
    if (row.source_updated_at && updatedAt && row.source_updated_at > updatedAt) return { state: "outdated" };
    if (row.status === "ready" && row.content_hash === hash && row.extractor_version === version) return { state: "ready", result: row.result };
    if (held(row)) return { state: "busy" };
    const reclaimed = row.lease_token !== null;
    Object.assign(row, {
      attempts: row.content_hash === hash ? row.attempts : 0, content_hash: hash, status: "pending", result: null, extractor_version: null, catalog_version: null,
      error_code: null, lease_token: token, lease_until: Date.now() + leaseSeconds * 1000,
    });
    return { state: "claimed", reclaimed };
  };
  store.recordAttempt = async (_db, { jobId, token, hash }) => {
    const row = rows.get(jobId);
    if (!mine(row, jobId, token, hash)) return null;
    row.attempts += 1;
    return row.attempts;
  };
  store.undoAttempt = async (_db, { jobId, token, hash }) => {
    const row = rows.get(jobId);
    if (mine(row, jobId, token, hash)) row.attempts = Math.max(row.attempts - 1, 0);
  };
  store.saveReady = async (_db, { jobId, token, hash, version, result, catalogVersion = null }) => {
    const row = rows.get(jobId);
    if (!mine(row, jobId, token, hash)) return false;
    Object.assign(row, { status: "ready", result: roundTrip(result), extractor_version: version, catalog_version: catalogVersion, lease_token: null, lease_until: null });
    return true;
  };
  store.afterFailure = async (_db, { jobId, token, hash, maxAttempts = 3, code = "extraction_failed" }) => {
    const row = rows.get(jobId);
    if (!mine(row, jobId, token, hash)) { await store.release(_db, { jobId, token }); return "lost"; }
    const failed = row.attempts >= maxAttempts;
    Object.assign(row, { status: failed ? "failed" : "pending", error_code: failed ? code : null, lease_token: null, lease_until: null });
    return row.status;
  };
  store.release = async (_db, { jobId, token }) => {
    const row = rows.get(jobId);
    if (row && row.lease_token === token) Object.assign(row, { lease_token: null, lease_until: null });
  };
  return store;
}

module.exports = { fakeJdStore };
