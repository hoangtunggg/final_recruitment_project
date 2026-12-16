// Spec 021 US6 (T041): POST /cv-studio/jd sends the published skill catalog to ai-service only when `skill_catalog.enabled` is on AND a
// version is published, stores the `catalog_version` ai-service answers, and never extracts without a catalog it was told to use.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, jdAnswer } = require("../test-support/cv-studio-harness");
const { startCatalogService, ID_A, ID_B } = require("../test-support/fake-skill-catalog-service");
const { jobFixture, JOB_ID } = require("../test-support/fake-job-service");
const { extractJdSkills } = require("../src/cv-studio/jd-skills-client");

const SKILLS = "/api/jd/skills";
const SENT = { version: ID_A, skills: [{ slug: "kubernetes", name: "Kubernetes", aliases: ["k8s", "kube"] }, { slug: "java", name: "Java", aliases: ["java core"] }] };

async function withEnv(run) {
  const h = await startHarness();
  const catalog = await startCatalogService();
  h.state.jobs[JOB_ID] = jobFixture();
  try { await run({ h, catalog }); } finally { await catalog.stop(); await h.stop(); }
}
const extract = (h) => h.post("/jd", { job_id: JOB_ID }).then(async (response) => ({ status: response.status, ...(await response.json()) }));
const requestBody = (h, n = 0) => JSON.parse(h.aiCalls(SKILLS)[n].raw);
const answerWith = (h, catalogVersion) => { h.state.ai[SKILLS] = () => ({ status: 200, body: { ...jdAnswer(h.state), ...(catalogVersion === undefined ? {} : { catalog_version: catalogVersion }) } }); };
const rowOf = (h) => h.store.rows.get(JOB_ID);

test("flag off (the default): the request to ai-service is the old one, user-service is never asked, even with a published version", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: false, published: ID_A });
  const result = await extract(h);
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(requestBody(h)), ["jd_text"]);
  assert.equal(catalog.calls.length, 0);
  assert.equal(rowOf(h).catalog_version, null);
}));

test("flag on but nothing published: the old request, no call to user-service", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: true, published: "" });
  assert.equal((await extract(h)).status, 200);
  assert.deepEqual(Object.keys(requestBody(h)), ["jd_text"]);
  assert.equal(catalog.calls.length, 0);
}));

test("flag on + published: the active skills of that version go with the request, the answered version is stored, the version is fetched once", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: true, published: ID_A });
  answerWith(h, ID_A);
  const result = await extract(h);
  assert.equal(result.status, 200);
  assert.deepEqual(requestBody(h).skill_catalog, SENT, "a merged (inactive) skill is not sent");
  assert.deepEqual(Object.keys(requestBody(h)).sort(), ["jd_text", "skill_catalog"]);
  assert.deepEqual(catalog.calls, [{ id: ID_A, token: "svc-token" }]);
  assert.equal(rowOf(h).catalog_version, ID_A);
  assert.equal(rowOf(h).status, "ready");
  // a second job (new content) reuses the cached version: still one call to user-service
  h.state.jobs[JOB_ID] = jobFixture({ title: "Another title for a second extraction" });
  await extract(h);
  assert.equal(h.aiCalls(SKILLS).length, 2);
  assert.equal(catalog.calls.length, 1);
}));

test("a newly published version is picked up through the setting; the old row keeps the version it was extracted with", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: true, published: ID_A });
  catalog.versions.set(ID_B, { id: ID_B, status: "published", content: { skills: [{ slug: "bun", name: "Bun", aliases: ["bun.sh"], group: "backend", active: true }] } });
  answerWith(h, ID_A);
  await extract(h);
  assert.equal(rowOf(h).catalog_version, ID_A);
  catalog.set({ on: true, published: ID_B });
  answerWith(h, ID_B);
  h.state.jobs[JOB_ID] = jobFixture({ title: "Changed so the job is extracted again" });
  await extract(h);
  assert.deepEqual(requestBody(h, 1).skill_catalog, { version: ID_B, skills: [{ slug: "bun", name: "Bun", aliases: ["bun.sh"] }] });
  assert.equal(rowOf(h).catalog_version, ID_B);
}));

test("flag on + published but user-service cannot give the catalog: 503, no AI call, quota and attempt given back, nothing stored", () => withEnv(async ({ h, catalog }) => {
  for (const [label, change] of [["500", () => { catalog.status = 500; }], ["404", () => { catalog.status = 404; }], ["bad body", () => { catalog.status = null; catalog.body = { id: ID_A, status: "published", content: { skills: "x" } }; }],
    ["wrong id", () => { catalog.body = { id: ID_B, status: "published", content: { skills: [{ slug: "a", name: "A", aliases: [], active: true }] } }; }], ["draft", () => { catalog.body = { id: ID_A, status: "draft", content: { skills: [] } }; }]]) {
    change();
    catalog.set({ on: true, published: ID_A });
    const result = await extract(h);
    assert.deepEqual([result.status, result.code], [503, "skill_catalog_unavailable"], label);
  }
  assert.equal(h.aiCalls(SKILLS).length, 0);
  assert.equal(h.usage.refunds, h.usage.takes, "every taken unit was refunded");
  assert.notEqual(rowOf(h)?.status, "ready");
  assert.equal(rowOf(h)?.attempts ?? 0, 0);
}));

test("ai-service must answer with the version it was sent: another version, none, or a malformed one is a 502 and nothing is stored", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: true, published: ID_A });
  for (const answered of [ID_B, undefined, null, "v1", ID_A.toUpperCase(), 5]) {
    answerWith(h, answered);
    h.usage.used = 0; // a failed extraction keeps its charge: start each answer with a free quota
    const result = await extract(h);
    assert.deepEqual([result.status, result.code], [502, "catalog_version_mismatch"], String(answered));
    assert.notEqual(rowOf(h).status, "ready");
  }
}));

test("no catalog sent: the version ai-service reports (its own file) is kept when it is a sha256, dropped when it is anything else", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: false });
  answerWith(h, ID_B);
  await extract(h);
  assert.equal(rowOf(h).catalog_version, ID_B);
  h.state.jobs[JOB_ID] = jobFixture({ title: "Changed again, extracted again" });
  answerWith(h, "not-a-hash");
  await extract(h);
  assert.equal(rowOf(h).catalog_version, null);
  assert.equal(rowOf(h).status, "ready");
}));

test("extractJdSkills: a browser that leaves while the catalog loads is an abort, not a failure", () => withEnv(async ({ h, catalog }) => {
  catalog.set({ on: true, published: ID_A });
  const controller = new AbortController();
  controller.abort();
  const out = await extractJdSkills("text".repeat(20), { expectedVersion: "jdx-v1", signal: controller.signal });
  assert.deepEqual(out, { aborted: true });
  assert.equal(h.aiCalls(SKILLS).length, 0);
}));
