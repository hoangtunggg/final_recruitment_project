// CV Studio review issues: which part of the CV an issue points at, shown on the card and used to jump to the editor.
import test from "node:test";
import assert from "node:assert/strict";
import { issueLocation, issueTarget } from "../../src/utils/resume-studio/issue-location.js";

const resume = {
  basics: { name: "A" },
  experience: [
    { id: "exp_1", bullets: [{ id: "exp_1_b1", text: "x" }] },
    { id: "exp_2", bullets: [{ id: "exp_2_b1", text: "y" }, { id: "exp_2_b2", text: "z" }] },
  ],
  skills: [{ id: "sk_1", items: ["Python"] }],
};

test("issueTarget prefers the issue's own target, then its suggestion's, else null", () => {
  const own = { section: "experience", item_id: "exp_1", bullet_id: null, field: "bullets" };
  const viaSuggestion = { section: "projects", item_id: "p_1", bullet_id: "p_1_b1", field: "text" };
  assert.deepEqual(issueTarget({ target: own, suggestion: { target: viaSuggestion } }), own);
  assert.deepEqual(issueTarget({ target: null, suggestion: { target: viaSuggestion } }), viaSuggestion);
  assert.equal(issueTarget({ target: null, suggestion: null }), null);
  assert.equal(issueTarget({ target: { item_id: "x" } }), null);
  assert.equal(issueTarget(null), null);
});

test("issueLocation gives 1-based item and bullet positions in the current CV", () => {
  assert.deepEqual(issueLocation({ section: "experience", item_id: "exp_2", bullet_id: "exp_2_b2", field: "text" }, resume), {
    section: "experience", itemId: "exp_2", bulletId: "exp_2_b2", itemIndex: 2, bulletIndex: 2,
  });
  assert.deepEqual(issueLocation({ section: "skills", item_id: "sk_1", bullet_id: null }, resume), {
    section: "skills", itemId: "sk_1", bulletId: null, itemIndex: 1, bulletIndex: null,
  });
});

test("issueLocation falls back to the section when the item or bullet is gone or absent", () => {
  assert.deepEqual(issueLocation({ section: "experience", item_id: "exp_9", bullet_id: "exp_9_b1" }, resume), {
    section: "experience", itemId: null, bulletId: null, itemIndex: null, bulletIndex: null,
  });
  assert.deepEqual(issueLocation({ section: "experience", item_id: "exp_1", bullet_id: "gone" }, resume).bulletIndex, null);
  assert.deepEqual(issueLocation({ section: "basics", item_id: null, bullet_id: null, field: "summary" }, resume), {
    section: "basics", itemId: null, bulletId: null, itemIndex: null, bulletIndex: null,
  });
  assert.equal(issueLocation(null, resume), null);
  assert.equal(issueLocation({ section: "experience", item_id: "exp_1" }, null).itemIndex, null);
});
