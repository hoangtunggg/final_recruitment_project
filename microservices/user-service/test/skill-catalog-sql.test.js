// The skill catalog on a REAL Postgres (needs TEST_DATABASE_URL; skipped otherwise): migration 003 and its indexes, seeding v1, the
// draft -> published transaction with the `skills.catalog_version` pointer and its history, and two admins racing.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { url, createSchema } = require("../test-support/postgres-schema");
const { buildV1, V1_ID } = require("../scripts/seed-skill-catalog-v1");
const store = require("../src/skill-catalog-store");

const skip = !url && "TEST_DATABASE_URL not set";
const BASE = "/settings/skill-catalog";
const USER = "11111111-1111-4111-8111-111111111111";

async function withApp(run, { seed = true } = {}) {
  const { pool, drop } = await createSchema();
  const v1 = buildV1();
  if (seed) await store.seedPublished(pool, { ...v1, requestId: "seed-test" });
  const app = await startApp(pool);
  const send = async (method, path, body) => { const response = await app.call(method, `${BASE}${path}`, { body }); return { status: response.status, body: await response.json() }; };
  try { await run({ pool, app, send, v1 }); } finally { await app.stop(); await drop(); }
}
const rows = async (pool) => (await pool.query("SELECT id, status, based_on, published_by FROM skill_catalog_versions ORDER BY created_at, id")).rows;
const pointer = async (pool) => (await pool.query("SELECT value, version FROM system_settings WHERE category = 'skills.catalog_version'")).rows[0];
const catalogHistory = async (pool) => (await pool.query("SELECT action, old_value, new_value, changed_by, request_id FROM system_settings_history WHERE key = 'skills.catalog_version' ORDER BY id")).rows;

test("migration: at most one draft and one published row, a draft id and status go together, published rows carry published_at", { skip }, async () => {
  const { pool, drop } = await createSchema();
  const insert = (id, status, publishedAt = null) => pool.query("INSERT INTO skill_catalog_versions (id, status, content, published_at) VALUES ($1, $2, '{\"skills\":[]}', $3)", [id, status, publishedAt]);
  try {
    await insert("draft-1", "draft");
    await assert.rejects(insert("draft-2", "draft"), { code: "23505" }, "second draft");
    await insert("a".repeat(64), "published", new Date());
    await assert.rejects(insert("b".repeat(64), "published", new Date()), { code: "23505" }, "second published");
    await insert("c".repeat(64), "retired", new Date());
    await insert("d".repeat(64), "retired", new Date()); // any number of retired
    await assert.rejects(insert("e".repeat(64), "draft"), { code: "23514" }, "a hash id is not a draft id");
    await assert.rejects(insert("draft-3", "retired", new Date()), { code: "23514" }, "a draft id is not a published id");
    await assert.rejects(insert("f".repeat(64), "published"), { code: "23514" }, "published without published_at");
    await assert.rejects(insert("g".repeat(64), "archived", new Date()), { code: "23514" }, "unknown status");
  } finally { await drop(); }
});

test("seed: v1 is published under the file's hash, the pointer setting and its history row follow, a second run does nothing", { skip }, () => withApp(async ({ pool, v1 }) => {
  assert.equal(v1.id, V1_ID);
  assert.deepEqual((await rows(pool)).map((row) => [row.id, row.status]), [[V1_ID, "published"]]);
  assert.deepEqual((await pointer(pool)), { value: { v: V1_ID }, version: 1 });
  assert.deepEqual((await catalogHistory(pool)).map((row) => [row.action, row.old_value, row.new_value]), [["set", null, { v: V1_ID }]]);
  assert.deepEqual(await store.seedPublished(pool, { ...v1, requestId: "again" }), { seeded: false, id: V1_ID });
  assert.equal((await catalogHistory(pool)).length, 1);
  const stored = await store.getVersion(pool, V1_ID);
  assert.deepEqual(stored.content, v1.content, "162 skills survive the jsonb round trip");
}));

test("publish: new id = hash of the content, old version retired and untouched, pointer + history written together", { skip }, () => withApp(async ({ pool, send, v1 }) => {
  assert.equal((await send("POST", "/draft")).status, 201);
  assert.equal((await send("POST", "/draft/publish")).body.code, "no_changes", "same content as v1 is not a new version");
  const edit = await send("PATCH", "/draft/skills/kubernetes", { aliases: ["k8s", "kube", "kubernetes cluster"] });
  assert.equal(edit.status, 200);
  assert.equal((await send("PATCH", "/draft/skills/docker", { aliases: ["K8S"] })).body.details.owner, "kubernetes");
  const published = await send("POST", "/draft/publish");
  assert.equal(published.status, 200);
  const id = published.body.data.published.id;
  assert.match(id, /^[0-9a-f]{64}$/);
  const byStatus = Object.fromEntries((await rows(pool)).map((row) => [row.status, row]));
  assert.deepEqual([byStatus.retired.id, byStatus.published.id, byStatus.published.based_on, byStatus.published.published_by], [V1_ID, id, V1_ID, USER]);
  assert.deepEqual(await store.getVersion(pool, V1_ID), { id: V1_ID, status: "retired", content: v1.content }, "v1 is exactly as it was");
  assert.deepEqual(await pointer(pool), { value: { v: id }, version: 2 });
  const history = await catalogHistory(pool);
  assert.deepEqual([history[1].old_value, history[1].new_value, history[1].changed_by], [{ v: V1_ID }, { v: id }, USER]);
  assert.equal((await send("GET", "")).body.data.draft, null);
  assert.equal((await send("PATCH", "/draft/skills/kubernetes", { aliases: [] })).body.code, "no_draft");
}));

test("undoing a change makes the older version live again instead of adding a duplicate id", { skip }, () => withApp(async ({ pool, send }) => {
  const publish = async (aliases) => {
    if ((await send("GET", "")).body.data.draft === null) await send("POST", "/draft");
    await send("PATCH", "/draft/skills/kubernetes", { aliases });
    return send("POST", "/draft/publish");
  };
  const v2 = (await publish(["k8s"])).body.data.published.id;
  const v3 = (await publish(["kube"])).body.data.published.id;
  const again = await publish(["k8s"]);
  assert.equal(again.body.data.published.id, v2, "same content, same id");
  assert.notEqual(v3, v2);
  assert.deepEqual((await rows(pool)).map((row) => row.status).sort(), ["published", "retired", "retired"]);
  assert.equal((await pointer(pool)).value.v, v2);
}));

test("two admins publishing the same draft at once: one wins, the other is told there is no draft", { skip }, () => withApp(async ({ pool, send }) => {
  await send("POST", "/draft");
  await send("POST", "/draft/skills", { slug: "bun", name: "Bun", group: "backend" });
  const [one, two] = await Promise.all([send("POST", "/draft/publish"), send("POST", "/draft/publish")]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409]);
  assert.equal([one, two].find((result) => result.status === 409).body.code, "no_draft");
  assert.deepEqual((await rows(pool)).map((row) => row.status).sort(), ["published", "retired"]);
}));

test("a rejected edit writes nothing; the settings routes cannot move or reset the pointer", { skip }, () => withApp(async ({ pool, app, send }) => {
  await send("POST", "/draft");
  const before = (await pool.query("SELECT content FROM skill_catalog_versions WHERE status = 'draft'")).rows[0].content;
  assert.equal((await send("POST", "/draft/skills/java/merge", { into: "nope" })).status, 404);
  assert.deepEqual((await pool.query("SELECT content FROM skill_catalog_versions WHERE status = 'draft'")).rows[0].content, before);
  const put = await app.call("PUT", "/settings/runtime", { body: { changes: [{ key: "skills.catalog_version", value: "f".repeat(64), version: 1 }] } });
  assert.deepEqual([put.status, (await put.json()).details], [400, [{ key: "skills.catalog_version", reason: "read_only" }]]);
  const reset = await app.call("POST", "/settings/runtime/reset", { body: { keys: ["skills.catalog_version"] } });
  assert.equal(reset.status, 400);
  assert.equal((await pointer(pool)).value.v, V1_ID);
}));
