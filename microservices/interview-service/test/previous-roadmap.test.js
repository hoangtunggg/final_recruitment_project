// previous-roadmap.js with a fake pool that applies the same rules as PREVIOUS_SQL (same user + track, other session,
// report has roadmap_stages, finalized, newest first) and, end to end, forward() against a local HTTP server standing
// in for ai-service: what the gateway sends upstream is what these tests check.
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const express = require("express");
const { forward } = require("../src/upstream-proxy");
const { itemsFromStages, loadPreviousRoadmap, buildFinalizeUpstream, MAX_ITEMS } = require("../src/previous-roadmap");

const STAGES = [
  { title: "Giai doan 1", items: [
    { topic: "Rollback rules", topic_ref: "java.spring.transaction" },
    { topic: "Khong co topic_ref" },
    { topic: "Consumer group", topic_ref: "java.messaging.kafka" },
  ] },
  { title: "Giai doan 2", items: [{ topic: "HashMap", topic_ref: "java.core.collections-hashmap" }] },
];
const row = (id, over = {}) => ({
  session_id: id, user_id: "u1", track: "java_backend", finalized_at: "2026-11-30T10:00:00Z",
  report: { roadmap_stages: STAGES }, ...over,
});

function fakePool(rows, { fail = false } = {}) {
  return {
    calls: [],
    async query(sql, [sessionId, userId]) {
      this.calls.push({ sql, sessionId, userId });
      if (fail) throw new Error("db down");
      const cur = rows.find((r) => r.session_id === sessionId && r.user_id === userId);
      const found = cur ? rows
        .filter((p) => p.user_id === cur.user_id && p.track === cur.track && p.session_id !== cur.session_id
          && p.report && "roadmap_stages" in p.report && p.finalized_at)
        .sort((a, b) => (a.finalized_at < b.finalized_at ? 1 : -1))
        .slice(0, 1) : [];
      return { rows: found.map((p) => ({ session_id: p.session_id, stages: p.report.roadmap_stages })) };
    },
  };
}

test("itemsFromStages builds s{stage}i{index} ids from items with a valid topic_ref only", () => {
  assert.deepEqual(itemsFromStages(STAGES), [
    { item_id: "s1i1", topic_ref: "java.spring.transaction", title: "Rollback rules" },
    { item_id: "s1i3", topic_ref: "java.messaging.kafka", title: "Consumer group" },
    { item_id: "s2i1", topic_ref: "java.core.collections-hashmap", title: "HashMap" },
  ]);
});

test("itemsFromStages drops malformed refs, clips the title, caps at 12 and survives garbage", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ topic: "t".repeat(400), topic_ref: `java.topic-${i}` }));
  const out = itemsFromStages([{ items: [{ topic_ref: "Java Spring" }, { topic_ref: "java" }, { topic_ref: 5 }, ...items] }]);
  assert.equal(out.length, MAX_ITEMS);
  assert.equal(out[0].title.length, 150);
  for (const garbage of [undefined, null, "x", {}, [null, 1, { items: "no" }]]) assert.deepEqual(itemsFromStages(garbage), []);
});

test("loadPreviousRoadmap takes the newest finalized report of the same user and track", async () => {
  const pool = fakePool([
    row("now", { report: null, finalized_at: null }),
    row("old", { finalized_at: "2026-11-01T10:00:00Z" }),
    row("new", { finalized_at: "2026-11-20T10:00:00Z" }),
  ]);
  const previous = await loadPreviousRoadmap(pool, "now", "u1");
  assert.equal(previous.session_id, "new");
  assert.equal(previous.items.length, 3);
  assert.deepEqual(pool.calls[0].sql.includes("LIMIT 1") && pool.calls[0].sql.includes("roadmap_stages"), true);
});

test("another user, another track, an old report without roadmap_stages or an unfinished one are not used", async () => {
  const pool = fakePool([
    row("now"),
    row("other-user", { user_id: "u2" }),
    row("other-track", { track: "python_backend" }),
    row("pre-016", { report: { overall: { score: 8 } } }),
    row("unfinished", { finalized_at: null }),
  ]);
  assert.equal(await loadPreviousRoadmap(pool, "now", "u1"), null);
  assert.equal(await loadPreviousRoadmap(pool, "now", "u2"), null); // u2 does not own "now"
});

test("refs and session ids longer than ai-service accepts are skipped, never sent (they would 422 the finalize)", async () => {
  const longRef = `java.${"a".repeat(120)}`;
  const stages = [{ items: [{ topic: "x", topic_ref: longRef }, { topic: "ok", topic_ref: "java.ok" }] }];
  assert.deepEqual(itemsFromStages(stages).map((i) => i.topic_ref), ["java.ok"]);
  const pool = fakePool([row("now"), row("p".repeat(65))]);
  assert.equal(await loadPreviousRoadmap(pool, "now", "u1"), null);
  const fits = fakePool([row("now"), row("p".repeat(64))]);
  assert.equal((await loadPreviousRoadmap(fits, "now", "u1")).session_id.length, 64);
});

test("a previous report whose roadmap has no usable item gives no previous_roadmap", async () => {
  const pool = fakePool([row("now"), row("prev", { report: { roadmap_stages: [{ items: [{ topic: "x" }] }] } })]);
  assert.equal(await loadPreviousRoadmap(pool, "now", "u1"), null);
});

const FAKE = { session_id: "fake", items: [{ item_id: "s9i9", topic_ref: "java.fake.topic", title: "forged" }] };
const BODY = { session_id: "now", end_reason: "plan_complete", duration_s: 60, answers: [{ turn_number: 1 }], previous_roadmap: FAKE };

test("buildFinalizeUpstream drops the browser previous_roadmap and answers; no stored roadmap means no field", async () => {
  const { answers, upstreamBody } = await buildFinalizeUpstream(fakePool([row("now")]), BODY, "u1");
  assert.deepEqual(answers, [{ turn_number: 1 }]);
  assert.deepEqual(upstreamBody, { session_id: "now", end_reason: "plan_complete", duration_s: 60 });
});

test("buildFinalizeUpstream sends the roadmap built from the database, never the browser one", async () => {
  const pool = fakePool([row("now"), row("prev")]);
  const { upstreamBody } = await buildFinalizeUpstream(pool, BODY, "u1");
  assert.equal(upstreamBody.previous_roadmap.session_id, "prev");
  assert.equal(upstreamBody.previous_roadmap.items[0].topic_ref, "java.spring.transaction");
  assert.ok(!JSON.stringify(upstreamBody).includes("forged"));
  const retry = await buildFinalizeUpstream(pool, BODY, "u1");
  assert.deepEqual(retry.upstreamBody, upstreamBody); // a retry gets the same result
});

test("a database error is logged and the finalize still goes, without previous_roadmap", async () => {
  const logged = [];
  const { upstreamBody } = await buildFinalizeUpstream(fakePool([], { fail: true }), BODY, "u1", { error: (...a) => logged.push(a) });
  assert.equal(logged.length, 1);
  assert.deepEqual(upstreamBody, { session_id: "now", end_reason: "plan_complete", duration_s: 60 });
  await buildFinalizeUpstream(fakePool([], { fail: true }), BODY, "u1"); // no logger: still must not throw
});

test("a body that is not an object does not throw", async () => {
  const { answers, upstreamBody } = await buildFinalizeUpstream(fakePool([]), undefined, "u1");
  assert.equal(answers, undefined);
  assert.deepEqual(upstreamBody, {});
});

test("end to end: what reaches the upstream has only the roadmap built from the database", async () => {
  let received;
  const upstream = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => { received = JSON.parse(raw); res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); });
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${upstream.address().port}`;
  process.env.AI_SERVICE_INTERNAL_TOKEN = "secret";
  const pool = fakePool([row("now"), row("prev")]);
  const app = express();
  app.use(express.json());
  app.post("/finalize", async (req, res) => {
    req.body = (await buildFinalizeUpstream(pool, req.body, "u1")).upstreamBody;
    await forward(req, res, "ai", "/api/finalize", { buffer: true });
  });
  const gateway = http.createServer(app);
  await new Promise((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${gateway.address().port}/finalize`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(BODY),
    });
    assert.equal(response.status, 200);
    assert.equal(received.previous_roadmap.session_id, "prev");
    assert.ok(!("answers" in received));
    assert.ok(!JSON.stringify(received).includes("forged"));
  } finally {
    for (const server of [gateway, upstream]) await new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
  }
});
