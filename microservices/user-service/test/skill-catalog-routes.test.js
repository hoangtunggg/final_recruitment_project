// HTTP surface of the skill catalog (T038 / T039): who may call what, the rule failures and their statuses, a published version that cannot
// change, the internal endpoint. The store is an in-memory twin (test-support/fake-skill-catalog-store.js); the SQL has its own test file.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");
const { fakeSkillCatalogStore } = require("../test-support/fake-skill-catalog-store");
const { canonicalize, catalogId } = require("../src/skill-catalog-content");

const V1_CONTENT = canonicalize({ skills: [
  { slug: "kubernetes", name: "Kubernetes", aliases: ["kube"], group: "devops", active: true },
  { slug: "docker", name: "Docker", aliases: [], group: "devops", active: true },
  { slug: "java", name: "Java", aliases: ["java core"], group: "backend", active: true },
] });
const V1 = { id: "a".repeat(64), content: V1_CONTENT };
const BASE = "/settings/skill-catalog";

async function withApp(run, { first = V1 } = {}) {
  const store = fakeSkillCatalogStore(first);
  const app = await startApp(fakeSettingsPool(), { catalogStore: store });
  try { await run({ app, store }); } finally { await app.stop(); }
}
const json = async (response) => ({ status: response.status, body: await response.json() });
const send = (app, method, path, body, as = "admin") => app.call(method, `${BASE}${path}`, { body, as }).then(json);

test("only an admin reads or edits the catalog", () => withApp(async ({ app }) => {
  for (const as of [null, "jobseeker", "employer"]) {
    for (const [method, path] of [["GET", ""], ["POST", "/draft"], ["POST", "/draft/publish"], ["POST", "/draft/skills"]]) {
      const { status } = await send(app, method, path, method === "GET" ? undefined : {}, as);
      assert.equal(status, as === null ? 401 : 403, `${as} ${method} ${path}`);
    }
  }
}));

test("overview: the published version with its skills, no draft yet", () => withApp(async ({ app }) => {
  const { status, body } = await send(app, "GET", "");
  assert.equal(status, 200);
  assert.equal(body.data.published.id, V1.id);
  assert.equal(body.data.published.skills.length, 3);
  assert.equal(body.data.draft, null);
  assert.deepEqual(body.data.versions.map((version) => [version.id, version.status, version.skill_count]), [[V1.id, "published", 3]]);
}));

test("draft: copy of the published version; one at a time; editing needs one", () => withApp(async ({ app }) => {
  assert.equal((await send(app, "POST", "/draft/skills", { slug: "x", name: "X", group: "backend" })).body.code, "no_draft");
  const created = await send(app, "POST", "/draft");
  assert.equal(created.status, 201);
  assert.deepEqual([created.body.data.draft.status, created.body.data.draft.based_on, created.body.data.draft.skills.length], ["draft", V1.id, 3]);
  assert.equal((await send(app, "POST", "/draft")).status, 409);
  assert.equal((await send(app, "DELETE", "/draft")).status, 200);
  assert.equal((await send(app, "GET", "")).body.data.draft, null);
}));

test("an alias that belongs to another skill is refused (409) and the answer names that skill", () => withApp(async ({ app }) => {
  await send(app, "POST", "/draft");
  const dup = await send(app, "PATCH", "/draft/skills/docker", { aliases: ["Kube"] });
  assert.equal(dup.status, 409);
  assert.deepEqual([dup.body.code, dup.body.details.owner, dup.body.details.term], ["alias_conflict", "kubernetes", "kube"]);
  const added = await send(app, "POST", "/draft/skills", { slug: "k3s", name: "K3s", group: "devops", aliases: ["java core"] });
  assert.deepEqual([added.status, added.body.details.owner], [409, "java"]);
  const draft = (await send(app, "GET", "")).body.data.draft;
  assert.equal(draft.skills.find((skill) => skill.slug === "docker").aliases.length, 0, "a refused edit changed nothing");
}));

test("add, edit, merge and retire in the draft; bad values are 400, unknown skills 404", () => withApp(async ({ app }) => {
  await send(app, "POST", "/draft");
  assert.equal((await send(app, "POST", "/draft/skills", { slug: "Bun", name: "Bun", group: "backend" })).body.code, "invalid_slug");
  assert.equal((await send(app, "POST", "/draft/skills", { slug: "bun", name: "Bun", group: "backend", aliases: ["bun.sh"] })).status, 201);
  assert.equal((await send(app, "PATCH", "/draft/skills/kubernetes", { aliases: ["k8s", "kube"] })).status, 200);
  assert.equal((await send(app, "PATCH", "/draft/skills/kubernetes", { slug: "k8s" })).status, 400);
  assert.equal((await send(app, "PATCH", "/draft/skills/ghost", { name: "G" })).status, 404);
  const merged = await send(app, "POST", "/draft/skills/docker/merge", { into: "kubernetes" });
  const skills = Object.fromEntries(merged.body.data.draft.skills.map((skill) => [skill.slug, skill]));
  assert.deepEqual(skills.kubernetes.aliases, ["docker", "k8s", "kube"], "aliases moved from docker to kubernetes");
  assert.deepEqual([skills.docker.active, skills.docker.merged_into], [false, "kubernetes"]);
  assert.equal((await send(app, "POST", "/draft/skills/docker/merge", { into: "java" })).body.code, "skill_inactive");
  assert.equal((await send(app, "POST", "/draft/skills/java/merge", {})).body.code, "invalid_merge");
  const retired = await send(app, "POST", "/draft/skills/bun/retire");
  assert.equal(retired.body.data.draft.skills.find((skill) => skill.slug === "bun").active, false);
  assert.equal(retired.body.data.draft.skills.length, 4, "retire keeps every skill (3 + bun): nothing is deleted");
}));

test("no route deletes a skill", () => withApp(async ({ app }) => {
  await send(app, "POST", "/draft");
  for (const [method, path] of [["DELETE", "/draft/skills/java"], ["DELETE", "/skills/java"], ["PUT", "/draft/skills/java"]]) {
    assert.equal((await app.call(method, `${BASE}${path}`, { body: {} })).status, 404, `${method} ${path}`); // Express's own HTML 404
  }
  assert.equal((await send(app, "GET", "")).body.data.draft.skills.length, 3);
}));

test("publish: the draft becomes the live version with the hash of its content; the old one is retired and never changes", () => withApp(async ({ app, store }) => {
  await send(app, "POST", "/draft");
  assert.equal((await send(app, "POST", "/draft/publish")).body.code, "no_changes", "an untouched draft is not a new version");
  await send(app, "PATCH", "/draft/skills/kubernetes", { aliases: ["k8s", "kube"] });
  const published = await send(app, "POST", "/draft/publish");
  assert.equal(published.status, 200);
  const id = published.body.data.published.id;
  assert.equal(id, catalogId({ skills: published.body.data.published.skills }));
  assert.notEqual(id, V1.id);
  assert.equal(store.pointer, id, "the setting skills.catalog_version follows");
  const overview = (await send(app, "GET", "")).body.data;
  assert.deepEqual([overview.published.id, overview.draft], [id, null]);
  assert.deepEqual(overview.versions.map((version) => version.status).sort(), ["published", "retired"]);
  // published versions are immutable: there is no draft to edit any more and the old content is exactly what it was
  assert.equal((await send(app, "PATCH", "/draft/skills/kubernetes", { aliases: ["x"] })).body.code, "no_draft");
  assert.deepEqual(store.rows.find((row) => row.id === V1.id).content, V1_CONTENT);
}));

test("internal: published and retired versions by id with the internal token; a draft, an unknown id or no token is refused", () => withApp(async ({ app, store }) => {
  const get = (id, headers) => fetch(`${app.base}/api/users/internal/skill-catalog/${id}`, { headers });
  const token = { "x-internal-service-token": process.env.INTERNAL_SERVICE_TOKEN };
  assert.equal((await get(V1.id)).status, 401);
  assert.equal((await get(V1.id, { authorization: "Bearer x" })).status, 401);
  const found = await get(V1.id, token);
  assert.deepEqual(await found.json(), { id: V1.id, status: "published", content: V1_CONTENT });
  assert.equal((await get("b".repeat(64), token)).status, 404);
  assert.equal((await get("not-a-hash", token)).status, 404);
  await send(app, "POST", "/draft");
  assert.equal((await get(store.rows.find((row) => row.status === "draft").id, token)).status, 404, "a draft is never served: its content still changes");
  await send(app, "PATCH", "/draft/skills/docker", { aliases: ["dkr"] });
  await send(app, "POST", "/draft/publish");
  assert.equal((await (await get(V1.id, token)).json()).status, "retired");
}));

test("no published version yet: a draft cannot be created", () => withApp(async ({ app }) => {
  assert.equal((await send(app, "POST", "/draft")).body.code, "no_published_version");
  assert.deepEqual((await send(app, "GET", "")).body.data.published, null);
}, { first: null }));
