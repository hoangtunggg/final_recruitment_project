// T005: every registry key rejects values below min, above max, of the wrong type; unknown keys; scoring.defaults rules.
const test = require("node:test");
const assert = require("node:assert/strict");
const { SETTINGS_REGISTRY, defaultOf } = require("../src/settings-registry");
const { validateSettings, checkValue } = require("../src/settings-validate");

const one = (key, value) => validateSettings([{ key, value }]);
const reasons = (key, value) => one(key, value).map((failure) => failure.reason);
const weights = (patch = {}) => ({ ...structuredClone(defaultOf(SETTINGS_REGISTRY.find((d) => d.key === "scoring.defaults"))), ...patch });

test("the registry matches the P1 table + the 3 consent notice keys + the skill catalog pair of P2 + the status list of P3: 19 keys, flags default off, parents exist", () => {
  assert.equal(SETTINGS_REGISTRY.length, 19);
  const keys = new Set(SETTINGS_REGISTRY.map((definition) => definition.key));
  assert.equal(keys.size, 19);
  for (const definition of SETTINGS_REGISTRY) {
    if (definition.parent) assert.ok(keys.has(definition.parent), `${definition.key}: parent ${definition.parent} is not a key`);
    if (definition.type === "bool") assert.equal(definition.default, false);
    // "" is the one default outside `allowed`: an enum with no notice, the purpose is unavailable (the legacy empty env)
    if (definition.type === "enum" && definition.default === "") continue;
    assert.equal(checkValue(definition, defaultOf(definition)), null, `${definition.key}: its own default must be valid`);
  }
  assert.deepEqual(SETTINGS_REGISTRY.filter((d) => d.public).map((d) => d.key).sort(), [
    "cv_studio.enabled", "cv_studio.hints.enabled", "cv_studio.jd.enabled", "cv_studio.section_review.enabled", "interview.handoff.enabled", "screening.enabled",
  ]);
});

for (const definition of SETTINGS_REGISTRY.filter((d) => d.type === "int")) {
  test(`${definition.key}: ${definition.min}..${definition.max} whole numbers only`, () => {
    assert.deepEqual(one(definition.key, definition.min), []);
    assert.deepEqual(one(definition.key, definition.max), []);
    assert.deepEqual(reasons(definition.key, definition.min - 1), ["below_min"]);
    assert.deepEqual(reasons(definition.key, definition.max + 1), ["above_max"]);
    for (const wrong of ["5", 2.5, NaN, Infinity, null, true, undefined, {}]) assert.deepEqual(reasons(definition.key, wrong), ["type"], `value ${String(wrong)}`);
  });
}

for (const definition of SETTINGS_REGISTRY.filter((d) => d.type === "bool")) {
  test(`${definition.key}: only true / false`, () => {
    assert.deepEqual(one(definition.key, true), []);
    assert.deepEqual(one(definition.key, false), []);
    for (const wrong of ["true", 1, 0, null, undefined]) assert.deepEqual(reasons(definition.key, wrong), ["type"], `value ${String(wrong)}`);
  });
}

test("unknown key -> unknown_key, other keys in the same request are still checked", () => {
  assert.deepEqual(validateSettings([{ key: "nope.key", value: 1 }, { key: "cv_studio.daily_limit", value: 501 }]), [
    { key: "nope.key", reason: "unknown_key" }, { key: "cv_studio.daily_limit", reason: "above_max" },
  ]);
});

test("enum: a value outside `allowed` -> not_allowed, a non-string -> type", () => {
  const definition = { key: "x.notice_version", type: "enum", allowed: ["v1", "v2"] };
  assert.equal(checkValue(definition, "v2"), null);
  assert.deepEqual(checkValue(definition, "v9"), { reason: "not_allowed" });
  assert.deepEqual(checkValue(definition, 2), { reason: "type" });
});

test("number type accepts fractions inside its range", () => {
  const definition = { key: "x.ratio", type: "number", min: 0, max: 1 };
  assert.equal(checkValue(definition, 0.25), null);
  assert.deepEqual(checkValue(definition, 1.5), { reason: "above_max" });
  assert.deepEqual(checkValue(definition, "0.5"), { reason: "type" });
});

test("scoring.defaults: the defaults pass; a valid change passes", () => {
  assert.deepEqual(one("scoring.defaults", weights()), []);
  const next = weights({ group_weight: { skills: 50, experience: 30, education: 10, other: 10 }, factor: { strong: 1, weak: 0.5, missing: 0.1 } });
  assert.deepEqual(one("scoring.defaults", next), []);
});

test("scoring.defaults: group weights must add up to 100", () => {
  assert.deepEqual(one("scoring.defaults", weights({ group_weight: { skills: 60, experience: 20, education: 10, other: 5 } })),
    [{ key: "scoring.defaults", reason: "sum_not_100", path: "group_weight" }]);
  assert.deepEqual(reasons("scoring.defaults", weights({ group_weight: { skills: 70, experience: 20, education: 10, other: 10 } })), ["sum_not_100"]);
});

test("scoring.defaults: factor strong >= weak >= missing, required >= nice_to_have", () => {
  assert.deepEqual(one("scoring.defaults", weights({ factor: { strong: 0.3, weak: 0.4, missing: 0 } })),
    [{ key: "scoring.defaults", reason: "order", path: "factor" }]);
  assert.deepEqual(reasons("scoring.defaults", weights({ factor: { strong: 1, weak: 0.4, missing: 0.5 } })), ["order"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ importance_weight: { required: 1, nice_to_have: 2 } })), ["order"]);
  assert.deepEqual(one("scoring.defaults", weights({ importance_weight: { required: 3, nice_to_have: 3 } })), [], "equal is allowed");
});

test("scoring.defaults: ranges of each field (importance 1-5 whole, factor 0-1, group weight whole >= 0)", () => {
  const importance = (required, nice) => weights({ importance_weight: { required, nice_to_have: nice } });
  assert.deepEqual(reasons("scoring.defaults", importance(6, 1)), ["above_max"]);
  assert.deepEqual(reasons("scoring.defaults", importance(2, 0)), ["below_min"]);
  assert.deepEqual(reasons("scoring.defaults", importance(2.5, 1)), ["type"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ factor: { strong: 1.1, weak: 0.4, missing: 0 } })), ["above_max"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ factor: { strong: 1, weak: 0.4, missing: -0.1 } })), ["below_min"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ group_weight: { skills: 110, experience: -10, education: 0, other: 0 } })), ["below_min"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ group_weight: { skills: 60.5, experience: 19.5, education: 10, other: 10 } })), ["type"]);
});

test("scoring.defaults: wrong shape -> type (missing group, extra field, string number, not an object)", () => {
  for (const wrong of [null, 5, "x", [], {}, { importance_weight: {}, factor: {}, group_weight: {} }]) assert.deepEqual(reasons("scoring.defaults", wrong), ["type"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ factor: { strong: 1, weak: 0.4, missing: 0, extra: 1 } })), ["type"]);
  assert.deepEqual(reasons("scoring.defaults", weights({ factor: { strong: "1", weak: 0.4, missing: 0 } })), ["type"]);
});

// T033: the consent notice versions. `allowed` = versions whose text exists in the code; "" (purpose unavailable) is only ever a default.
const NOTICE_KEYS = ["consent.cv_studio.notice_version", "consent.interview_handoff.notice_version", "consent.screening.notice_version"];

test("consent notice keys: enum, group consent, never public, allowed versions only, \"\" and unknown versions refused", () => {
  const definitions = NOTICE_KEYS.map((key) => SETTINGS_REGISTRY.find((definition) => definition.key === key));
  assert.ok(definitions.every(Boolean), "all three keys exist");
  assert.deepEqual(definitions.map((d) => [d.type, d.group, d.public, d.parent]), NOTICE_KEYS.map(() => ["enum", "consent", false, null]));
  assert.deepEqual(definitions.map((d) => d.allowed), [["v1"], ["handoff-v1"], ["2026-12-15"]]);
  assert.deepEqual(definitions.map((d) => d.env), ["CV_STUDIO_NOTICE_VERSION", "INTERVIEW_HANDOFF_NOTICE_VERSION", null]);
  assert.deepEqual(definitions.map((d) => d.default), ["v1", "", ""], "handoff / screening: no notice until one is set (empty env = purpose unavailable)");
  for (const definition of definitions) {
    for (const version of definition.allowed) assert.deepEqual(one(definition.key, version), []);
    assert.deepEqual(reasons(definition.key, ""), ["not_allowed"], "an admin cannot save an empty notice version");
    assert.deepEqual(reasons(definition.key, "v99"), ["not_allowed"]);
    assert.deepEqual(reasons(definition.key, 1), ["type"]);
    assert.throws(() => definition.allowed.push("x"), TypeError, "the allowed list is frozen");
  }
  assert.deepEqual(reasons("consent.cv_studio.notice_version", "handoff-v1"), ["not_allowed"], "a version of another purpose is not accepted");
});

// T044: applications.status_options. Rename / reorder / hide the 9 fixed codes; nothing else.
const STATUS_KEY = "applications.status_options";
const statusDefinition = SETTINGS_REGISTRY.find((definition) => definition.key === STATUS_KEY);
const CODES = ["pending", "under_review", "shortlisted", "interview_scheduled", "interviewed", "offered", "accepted", "rejected", "withdrawn"];
const statuses = (edit = () => {}) => {
  const list = structuredClone(defaultOf(statusDefinition));
  edit(list);
  return list;
};
const failure = (value) => one(STATUS_KEY, value).map(({ reason, path }) => [reason, path]);
const byCode = (list, code) => list.find((item) => item.code === code);

test("applications.status_options: json list in group applications, not public, default = the 9 codes in pipeline order, all visible, valid", () => {
  assert.deepEqual([statusDefinition.type, statusDefinition.group, statusDefinition.public, statusDefinition.parent, statusDefinition.env], ["status_options", "applications", false, null, null]);
  const value = defaultOf(statusDefinition);
  assert.deepEqual(value.map((item) => item.code), CODES);
  assert.deepEqual(value.map((item) => item.order), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(value.every((item) => item.visible === true && item.label_vi && item.label_en));
  assert.deepEqual(one(STATUS_KEY, value), []);
  value[0].visible = false; // defaultOf is a copy: the registry default is untouched
  assert.equal(defaultOf(statusDefinition)[0].visible, true);
});

test("applications.status_options: renamed labels, a new order and hidden statuses are accepted", () => {
  const value = statuses((list) => {
    byCode(list, "interviewed").visible = false;
    byCode(list, "offered").visible = false;
    byCode(list, "pending").label_vi = "  Mới nộp  ";
    byCode(list, "pending").label_en = "x".repeat(60);
    list.reverse().forEach((item, index) => { item.order = index + 1; }); // list order does not matter, `order` does
  });
  assert.deepEqual(one(STATUS_KEY, value), []);
});

test("applications.status_options: pending and withdrawn cannot be hidden", () => {
  for (const code of ["pending", "withdrawn"]) {
    assert.deepEqual(failure(statuses((list) => { byCode(list, code).visible = false; })), [["not_allowed", `${code}.visible`]]);
  }
});

test("applications.status_options: only the 9 codes, each exactly once", () => {
  assert.deepEqual(failure(statuses((list) => { list[4].code = "hired"; })), [["not_allowed", "4.code"]], "a code outside the 9");
  assert.deepEqual(failure(statuses((list) => { list[4].code = "offered"; })), [["not_allowed", "5.code"]], "a code twice (reported on the second one)");
  assert.deepEqual(failure(statuses((list) => list.pop())), [["type", undefined]], "a code missing");
  assert.deepEqual(failure([...statuses(), statuses()[0]]), [["type", undefined]], "ten items");
  assert.deepEqual(failure(statuses((list) => { list[0].extra = 1; })), [["type", "0"]], "an extra field");
  assert.deepEqual(failure(statuses((list) => { delete list[2].order; })), [["type", "2"]], "a missing field");
});

test("applications.status_options: labels are 1..60 characters of text, order is each of 1..9 once, visible is a boolean", () => {
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").label_vi = ""; })), [["type", "offered.label_vi"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").label_en = "   "; })), [["type", "offered.label_en"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").label_en = 5; })), [["type", "offered.label_en"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").label_vi = "x".repeat(61); })), [["above_max", "offered.label_vi"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").order = 0; })), [["below_min", "offered.order"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").order = 10; })), [["above_max", "offered.order"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").order = 1.5; })), [["type", "offered.order"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").order = "6"; })), [["type", "offered.order"]]);
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").order = 1; })), [["order", "offered.order"]], "two statuses on position 1");
  assert.deepEqual(failure(statuses((list) => { byCode(list, "offered").visible = "no"; })), [["type", "offered.visible"]]);
});

test("applications.status_options: not a list -> type", () => {
  for (const wrong of [null, 5, "x", {}, [], [null], [[]], { v: defaultOf(statusDefinition) }]) assert.deepEqual(reasons(STATUS_KEY, wrong), ["type"], JSON.stringify(wrong));
});

test("skill catalog: the flag is private and off, the version pointer is a managed sha256 or empty", () => {
  const flag = SETTINGS_REGISTRY.find((d) => d.key === "skill_catalog.enabled");
  assert.deepEqual([flag.type, flag.default, flag.env, flag.public, flag.parent], ["bool", false, "SKILL_CATALOG_ENABLED", false, null]);
  const pointer = SETTINGS_REGISTRY.find((d) => d.key === "skills.catalog_version");
  assert.deepEqual([pointer.type, pointer.default, pointer.managed, pointer.public], ["catalog_version", "", true, false]);
  assert.deepEqual(SETTINGS_REGISTRY.filter((d) => d.managed).map((d) => d.key), ["skills.catalog_version"]);
  for (const good of ["", "a".repeat(64), "0123456789abcdef".repeat(4)]) assert.deepEqual(one("skills.catalog_version", good), [], good);
  for (const wrong of ["A".repeat(64), "a".repeat(63), "a".repeat(65), "draft-1", " ", null, 7, undefined]) assert.deepEqual(reasons("skills.catalog_version", wrong), ["type"], String(wrong));
});
