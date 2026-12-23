import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadRenderer, readSrc } from "./support/render-hints.mjs";

const C = "components/cv-studio/";
const hint = (code, vi = "Gợi ý vi", en = "Hint en", example = null) => ({ code, target: {}, message: { vi, en }, example });
const codesOf = (html) => [...html.matchAll(/<li[^>]*data-code="([^"]+)"/g)].map((m) => m[1]);
const examples = { vi: "[Chức danh] với [số] năm kinh nghiệm", en: "[Job title] with [number] years of experience" };

test("BulletHints: a ul with one li per hint, data-code on each, text in the interface language", async () => {
  const render = await loadRenderer("BulletHints.jsx");
  const view = { hints: [hint("bullet_first_person", "Bỏ đại từ", "Drop the pronoun"), hint("bullet_weak_verb", "Động từ yếu", "Weak verb")], stale: false };
  const vi = render({ id: "hints-b_1", view });
  assert.match(vi, /^<ul id="hints-b_1"/);
  assert.deepEqual(codesOf(vi), ["bullet_first_person", "bullet_weak_verb"]);
  assert.match(vi, /Bỏ đại từ/);
  assert.doesNotMatch(vi, /Drop the pronoun/);
  const en = render({ id: "hints-b_1", view }, "en");
  assert.match(en, /Drop the pronoun/);
  assert.doesNotMatch(en, /Bỏ đại từ/);
});

test("BulletHints: no button, no input, no diff, no copy and no apply anywhere in a hint list", async () => {
  const render = await loadRenderer("BulletHints.jsx");
  const html = render({ id: "x", view: { hints: [hint("bullet_too_long")], stale: false } });
  assert.doesNotMatch(html, /<button|<input|<textarea|<a |role="button"|data-testid="[^"]*(generate|diff|apply|copy)/i);
});

test("BulletHints: an edited bullet shows the stale note instead of its hints", async () => {
  const render = await loadRenderer("BulletHints.jsx");
  const html = render({ id: "hints-b_1", view: { hints: [hint("bullet_weak_verb", "Động từ yếu", "Weak verb")], stale: true } });
  assert.match(html, /Đã sửa, lưu rồi bấm lại/);
  assert.match(html, /id="hints-b_1"/);
  assert.match(html, /data-testid="hint-stale"/);
  assert.doesNotMatch(html, /Động từ yếu|data-code/);
  assert.match(render({ id: "hints-b_1", view: { hints: [hint("bullet_weak_verb")], stale: true } }, "en"), /Edited; save, then click again/);
});

test("BulletHints renders nothing without a view", async () => {
  const render = await loadRenderer("BulletHints.jsx");
  assert.equal(render({ id: "x", view: null }), "");
  assert.equal(render({ id: "x", view: { hints: [], stale: false } }), "");
});

test("text is plain text: markup in a hint is escaped", async () => {
  const render = await loadRenderer("BulletHints.jsx");
  const html = render({ id: "x", view: { hints: [hint("bullet_weak_verb", "<img src=x onerror=alert(1)>", "<b>x</b>")], stale: false } });
  assert.doesNotMatch(html, /<img|<b>/);
  assert.match(html, /&lt;img/);
});

test("ItemHints: a list after the bullets with the same rules", async () => {
  const render = await loadRenderer("ItemHints.jsx");
  const html = render({ id: "hints-item-prj_1", view: { hints: [hint("item_no_result", "Chưa có kết quả", "No result")], stale: false } });
  assert.match(html, /^<ul id="hints-item-prj_1"/);
  assert.deepEqual(codesOf(html), ["item_no_result"]);
  assert.match(html, /Chưa có kết quả/);
  assert.doesNotMatch(html, /<button/);
  assert.match(render({ id: "i", view: { hints: [hint("item_no_result")], stale: true } }), /Đã sửa, lưu rồi bấm lại/);
  assert.equal(render({ id: "i", view: null }), "");
});

test("SummaryHints: hints plus the bracket template, labelled as a template", async () => {
  const render = await loadRenderer("SummaryHints.jsx");
  const view = { hints: [hint("summary_no_years", "Chưa nêu số năm", "No years", examples), hint("summary_no_skills", "Chưa nêu kỹ năng", "No skills", examples)], stale: false };
  const vi = render({ id: "hints-summary", view });
  assert.deepEqual(codesOf(vi), ["summary_no_years", "summary_no_skills"]);
  assert.match(vi, /Mẫu, thay phần trong \[ \] bằng thông tin thật/);
  assert.match(vi, /\[Chức danh\] với \[số\] năm kinh nghiệm/);
  assert.equal(vi.match(/data-testid="hint-template"/g).length, 1, "the same template is shown once");
  const en = render({ id: "hints-summary", view }, "en");
  assert.match(en, /Template: replace the parts in \[ \] with real details/);
  assert.match(en, /\[Job title\] with \[number\] years/);
  assert.doesNotMatch(vi + en, /<button|<input|<textarea/);
});

test("SummaryHints: no template when no hint carries one, stale note replaces everything", async () => {
  const render = await loadRenderer("SummaryHints.jsx");
  assert.doesNotMatch(render({ id: "s", view: { hints: [hint("summary_no_title")], stale: false } }), /hint-template/);
  const stale = render({ id: "s", view: { hints: [hint("summary_no_title", "Thiếu chức danh", "x", examples)], stale: true } });
  assert.match(stale, /Đã sửa, lưu rồi bấm lại/);
  assert.doesNotMatch(stale, /Thiếu chức danh|hint-template|Chức danh/);
  assert.equal(render({ id: "s", view: null }), "");
});

test("HintsBar: one button, the reason when disabled, the count when done", async () => {
  const render = await loadRenderer("HintsBar.jsx");
  const base = { entry: { show: true, enabled: true, reason: null }, running: false, error: null, result: null, onRun() {} };
  const idle = render(base);
  assert.match(idle, /data-testid="hints-button"/);
  assert.match(idle, /Gợi ý cách viết/);
  assert.doesNotMatch(idle, /disabled=""/);
  const dirty = render({ ...base, entry: { show: true, enabled: false, reason: "dirty" } });
  assert.match(dirty, /data-testid="hints-button"[^>]*disabled=""|disabled=""[^>]*data-testid="hints-button"/);
  assert.match(dirty, /aria-describedby="hints-bar-note"/);
  assert.match(dirty, /id="hints-bar-note"[^>]*>[^<]*(Lưu CV|bản đã lưu)/);
  assert.match(render({ ...base, result: { hints: [1, 2, 3] } }), /3 gợi ý/);
  assert.match(render({ ...base, result: { hints: [] } }), /Không có gợi ý nào|Chưa có gợi ý nào/);
  assert.match(render({ ...base, result: { hints: [1] } }, "en"), /1 hint/);
  assert.equal(render({ ...base, entry: { show: false, enabled: false, reason: null } }), "");
  assert.match(render({ ...base, running: true }), /role="status"/);
});

test("HintsBar: an error is announced and carries its code", async () => {
  const render = await loadRenderer("HintsBar.jsx");
  const html = render({ entry: { show: true, enabled: true, reason: null }, running: false, error: { status: 504, code: "ai_timeout" }, result: null, onRun() {} });
  assert.match(html, /role="alert"/);
  assert.match(html, /data-code="ai_timeout"/);
});

test("the editor links the hint list to its textarea and keeps the rest unchanged", () => {
  const list = readSrc(`${C}BulletListEditor.jsx`);
  assert.match(list, /"aria-describedby": hintId/);
  assert.match(list, /<BulletHints/);
  assert.match(list, /<ItemHints/);
  const basics = readSrc(`${C}BasicsEditor.jsx`);
  assert.match(basics, /<SummaryHints/);
  assert.match(readSrc(`${C}EditorField.jsx`), /aria-describedby/);
  const page = readSrc("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(page, /<HintsBar/);
  assert.match(page, /useStudioHints\(/);
});

test("hint files keep the CV out of storage, logs, toasts and the URL, and stay under 200 lines", () => {
  const files = [
    `${C}BulletHints.jsx`, `${C}ItemHints.jsx`, `${C}SummaryHints.jsx`, `${C}HintsBar.jsx`, `${C}HintList.jsx`, "hooks/useStudioHints.js",
    "utils/resume-studio/hints-model.js", `${C}BulletListEditor.jsx`, `${C}BasicsEditor.jsx`, `${C}ResumeSectionEditor.jsx`, "pages/cv-studio/StudioDocumentPage.jsx",
  ];
  for (const f of files) {
    const code = readSrc(f);
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|console\.|toast\(|navigate\(|setSearchParams|dangerouslySetInnerHTML/, f);
    assert.ok(code.split("\n").length <= 200, `${f} has ${code.split("\n").length} lines`);
  }
});

test("useStudioHints: click only, one flight, abortable, state only", () => {
  const hook = readSrc("hooks/useStudioHints.js");
  assert.match(hook, /createRunSlot\(\)/);
  assert.match(hook, /canStartHints\(/);
  assert.match(hook, /studioService\.hints\(/);
  assert.match(hook, /job\.signal/);
  assert.match(hook, /hintsAnswerAction\(/);
  assert.match(hook, /abort\(\)/);
  assert.match(hook, /dispose\(\)/);
  assert.doesNotMatch(hook, /useQuery|useMutation|setQueryData|queryKey|refreshQuota|useStudioKeys/);
  assert.doesNotMatch(hook, /useEffect\([^]*?\brun\(/, "no effect starts a request");
});

test("studioService posts only {revision} to documents/:id/hints", () => {
  const svc = readSrc("services/studioService.js");
  assert.match(svc, /documents\/\$\{id\(documentId\)\}\/hints`[\s\S]{0,80}hintsBody\(/);
  assert.match(svc, /hints:/);
});

test("flag: VITE_CV_STUDIO_HINTS_ENABLED needs the studio flag and is false in every env file", async () => {
  // spec 021: the build value is only the fallback now; its rules (exact "true", needs CV Studio on) are tested in cv-studio-flag.test.js
  const { buildFlagsFrom, resolveFlags } = await import("../../src/components/cv-studio/cv-studio-flag.js");
  assert.equal(buildFlagsFrom({ VITE_CV_STUDIO_HINTS_ENABLED: "true" }).CV_STUDIO_HINTS_ENABLED, true);
  assert.equal(resolveFlags(buildFlagsFrom({ VITE_CV_STUDIO_HINTS_ENABLED: "true" }), null).CV_STUDIO_HINTS_ENABLED, false, "needs the studio flag");
  const root = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  assert.match(root(".env.example"), /^VITE_CV_STUDIO_HINTS_ENABLED=false$/m);
  assert.match(root("Dockerfile.production"), /ARG VITE_CV_STUDIO_HINTS_ENABLED=false\nENV VITE_CV_STUDIO_HINTS_ENABLED=\$\{VITE_CV_STUDIO_HINTS_ENABLED\}/);
  const pw = root("playwright.config.js");
  assert.match(pw, /VITE_CV_STUDIO_HINTS_ENABLED: process\.env\.E2E_CV_STUDIO_P13 === "1"/);
});

test("errors: a disabled hints route and a changed revision have messages", async () => {
  const { describeStudioError, isHintsDisabled, ACTIONS } = await import("../../src/services/studio-errors.js");
  const { HINTS_REVISION_CHANGED } = await import("../../src/utils/resume-studio/hints-model.js");
  const off = { status: 404, code: "cv_studio_hints_disabled" };
  assert.equal(isHintsDisabled(off), true);
  assert.equal(isHintsDisabled({ status: 500, code: "cv_studio_hints_disabled" }), false);
  assert.equal(isHintsDisabled({ status: 404, code: "cv_studio_section_review_disabled" }), false);
  assert.deepEqual([describeStudioError(off).key, describeStudioError(off).action], ["errors.hintsDisabled", ACTIONS.NONE]);
  assert.equal(describeStudioError(HINTS_REVISION_CHANGED).key, "hints.revisionChanged");
});

test("i18n: every hints key exists in vi and en, and the wording promises nothing", () => {
  const load = (l) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${l}/cvStudio.json`, import.meta.url), "utf8"));
  const flat = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
  const vi = load("vi");
  const en = load("en");
  assert.deepEqual(flat(vi.hints).sort(), flat(en.hints).sort());
  const keys = new Set(flat(vi));
  for (const f of ["BulletHints", "ItemHints", "SummaryHints", "HintsBar", "HintList"]) {
    for (const [, key] of readSrc(`${C}${f}.jsx`).matchAll(/\bt\(\s*"([^"]+)"/g)) assert.ok(keys.has(key), `${f}: missing ${key}`);
  }
  for (const k of ["button", "again", "running", "stale", "template", "revisionChanged", "countOne", "countMany", "none", "note"]) assert.ok(vi.hints[k] && en.hints[k], k);
  for (const r of ["contract", "dirty", "running"]) assert.ok(vi.hints.reason[r] && en.hints.reason[r], `reason.${r}`);
  assert.equal(vi.hints.stale, "Đã sửa, lưu rồi bấm lại");
  assert.equal(vi.hints.template, "Mẫu, thay phần trong [ ] bằng thông tin thật");
  assert.ok(vi.errors.hintsDisabled && en.errors.hintsDisabled);
});
