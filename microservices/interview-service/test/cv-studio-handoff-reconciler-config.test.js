// INTERVIEW_HANDOFF_RECONCILE_MS / _BATCH: integers within bounds, else the default and ONE warning per bad variable (no value in the log).
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHandoffReconciler } = require("../src/cv-studio/handoff-reconciler");

async function build(env) {
  const saved = { ms: process.env.INTERVIEW_HANDOFF_RECONCILE_MS, batch: process.env.INTERVIEW_HANDOFF_RECONCILE_BATCH };
  for (const [key, value] of [["INTERVIEW_HANDOFF_RECONCILE_MS", env.ms], ["INTERVIEW_HANDOFF_RECONCILE_BATCH", env.batch]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  const claims = [];
  const warns = [];
  const store = { claimReconcileBatch: async (_db, args) => { claims.push(args); return []; }, closeEnded: async () => 0 };
  try {
    const reconciler = createHandoffReconciler({ pool: {}, logger: { info() {}, error() {}, warn: (entry) => warns.push(entry) }, deps: { store, getConsents: async () => ({}) } });
    const outcome = await reconciler.runOnce();
    return { outcome, claim: claims[0], warns };
  } finally {
    for (const [key, value] of [["INTERVIEW_HANDOFF_RECONCILE_MS", saved.ms], ["INTERVIEW_HANDOFF_RECONCILE_BATCH", saved.batch]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}

test("unset or valid values are used as they are, without a warning", async () => {
  const unset = await build({});
  assert.deepEqual(unset.claim, { limit: 50, intervalMs: 600000 });
  assert.equal(unset.warns.length, 0);
  const valid = await build({ ms: "60000", batch: "200" });
  assert.deepEqual(valid.claim, { limit: 200, intervalMs: 60000 });
  assert.equal(valid.warns.length, 0);
});

test("MS=0 turns the reconciler off, without a warning", async () => {
  const off = await build({ ms: "0" });
  assert.equal(off.outcome, "disabled");
  assert.equal(off.warns.length, 0);
});

test("bad MS values (fraction, text, negative, too small, above the 32-bit timer limit) fall back to 10 minutes with one warning", async () => {
  for (const ms of ["1.5", "abc", "-5", "500", "999999999999", "2147483648", "1e3", " "]) {
    const result = await build({ ms });
    assert.equal(result.claim.intervalMs, 600000, `ms=${ms}`);
    assert.equal(result.warns.length, 1, `ms=${ms}`);
    assert.ok(!JSON.stringify(result.warns).includes(ms.trim() || "never"), "the value is not logged");
  }
});

test("bad BATCH values fall back to 50 with one warning", async () => {
  for (const batch of ["0", "-1", "2.5", "x", "100000", "1e2"]) {
    const result = await build({ batch });
    assert.equal(result.claim.limit, 50, `batch=${batch}`);
    assert.equal(result.warns.length, 1, `batch=${batch}`);
  }
  assert.equal((await build({ ms: "x", batch: "x" })).warns.length, 2);
});
