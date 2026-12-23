// Spec 021 T034 (US5): the notice version of each consent purpose comes from the runtime reader: a saved value beats the env,
// nothing saved keeps the env behaviour, and a new version makes older grants stop counting without a restart or a deploy.
// No database: the pool is a double that holds the active grants as [purpose, notice_version] pairs.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runtimeSettings } = require("@jobportal/service-kit");
const kit = require("../test-support/studio-kit");
const { studioRouter } = require("../src/studio/studio-router");
const { noticeVersion, requireConsent, consentState, internalConsents } = require("../src/studio/consent-store");

const CV = "consent.cv_studio.notice_version";
const HANDOFF = "consent.interview_handoff.notice_version";
const poolWith = (active) => ({
  query: async (_text, [, purpose, version]) => ({ rows: active.some(([p, v]) => p === purpose && v === version) ? [{ granted_at: new Date("2026-01-01") }] : [] }),
});
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });
const ENV = { CV_STUDIO_ENABLED: "true", CV_STUDIO_NOTICE_VERSION: "v1", INTERVIEW_HANDOFF_NOTICE_VERSION: "" };

// Every test sets its own saved values and always puts the reader back to "nothing saved".
async function scenario(saved, fn, env = {}) {
  runtimeSettings.setValuesForTests(saved);
  try { return await kit.withEnv({ ...ENV, ...env }, fn); } finally { runtimeSettings.setValuesForTests({}); }
}

test("noticeVersion: saved value > env > registry default; nothing saved = the env as before (empty handoff = unavailable)", async () => {
  await scenario({}, () => {
    assert.equal(noticeVersion("cv_studio"), "v1");
    assert.equal(noticeVersion("interview_handoff"), "", "empty env: purpose unavailable");
  });
  await scenario({}, () => assert.equal(noticeVersion("cv_studio"), "v7", "env text is used as it is, trimmed"), { CV_STUDIO_NOTICE_VERSION: "  v7 " });
  await scenario({}, () => assert.equal(noticeVersion("cv_studio"), "v1", "no env: registry default"), { CV_STUDIO_NOTICE_VERSION: "" });
  await scenario({ [CV]: "v2", [HANDOFF]: "handoff-v1" }, () => {
    assert.equal(noticeVersion("cv_studio"), "v2", "saved beats env");
    assert.equal(noticeVersion("interview_handoff"), "handoff-v1", "saved makes an unavailable purpose available");
  });
});

test("a new cv_studio version: older grants stop counting (consent_required), the handoff grant with them", async () => {
  const granted = [["cv_studio", "v1"], ["interview_handoff", "handoff-v1"]];
  const handoffEnv = { INTERVIEW_HANDOFF_NOTICE_VERSION: "handoff-v1" };
  await scenario({}, async () => {
    await requireConsent(poolWith(granted), "u1"); // current version: passes
    const out = await internalConsents(poolWith(granted), "u1");
    assert.deepEqual([out.cv_studio.granted, out.interview_handoff.granted], [true, true]);
  }, handoffEnv);
  await scenario({ [CV]: "v2" }, async () => {
    await assert.rejects(requireConsent(poolWith(granted), "u1"), (error) => error.status === 403 && error.code === "consent_required");
    const out = await internalConsents(poolWith(granted), "u1");
    assert.deepEqual([out.cv_studio.granted, out.interview_handoff.granted], [false, false]);
    assert.equal(out.cv_studio.notice_version, "v2");
    assert.equal((await consentState(poolWith(granted), "u1", "cv_studio")).granted, false);
    await requireConsent(poolWith([["cv_studio", "v2"]]), "u1"); // after agreeing again
  }, handoffEnv);
});

test("a client that still sends the old version gets 409 notice_version_outdated; the new one passes the check", async () => {
  await scenario({ [CV]: "v2" }, async () => {
    const app = await kit.startApp(studioRouter(explode));
    try {
      const outdated = await app.call("PUT", "/studio/consents/cv_studio", { as: kit.user(), body: { notice_version: "v1" } });
      assert.equal(outdated.status, 409);
      assert.equal(outdated.body.code, "notice_version_outdated");
    } finally { await app.close(); }
    const app2 = await kit.startApp(studioRouter(poolWith([])));
    try {
      // v2 is accepted by the version check (a pool double cannot store the grant, so the next step may fail: only the 409 matters here)
      const current = await app2.call("PUT", "/studio/consents/cv_studio", { as: kit.user(), body: { notice_version: "v2" } });
      assert.notEqual(current.body?.code, "notice_version_outdated");
    } finally { await app2.close(); }
  });
});

test("the handoff purpose follows the saved value: unavailable while empty (404), available once a version is saved", async () => {
  const app = await kit.startApp(studioRouter(poolWith([])));
  try {
    await scenario({}, async () => {
      const off = await app.call("GET", "/studio/consents/interview_handoff", { as: kit.user() });
      assert.equal(off.status, 404);
      assert.equal(off.body.code, "consent_purpose_unavailable");
    });
    await scenario({ [HANDOFF]: "handoff-v1" }, async () => {
      const on = await app.call("GET", "/studio/consents/interview_handoff", { as: kit.user() });
      assert.equal(on.status, 200);
      assert.deepEqual([on.body.data.notice_version, on.body.data.granted], ["handoff-v1", false]);
    });
  } finally { await app.close(); }
});
