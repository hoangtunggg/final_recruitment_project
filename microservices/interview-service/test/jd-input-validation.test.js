// M2: a pasted jd_structured on review / rewrite is validated strictly BEFORE any quota: only the keys and types of the AI
// contract (every key present with the right type and limits, no unknown keys at any level, no text ai-service would refuse);
// content is NOT judged: an all-empty JD goes through (ai-service answers jd_no_skills). With the JD flag off any JD input is 404.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, REVIEW_VERSION } = require("../test-support/cv-studio-harness");
const { JOB_ID } = require("../test-support/fake-job-service");

const OK = { title: "QA", seniority: null, skills_required: [{ name: "Cypress", slug: null }], skills_nice_to_have: [], responsibilities: [], years_experience: { min: null, max: null } };
const skill = (name) => ({ name, slug: null });
const omit = (key) => Object.fromEntries(Object.entries(OK).filter(([name]) => name !== key));
const EMPTY = { title: null, seniority: null, skills_required: [], skills_nice_to_have: [], responsibilities: [], years_experience: { min: null, max: null } };
// What ai-service answers for a one-paragraph JD with no dictionary skill (reviewer's exact object).
const NO_SKILLS = { title: null, seniority: "senior", skills_required: [], skills_nice_to_have: [], responsibilities: [], years_experience: { min: 5, max: null } };
const BAD = {
  "unknown top-level key": { evil: 1 },
  "empty object": {},
  "unknown top-level key next to a valid JD": { ...OK, evil: 1 },
  "unknown key inside a skill": { ...OK, skills_required: [{ name: "x", slug: null, evil: 1 }] },
  "unknown key inside a nice-to-have skill": { ...OK, skills_nice_to_have: [{ name: "x", evil: 1 }] },
  "unknown key inside years_experience": { ...OK, years_experience: { min: 1, max: 2, evil: 3 } },
  "title missing": omit("title"),
  "seniority missing": omit("seniority"),
  "skills_required missing": omit("skills_required"),
  "skills_nice_to_have missing": omit("skills_nice_to_have"),
  "responsibilities missing": omit("responsibilities"),
  "years_experience missing": omit("years_experience"),
  "skill without slug": { ...OK, skills_required: [{ name: "Go" }] },
  "years_experience without max": { ...OK, years_experience: { min: 1 } },
  "BEL in a title": { ...OK, title: "Dev\u0007ops" },
  "NUL in a responsibility": { ...OK, responsibilities: ["x\u0000y"] },
  "line break in a title": { ...OK, title: "a\nb" },
  "line break in a skill name": { ...OK, skills_required: [{ name: "a\r\nb", slug: null }] },
  "tab in a skill name": { ...OK, skills_nice_to_have: [{ name: "a\tb", slug: null }] },
  "DEL in a title": { ...OK, title: "a\u007fb" },
  "lone high surrogate": { ...OK, title: "a\ud800b" },
  "lone low surrogate": { ...OK, responsibilities: ["a\udc00"] },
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

  test(`${route}: a contract-shaped JD without a title, skill or responsibility is accepted (content is not judged)`, async () => {
    await withHarness(async (h) => {
      for (const jd of [NO_SKILLS, EMPTY, { ...OK, skills_required: [{ name: "Go", slug: "go" }], title: "Zoë 😀 Dev" }]) {
        const result = await call(h, route, { jd_structured: jd });
        assert.equal(result.status, 200, JSON.stringify(jd).slice(0, 60));
      }
      assert.equal(h.aiCalls(route === "review" ? "/api/resume/review" : "/api/resume/rewrite").length, 3, "all three reached ai-service");
    });
  });

  test(`${route}: a 422 from ai-service refunds the quota (it did no work)`, async () => {
    await withHarness(async (h) => {
      const path = route === "review" ? "/api/resume/review" : "/api/resume/rewrite";
      h.state.ai[path] = () => ({ status: 422, body: { error: "validation_error", message: "bad input" } });
      const result = await call(h, route, { jd_structured: OK });
      assert.equal(result.status, 422);
      assert.deepEqual([h.usage.takes, h.usage.used, h.usage.refunds], [1, 0, 1]);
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

test("round trip: every jd_structured POST /jd can return passes the client validator", async () => {
  const { clientJd } = require("../src/cv-studio/jd-client-input");
  // response.jd_structured of ai-service's contracts/resume/v1/jd-skills.example.json
  const example = {
    title: "Middle Backend Developer", seniority: "middle",
    skills_required: [{ name: "Java", slug: "java" }, { name: "Docker", slug: "docker" }, { name: "Kafka", slug: "kafka" }],
    skills_nice_to_have: [{ name: "Redis", slug: "redis" }], responsibilities: ["Xây dựng API cho hệ thống bán lẻ"], years_experience: { min: 2, max: null },
  };
  const variants = {
    "contract example": example,
    "degraded, alias only": { title: null, seniority: null, skills_required: [{ name: "Java", slug: null }], skills_nice_to_have: [], responsibilities: [], years_experience: { min: null, max: null } },
    "no skills": NO_SKILLS,
    "AI left keys out (defaults filled by the BE)": { title: "QA" },
  };
  for (const [name, structured] of Object.entries(variants)) {
    await withHarness(async (h) => {
      h.state.jdStructured = structured;
      const posted = await (await h.post("/jd", { jd_text: "x".repeat(60) })).json();
      assert.equal(posted.success, true, name);
      assert.equal(clientJd(posted.data.jd_structured).error, undefined, name);
      assert.equal((await call(h, "review", { jd_structured: posted.data.jd_structured })).status, 200, name);
      assert.equal((await call(h, "rewrite", { jd_structured: posted.data.jd_structured })).status, 200, name);
    });
  }
  assert.ok(clientJd({}).error, "{} is still rejected");
});
