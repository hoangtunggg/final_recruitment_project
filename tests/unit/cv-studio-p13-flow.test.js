import assert from "node:assert/strict";
import { test } from "node:test";
import { createRunSlot } from "../../src/utils/resume-studio/run-slot.js";
import {
  canStartSection, isGranted, reviewAgainState, sectionApplyAllowed, sectionStorePlan, toolEntries,
} from "../../src/utils/resume-studio/section-tools-model.js";

test("run slot: one run at a time, abort and dispose cancel it, a newer run supersedes", () => {
  const slot = createRunSlot();
  assert.equal(slot.active, false);
  const a = slot.begin();
  assert.equal(slot.active, true);
  assert.equal(a.live(), true);
  assert.equal(a.live(false), false, "a stale ticket is not live");
  const b = slot.begin();
  assert.equal(a.signal.aborted, true);
  assert.equal(a.live(), false);
  assert.equal(a.end(), false, "an old run does not clear the newer one");
  assert.equal(slot.active, true);
  slot.dispose();
  assert.equal(b.signal.aborted, true);
  assert.equal(b.live(), false);
  assert.equal(slot.active, false);
  const c = slot.begin();
  assert.equal(c.end(), true);
  assert.equal(slot.active, false);
  assert.equal(slot.abort(), false);
});

const caps = { features: { section_review: true } };
const entriesFor = (patch = {}) => toolEntries({
  flags: { sectionReview: true }, capabilities: caps, consentGranted: true, contractOk: true, dirty: false, sectionRunning: false, serverOff: {}, ...patch,
});

test("toolEntries: flag, consent, dirty, running and server turn-off decide the section review", () => {
  assert.equal(entriesFor().review.enabled, true);
  assert.equal(entriesFor({ flags: { sectionReview: false } }).review.show, false);
  assert.equal(entriesFor({ consentGranted: false }).review.reason, "consent");
  assert.equal(entriesFor({ dirty: true }).review.reason, "dirty");
  assert.equal(entriesFor({ sectionRunning: true }).review.reason, "running");
  assert.equal(entriesFor({ serverOff: { review: true } }).review.show, false);
  assert.equal(entriesFor({ capabilities: { features: {} } }).review.show, false);
  assert.deepEqual(Object.keys(entriesFor()), ["review"]);
});

test("isGranted: only an explicit grant", () => {
  assert.equal(isGranted({ granted: true }), true);
  for (const c of [null, undefined, {}, { granted: false }, { granted: "true" }]) assert.equal(isGranted(c), false);
});

test("canStartSection: enabled entry, a document, a revision and no run in flight", () => {
  const ok = { enabled: true, documentId: "d", revision: 1, busy: false };
  assert.equal(canStartSection(ok), true);
  for (const patch of [{ enabled: false }, { documentId: undefined }, { revision: null }, { busy: true }]) assert.equal(canStartSection({ ...ok, ...patch }), false);
  assert.equal(canStartSection({ ...ok, revision: 0 }), true);
});

test("sectionApplyAllowed needs a fresh result and a supported contract", () => {
  const r = { documentRevision: 3 };
  assert.equal(sectionApplyAllowed(r, 3, true), true);
  assert.equal(sectionApplyAllowed(r, 4, true), false);
  assert.equal(sectionApplyAllowed(r, 3, false), false);
  assert.equal(sectionApplyAllowed(null, 3, true), false);
});

test("sectionStorePlan keeps the language and document of the ticket", () => {
  assert.deepEqual(sectionStorePlan({ ticket: { id: "d1" }, language: "en", section: "skills" }), { id: "d1", language: "en", scopeKey: "section:skills" });
});

test("reviewAgainState: a section origin follows the section gate and spinner, otherwise the whole-CV rules", () => {
  const base = { dirty: false, wholeRunning: false, sectionEntry: { enabled: true }, sectionRunning: false };
  assert.deepEqual(reviewAgainState({ ...base, origin: { kind: "section", section: "skills" } }), { can: true, running: false });
  assert.equal(reviewAgainState({ ...base, origin: { kind: "section" }, sectionEntry: { enabled: false } }).can, false);
  assert.equal(reviewAgainState({ ...base, origin: { kind: "section" }, sectionRunning: true, wholeRunning: false }).running, true);
  assert.equal(reviewAgainState({ ...base, origin: { kind: "review" }, sectionRunning: true }).running, false);
  assert.deepEqual(reviewAgainState({ ...base, origin: { kind: "review" }, wholeRunning: true, dirty: true }), { can: false, running: true });
  assert.equal(reviewAgainState({ ...base, origin: null, sectionEntry: { enabled: false } }).can, true);
});
