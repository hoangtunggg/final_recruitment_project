// interview_handoff only counts while cv_studio itself is granted (flag on, notice version current).
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { internalConsents } = require("../src/studio/consent-store");

// Pool double: an active row exists for the (purpose, notice_version) pairs listed in `active`.
const poolWith = (active) => ({
  query: async (_text, [, purpose, version]) => ({ rows: active.some(([p, v]) => p === purpose && v === version) ? [{ granted_at: new Date("2026-01-01") }] : [] }),
});
const state = (env, active) => kit.withEnv({ CV_STUDIO_ENABLED: "true", CV_STUDIO_NOTICE_VERSION: "v1", INTERVIEW_HANDOFF_NOTICE_VERSION: "h1", ...env }, () => internalConsents(poolWith(active), kit.uuid()));

test("both purposes granted: both reported granted", async () => {
  const out = await state({}, [["cv_studio", "v1"], ["interview_handoff", "h1"]]);
  assert.equal(out.cv_studio.granted, true);
  assert.equal(out.interview_handoff.granted, true);
});

test("cv_studio notice version raised: interview_handoff is not granted either", async () => {
  const out = await state({ CV_STUDIO_NOTICE_VERSION: "v2" }, [["cv_studio", "v1"], ["interview_handoff", "h1"]]);
  assert.equal(out.cv_studio.granted, false);
  assert.equal(out.interview_handoff.granted, false);
  assert.equal(out.interview_handoff.granted_at, null);
});

test("flag off: interview_handoff is not granted", async () => {
  const out = await state({ CV_STUDIO_ENABLED: "false" }, [["cv_studio", "v1"], ["interview_handoff", "h1"]]);
  assert.equal(out.cv_studio.granted, false);
  assert.equal(out.interview_handoff.granted, false);
});
