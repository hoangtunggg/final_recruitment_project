import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ORIGIN_GENERATED, answerAction, applyReady, createRunSlot, finishGenerate, focusIdFor, generatePhase, generatedApply, showsSources,
} from "../../src/utils/resume-studio/generate-flow.js";
import {
  canStartSection, isGranted, reviewAgainState, sectionApplyAllowed, sectionStorePlan, toolEntries,
} from "../../src/utils/resume-studio/section-tools-model.js";
import { staleActionOf } from "../../src/utils/resume-studio/generate-result.js";

test("answerAction: stale answers are dropped, another revision is reported, only a live current answer is accepted", () => {
  assert.equal(answerAction({ live: false, revision: 3, data: { document_revision: 3 } }), "drop");
  assert.equal(answerAction({ live: false, revision: 3, data: { document_revision: 4 } }), "drop");
  assert.equal(answerAction({ live: true, revision: 3, data: { document_revision: 4 } }), "changed");
  assert.equal(answerAction({ live: true, revision: 3, data: null }), "changed");
  assert.equal(answerAction({ live: true, revision: 3, data: { document_revision: 3 } }), "accept");
});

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

test("finishGenerate aborts, discards the answer and clears the facts", () => {
  const calls = [];
  finishGenerate({ cancel: () => calls.push("cancel"), discard: () => calls.push("discard") }, () => calls.push("clear"));
  assert.deepEqual(calls, ["cancel", "discard", "clear"]);
});

test("generatedApply sends the variant with the generated origin, the sources and the tokens; the origin means regenerate when stale", () => {
  const seen = [];
  generatedApply((...args) => seen.push(args))({ variant: { id: "v" }, sources: [{ ref: "f1" }], tokens: [{ text: "x" }], planner: "rules", status: "ready" });
  assert.deepEqual(seen, [[{ id: "v" }, ORIGIN_GENERATED, [{ ref: "f1" }], [{ text: "x" }], "rules"]]);
  assert.equal(ORIGIN_GENERATED.kind, "generated");
  assert.equal(staleActionOf(ORIGIN_GENERATED), "regenerate");
});

test("applyReady: placeholders, every confirmation and the sources of a generated suggestion", () => {
  const s = (patch = {}) => ({ grounding: "generated", placeholders: [], confirmations: [{ id: "c1" }], ...patch });
  const ready = (suggestion, ticked, sources, inputs = {}) => applyReady({ suggestion, inputs, ticked: new Set(ticked), sources });
  assert.equal(ready(s(), ["c1"], [{ ref: "f1" }]), true);
  assert.equal(ready(s(), ["c1"], []), false, "no source: not applicable");
  assert.equal(ready(s(), [], [{ ref: "f1" }]), false);
  assert.equal(ready(s({ grounding: "cv" }), ["c1"], []), true);
  assert.equal(ready(s({ placeholders: [{ key: "n" }] }), ["c1"], [{ ref: "f1" }]), false);
  assert.equal(ready(s({ placeholders: [{ key: "n" }] }), ["c1"], [{ ref: "f1" }], { n: "12" }), true);
  assert.equal(showsSources({ grounding: "generated" }), true);
  assert.equal(showsSources({ grounding: "cv" }), false);
});

test("generate phases and focus targets", () => {
  assert.equal(generatePhase({ generating: true, variant: {}, problem: {} }), "generating");
  assert.equal(generatePhase({ generating: false, variant: {}, problem: null }), "result");
  assert.equal(generatePhase({ generating: false, variant: null, problem: {} }), "problem");
  assert.equal(generatePhase({ generating: false, variant: null, problem: null }), "form");
  assert.equal(focusIdFor("form", "generating", null), "generate-cancel");
  assert.equal(focusIdFor("generating", "result", null), "generate-use");
  assert.equal(focusIdFor("result", "form", null), "fact-1");
  assert.equal(focusIdFor("generating", "problem", "edit_facts"), "fact-1");
  assert.equal(focusIdFor("generating", "problem", "retry"), "generate-submit");
  assert.equal(focusIdFor("generating", "problem", "none"), "generate-submit");
  assert.equal(focusIdFor("generating", "form", null), "generate-submit", "cancelled while running: back to the form");
  assert.equal(focusIdFor("form", "form", null), null);
});

const caps = { features: { section_review: true, generate: true } };
const entriesFor = (patch = {}) => toolEntries({
  flags: { sectionReview: true, generate: true }, capabilities: caps, consentGranted: true, contractOk: true, dirty: false,
  savedResume: { experience: [{ id: "e1", bullets: [] }], projects: [], education: [], skills: [], basics: {} }, sectionRunning: false, generating: false,
  serverOff: {}, ...patch,
});

test("toolEntries: flags, consent, dirty, running and server turn-off decide each tool", () => {
  const on = entriesFor();
  assert.equal(on.review.enabled, true);
  assert.equal(on.bullet("experience", "e1").enabled, true);
  assert.equal(on.summary.show, true);
  const off = entriesFor({ flags: { sectionReview: false, generate: false } });
  assert.equal(off.review.show, false);
  assert.equal(off.bullet("experience", "e1").show, false);
  assert.equal(off.summary.show, false);
  assert.equal(entriesFor({ flags: { sectionReview: true, generate: false } }).summary.show, false);
  assert.equal(entriesFor({ flags: { sectionReview: false, generate: true } }).review.show, false);
  const noConsent = entriesFor({ consentGranted: false });
  assert.deepEqual([noConsent.review.reason, noConsent.bullet("experience", "e1").reason, noConsent.summary.reason], ["consent", "consent", "consent"]);
  const dirty = entriesFor({ dirty: true });
  assert.deepEqual([dirty.review.reason, dirty.bullet("experience", "e1").reason, dirty.summary.reason], ["dirty", "dirty", "dirty"]);
  assert.equal(entriesFor({ sectionRunning: true }).review.reason, "running");
  assert.equal(entriesFor({ generating: true }).summary.reason, "running");
  assert.equal(entriesFor({ serverOff: { review: true } }).review.show, false);
  assert.equal(entriesFor({ serverOff: { generate: true } }).summary.show, false);
  assert.equal(entriesFor({ capabilities: { features: {} } }).review.show, false);
  assert.equal(entriesFor().bullet("education", "x").show, false);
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
