import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_SNAPSHOTS, createSnapshotStack, createStaleGuard } from "../../src/hooks/studio-guards.js";
import { STUDIO_KEY, clearStudioQueries, studioKeysFor } from "../../src/services/studio-query-keys.js";

const doc = (text) => ({ title: "CV", content: { text } });

test("snapshot stack keeps at most 20 and drops the oldest", () => {
  const stack = createSnapshotStack();
  for (let i = 0; i < 25; i += 1) stack.push(doc(`b${i}`), doc(`a${i}`));
  assert.equal(MAX_SNAPSHOTS, 20);
  assert.equal(stack.size, 20);
  assert.deepEqual(stack.peek().before, doc("b24"));
  let last;
  for (let i = 0; i < 20; i += 1) last = stack.pop();
  assert.deepEqual(last, doc("b5"));
  assert.equal(stack.pop(), null);
});

test("status tells clean / edited / empty and snapshots are copies", () => {
  const stack = createSnapshotStack();
  assert.equal(stack.status(doc("x")), "empty");
  const before = doc("old");
  stack.push(before, doc("new"));
  before.content.text = "mutated";
  assert.equal(stack.status(doc("new")), "clean");
  assert.equal(stack.status(doc("new!")), "edited");
  assert.deepEqual(stack.pop(), doc("old"));
  stack.push(doc("a"), doc("b"));
  stack.clear();
  assert.equal(stack.size, 0);
});

test("stale guard drops other documents and revisions", () => {
  const guard = createStaleGuard();
  guard.setCurrent("d1", 3);
  const t = guard.ticket();
  assert.equal(guard.isCurrent(t), true);
  guard.setCurrent("d1", 4);
  assert.equal(guard.isCurrent(t), false);
  assert.equal(guard.sameDocument(t), true);
  guard.setCurrent("d2", 3);
  assert.equal(guard.isCurrent(t), false);
  assert.equal(guard.sameDocument(t), false);
});

test("every studio key carries the user id, so another user never reads these entries (M3)", () => {
  const a = studioKeysFor("u1");
  const b = studioKeysFor("u2");
  for (const name of Object.keys(a)) {
    const ka = a[name]("id", "vi");
    const kb = b[name]("id", "vi");
    assert.equal(ka[0], STUDIO_KEY, name);
    assert.equal(ka[1], "u1", name);
    assert.notDeepEqual(ka, kb, name);
  }
  assert.equal(studioKeysFor(null).documents()[1], "anonymous");
  assert.deepEqual(studioKeysFor("u1").library(), [STUDIO_KEY, "u1", "library"]);
});

test("identity change / logout cancels and removes queries and clears the mutation cache (M3, L1)", () => {
  const calls = [];
  clearStudioQueries({
    cancelQueries: (f) => calls.push(["cancel", f]),
    removeQueries: (f) => calls.push(["remove", f]),
    getMutationCache: () => ({ clear: () => calls.push(["mutations"]) }),
  });
  assert.deepEqual(calls, [
    ["cancel", { queryKey: [STUDIO_KEY] }],
    ["remove", { queryKey: [STUDIO_KEY] }],
    ["mutations"],
  ]);
});

import { normalizeReview } from "../../src/services/studio-review-shape.js";

test("normalizeReview unifies run and latest bodies", () => {
  const run = normalizeReview({ review_id: "r1", document_revision: 2, review: { score: 1, degraded: true } });
  assert.deepEqual(run, { reviewId: "r1", documentRevision: 2, result: { score: 1, degraded: true }, degraded: true, documentStale: false, jdStatus: null, jdHash: "", jobId: null });
  const latest = normalizeReview({ review_id: "r2", document_revision: 1, degraded: false, result: { score: 2 }, document_stale: true, jd_status: null });
  assert.equal(latest.documentStale, true);
  assert.equal(latest.degraded, false);
  assert.equal(normalizeReview(null), null);
  assert.equal(normalizeReview({ review_id: "x" }), null);
});

import { applyKey, createKeepSlot, editedDuringSave, undoLatest, emptyApplied, isKeyDisabled, releaseKey, scopeOf } from "../../src/hooks/studio-guards.js";

test("apply -> undo -> apply again: the undone suggestion's conflict_key is released (H1)", () => {
  const stack = createSnapshotStack();
  let applied = emptyApplied(scopeOf("d1", 2));
  stack.push(doc("old"), doc("new"), "ck_summary");
  applied = applyKey(applied, scopeOf("d1", 2), "ck_summary");
  assert.equal(isKeyDisabled(applied, "ck_summary"), true);
  assert.equal(applied.count, 1);
  const entry = stack.popEntry();
  assert.equal(entry.label, "ck_summary");
  assert.deepEqual(entry.before, doc("old"));
  applied = releaseKey(applied, entry.label);
  assert.equal(isKeyDisabled(applied, "ck_summary"), false);
  assert.equal(applied.count, 0); // nothing applied any more: no "needs re-check"
  applied = applyKey(applied, scopeOf("d1", 2), "ck_summary");
  assert.equal(isKeyDisabled(applied, "ck_summary"), true);
});

test("releasing one key keeps the other applied keys and the count", () => {
  let a = applyKey(applyKey(emptyApplied("s"), "s", "k1"), "s", "k2");
  a = releaseKey(a, "k1");
  assert.equal(isKeyDisabled(a, "k1"), false);
  assert.equal(isKeyDisabled(a, "k2"), true);
  assert.equal(a.count, 1);
  assert.equal(releaseKey(a, null), a);
  assert.equal(releaseKey(emptyApplied("s"), "zz").count, 0);
});

test("a different document/revision scope reads as nothing applied", () => {
  const a = applyKey(emptyApplied("d1:1"), "d1:1", "k1");
  const next = applyKey(a, "d1:2", "k2");
  assert.equal(isKeyDisabled(next, "k1"), false);
  assert.equal(isKeyDisabled(next, "k2"), true);
});

test("popEntry on an empty stack returns null", () => {
  assert.equal(createSnapshotStack().popEntry(), null);
});

test("edits typed while a save is in flight survive the server reset (M1, N2)", () => {
  const slot = createKeepSlot();
  const server = { title: "T", content: { text: "saved" } };
  // nothing typed meanwhile: the draft restarts from the server copy
  assert.deepEqual(slot.resolve(server, server), server);
  // typed meanwhile: the draft AT RESET TIME wins exactly once (keystrokes after the answer are kept too)
  const typedLater = { title: "T", content: { text: "saved + more + even more" } };
  slot.keep();
  assert.deepEqual(slot.resolve(server, typedLater), typedLater);
  assert.deepEqual(slot.resolve(server, typedLater), server);
  // reload discards a pending keep
  slot.keep();
  slot.clear();
  assert.deepEqual(slot.resolve(server, typedLater), server);
});

test("editedDuringSave compares the draft at answer time with the draft captured at mutate time (N2)", () => {
  const sent = { title: "T", content: { a: 1 } };
  assert.equal(editedDuringSave({ title: "T", content: { a: 1 } }, sent), false);
  assert.equal(editedDuringSave({ title: "T", content: { a: 2 } }, sent), true);
});

test("undoLatest hands the snapshot's conflict_key to onUndone so the key is released (H1 wiring)", () => {
  const stack = createSnapshotStack();
  stack.push(doc("old"), doc("new"), "ck_x");
  let applied = applyKey(emptyApplied("s"), "s", "ck_x");
  // the draft was edited after the apply: confirmation first, nothing released yet
  assert.equal(undoLatest(stack, doc("edited"), { onUndone: (k) => { applied = releaseKey(applied, k); } }), "needs_confirm");
  assert.equal(isKeyDisabled(applied, "ck_x"), true);
  const seen = [];
  const out = undoLatest(stack, doc("edited"), { confirmed: true, onUndone: (k) => { seen.push(k); applied = releaseKey(applied, k); } });
  assert.deepEqual(seen, ["ck_x"]);
  assert.deepEqual(out.before, doc("old"));
  assert.equal(isKeyDisabled(applied, "ck_x"), false);
  assert.equal(undoLatest(stack, doc("old")), "empty");
});

test("storeSession and logout clear the CV Studio cache before the identity changes (M3 wiring)", () => {
  const source = readFileSync(new URL("../../src/context/AuthContext.jsx", import.meta.url), "utf8");
  const store = source.slice(source.indexOf("const storeSession"));
  assert.ok(store.indexOf("clearStudioQueries(queryClient)") > -1);
  assert.ok(store.indexOf("clearStudioQueries(queryClient)") < store.indexOf("setUser(userData)"));
  const logout = source.slice(source.indexOf("const logout"), source.indexOf("// Check if user is authenticated"));
  assert.ok(logout.includes("clearStudioQueries(queryClient)"));
});
