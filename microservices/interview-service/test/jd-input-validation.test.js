// M2: a pasted jd_structured on review / rewrite is validated strictly BEFORE any quota: only the keys and types of the AI
// contract, its length limits, no unknown keys at any level, not empty. With the JD flag off any JD input is 404.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, REVIEW_VERSION } = require("../test-support/cv-studio-harness");
const { JOB_ID } = require("../test-support/fake-job-service");

const OK = { title: "QA", seniority: null, skills_required: [{ name: "Cypress", slug: null }], skills_nice_to_have: [], responsibilities: [], years_experience: { min: null, max: null } };
const skill = (name) => ({ name, slug: null });
const BAD = {
  "unknown top-level key": { evil: 1 },
  "empty object": {},
  "unknown top-level key next to a valid JD": { ...OK, evil: 1 },
  "unknown key inside a skill": { ...OK, skills_required: [{ name: "x", slug: null, evil: 1 }] },
  "unknown key inside a nice-to-have skill": { ...OK, skills_nice_to_have: [{ name: "x", evil: 1 }] },
  "unknown key inside years_experience": { ...OK, years_experience: { min: 1, max: 2, evil: 3 } },
  "no skills, title or responsibilities": { seniority: "senior", years_experience: { min: 1, max: null } },
  "title too long": { ...OK, title: "t".repeat(121) },
  "skill name too long": { ...OK, skills_required: [skill("n".repeat(81))] },
  "21 skills": { ...OK, skills_required: Array.from({ length: 21 }, (_, n) => skill(`s${n}`)) },
  "11 responsibilities": { ...OK, responsibilities: Array.from({ length: 11 }, () => "do") },
  "responsibility too long": { ...OK, responsibilities: ["r".repeat(301)] },
  "skills as a string": { ...OK, skills_required: "Cypress" },
  "bad seniority": { ...OK, seniority: "god" },
  "min above max": { ...OK, years_experience: { min: 5, max: 1 } },
  "not an object": "x",
  "an array": [],
};

async function withHarness(run, options) {
  const h = await startHarness(options);
  h.state.ai["/api/resume/review"] = () => ({ status: 200, body: { fit_score: 1, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] } });
  try { await run(h); } finally { await h.stop(); }
}
const call = async (h, route, extra) => {
  const body = route === "review" ? { revision: 2, ui_language: "en" } : { revision: 2, target: { type: "scalar", field: "basics.summary" }, ui_language: "en" };
  const response = await h.post(`/documents/${DOC}/${route}`, { ...body, ...extra });
  return { status: response.status, ...(await response.json()) };
};
const untouched = (h) => assert.deepEqual([h.usage.takes, h.usage.used, h.state.calls.ai.length, h.state.calls.resume.length, h.state.calls.jobs.length], [0, 0, 0, 0, 0]);

for (const route of ["review", "rewrite"]) {
  test(`${route}: an invalid or unknown-key jd_structured is 400 invalid_jd and the quota is unchanged`, async () => {
    await withHarness(async (h) => {
      for (const [name, jd] of Object.entries(BAD)) {
        const result = await call(h, route, { jd_structured: jd });
        assert.deepEqual([result.status, result.code], [400, "invalid_jd"], name);
        untouched(h);
      }
      assert.equal((await call(h, route, { jd_structured: OK })).status, 200, "the valid one still passes");
    });
  });

  test(`${route}: JD flag off -> 404 cv_studio_jd_disabled for any JD input, valid or not; no JD input still works`, async () => {
    await withHarness(async (h) => {
      for (const extra of [{ job_id: JOB_ID }, { job_id: "nope" }, { jd_structured: OK }, { jd_structured: "x" }, { jd_structured: { evil: 1 } }, { job_id: JOB_ID, jd_structured: OK }]) {
        const result = await call(h, route, extra);
        assert.deepEqual([result.status, result.code], [404, "cv_studio_jd_disabled"], JSON.stringify(extra).slice(0, 50));
      }
      untouched(h);
      assert.equal((await call(h, route, { jd_structured: null, job_id: null })).status, 200);
    }, { jd: false });
  });
}
