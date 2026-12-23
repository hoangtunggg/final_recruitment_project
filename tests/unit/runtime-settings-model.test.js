import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import {
  buildChanges, clientErrors, describeSaveError, hasBlockingErrors, labelKey, parentIsOff, toRaw,
} from "../../src/components/admin/settings/runtime-settings-model.js";
import { loadRenderer } from "./support/render-admin-settings.mjs";

const { SETTINGS_REGISTRY } = createRequire(import.meta.url)("../../microservices/shared/src/settings-registry.js");
const dictionary = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/adminOps.json`, import.meta.url), "utf8"));
const flat = (object, prefix = "") => Object.entries(object).flatMap(([key, value]) => (value && typeof value === "object" ? flat(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]));

const flag = (key, value, parent) => ({ key, type: "bool", group: "flags", value, version: 2, source: "env", default: false, env_value: null, ...(parent ? { parent } : {}) });
const limit = (key, value, extra = {}) => ({ key, type: "int", group: "limits", min: 0, max: 500, value, version: 3, source: "ui", default: 30, env_value: 35, ...extra });
const items = [flag("cv_studio.enabled", true), flag("cv_studio.hints.enabled", false, "cv_studio.enabled"), limit("cv_studio.daily_limit", 40)];
const rawOf = (edits = {}) => (key) => (Object.hasOwn(edits, key) ? edits[key] : toRaw(items.find((item) => item.key === key)));

test("changes: only the keys whose draft differs, typed, each with the version that was loaded", () => {
  assert.deepEqual(buildChanges(items, rawOf()), []);
  assert.deepEqual(buildChanges(items, rawOf({ "cv_studio.daily_limit": "41", "cv_studio.hints.enabled": true })), [
    { key: "cv_studio.hints.enabled", value: true, version: 2 }, { key: "cv_studio.daily_limit", value: 41, version: 3 },
  ]);
  assert.deepEqual(buildChanges(items, rawOf({ "cv_studio.daily_limit": "40" })), [], "typing the same number back is no change");
});

test("a limit is checked before sending: blank, decimals, below min, above max", () => {
  const item = items[2];
  assert.deepEqual(clientErrors(item, "41"), {});
  assert.deepEqual(clientErrors(item, "0"), {}, "0 blocks every new call and is allowed");
  assert.deepEqual(clientErrors(item, ""), { value: "type" });
  assert.deepEqual(clientErrors(item, "4.5"), { value: "type" });
  assert.deepEqual(clientErrors(item, "-5"), { value: "below_min" });
  assert.deepEqual(clientErrors(item, "100000"), { value: "above_max" });
  assert.equal(hasBlockingErrors(items, rawOf({ "cv_studio.daily_limit": "100000" })), true);
  assert.equal(hasBlockingErrors(items, rawOf({ "cv_studio.daily_limit": "41" })), false);
});

test("a child flag counts as off while its parent is off in the draft", () => {
  const child = items[1];
  assert.equal(parentIsOff(child, rawOf()), false);
  assert.equal(parentIsOff(child, rawOf({ "cv_studio.enabled": false })), true);
  assert.equal(parentIsOff(items[0], rawOf({ "cv_studio.enabled": false })), false, "a flag without a parent is never held back");
});

test("a failed save: 400 gives the reasons per key and path, 409 is a conflict, anything else keeps the server text", () => {
  const failure = (status, data) => describeSaveError({ response: { status, data } });
  assert.deepEqual(failure(400, { code: "invalid_setting", details: [
    { key: "cv_studio.daily_limit", reason: "above_max" }, { key: "applications.status_options", reason: "order", path: "interviewed.order" }, { key: "applications.status_options", reason: "above_max", path: "offered.label_vi" },
  ] }), { kind: "invalid", byKey: { "cv_studio.daily_limit": { value: "above_max" }, "applications.status_options": { "interviewed.order": "order", "offered.label_vi": "above_max" } } });
  assert.deepEqual(failure(409, { code: "setting_conflict", details: [{ key: "cv_studio.daily_limit", current_version: 4 }] }), { kind: "conflict" });
  assert.deepEqual(failure(400, { code: "invalid_request", error: "changes must be a non-empty array" }), { kind: "other", message: "changes must be a non-empty array" });
  assert.deepEqual(failure(500, undefined), { kind: "other", message: null });
  assert.deepEqual(describeSaveError(new Error("Network Error")), { kind: "other", message: null });
});

test("FlagRow: a child under a parent that is off is disabled and says which switch to turn on", async () => {
  const render = await loadRenderer("RuntimeSettingRows.jsx", "FlagRow");
  const child = items[1];
  const off = render({ item: child, raw: true, parentOff: true, onChange() {} });
  assert.match(off, /<input[^>]*type="checkbox"[^>]*disabled=""/);
  assert.match(off, /cần bật “CV Studio”/);
  assert.match(render({ item: child, raw: true, parentOff: true, onChange() {} }, "en"), /turn on “CV Studio” first/);
  const on = render({ item: child, raw: false, parentOff: false, onChange() {} });
  assert.doesNotMatch(on, /disabled=|cần bật/);
  assert.doesNotMatch(on, /runtime-changed|Mặc định|<code/, "an untouched setting shows no extra note and no technical key");
});

test("LimitRow: shows the range, that it was changed and the value a reset gives, and the reason next to a bad value", async () => {
  const render = await loadRenderer("RuntimeSettingRows.jsx", "LimitRow");
  const row = (raw, errors) => render({ item: items[2], raw, errors, onChange() {} });
  const fine = row("40", {});
  assert.match(fine, /Từ 0 đến 500/);
  assert.match(fine, /data-testid="runtime-changed-[^>]*>Đã chỉnh</);
  assert.match(fine, /Mặc định: 35/, "the service value wins over the default in code");
  assert.doesNotMatch(fine, /role="alert"|aria-invalid/);
  const bad = row("-5", clientErrors(items[2], "-5"));
  assert.match(bad, /aria-invalid="true"/);
  assert.match(bad, /id="runtime-cv_studio.daily_limit-error"[^>]*>Giá trị tối thiểu là 0</);
  assert.match(render({ item: items[2], raw: "999", errors: { value: "above_max" }, onChange() {} }, "en"), /The maximum is 500/);
});

test("every registry key has a label and every ai-service flag too, in vi and en", () => {
  const readonlyKeys = ["ai.roadmap_agent.enabled", "ai.rag_textbook.enabled"];
  for (const lang of ["vi", "en"]) {
    const labels = dictionary(lang).settings.runtime.labels;
    for (const key of [...SETTINGS_REGISTRY.map((definition) => definition.key), ...readonlyKeys]) {
      assert.ok(labels[labelKey(key)], `${lang}: no label for ${key} (${labelKey(key)})`);
    }
  }
});

test("vi and en have the same runtime settings keys, tabs and placeholders", () => {
  const pick = (lang) => {
    const { settings } = dictionary(lang);
    return new Map([...flat(settings.runtime, "runtime."), ...flat(settings.tabs, "tabs.")]);
  };
  const [vi, en] = [pick("vi"), pick("en")];
  assert.deepEqual([...vi.keys()].sort(), [...en.keys()].sort());
  const placeholders = (text) => [...String(text).matchAll(/{{(\w+)}}/g)].map((match) => match[1]).sort();
  for (const [key, text] of vi) assert.deepEqual(placeholders(en.get(key)), placeholders(text), `placeholders of ${key}`);
});
