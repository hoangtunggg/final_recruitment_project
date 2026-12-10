// SQL test environment for the handoff race / reconciler tests (needs TEST_DATABASE_URL): the REAL stores on an own schema, helpers to
// latch a request, to deliver the revocation event like the consumer does, and to seed live sessions. Fake data only.
const crypto = require("node:crypto");
const { createTestSchema } = require("./pg-schema");
const handoffStore = require("../src/cv-studio/handoff-store");
const { handoffEventHandlers } = require("../src/cv-studio/handoff-events");

const USER = "11111111-1111-4111-8111-111111111111";
const DOC = "22222222-2222-4222-8222-222222222222";
const CONSENTS = {
  cv_studio: { granted: true, notice_version: "v1", granted_at: "2026-12-01T10:00:00.123Z" },
  interview_handoff: { granted: true, notice_version: "h1", granted_at: "2026-12-01T10:05:00.456Z" },
};

const createSchema = () => createTestSchema(process.env.TEST_DATABASE_URL, { once: ["001_interviews.sql", "003_interview_history.sql"], files: ["007_interview_handoff.sql"] });

// A request that stops at `hold()` until `release()`; `arrived` resolves when it got there.
function latch() {
  let release; let reached;
  const wait = new Promise((resolve) => { release = resolve; });
  const arrived = new Promise((resolve) => { reached = resolve; });
  return { hold: async () => { reached(); await wait; }, arrived, release };
}

// cv_studio.consent_revoked delivered like the consumer does: inside a transaction, with the database clock as revokedAt.
async function deliverRevoked(pool, { userId = USER, purposes = ["interview_handoff"] } = {}) {
  const handler = handoffEventHandlers({ logger: { warn() {}, error() {} } })["cv_studio.consent_revoked"];
  const revokedAt = (await pool.query("SELECT now() AS t")).rows[0].t.toISOString();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await handler(client, { source: "resume-service", payload: { userId, purposes, revokedAt } });
    await client.query("COMMIT");
  } finally { client.release(); }
}

// A live session as the start flow leaves it: bound to a review; `focus` also locked; `minutes` old.
async function seed(pool, { reviewId = crypto.randomUUID(), focus = true, minutes = 10, userId = USER, sessionId = `seed-${crypto.randomUUID()}` } = {}) {
  // Inserted directly: the daily quota of claimSession would stop a test that needs many live sessions.
  await pool.query("INSERT INTO interview_sessions(session_id,user_id,track,handoff_review_id) VALUES($1,$2,'backend',$3)", [sessionId, userId, reviewId]);
  if (focus) await handoffStore.lockKind(pool, { sessionId, userId, kind: "focus", reviewId, documentId: DOC, consents: CONSENTS });
  await pool.query("UPDATE interview_sessions SET started_at = now() - ($2 || ' minutes')::interval WHERE session_id=$1", [sessionId, String(minutes)]);
  return sessionId;
}

module.exports = { createSchema, latch, deliverRevoked, seed, USER, DOC, CONSENTS };
