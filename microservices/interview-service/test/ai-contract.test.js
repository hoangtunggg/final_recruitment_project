// Contract with ai-service /api/finalize (both repos test the same files). Schemas and fixtures are copied from the AI
// repo into microservices/contracts/ai-service/ (see source.json there): ai-service checks its real responses against
// them, this file checks that what interview-service SENDS (previous_roadmap) and READS back from a saved report fit them.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const {
  itemsFromStages,
  buildFinalizeUpstream,
  MAX_ITEMS,
  TITLE_MAX,
  SESSION_ID_MAX,
  TOPIC_REF_MAX,
  TOPIC_REF,
} = require("../src/previous-roadmap");

const CONTRACTS = path.join(__dirname, "..", "..", "contracts", "ai-service");
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(CONTRACTS, ...parts), "utf8"));
const request = readJson("schemas", "finalize-request.schema.json");
const block = request.$defs.PreviousRoadmap;
const item = request.$defs.PreviousRoadmapItem;
const fixtures = fs
  .readdirSync(path.join(CONTRACTS, "fixtures"))
  .map((name) => ({ name, report: readJson("fixtures", name) }));

test("limits mirrored in previous-roadmap.js equal ai-service's request schema (else ai-service answers 422)", () => {
  assert.strictEqual(MAX_ITEMS, block.properties.items.maxItems);
  assert.strictEqual(SESSION_ID_MAX, block.properties.session_id.maxLength);
  assert.strictEqual(TITLE_MAX, item.properties.title.maxLength);
  assert.strictEqual(TOPIC_REF_MAX, item.properties.topic_ref.maxLength);
  assert.strictEqual(TOPIC_REF.source, item.properties.topic_ref.pattern);
  assert.ok(item.properties.item_id.maxLength >= "s3i4".length);
});

test("previous_roadmap built from each saved report fits the request schema exactly (no extra keys)", () => {
  const allowed = new Set(Object.keys(item.properties));
  const pattern = new RegExp(item.properties.topic_ref.pattern);
  let withRoadmap = 0;
  for (const { name, report } of fixtures) {
    const items = itemsFromStages(report.roadmap_stages);
    if (report.roadmap_stages) withRoadmap += 1;
    assert.ok(items.length <= MAX_ITEMS, name);
    for (const entry of items) {
      assert.deepStrictEqual(Object.keys(entry).filter((key) => !allowed.has(key)), [], name);
      for (const key of item.required) assert.ok(entry[key], `${name}: ${key}`);
      assert.match(entry.topic_ref, pattern, name);
      assert.ok(entry.item_id.length <= item.properties.item_id.maxLength, name);
      assert.ok(entry.title.length <= TITLE_MAX, name);
    }
  }
  assert.ok(withRoadmap >= 2, "fixtures should include reports with roadmap_stages");
});

test("the agent fixture's roadmap becomes the next finalize's previous_roadmap", async () => {
  const report = fixtures.find((f) => f.name === "finalize-agent-roadmap.json").report;
  const pool = { query: async () => ({ rows: [{ session_id: "prev-1", stages: report.roadmap_stages }] }) };
  const body = { session_id: "next-1", end_reason: "plan_complete", duration_s: 60, answers: [], previous_roadmap: { forged: 1 } };
  const { upstreamBody } = await buildFinalizeUpstream(pool, body, "user-1");
  assert.deepStrictEqual(Object.keys(upstreamBody.previous_roadmap).sort(), ["items", "session_id"]);
  assert.deepStrictEqual(
    upstreamBody.previous_roadmap.items.map((i) => i.topic_ref),
    report.roadmap_stages.flatMap((s) => s.items.map((i) => i.topic_ref)).filter((ref) => TOPIC_REF.test(ref || ""))
  );
});

test("roadmap_progress in a finalize response is an object with items[], never a list", () => {
  const withProgress = fixtures.filter((f) => "roadmap_progress" in f.report);
  assert.ok(withProgress.length >= 2);
  for (const { name, report } of withProgress) {
    assert.ok(!Array.isArray(report.roadmap_progress), name);
    assert.ok(Array.isArray(report.roadmap_progress.items), name);
    for (const entry of report.roadmap_progress.items) {
      assert.ok(["done", "not_yet", "not_rechecked"].includes(entry.status), `${name}: ${entry.status}`);
    }
  }
});
