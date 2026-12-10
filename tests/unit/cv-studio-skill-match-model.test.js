import assert from "node:assert/strict";
import { test } from "node:test";
import { STATUS_ORDER, evidenceTargets, rowAction, skillRows } from "../../src/utils/resume-studio/skill-match-model.js";

const patch = (skill, extra = {}) => ({
  suggestion_status: "ready",
  suggestion: { grounding: "confirmed_skill", confirmations: [{ id: "c1", type: "skill_used", skill }], ...extra },
});
const result = {
  skill_matches: [
    { name: "Node.js", importance: "required", status: "strong", score: 3, max: 3, evidence_ids: ["b1"], related_ids: [] },
    { name: "Docker", importance: "required", status: "weak", score: 1, max: 3, evidence_ids: [], related_ids: ["t1"] },
    { name: "Kafka", importance: "nice_to_have", status: "missing", score: 0, max: 1, evidence_ids: [], related_ids: [] },
  ],
  issues: [
    { id: "i0", category: "content", skill: null },
    { id: "i1", category: "jd", skill: "Docker", ...patch("Docker") },
    { id: "i2", category: "jd", skill: "Kafka", ...patch("Kafka") },
  ],
};

test("skillRows joins issues by skill name and keeps server order", () => {
  const rows = skillRows(result);
  assert.deepEqual(rows.map((r) => r.name), ["Node.js", "Docker", "Kafka"]);
  assert.equal(rows[0].issue, null);
  assert.equal(rows[1].issue.id, "i1");
  assert.equal(rows[1].suggestion.grounding, "confirmed_skill");
  assert.deepEqual(rows[1].relatedIds, ["t1"]);
  assert.deepEqual(rows[0].evidenceIds, ["b1"]);
  assert.deepEqual(skillRows(null), []);
});

test("a suggestion needs confirmed_skill grounding and a skill_used confirmation for that name", () => {
  const mk = (suggestionPatch) => skillRows({
    skill_matches: [result.skill_matches[1]],
    issues: [{ id: "i", category: "jd", skill: "Docker", ...suggestionPatch }],
  })[0];
  assert.equal(mk(patch("Docker", { grounding: "evidence" })).suggestion, null);
  assert.equal(mk(patch("Other")).suggestion, null);
  assert.equal(mk({ suggestion_status: "none", suggestion: null }).suggestion, null);
  assert.equal(mk(patch("Docker")).suggestion !== null, true);
});

test("rowAction matrix: missing never confirms", () => {
  const [strong, weak, missing] = skillRows(result);
  const ok = { applyAllowed: true, conflictDisabled: false };
  assert.equal(rowAction(strong, ok), "none");
  assert.equal(rowAction(weak, ok), "confirm");
  assert.equal(rowAction(weak, { applyAllowed: false, conflictDisabled: false }), "see_issue");
  assert.equal(rowAction(weak, { applyAllowed: true, conflictDisabled: true }), "see_issue");
  assert.equal(rowAction(missing, ok), "see_issue");
  assert.equal(rowAction({ ...missing, suggestion: result.issues[1].suggestion }, ok), "see_issue");
  assert.equal(rowAction({ ...missing, issue: null, suggestion: result.issues[1].suggestion }, ok), "none");
  assert.equal(rowAction({ ...weak, issue: null, suggestion: null }, ok), "none");
});

test("evidenceTargets numbers bullets inside their item and flags removed ids", () => {
  const resume = {
    experience: [{ id: "e1", bullets: [{ id: "b0", text: "a" }, { id: "b1", text: "b" }] }],
    projects: [{ id: "p1", bullets: [{ id: "pb1", text: "c" }] }],
  };
  assert.deepEqual(evidenceTargets(resume, ["b1", "pb1", "gone"]), [
    { id: "b1", section: "experience", itemId: "e1", label: 2, exists: true },
    { id: "pb1", section: "projects", itemId: "p1", label: 1, exists: true },
    { id: "gone", section: null, itemId: null, label: null, exists: false },
  ]);
  assert.deepEqual(evidenceTargets(null, ["x"]), [{ id: "x", section: null, itemId: null, label: null, exists: false }]);
});

test("STATUS_ORDER", () => assert.deepEqual(STATUS_ORDER, ["strong", "weak", "missing"]));
