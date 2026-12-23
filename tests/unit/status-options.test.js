// Spec 021 US7 (T044-T046): application status list that the admin configures. Merge with the built-in fallback, the draft model of the
// admin tab, the row component, and the guards that keep the registry (backend) and the front end saying the same thing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { APPLICATION_STATUSES } from "../../src/components/admin/applications/application-status-options.js";
import { mergeStatusOptions, statusChoices } from "../../src/components/admin/applications/merge-status-options.js";
import { buildChanges, clientErrors, hasBlockingErrors, isDirty, toRaw } from "../../src/components/admin/settings/runtime-settings-model.js";
import {
  ALWAYS_VISIBLE, STATUS_LABEL_MAX, moveStatus, rawToStatusOptions, statusOptionsErrors, withStatusField,
} from "../../src/components/admin/settings/status-options-model.js";
import { NEXT_STATUS_OPTIONS, chosenNextStatus, offeredNextStatuses } from "../../src/pages/employer/interviews/interview-helpers.js";

const require = createRequire(import.meta.url);
const registry = require("../../microservices/shared/src/settings-registry.js");
const { validateSettings } = require("../../microservices/shared/src/settings-validate.js");
const text = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const json = (path) => JSON.parse(text(path));
const KEY = "applications.status_options";
const definition = registry.SETTINGS_REGISTRY.find((candidate) => candidate.key === KEY);
const defaults = () => registry.defaultOf(definition);
const fallbackLabel = (code) => `i18n:${code}`;
const merge = (config, language = "vi") => mergeStatusOptions(config, language, fallbackLabel);
const codes = (statuses) => statuses.map((status) => status.code);
// the server's own check, so what the screen sends is proven acceptable end to end
const validate = (value) => validateSettings([{ key: KEY, value }]);
const item = (extra = {}) => ({ key: KEY, group: "applications", type: "status_options", parent: null, value: defaults(), source: "default", version: 0, default: defaults(), env_value: null, ...extra });

test("drift guard: the registry's 9 codes, always-visible pair and label cap equal the front end's; default labels equal the i18n labels", () => {
  assert.deepEqual([...registry.APPLICATION_STATUS_CODES], APPLICATION_STATUSES, "the registry list is the fallback list, in the same order");
  assert.deepEqual([...registry.ALWAYS_VISIBLE_STATUSES], ALWAYS_VISIBLE);
  assert.equal(registry.STATUS_LABEL_MAX, STATUS_LABEL_MAX);
  const labels = { vi: json("src/i18n/locales/vi/common.json").enums.applicationStatus, en: json("src/i18n/locales/en/common.json").enums.applicationStatus };
  for (const { code, label_vi: vi, label_en: en } of defaults()) {
    assert.equal(vi, labels.vi[code], `label_vi of ${code} is the vi label of the app`);
    assert.equal(en, labels.en[code], `label_en of ${code} is the en label of the app`);
  }
});

test("the registry default changes nothing on screen: merged over the fallback it gives the fallback list, labels included", () => {
  const labels = json("src/i18n/locales/vi/common.json").enums.applicationStatus;
  const builtIn = mergeStatusOptions(null, "vi", (code) => labels[code]);
  assert.deepEqual(codes(builtIn), APPLICATION_STATUSES);
  assert.ok(builtIn.every((status) => status.visible));
  assert.deepEqual(mergeStatusOptions(defaults(), "vi", () => "WRONG"), builtIn, "the API default and the i18n fallback agree");
});

test("no answer from the API (null, undefined, junk, an empty list): the built-in list, built-in labels, all visible", () => {
  const expected = APPLICATION_STATUSES.map((code) => ({ code, label: fallbackLabel(code), visible: true }));
  for (const config of [null, undefined, "x", 5, {}, [], [null, 5, "x", {}]]) assert.deepEqual(merge(config), expected, JSON.stringify(config));
});

test("the admin's labels, per language, and the admin's order are used", () => {
  const config = defaults().map((entry) => ({ ...entry, label_vi: `vi ${entry.code}`, label_en: `en ${entry.code}`, order: 10 - entry.order }));
  const vi = merge(config, "vi");
  assert.deepEqual(codes(vi), [...APPLICATION_STATUSES].reverse());
  assert.equal(vi[0].label, "vi withdrawn");
  assert.equal(merge(config, "en")[0].label, "en withdrawn");
  assert.equal(merge(config, "fr")[0].label, "vi withdrawn", "only en is English; anything else reads the Vietnamese label");
});

test("a label is trimmed; an empty or missing label falls back to the built-in one", () => {
  const config = defaults();
  config[1].label_vi = "  Đang duyệt  ";
  config[2].label_vi = "   ";
  delete config[3].label_vi;
  config[4].label_vi = 7;
  const result = merge(config);
  assert.deepEqual(result.slice(1, 5).map((status) => status.label), ["Đang duyệt", "i18n:shortlisted", "i18n:interview_scheduled", "i18n:interviewed"]);
});

test("hidden statuses are flagged, but pending and withdrawn stay visible whatever the API says", () => {
  const config = defaults().map((entry) => ({ ...entry, visible: false }));
  assert.deepEqual(merge(config).filter((status) => status.visible).map((status) => status.code).sort(), ["pending", "withdrawn"]);
  assert.equal(merge(defaults().map((entry) => ({ ...entry, visible: undefined }))).every((status) => status.visible), true, "no `visible` = visible");
});

test("codes the API does not know are dropped; a code it leaves out is appended in its built-in place; a repeated code counts once", () => {
  const config = defaults().filter((entry) => entry.code !== "offered");
  config.push({ code: "hired", label_vi: "Đã tuyển", label_en: "Hired", order: 1, visible: true });
  config.push({ ...config[0], label_vi: "dup", order: 1 });
  const result = merge(config);
  assert.equal(result.length, 9);
  assert.ok(!codes(result).includes("hired"));
  assert.equal(result.find((status) => status.code === "pending").label, "Chờ xử lý", "the first entry of a repeated code wins");
  assert.deepEqual(codes(result), ["pending", "under_review", "shortlisted", "interview_scheduled", "interviewed", "accepted", "rejected", "withdrawn", "offered"]);
  assert.deepEqual(result.at(-1), { code: "offered", label: "i18n:offered", visible: true });
});

test("statusChoices: hidden statuses are not offered, but the status the application is in now always is", () => {
  const statuses = merge(defaults().map((entry) => ({ ...entry, visible: !["interviewed", "offered"].includes(entry.code) })));
  assert.deepEqual(codes(statusChoices(statuses, "pending")), ["pending", "under_review", "shortlisted", "interview_scheduled", "accepted", "rejected", "withdrawn"]);
  assert.deepEqual(codes(statusChoices(statuses, "interviewed")), ["pending", "under_review", "shortlisted", "interview_scheduled", "interviewed", "accepted", "rejected", "withdrawn"], "keeps its place in the list");
  assert.equal(statuses.length, 9, "the list used for filters and labels still has the hidden ones");
  assert.equal(statuses.find((status) => status.code === "interviewed").label, "Đã phỏng vấn", "an application in a hidden status still has its label");
});

test("admin draft: rows come out sorted by order; an untouched draft is not dirty, even for a list saved out of sequence", () => {
  const sorted = item();
  assert.deepEqual(toRaw(sorted).map((row) => row.code), APPLICATION_STATUSES);
  assert.equal(isDirty(sorted, toRaw(sorted)), false);
  const shuffled = item({ value: defaults().reverse().map((entry, index) => ({ ...entry, order: 9 - index })) }); // array sequence unrelated to `order`
  assert.equal(toRaw(shuffled)[0].code, "pending");
  assert.equal(isDirty(shuffled, toRaw(shuffled)), false);
  assert.deepEqual(buildChanges([shuffled], () => toRaw(shuffled)), []);
});

test("admin draft: moving a row rewrites `order` from the position; only that change is sent, with the loaded version", () => {
  const loaded = item({ version: 4, source: "ui" });
  const raw = moveStatus(toRaw(loaded), "interviewed", -1);
  assert.deepEqual(raw.map((row) => row.code).slice(2, 5), ["shortlisted", "interviewed", "interview_scheduled"]);
  assert.equal(isDirty(loaded, raw), true);
  const [change, ...rest] = buildChanges([loaded], () => raw);
  assert.equal(rest.length, 0);
  assert.deepEqual([change.key, change.version], [KEY, 4]);
  assert.deepEqual(change.value.map((entry) => entry.order).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9], "each position once");
  assert.equal(change.value.find((entry) => entry.code === "interviewed").order, 4);
  assert.equal(change.value.find((entry) => entry.code === "interview_scheduled").order, 5);
  assert.deepEqual(change.value.map((entry) => entry.code), APPLICATION_STATUSES, "the saved sequence stays the 9-code sequence");
  assert.deepEqual(validate(change.value), [], "and the server accepts it");
});

test("admin draft: moving past either end changes nothing", () => {
  const raw = toRaw(item());
  assert.equal(moveStatus(raw, "pending", -1), raw);
  assert.equal(moveStatus(raw, "withdrawn", 1), raw);
  assert.equal(moveStatus(raw, "nope", 1), raw);
});

test("admin draft: editing a label or hiding a status is one change; the client check names the field like the server does", () => {
  const loaded = item();
  let raw = withStatusField(toRaw(loaded), "interviewed", "visible", false);
  raw = withStatusField(raw, "offered", "label_en", "Offer made");
  const [change] = buildChanges([loaded], () => raw);
  assert.equal(change.value.find((entry) => entry.code === "interviewed").visible, false);
  assert.equal(change.value.find((entry) => entry.code === "offered").label_en, "Offer made");
  assert.deepEqual(validate(change.value), []);
  assert.equal(raw.find((row) => row.code === "offered").order, undefined, "the draft has no order field: it cannot be edited");

  assert.deepEqual(clientErrors(loaded, raw), {});
  const bad = withStatusField(withStatusField(withStatusField(toRaw(loaded), "offered", "label_vi", "   "), "accepted", "label_en", "x".repeat(61)), "pending", "visible", false);
  assert.deepEqual(clientErrors(loaded, bad), { "offered.label_vi": "type", "accepted.label_en": "above_max", "pending.visible": "not_allowed" });
  assert.deepEqual(statusOptionsErrors(withStatusField(toRaw(loaded), "offered", "label_vi", "x".repeat(60))), {});
  assert.equal(hasBlockingErrors([loaded], () => bad), true);
  assert.equal(hasBlockingErrors([loaded], () => raw), false);
  assert.equal(hasBlockingErrors([loaded], () => toRaw(loaded)), false, "an untouched item is never blocking");
});

test("admin draft: rawToStatusOptions without a saved value (first load) keeps the draft's own sequence", () => {
  const raw = moveStatus(toRaw(item()), "offered", -3);
  assert.deepEqual(rawToStatusOptions(raw, undefined).map((entry) => entry.code), raw.map((row) => row.code));
  assert.deepEqual(rawToStatusOptions(null, null), []);
});

test("interviews page: the stages on offer are the fixed list minus the hidden ones; a hidden default pick moves to the first offered stage", () => {
  const statuses = merge(defaults().map((entry) => ({ ...entry, visible: !["interviewed", "accepted"].includes(entry.code) })));
  const offered = offeredNextStatuses(statusChoices(statuses, "interview_scheduled"));
  assert.deepEqual(offered, ["interview_scheduled", "offered", "rejected"]);
  assert.equal(chosenNextStatus(offered, "interviewed"), "interview_scheduled", "the default for a scheduled interview is hidden: the select and the request use the first offered stage");
  assert.equal(chosenNextStatus(offered, "offered"), "offered");
  assert.ok(offered.every((code) => NEXT_STATUS_OPTIONS.includes(code)));
  assert.deepEqual(offeredNextStatuses(statusChoices(merge(null), "interviewed")), NEXT_STATUS_OPTIONS, "nothing hidden: unchanged from before");
  const allHidden = merge(defaults().map((entry) => ({ ...entry, visible: false })));
  assert.deepEqual(offeredNextStatuses(statusChoices(allHidden, "pending")), [], "nothing offered: the dialog cannot be submitted");
  assert.equal(chosenNextStatus([], "interviewed"), "interviewed");
});
