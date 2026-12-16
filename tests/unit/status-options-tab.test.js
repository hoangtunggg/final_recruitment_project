// Spec 021 US7 (T045-T046): the admin tab's row component and where the configured status list is wired in.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { toRaw } from "../../src/components/admin/settings/runtime-settings-model.js";
import { loadRenderer } from "./support/render-admin-settings.mjs";

const registry = createRequire(import.meta.url)("../../microservices/shared/src/settings-registry.js");
const text = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const defaults = registry.defaultOf(registry.SETTINGS_REGISTRY.find((definition) => definition.key === "applications.status_options"));
const item = () => ({ key: "applications.status_options", group: "applications", type: "status_options", parent: null, value: defaults, source: "default", version: 0, default: defaults, env_value: null });

test("StatusOptionRow: position, up / down (disabled at the ends), both labels, and a locked checkbox for pending / withdrawn", async () => {
  const render = await loadRenderer("StatusOptionRow.jsx");
  const rows = toRaw(item());
  const html = (index, extra = {}, lng = "vi") => render({ row: rows[index], index, last: rows.length - 1, errors: {}, onChange() {}, onMove() {}, ...extra }, lng);

  const first = html(0);
  assert.match(first, /data-testid="status-row-pending"/);
  assert.match(first, /data-testid="status-up-pending"[^>]*disabled=""/);
  assert.doesNotMatch(first, /data-testid="status-down-pending"[^>]*disabled=""/);
  assert.match(first, /data-testid="status-visible-pending"[^>]*disabled=""/);
  assert.match(first, /data-testid="status-locked-pending"/);
  assert.match(first, /value="Chờ xử lý"/);
  assert.match(first, /value="Pending"/);
  assert.match(first, /aria-label="Chuyển “pending” lên"/);

  const middle = html(4);
  assert.doesNotMatch(middle, /data-testid="status-(up|down)-interviewed"[^>]*disabled=""/);
  assert.doesNotMatch(middle, /data-testid="status-visible-interviewed"[^>]*disabled=""/);
  assert.doesNotMatch(middle, /status-locked/);
  assert.match(middle, /data-testid="status-position-interviewed"[^>]*>5</);

  assert.match(html(8), /data-testid="status-down-withdrawn"[^>]*disabled=""/);
  assert.match(html(4, {}, "en"), /Vietnamese label/);
});

test("StatusOptionRow: a hidden row is unchecked; label problems show their own message, not the number message", async () => {
  const render = await loadRenderer("StatusOptionRow.jsx");
  const row = { ...toRaw(item())[4], visible: false, label_vi: "" };
  const errors = { "interviewed.label_vi": "type", "interviewed.label_en": "above_max" };
  const html = render({ row, index: 4, last: 8, errors, onChange() {}, onMove() {} });
  assert.doesNotMatch(html, /data-testid="status-visible-interviewed"[^>]*checked/);
  assert.match(html, /role="alert"[^>]*>Nhập tên hiển thị</);
  assert.match(html, /role="alert"[^>]*>Tối đa 60 ký tự</);
  assert.match(html, /aria-invalid="true"/);
});

test("SystemSettings has the tab (own footer, mounted); the tab uses the status group; the status choosers read the configured list", () => {
  const page = text("src/pages/admin/SystemSettings.jsx");
  assert.match(page, /\{ id: "statusOptions", icon: FiList \}/);
  assert.match(page, /\["runtimeLimits", "scoring", "consent", "statusOptions", "skillCatalog", "history"\]\.includes\(activeTab\)/);
  assert.match(page, /activeTab === "statusOptions" && <StatusOptionsTab \/>/);
  assert.match(text("src/components/admin/settings/StatusOptionsTab.jsx"), /useRuntimeSettings\(STATUS_TAB_GROUPS\)/);
  for (const file of ["src/pages/admin/ApplicationsManagement.jsx", "src/components/employer/ApplicantTracker.jsx", "src/pages/employer/InterviewManagement.jsx"]) {
    assert.match(text(file), /useApplicationStatusOptions\(\)/, file);
  }
  for (const file of ["src/components/admin/applications/ApplicationStatusModal.jsx", "src/components/employer/applicant-tracker/ApplicantStatusModal.jsx"]) {
    assert.match(text(file), /statusChoices\.map\(/, file);
    assert.doesNotMatch(text(file), /APPLICATION_STATUSES/, `${file} no longer holds its own list`);
  }
  assert.match(text("src/pages/employer/interviews/InterviewStatusModal.jsx"), /nextStatuses\.map\(/);
  assert.doesNotMatch(text("src/components/employer/applicant-tracker/applicant-tracker-helpers.js"), /APPLICATION_STATUSES/, "one fallback list, not two");
});
