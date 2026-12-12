// CV Studio live preview: A4 scaling, click-target values, side pane names.
import test from "node:test";
import assert from "node:assert/strict";
import { A4_WIDTH_PX, SIDE_PANES, editorItemDomId, parsePick, pickValue, previewScale } from "../../src/utils/resume-studio/live-preview-model.js";

test("previewScale fits A4 into the pane, never enlarges, never collapses", () => {
  assert.equal(previewScale(A4_WIDTH_PX), 1);
  assert.equal(previewScale(2000), 1);
  assert.equal(previewScale(A4_WIDTH_PX / 2), 0.5);
  assert.equal(previewScale(50), 0.3);
  for (const bad of [0, -10, NaN, undefined, Infinity]) assert.equal(previewScale(bad), 1);
});

test("pickValue and parsePick round-trip section and item", () => {
  assert.deepEqual(parsePick(pickValue("basics")), { section: "basics", itemId: null });
  assert.deepEqual(parsePick(pickValue("experience", "exp-1")), { section: "experience", itemId: "exp-1" });
  assert.deepEqual(parsePick("skills:a:b"), { section: "skills", itemId: "a:b" });
  assert.deepEqual(parsePick("awards:"), { section: "awards", itemId: null });
  for (const bad of [null, undefined, "", ":x", 42]) assert.equal(parsePick(bad), null);
});

test("editor item ids and side panes", () => {
  assert.equal(editorItemDomId("education", "e1"), "cv-edit-education-e1");
  assert.deepEqual(SIDE_PANES, ["review", "preview"]); // review first: the default pane
});
