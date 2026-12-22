// Unit tests for the roadmap page logic (spec 016 US6): checkpoints and the whole-track map. `npm run test:unit`.
import assert from "node:assert/strict";
import test from "node:test";
import { buildCheckpoints, stageTitleText } from "../../src/components/interview/roadmap/roadmap-checkpoints.js";
import { buildTrackMap } from "../../src/components/interview/roadmap/roadmap-track-map.js";
import { buildRoadmapView, detailIdsToOpen, MAX_DETAILS } from "../../src/components/interview/roadmap/learning-roadmap-view.js";

const SOURCE_AT = "2026-12-05T10:00:00Z";
const entry = (score, startedAt, phase = "technical") => ({ session_id: startedAt, started_at: startedAt, score, phase });

const stages = [
  {
    title: "Củng cố bất đồng bộ",
    items: [
      { topic: "Bất đồng bộ, Promise và async/await", topic_ref: "node.core.async-promises", kind: "technical" },
      { topic: "Event loop của Node.js", topic_ref: "node.core.event-loop", kind: "technical" },
      { topic: "Chuẩn bị trình bày dự án và kinh nghiệm", topic_ref: null, kind: "presentation" },
    ],
  },
  { title: "Chỉ trình bày", items: [{ topic: "Trình bày lại", kind: "presentation" }] },
  { title: "Mở rộng", items: [{ topic: "ORM, transaction và migration", topic_ref: "node.data.orm", kind: "untested" }] },
];

const history = new Map([
  ["Bất đồng bộ, Promise và async/await", [entry(0, "2026-12-01T10:00:00Z"), entry(6.7, SOURCE_AT)]], // between ALMOST_SCORE (6) and PASS_SCORE (6.875)
  ["Event loop của Node.js", [entry(6.4, SOURCE_AT)]],
  ["Giới thiệu bản thân", [entry(7.5, SOURCE_AT, "intro")]],
]);

test("presentation items leave the numbered path and stages renumber without gaps", () => {
  const { checkpoints, extras } = buildCheckpoints(stages, [], [], history, SOURCE_AT);
  assert.deepEqual(checkpoints.map((cp) => cp.item.topic), [
    "Bất đồng bộ, Promise và async/await", "Event loop của Node.js", "ORM, transaction và migration",
  ]);
  assert.deepEqual(checkpoints.map((cp) => cp.stageNumber), [1, 1, 2]);
  assert.deepEqual(checkpoints.map((cp) => cp.firstOfStage), [true, false, true]);
  assert.equal(extras.length, 2);
  assert.deepEqual(extras.map((cp) => cp.index), [3, 4]);
  assert.ok(extras.every((cp) => cp.extra));
});

test("the roadmap's own session never ticks a checkpoint; a later passing session does", () => {
  const same = buildCheckpoints(stages, [], [], history, SOURCE_AT);
  assert.notEqual(same.extras[0].status, "done"); // intro scored 7.5 in the source session itself
  assert.equal(same.doneCount, 0);
  assert.equal(same.currentIndex, 0);

  const later = new Map(history);
  later.set("Event loop của Node.js", [entry(6.4, SOURCE_AT), entry(8, "2026-12-07T10:00:00Z")]);
  const next = buildCheckpoints(stages, [], [], later, SOURCE_AT);
  assert.equal(next.checkpoints[1].status, "done");
  assert.equal(next.doneCount, 1);
});

test("roadmap_progress done still ticks; no source time means scores alone never tick", () => {
  const progress = [{ topic_ref: "node.core.async-promises", status: "done" }];
  assert.equal(buildCheckpoints(stages, [], progress, history, SOURCE_AT).checkpoints[0].status, "done");
  const pass = new Map([["Event loop của Node.js", [entry(9, SOURCE_AT)]]]);
  assert.notEqual(buildCheckpoints(stages, [], [], pass, null).checkpoints[1].status, "done");
});

test("track map lists every track topic by category with status, plan flag and market share", () => {
  const trackTopics = [
    { topic_ref: "node.core.event-loop", title: "Event loop của Node.js", category: "Backend" },
    { topic_ref: "node.core.async-promises", title: "Bất đồng bộ, Promise và async/await", category: "Backend" },
    { topic_ref: "node.data.orm", title: "ORM, transaction và migration", category: "Database" },
    { topic_ref: "node.data.redis", title: "Redis", category: "Database" },
  ];
  const strong = new Map(history);
  strong.set("Redis", [entry(8, SOURCE_AT)]);
  const skillGroups = [{ key: "node.data.orm", label: "ORM, transaction và migration", group: "untested", market_share: 0.42 }];
  const items = buildCheckpoints(stages, [], [], strong, SOURCE_AT).checkpoints.map((cp) => cp.item);
  const map = buildTrackMap(trackTopics, strong, skillGroups, items);

  assert.equal(map.complete, true);
  assert.deepEqual(map.groups.map((g) => g.category), ["Backend", "Database"]);
  const byTitle = Object.fromEntries(map.groups.flatMap((g) => g.topics).map((t) => [t.title, t]));
  assert.equal(byTitle["Event loop của Node.js"].status, "almost");
  assert.equal(byTitle["Bất đồng bộ, Promise và async/await"].status, "almost");
  assert.equal(byTitle["Redis"].status, "done");
  assert.equal(byTitle["ORM, transaction và migration"].status, "untested");
  assert.equal(byTitle["ORM, transaction và migration"].marketShare, 0.42);
  assert.equal(byTitle["ORM, transaction và migration"].inPlan, true);
  assert.equal(byTitle["Redis"].inPlan, false);
  assert.deepEqual(map.counts, { total: 4, done: 1, almost: 2, work: 0, untested: 1 });
});

test("old reports without track_topics fall back to interviewed topics + skill_groups, never the intro", () => {
  const skillGroups = [
    { key: "node.data.orm", label: "ORM, transaction và migration", group: "untested" },
    { key: "x", label: "Ngoài danh mục", group: "out_of_catalog" },
  ];
  const map = buildTrackMap([], history, skillGroups, []);
  assert.equal(map.complete, false);
  const titles = map.groups.flatMap((g) => g.topics).map((t) => t.title);
  assert.deepEqual(titles, ["Bất đồng bộ, Promise và async/await", "Event loop của Node.js", "ORM, transaction và migration"]);
  assert.equal(map.counts.work, 0);
});

test("passed topics lose the plan flag, plan match is exact, CV mark only next to a score", () => {
  const trackTopics = [
    { topic_ref: "a", title: "Redis", category: "Database" },
    { topic_ref: "b", title: "Redis caching", category: "Database" },
    { topic_ref: "c", title: "Kafka", category: "Backend" },
    { topic_ref: "d", title: "Docker", category: "Backend" },
  ];
  const scores = new Map([["Redis", [entry(8, SOURCE_AT)]], ["Kafka", [entry(4, SOURCE_AT)]]]);
  const skillGroups = [
    { key: "c", label: "Kafka", group: "cv_claimed_weak" },
    { key: "d", label: "Docker", group: "cv_claimed_weak" },
  ];
  const plan = [{ topic: "Redis", kind: "technical" }, { topic: "Kafka", topic_ref: "c", kind: "technical" }];
  const byTitle = Object.fromEntries(
    buildTrackMap(trackTopics, scores, skillGroups, plan).groups.flatMap((g) => g.topics).map((t) => [t.title, t])
  );
  assert.equal(byTitle["Redis"].status, "done");
  assert.equal(byTitle["Redis"].inPlan, false); // passed in the roadmap's own session: no flag
  assert.equal(byTitle["Redis caching"].inPlan, false); // "Redis" must not flag "Redis caching"
  assert.equal(byTitle["Kafka"].inPlan, true);
  assert.equal(byTitle["Kafka"].cvClaimed, true);
  assert.equal(byTitle["Docker"].status, "untested");
  assert.equal(byTitle["Docker"].cvClaimed, false); // never "shaky" next to "not interviewed yet"
});

test("a roadmap with only presentation items has no path checkpoint and selects the first extra", () => {
  const only = [{ title: "Trình bày", items: [{ topic: "Chuẩn bị trình bày dự án", kind: "presentation" }] }];
  const { checkpoints, extras, currentIndex } = buildCheckpoints(only, [], [], new Map(), SOURCE_AT);
  assert.equal(checkpoints.length, 0);
  assert.equal(currentIndex, -1);
  assert.equal(extras[0].index, 0); // Math.max(currentIndex, 0) selects it
});

test("stage titles drop the agent's own 'Giai đoạn N:' prefix", () => {
  assert.equal(stageTitleText("Giai đoạn 1: Nền tảng OOP và HashMap"), "Nền tảng OOP và HashMap");
  assert.equal(stageTitleText("Stage 2 - Concurrency"), "Concurrency");
  assert.equal(stageTitleText("Củng cố bất đồng bộ"), "Củng cố bất đồng bộ");
  assert.equal(stageTitleText(null), "");
});

// --- Per-track roadmaps: a candidate who practised two positions (spec 016 US6) ---
const roadmapReport = (topic, score) => ({
  overall: { score },
  study_plan: [{ topic }],
  topics: [{ title: topic, score, phase: "technical" }],
});
const session = (id, track, startedAt, report) => ({ session_id: id, track, started_at: startedAt, has_report: true, report });

test("two tracks: newest roadmap's track is the default, the other stays selectable with its own history", () => {
  const details = [
    session("java-1", "java_backend", "2026-12-20T10:00:00Z", roadmapReport("Spring Boot", 5)),
    session("ai-2", "ai_engineer", "2026-12-18T10:00:00Z", roadmapReport("RAG", 6)),
    session("ai-1", "ai_engineer", "2026-12-15T10:00:00Z", roadmapReport("RAG", 4)),
  ];
  const list = details.map((item) => ({ ...item, report: undefined }));

  const java = buildRoadmapView(list, details);
  assert.deepEqual(java.tracks, ["java_backend", "ai_engineer"]);
  assert.equal(java.track, "java_backend");
  assert.equal(java.source.session_id, "java-1");
  assert.deepEqual(java.scoreTrend, [5]);
  assert.equal(java.topicHistory.has("RAG"), false);

  const ai = buildRoadmapView(list, details, "ai_engineer");
  assert.equal(ai.track, "ai_engineer");
  assert.equal(ai.source.session_id, "ai-2");
  assert.deepEqual(ai.scoreTrend, [4, 6]);
  assert.deepEqual(ai.topicHistory.get("RAG").map((e) => e.score), [4, 6]);

  // unknown track falls back to the default instead of an empty page
  assert.equal(buildRoadmapView(list, details, "nope").track, "java_backend");
});

test("a track whose sessions have no roadmap (ended in the intro) gets no tab", () => {
  const details = [
    session("go-1", "golang_backend", "2026-12-21T10:00:00Z", { overall: { score: 3 }, topics: [] }),
    session("ai-1", "ai_engineer", "2026-12-15T10:00:00Z", roadmapReport("RAG", 4)),
  ];
  const view = buildRoadmapView(details, details);
  assert.deepEqual(view.tracks, ["ai_engineer"]);
  assert.equal(view.track, "ai_engineer");
});

test("ids to open: newest sessions per track, so many sessions of one track never hide the other", () => {
  const list = [
    ...Array.from({ length: 10 }, (_, i) => ({ session_id: `j${i}`, track: "java_backend", has_report: true })),
    { session_id: "unfinished", track: "ai_engineer", has_report: false },
    { session_id: "a0", track: "ai_engineer", has_report: true },
  ];
  const ids = detailIdsToOpen(list);
  assert.equal(ids.filter((id) => id.startsWith("j")).length, MAX_DETAILS);
  assert.ok(ids.includes("a0"));
  assert.ok(!ids.includes("unfinished"));
  assert.equal(detailIdsToOpen(list, 8, 3).length, 3); // total cap
});
