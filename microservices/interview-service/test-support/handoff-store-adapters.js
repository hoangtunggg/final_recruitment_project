// The two stores the handoff-store tests run on: the in-memory twin and Postgres (own schema). Same interface plus row / rawAge / finalize / close.
const sessions = require("../src/session-store");
const handoffStore = require("../src/cv-studio/handoff-store");
const { createFakeSessionStore } = require("./fake-session-store");

function fakeAdapter() {
  const s = createFakeSessionStore({ limit: 3 });
  return { ...s, row: async (id) => s.rows.get(id), rawAge: async (id, ms) => s.age(id, ms), finalize: async (id) => { s.rows.get(id).finalized_at = new Date(); }, close: async () => {} };
}
async function sqlAdapter() {
  const { createTestSchema } = require("../test-support/pg-schema");
  const { pool, drop } = await createTestSchema(process.env.TEST_DATABASE_URL, { once: ["001_interviews.sql", "003_interview_history.sql"], files: ["007_interview_handoff.sql"] });
  const bind = (fn) => (_db, ...args) => fn(pool, ...args);
  return {
    pool,
    usedToday: bind(sessions.usedToday), claimSession: bind(sessions.claimSession), ownsSession: bind(sessions.ownsSession), refundSession: bind(sessions.refundSession),
    lockKind: bind(handoffStore.lockKind), markRevoked: bind(handoffStore.markRevoked),
    row: async (id) => (await pool.query("SELECT * FROM interview_sessions WHERE session_id=$1", [id])).rows[0],
    rawAge: (id, ms) => pool.query("UPDATE interview_sessions SET started_at = now() - ($2 || ' milliseconds')::interval WHERE session_id=$1", [id, String(ms)]),
    finalize: (id) => pool.query("UPDATE interview_sessions SET finalized_at = now() WHERE session_id=$1", [id]),
    close: drop,
  };
}

module.exports = { fakeAdapter, sqlAdapter };
