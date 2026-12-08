// The ai-service /api/finalize fixtures (microservices/contracts/ai-service/, copied from the AI repo where ai-service's
// real responses are checked against the same files) run through the roadmap page's own builders: if ai-service changes
// a field shape, this fails here instead of on staging.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { buildRoadmapView } from "../../src/components/interview/roadmap/learning-roadmap-view.js";
import { buildCheckpoints } from "../../src/components/interview/roadmap/roadmap-checkpoints.js";
import { buildTrackMap } from "../../src/components/interview/roadmap/roadmap-track-map.js";

const dir = new URL("../../microservices/contracts/ai-service/fixtures/", import.meta.url);
const fixtures = Object.fromEntries(
  fs.readdirSync(dir).map((name) => [name.replace(/\.json$/, ""), JSON.parse(fs.readFileSync(new URL(name, dir), "utf8"))])
);

const history = (report, sessionId = "cur", startedAt = "2026-12-08T10:00:00Z") => ({
  session_id: sessionId,
  started_at: startedAt,
  track: report.session.track,
  has_report: true,
  report,
});

const render = (report) => {
  const detail = history(report);
  const view = buildRoadmapView([detail], [detail]);
  const { checkpoints, extras } = buildCheckpoints(view.stages, view.studyPlan, view.progress, view.topicHistory, detail.started_at);
  const planItems = [...checkpoints, ...extras].map((cp) => cp.item);
  return { view, checkpoints, extras, map: buildTrackMap(view.trackTopics, view.topicHistory, view.skillGroups, planItems) };
};

test("every ai-service finalize fixture renders the roadmap page data without throwing", () => {
  assert.ok(Object.keys(fixtures).length >= 4);
  for (const [name, report] of Object.entries(fixtures)) {
    const { view, checkpoints, map } = render(report);
    assert.ok(Array.isArray(view.progress), name);
    assert.equal(view.source?.report, report, name);
    const planned = (report.roadmap_stages || [{ items: report.study_plan }]).flatMap((s) => s.items);
    assert.equal(checkpoints.length, planned.filter((i) => i.kind !== "presentation").length, name);
    assert.ok(map.groups.length > 0, name);
  }
});

test("track_topics gives the full map; a report without it falls back to a partial map", () => {
  const full = render(fixtures["finalize-agent-roadmap"]).map;
  assert.equal(full.complete, true);
  assert.equal(full.counts.total, fixtures["finalize-agent-roadmap"].track_topics.length);
  assert.equal(render(fixtures["finalize-flag-off"]).map.complete, false);
});

test("roadmap_progress items reach the page: a 'done' item is listed as confirmed", () => {
  const report = fixtures["finalize-agent-roadmap-with-progress"];
  const { view } = render(report);
  assert.deepEqual(view.progress, report.roadmap_progress.items);
  const done = report.roadmap_progress.items.filter((i) => i.status === "done").map((i) => i.topic_ref);
  assert.ok(done.length > 0);
  assert.deepEqual(view.achievements.confirmed.map((c) => c.key), done);
});

test("a roadmap_progress sent as a bare list (the 12-08 drift) is ignored, not a crash", () => {
  const report = structuredClone(fixtures["finalize-agent-roadmap-with-progress"]);
  report.roadmap_progress = report.roadmap_progress.items;
  const { view } = render(report);
  assert.deepEqual(view.progress, []);
  assert.deepEqual(view.achievements.confirmed, []);
});
