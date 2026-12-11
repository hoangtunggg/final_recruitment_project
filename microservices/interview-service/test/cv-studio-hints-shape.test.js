// Shape guard of the hints answer (hints.v1) as seen through POST /cv-studio/documents/:id/hints.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC } = require("../test-support/cv-studio-harness");
const { READY, VERSION, CODES, bullet, summary, item } = require("../test-support/hints-fixtures");

const PATH = "/api/resume/hints";
const MARK = "ZQXMARK-private-cv-text";

async function withHarness(run) {
  process.env.CV_STUDIO_HINTS_ENABLED = "true";
  const h = await startHarness();
  h.state.ai[PATH] = () => ({ status: 200, body: READY });
  try { await run(h); } finally { delete process.env.CV_STUDIO_HINTS_ENABLED; await h.stop(); }
}
const hints = (h) => h.post(`/documents/${DOC}/hints`, { revision: 2 });

test("hints: a bad shape -> 502 ai_bad_response", async () => {
  const many = (n) => Array.from({ length: n }, () => bullet("bullet_too_long"));
  const m = { vi: "a", en: "b" };
  const withHint = (over) => ({ ...READY, hints: [{ ...bullet("bullet_weak_verb"), ...over }] });
  const bad = [
    null, [], { hints: [] }, { hints_version: VERSION }, { ...READY, extra: 1 }, { ...READY, hints_version: 5 }, { ...READY, hints_version: "" },
    { ...READY, hints_version: "v".repeat(65) }, { ...READY, hints: "x" }, { ...READY, hints: many(251) },
    withHint({ code: "bullet_rewrite" }), withHint({ code: undefined }), withHint({ extra: 1 }), withHint({ suggestion: "text" }),
    withHint({ message: undefined }), withHint({ message: { vi: "a" } }), withHint({ message: { vi: "a", en: "b", fr: "c" } }),
    withHint({ message: { vi: "a", en: 5 } }), withHint({ message: { vi: "", en: "b" } }), withHint({ message: { vi: "a".repeat(301), en: "b" } }),
    withHint({ message: { vi: "a", en: "b".repeat(301) } }), withHint({ example: m }), withHint({ example: undefined }),
    withHint({ target: undefined }), withHint({ target: { section: "experience", item_id: "exp_1", bullet_id: "b_1" } }),
    withHint({ target: { section: "education", item_id: "exp_1", bullet_id: "b_1", field: "text" } }),
    withHint({ target: { section: "experience", item_id: "Exp 1", bullet_id: "b_1", field: "text" } }),
    withHint({ target: { section: "experience", item_id: "exp_1", bullet_id: null, field: "text" } }),
    withHint({ target: { section: "experience", item_id: "exp_1", bullet_id: "b_1", field: "bullets" } }),
    withHint({ target: { section: "experience", item_id: "exp_1", bullet_id: "b_1", field: "text", extra: 1 } }),
    { ...READY, hints: [{ ...item, target: { ...item.target, bullet_id: "b_1" } }] },
    { ...READY, hints: [{ ...summary("summary_missing"), example: null }] },
    { ...READY, hints: [{ ...summary("summary_missing"), target: { section: "experience", item_id: "exp_1", bullet_id: null, field: "summary" } }] },
    { ...READY, hints: [{ ...bullet("bullet_weak_verb"), message: { vi: MARK.repeat(30), en: "b" } }] },
  ];
  await withHarness(async (h) => {
    for (const body of bad) {
      h.state.ai[PATH] = () => ({ status: 200, body });
      const response = await hints(h);
      const text = await response.text();
      assert.equal(response.status, 502, JSON.stringify(body)?.slice(0, 120));
      assert.equal(JSON.parse(text).code, "ai_bad_response");
      assert.equal(text.includes(MARK), false);
    }
    assert.equal(h.usage.takes, 0);
  });
});

test("hints: edge answers that are valid pass (none, 250 hints, version of 64 characters, every code)", async () => {
  const each = CODES.map((c) => (c.startsWith("summary") ? summary(c) : c === "item_no_result" ? item : bullet(c)));
  const good = [
    { hints_version: VERSION, hints: [] }, { hints_version: "v".repeat(64), hints: [bullet("bullet_no_number")] },
    { hints_version: VERSION, hints: Array.from({ length: 250 }, () => bullet("bullet_too_long")) }, { hints_version: VERSION, hints: each },
    { hints_version: VERSION, hints: [{ ...bullet("bullet_first_person"), message: { vi: "a".repeat(300), en: "b".repeat(300) } }] },
  ];
  await withHarness(async (h) => {
    for (const body of good) {
      h.state.ai[PATH] = () => ({ status: 200, body });
      const response = await hints(h);
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).data, { document_revision: 2, ...body });
    }
  });
});

