import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SUMMARY_TARGET, bulletTarget } from "../../src/utils/resume-studio/generate-model.js";
import {
  canApplyGenerated, generateReasonKey, readGenerateResult, reasonAction, sourceRows, staleActionOf,
} from "../../src/utils/resume-studio/generate-result.js";

const load = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
const GEN_CODES = [
  "target_not_found", "item_full", "insufficient_facts", "contains_pii", "injection", "language_mismatch", "llm_error", "budget", "no_candidate",
  "unknown_ref", "missing_ref", "cross_source", "no_user_fact", "unsafe_value", "added_number", "added_skill", "skill_from_list", "added_proper_noun",
  "added_role", "added_result", "added_cue", "lost_cue", "lost_limiter", "causal_link", "unsupported_word", "too_many_segments", "too_many_sources",
  "invalid_suggestion", "apply_failed", "over_limit",
];
const CONF = { id: "c1", type: "facts_correct", statement: "Tôi xác nhận các dữ kiện là đúng.", skill: null };
const bTarget = bulletTarget("projects", "p1");
const variant = (patch = {}) => ({
  op: "add", target: bTarget, original_text: null, value: { id: "p1_b1", text: "Viết API đăng nhập bằng FastAPI" },
  position: { mode: "end", after_id: null }, preconditions: [{ target: { section: "projects", item_id: "p1", bullet_id: null, field: "name" }, expected: "Shop" }],
  needs_user_input: false, placeholders: [], requires_confirmation: true, confirmations: [CONF], grounding: "generated", conflict_key: "projects:p1:bullets", ...patch,
});
const sources = () => [
  { ref: "f1", kind: "user_fact", fact_id: "fact_1", target: null, quote: "Tôi viết API", segments: [1] },
  { ref: "c1", kind: "title", fact_id: null, target: { section: "projects", item_id: "p1", bullet_id: null, field: "name" }, quote: "Shop", segments: [1] },
];
const ready = (patch = {}) => ({ document_revision: 2, variant: variant(), sources: sources(), suggestion_status: "ready", reason_code: null, message: "server text", metadata: {}, ...patch });

test("a ready answer is read; the server message is not kept", () => {
  const out = readGenerateResult(ready(), bTarget);
  assert.equal(out.status, "ready");
  assert.equal(out.reasonCode, null);
  assert.equal(out.variant.value.text, "Viết API đăng nhập bằng FastAPI");
  assert.equal(out.sources.length, 2);
  assert.equal(JSON.stringify(out).includes("server text"), false);
});

test("a ready summary (add or replace) is read", () => {
  const s = (op, original) => variant({ op, target: SUMMARY_TARGET, original_text: original, value: "Tóm tắt từ nguồn.", position: null, preconditions: [], conflict_key: "basics:summary" });
  assert.equal(readGenerateResult(ready({ variant: s("add", null) }), SUMMARY_TARGET).status, "ready");
  assert.equal(readGenerateResult(ready({ variant: s("replace", "Cũ") }), SUMMARY_TARGET).status, "ready");
});

test("every malformed ready answer is invalid and carries nothing to apply", () => {
  const badConf = [{ ...CONF, type: "meaning_unchanged" }];
  const cases = [
    ready({ sources: [] }), ready({ sources: "x" }), ready({ variant: variant({ grounding: "verified" }) }), ready({ variant: variant({ confirmations: [] }) }),
    ready({ variant: variant({ confirmations: badConf }) }), ready({ variant: variant({ confirmations: [CONF, { ...CONF, id: "c2" }] }) }),
    ready({ variant: variant({ target: bulletTarget("projects", "other") }) }), ready({ variant: variant({ op: "replace" }) }),
    ready({ variant: null }), ready({ suggestion_status: "weird" }), ready({ sources: [{ ref: "f1", kind: "other", quote: "q" }] }),
    ready({ sources: [{ ref: "f1", kind: "user_fact", fact_id: "fact_1", quote: 5 }] }), null, "x", {},
  ];
  for (const data of cases) {
    const out = readGenerateResult(data, bTarget);
    assert.equal(out.status, "invalid");
    assert.equal(out.variant, null);
    assert.deepEqual(out.sources, []);
  }
});

test("non-ready answers drop variant and sources whatever was sent", () => {
  for (const status of ["not_supported", "rejected", "unavailable", "over_limit"]) {
    const out = readGenerateResult(ready({ suggestion_status: status, reason_code: "no_candidate" }), bTarget);
    assert.deepEqual([out.status, out.reasonCode, out.variant, out.sources], [status, "no_candidate", null, []]);
  }
});

test("every AI reason code has a key in vi and en; unlisted ones fall back to the status text", () => {
  const vi = load("vi");
  const en = load("en");
  for (const code of GEN_CODES) {
    for (const [status, task] of [["rejected", "bullet"], ["rejected", "summary"], ["unavailable", "bullet"], ["over_limit", "summary"]]) {
      const key = generateReasonKey(status, code, task);
      assert.match(key, /^generate\.(reasons|status)\./);
      for (const lang of [vi, en]) assert.equal(typeof get(lang, key), "string", `${key} for ${code}`);
    }
  }
  assert.notEqual(generateReasonKey("rejected", "insufficient_facts", "bullet"), generateReasonKey("rejected", "insufficient_facts", "summary"));
  assert.equal(generateReasonKey("rejected", "unsafe_value", "bullet"), "generate.status.rejected");
  assert.equal(generateReasonKey("unavailable", "llm_error", "bullet"), "generate.status.unavailable");
  assert.equal(generateReasonKey("not_supported", null, "bullet"), "generate.status.not_supported");
  assert.equal(generateReasonKey("invalid", null, "bullet"), "generate.status.invalid");
  assert.equal(generateReasonKey("rejected", "contains_pii", "bullet"), "generate.reasons.contains_pii");
});

test("reasonAction", () => {
  for (const c of ["insufficient_facts", "contains_pii", "injection", "language_mismatch", "no_candidate", "added_number", "cross_source", "unsafe_value"]) assert.equal(reasonAction(c), "edit_facts", c);
  for (const c of ["llm_error", "budget"]) assert.equal(reasonAction(c), "retry", c);
  for (const c of ["item_full", "target_not_found", "over_limit", "too_many_sources", "invalid"]) assert.equal(reasonAction(c), "none", c);
  assert.equal(reasonAction(null), "none");
});

test("sourceRows: kind key, quote and place from the saved resume; edited sources are missing", () => {
  const saved = { projects: [{ id: "x", name: "A", bullets: [] }, { id: "p1", name: "Shop", bullets: [{ id: "b1", text: "t" }, { id: "b2", text: "u" }] }], experience: [], education: [], skills: [] };
  const rows = sourceRows([
    ...sources(),
    { ref: "c2", kind: "bullet", fact_id: null, target: { section: "projects", item_id: "p1", bullet_id: "b2", field: "text" }, quote: "u", segments: [1] },
    { ref: "c3", kind: "bullet", fact_id: null, target: { section: "projects", item_id: "p1", bullet_id: "gone", field: "text" }, quote: "v", segments: [1] },
    { ref: "c4", kind: "education", fact_id: null, target: { section: "education", item_id: "zz", bullet_id: null, field: null }, quote: "w", segments: [1] },
  ], saved);
  assert.deepEqual(rows[0], { ref: "f1", kindKey: "generate.kinds.user_fact", quote: "Tôi viết API", place: null, missing: false });
  assert.deepEqual(rows[1].place, { section: "projects", itemNumber: 2, bulletNumber: null });
  assert.deepEqual(rows[2].place, { section: "projects", itemNumber: 2, bulletNumber: 2 });
  assert.equal(rows[2].kindKey, "generate.kinds.bullet");
  assert.equal(rows[3].missing, true);
  assert.equal(rows[4].missing, true);
  assert.deepEqual(sourceRows(null, saved), []);
});

test("canApplyGenerated and staleActionOf", () => {
  assert.equal(canApplyGenerated({ grounding: "generated" }, sources()), true);
  assert.equal(canApplyGenerated({ grounding: "generated" }, []), false);
  assert.equal(canApplyGenerated({ grounding: "generated" }, undefined), false);
  assert.equal(canApplyGenerated({ grounding: "reworded" }, undefined), true);
  assert.equal(staleActionOf({ kind: "section", section: "skills" }), "section");
  assert.equal(staleActionOf({ kind: "generated" }), "regenerate");
  assert.equal(staleActionOf({ kind: "review" }), "review");
  assert.equal(staleActionOf(undefined), "review");
});
