// Spec 021 US5 (T033, T035): the consent notice versions on the admin screen, and the guard that keeps the registry's `allowed`
// lists equal to the versions the front end really has text for.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { buildChanges, clientErrors, fromRaw, hasBlockingErrors, isDirty, toRaw } from "../../src/components/admin/settings/runtime-settings-model.js";
import { CV_STUDIO_NOTICE_VERSION, INTERVIEW_HANDOFF_NOTICE_VERSION } from "../../src/utils/resume-studio/consent-notice.js";
import { loadRenderer } from "./support/render-admin-settings.mjs";

const { SETTINGS_REGISTRY } = createRequire(import.meta.url)("../../microservices/shared/src/settings-registry.js");
const text = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const definitionOf = (key) => SETTINGS_REGISTRY.find((definition) => definition.key === key);

const CV = "consent.cv_studio.notice_version";
const HANDOFF = "consent.interview_handoff.notice_version";
const SCREENING = "consent.screening.notice_version";
const consentItem = (key, value, extra = {}) => {
  const definition = definitionOf(key);
  return { key, group: "consent", type: "enum", allowed: [...definition.allowed], parent: null, value, source: "env", version: 0, default: definition.default, env_value: null, ...extra };
};

test("drift guard: the registry offers exactly the notice versions the front end has text for", () => {
  assert.deepEqual([...definitionOf(CV).allowed], [CV_STUDIO_NOTICE_VERSION]);
  assert.deepEqual([...definitionOf(HANDOFF).allowed], [INTERVIEW_HANDOFF_NOTICE_VERSION]);
  assert.equal(definitionOf(CV).default, CV_STUDIO_NOTICE_VERSION, "the registry default is the version of the text on screen");
  assert.equal(definitionOf(HANDOFF).default, "", "empty = the handoff purpose stays unavailable until a version is set");
  const compose = text("compose.microservices.yaml");
  const cvDefaults = [...compose.matchAll(/CV_STUDIO_NOTICE_VERSION: \$\{CV_STUDIO_NOTICE_VERSION:-([^}]*)\}/g)].map((match) => match[1]);
  assert.equal(cvDefaults.length, 2, "resume-service and user-service (the admin screen's env column) both get it");
  assert.deepEqual(cvDefaults, [CV_STUDIO_NOTICE_VERSION, CV_STUDIO_NOTICE_VERSION]);
  assert.equal([...compose.matchAll(/INTERVIEW_HANDOFF_NOTICE_VERSION: \$\{INTERVIEW_HANDOFF_NOTICE_VERSION:-\}/g)].length, 2);
});

test("an enum draft is the chosen version; saving is offered only for a different allowed version", () => {
  const item = consentItem(CV, "v1", { version: 2 });
  assert.equal(toRaw(item), "v1");
  assert.equal(fromRaw(item, "v1"), "v1");
  assert.equal(isDirty(item, "v1"), false);
  assert.deepEqual(clientErrors(item, "v1"), {});
  assert.deepEqual(clientErrors(item, "v99"), { value: "not_allowed" });
  assert.deepEqual(clientErrors(item, ""), { value: "not_allowed" }, "the empty 'not set' is never a value the admin can send");
  assert.deepEqual(buildChanges([item], () => "v1"), []);
  const wider = consentItem(CV, "v1", { version: 2, allowed: ["v1", "v2"] });
  assert.deepEqual(buildChanges([wider], () => "v2"), [{ key: CV, value: "v2", version: 2 }]);
  assert.equal(hasBlockingErrors([wider], () => "v3"), true);
  assert.equal(hasBlockingErrors([wider], () => "v2"), false);
});

test("a purpose with no version yet starts as 'not set' and is not a pending change", () => {
  const item = consentItem(HANDOFF, "", { source: "default" });
  assert.equal(toRaw(item), "");
  assert.equal(isDirty(item, ""), false);
  assert.deepEqual(buildChanges([item], () => ""), []);
  assert.deepEqual(buildChanges([item], () => "handoff-v1"), [{ key: HANDOFF, value: "handoff-v1", version: 0 }]);
});

test("ConsentRow: the choice is limited to the allowed versions; a purpose without a version shows a disabled 'not set' option", async () => {
  const render = await loadRenderer("RuntimeSettingRows.jsx", "ConsentRow");
  const props = (item, raw) => ({ item, raw, errors: {}, onChange() {} });
  const set = render(props(consentItem(CV, "v1", { allowed: ["v1", "v2"] }), "v1"));
  assert.match(set, /<select[^>]*data-testid="runtime-field-consent.cv_studio.notice_version"/);
  assert.deepEqual([...set.matchAll(/<option[^>]*value="([^"]*)"/g)].map((match) => match[1]), ["v1", "v2"]);
  assert.match(set, /data-source="env"/);
  assert.match(set, /Thông báo consent CV Studio/);

  const unset = render(props(consentItem(HANDOFF, "", { source: "default" }), ""));
  assert.match(unset, /<option[^>]*value=""[^>]*disabled[^>]*>— chưa đặt —</);
  assert.match(unset, /<option[^>]*value="handoff-v1"/);
  assert.match(unset, /data-testid="consent-unset-consent.interview_handoff.notice_version"/);
  assert.doesNotMatch(set, /consent-unset/);

  // an env value that is not in `allowed` is still the live one (the env is honoured as before): show it, never "not set"
  const legacy = render(props(consentItem(HANDOFF, "h1"), "h1"));
  assert.match(legacy, /<option[^>]*value="h1"[^>]*disabled[^>]*>h1</);
  assert.doesNotMatch(legacy, /<option[^>]*>— chưa đặt —<\/option>|data-testid="consent-unset/, "the live env value is not shown as 'not set'");
});

test("ConsentRow warns that users must agree again (cv_studio, handoff) or that only later applications are affected (screening)", async () => {
  const render = await loadRenderer("RuntimeSettingRows.jsx", "ConsentRow");
  const row = (key, value, raw, lng = "vi") => render({ item: consentItem(key, value, { allowed: ["a", "b", value].filter(Boolean) }), raw, errors: {}, onChange() {} }, lng);
  for (const key of [CV, HANDOFF]) {
    assert.match(row(key, "a", "a"), /phải đồng ý lại trước khi dùng tiếp/, key);
    assert.match(row(key, "a", "a", "en"), /must agree again before they can continue/, key);
  }
  assert.match(row(SCREENING, "a", "a"), /chỉ áp dụng cho đơn nộp sau đó/);
  assert.doesNotMatch(row(SCREENING, "a", "a"), /phải đồng ý lại trước/);
  assert.match(row(SCREENING, "a", "a", "en"), /consent given on applications already submitted stays valid/);

  const calm = row(CV, "a", "a");
  assert.match(calm, /data-pending="false"[^>]*class="mt-1 text-xs text-muted"/);
  const pending = row(CV, "a", "b");
  assert.match(pending, /data-pending="true"[^>]*class="mt-1 text-xs font-medium text-warning"/);
  assert.match(pending, /Sẽ có hiệu lực sau khi lưu\./);
});

test("ConsentRow shows the reason when the server or the screen refuses the version", async () => {
  const render = await loadRenderer("RuntimeSettingRows.jsx", "ConsentRow");
  const html = render({ item: consentItem(CV, "v1"), raw: "v1", errors: { value: "not_allowed" }, onChange() {} });
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /role="alert"[^>]*>Giá trị không được chấp nhận</);
});

test("SystemSettings has the Consent tab: in the tab list, among the runtime tabs (own footer), mounted", () => {
  const page = text("src/pages/admin/SystemSettings.jsx");
  assert.match(page, /\{ id: "consent", icon: FiCheckSquare \}/);
  assert.match(page, /\["runtimeLimits", "scoring", "consent", "statusOptions", "skillCatalog", "history"\]\.includes\(activeTab\)/);
  assert.match(page, /activeTab === "consent" && <ConsentTab \/>/);
  assert.match(text("src/components/admin/settings/ConsentTab.jsx"), /useRuntimeSettings\(CONSENT_TAB_GROUPS\)/);
});
