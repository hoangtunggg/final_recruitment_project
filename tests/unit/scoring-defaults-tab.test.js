import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { SCORING_KEY, buildChanges, hasBlockingErrors, toRaw } from "../../src/components/admin/settings/runtime-settings-model.js";
import { groupTotal, scoringErrors, scoringToRaw, withField } from "../../src/components/admin/settings/scoring-defaults-model.js";
import { loadRenderer } from "./support/render-admin-settings.mjs";

// The server's own check: whatever the screen lets through must also pass here (spec 021 FR-005, FR-014).
const { validateSettings } = createRequire(import.meta.url)("../../microservices/shared/src/settings-validate.js");

const DEFAULTS = {
  importance_weight: { required: 2, nice_to_have: 1 },
  factor: { strong: 1, weak: 0.4, missing: 0 },
  group_weight: { skills: 60, experience: 20, education: 10, other: 10 },
};
const draft = (changes = {}) => Object.entries(changes).reduce((raw, [path, text]) => withField(raw, ...path.split("."), text), scoringToRaw(DEFAULTS));
const item = { key: SCORING_KEY, type: "weights", value: DEFAULTS, version: 3 };
const render = async (raw, lng) => (await loadRenderer("ScoringDefaultsForm.jsx"))({ raw, errors: scoringErrors(raw), onChange() {} }, lng);

test("the saved defaults are valid and total 100", () => {
  assert.deepEqual(scoringErrors(draft()), {});
  assert.equal(groupTotal(draft()), 100);
});

test("a group total other than 100 is reported before anything is sent, with the running total", async () => {
  const raw = draft({ "group_weight.skills": "55" });
  assert.deepEqual(scoringErrors(raw), { group_weight: "sum_not_100" });
  assert.equal(groupTotal(raw), 95);
  const html = await render(raw);
  assert.match(html, /data-testid="scoring-total"[^>]*>Tổng: 95 \/ 100</);
  assert.match(html, /Tổng trọng số nhóm phải bằng 100 \(hiện là 95\)/);
  assert.match(await render(raw, "en"), /The group weights must add up to 100 \(now 95\)/);
  assert.doesNotMatch(await render(draft()), /role="alert"/, "a valid draft shows no error");
});

test("strong below weak (or weak below missing) is reported as an order error", async () => {
  assert.deepEqual(scoringErrors(draft({ "factor.strong": "0.3" })), { factor: "order" });
  assert.deepEqual(scoringErrors(draft({ "factor.weak": "0.1", "factor.missing": "0.2" })), { factor: "order" });
  assert.deepEqual(scoringErrors(draft({ "factor.strong": "0.4", "factor.weak": "0.4" })), {}, "equal is allowed");
  const html = await render(draft({ "factor.strong": "0.3" }));
  assert.match(html, /Hệ số phải giảm dần: mạnh ≥ yếu ≥ thiếu/);
  assert.match(await render(draft({ "factor.strong": "0.3" }), "en"), /Factors must not increase: strong ≥ weak ≥ missing/);
});

test("a required weight below the nice-to-have weight is an order error; fields are checked for type and range", () => {
  assert.deepEqual(scoringErrors(draft({ "importance_weight.required": "1", "importance_weight.nice_to_have": "3" })), { importance_weight: "order" });
  assert.deepEqual(scoringErrors(draft({ "importance_weight.required": "6", "importance_weight.nice_to_have": "0" })), {
    "importance_weight.required": "above_max", "importance_weight.nice_to_have": "below_min",
  });
  assert.deepEqual(scoringErrors(draft({ "importance_weight.required": "2.5", "factor.strong": "", "group_weight.other": "-1" })), {
    "importance_weight.required": "type", "factor.strong": "type", "group_weight.other": "below_min",
  });
  assert.deepEqual(scoringErrors(draft({ "factor.missing": "1.5" })), { "factor.missing": "above_max" });
});

test("a field error hides the cross-field check of its own group only", () => {
  assert.deepEqual(scoringErrors(draft({ "group_weight.skills": "", "factor.strong": "0.3" })), { "group_weight.skills": "type", factor: "order" });
});

test("a field error is shown at its field, with the allowed range", async () => {
  const html = await render(draft({ "importance_weight.required": "9" }));
  assert.match(html, /id="scoring-importance_weight-required-error"[^>]*>Giá trị tối đa là 5</);
  assert.match(html, /id="scoring-importance_weight-required"[^>]*aria-invalid="true"/);
});

test("Save is blocked while a changed draft breaks a rule, open again once it is fixed", () => {
  const rawOf = (raw) => () => raw;
  assert.equal(hasBlockingErrors([item], rawOf(toRaw(item))), false, "nothing changed: nothing to block");
  assert.equal(hasBlockingErrors([item], rawOf(draft({ "group_weight.skills": "50" }))), true, "total 90");
  assert.equal(hasBlockingErrors([item], rawOf(draft({ "factor.strong": "0.2" }))), true, "strong < weak");
  const fixed = draft({ "group_weight.skills": "50", "group_weight.education": "20" });
  assert.equal(hasBlockingErrors([item], rawOf(fixed)), false);
  assert.deepEqual(buildChanges([item], rawOf(fixed)), [{
    key: SCORING_KEY, version: 3,
    value: { ...DEFAULTS, group_weight: { skills: 50, experience: 20, education: 20, other: 10 } },
  }]);
});

test("the screen and the server agree: a draft the screen accepts passes the server check, one it rejects fails there too", () => {
  const drafts = [
    {}, { "group_weight.skills": "50", "group_weight.education": "20" }, { "factor.weak": "0.5" }, { "factor.strong": "0.9", "factor.weak": "0.9", "factor.missing": "0.9" },
    { "group_weight.skills": "55" }, { "group_weight.skills": "100", "group_weight.experience": "0", "group_weight.education": "0", "group_weight.other": "0" },
    { "factor.strong": "0.3" }, { "factor.weak": "-0.1" }, { "factor.strong": "1.1" }, { "importance_weight.required": "1", "importance_weight.nice_to_have": "2" },
    { "importance_weight.required": "5", "importance_weight.nice_to_have": "5" }, { "importance_weight.required": "0" }, { "importance_weight.nice_to_have": "1.5" },
    { "group_weight.other": "x" }, { "group_weight.other": "" }, { "group_weight.skills": "70.5", "group_weight.experience": "9.5" },
  ];
  for (const changes of drafts) {
    const raw = draft(changes);
    const screen = Object.keys(scoringErrors(raw)).length === 0;
    const value = { importance_weight: {}, factor: {}, group_weight: {} };
    for (const [group, fields] of Object.entries(raw)) for (const [field, text] of Object.entries(fields)) value[group][field] = text.trim() === "" ? NaN : Number(text);
    const server = validateSettings([{ key: SCORING_KEY, value }]).length === 0;
    assert.equal(screen, server, `screen ${screen}, server ${server} for ${JSON.stringify(changes)}`);
  }
});
