// cv_studio.consent_revoked outbox event: one per effective revoke, nothing for a repeat, and on user.deleted.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { setup } = require("../test-support/studio-fixture");
const { handlers } = require("../src/studio/studio-events");
const { withTransaction } = require("@jobportal/service-kit");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { user } = kit;
const events = async (s, userId) => (await s.pool.query("SELECT payload, aggregate_type, aggregate_id FROM outbox_events WHERE event_type = 'cv_studio.consent_revoked' AND payload->>'userId' = $1 ORDER BY created_at, id", [userId])).rows;
const grantBoth = async (s, u) => { await s.grant(u); await s.app.call("PUT", "/studio/consents/interview_handoff", { as: u, body: { notice_version: "h1" } }); };

test("revoke emits one event naming the purposes that changed; a repeat emits nothing", sql, async () => {
  const s = await setup();
  try {
    await kit.withEnv({ INTERVIEW_HANDOFF_NOTICE_VERSION: "h1" }, async () => {
      const u = user();
      await grantBoth(s, u);
      await s.app.call("DELETE", "/studio/consents/interview_handoff", { as: u });
      let rows = await events(s, u.id);
      assert.equal(rows.length, 1);
      assert.deepStrictEqual(rows[0].payload.purposes, ["interview_handoff"]);
      assert.equal(rows[0].aggregate_type, "user");
      assert.ok(Number.isFinite(Date.parse(rows[0].payload.revokedAt)));
      await s.app.call("DELETE", "/studio/consents/interview_handoff", { as: u });
      assert.equal((await events(s, u.id)).length, 1, "repeat: nothing");
      await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u });
      rows = await events(s, u.id);
      assert.equal(rows.length, 2);
      assert.deepStrictEqual(rows[1].payload.purposes, ["cv_studio"], "handoff was already revoked");
      const w = user();
      await grantBoth(s, w);
      await s.app.call("DELETE", "/studio/consents/cv_studio", { as: w });
      assert.deepStrictEqual((await events(s, w.id))[0].payload.purposes.sort(), ["cv_studio", "interview_handoff"]);
      assert.equal((await events(s, user().id)).length, 0);
    });
  } finally { await s.close(); }
});

test("user.deleted emits the event once when consents existed, and carries no content", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await s.grant(u);
    const event = { id: kit.uuid(), type: "user.deleted", payload: { userId: u.id } };
    for (let i = 0; i < 2; i += 1) await withTransaction(s.pool, (c) => handlers["user.deleted"](c, event));
    const rows = await events(s, u.id);
    assert.equal(rows.length, 1);
    assert.deepStrictEqual(Object.keys(rows[0].payload).sort(), ["purposes", "revokedAt", "userId"]);
    assert.ok(rows[0].payload.purposes.includes("cv_studio"));
  } finally { await s.close(); }
});
