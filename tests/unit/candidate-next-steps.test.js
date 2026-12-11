import test from "node:test";
import assert from "node:assert/strict";
import { buildCandidateNextSteps } from "../../src/components/dashboard/candidate-next-steps.js";

const NOW = new Date("2026-12-11T12:00:00Z").getTime();
const daysAgo = (n) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();
const ids = (steps) => steps.map((step) => step.id);

test("a brand-new candidate is told to upload a CV, try an interview and apply (max three)", () => {
  const steps = buildCandidateNextSteps({ resumesCount: 0, applicationsCount: 0, history: [], now: NOW });
  assert.deepEqual(ids(steps), ["uploadCv", "firstInterview", "firstApplication"]);
});

test("an unknown history (request failed) adds no interview item", () => {
  const steps = buildCandidateNextSteps({ resumesCount: 1, applicationsCount: 2, history: null, now: NOW });
  assert.deepEqual(steps, []);
});

test("no practice for a week and a last score under the pass mark", () => {
  const history = [
    { started_at: daysAgo(20), has_report: true, score: 8 },
    { started_at: daysAgo(9), has_report: true, score: 5.5 },
  ];
  const steps = buildCandidateNextSteps({ resumesCount: 1, applicationsCount: 1, history, now: NOW });
  assert.deepEqual(steps, [
    { id: "practiceAgain", values: { days: 9 } },
    { id: "followRoadmap", values: { score: 5.5 } },
  ]);
});

test("a recent passing interview and an unfinished newer one need nothing", () => {
  const history = [
    { started_at: daysAgo(1), has_report: false, score: null },
    { started_at: daysAgo(2), has_report: true, score: 7.2 },
  ];
  const steps = buildCandidateNextSteps({ resumesCount: 1, applicationsCount: 1, history, now: NOW });
  assert.deepEqual(steps, []);
});
