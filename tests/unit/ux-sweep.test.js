import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hasUnsavedWork, installStaleChunkReload, isReloading, shouldAutoReload } from "../../src/utils/stale-chunk-reload.js";
import { levelForJob, practiceAgainLink, readPreset } from "../../src/components/interview/interview-start-preset.js";
import { addSkills, latestDocument, skillsTextOfCv } from "../../src/components/dashboard/candidate-skills-model.js";
import { STATUS_HINT_KEY, STATUS_OPTIONS } from "../../src/components/employer/job-editor/job-editor-options.js";

const locale = (lang, ns) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/${ns}.json`, import.meta.url), "utf8"));
const strings = (value) => (typeof value === "string" ? [value] : Object.values(value).flatMap(strings));

test("auto reload after a deploy: once a minute at most, never over unsaved work", () => {
  const now = 1_000_000;
  assert.equal(shouldAutoReload({ now, last: 0, busy: false }), true);
  assert.equal(shouldAutoReload({ now, last: now - 5_000, busy: false }), false);
  assert.equal(shouldAutoReload({ now, last: now - 61_000, busy: false }), true);
  assert.equal(shouldAutoReload({ now, last: 0, busy: true }), false);
});

const fakeWindow = (storage) => {
  const win = new EventTarget();
  win.sessionStorage = storage;
  win.reloads = 0;
  win.location = { reload: () => (win.reloads += 1) };
  installStaleChunkReload(win);
  return win;
};

test("a page file that cannot load: no reload while a guard is active or without session storage", () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const guarded = fakeWindow(storage);
  const guard = (event) => event.preventDefault();
  guarded.addEventListener("beforeunload", guard);
  assert.equal(hasUnsavedWork(guarded), true);
  guarded.dispatchEvent(new Event("vite:preloadError"));
  assert.equal(guarded.reloads, 0);

  const blocked = fakeWindow({ getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
  blocked.dispatchEvent(new Event("vite:preloadError"));
  assert.equal(blocked.reloads, 0);
  assert.equal(isReloading(), false);

  guarded.removeEventListener("beforeunload", guard);
  guarded.dispatchEvent(new Event("vite:preloadError"));
  guarded.dispatchEvent(new Event("vite:preloadError"));
  assert.equal(guarded.reloads, 1);
  assert.equal(isReloading(), true);
});

test("interview level follows the job; an unknown one keeps the default", () => {
  assert.equal(levelForJob({ type: "Full-time", experience: "Senior Level" }), "senior");
  assert.equal(levelForJob({ experience: "Mid Level" }), "middle");
  assert.equal(levelForJob({ experience: "Entry Level" }), "fresher");
  assert.equal(levelForJob({ type: "Internship", experience: "Mid Level" }), "fresher");
  for (const job of [null, {}, { experience: "3 years" }]) assert.equal(levelForJob(job), null);
});

test("practise again: same job, track and level; unknown values are dropped", () => {
  const link = practiceAgainLink({ job_id: "a1", track: "java_backend", level: "senior" });
  assert.equal(link.to, "/interview?jobId=a1");
  assert.deepEqual(readPreset(link.state), { track: "java_backend", level: "senior" });
  assert.equal(practiceAgainLink({ job_id: null, track: "java_backend", level: "senior" }).to, "/interview");
  assert.deepEqual(readPreset({ practice: { track: "cobol", level: "guru" } }), { track: "", level: null });
  assert.deepEqual(readPreset(null), { track: "", level: null });
  // the job of the link must not replace the repeated track
  assert.match(readFileSync(new URL("../../src/hooks/useInterviewSetup.js", import.meta.url), "utf8"), /if \(!preset\?\.track\) detectForJob\(/);
});

test("skills from the CV: every group, latest document, no duplicates", () => {
  const content = { skills: [{ group: "Backend", items: ["Java", "Spring"] }, { group: null, items: ["SQL"] }, { group: "x" }] };
  assert.deepEqual(addSkills(["java"], skillsTextOfCv(content)), ["java", "Spring", "SQL"]);
  assert.equal(skillsTextOfCv(undefined), "");
  assert.equal(latestDocument([]), null);
  assert.equal(latestDocument([{ id: 1, updated_at: "2026-12-01" }, { id: 2, updated_at: "2026-12-20" }, { id: 3 }]).id, 2);
});

test("job form offers one open status, each with a hint", () => {
  assert.deepEqual(STATUS_OPTIONS, ["active", "Draft", "Closed"]);
  for (const value of STATUS_OPTIONS) assert.ok(STATUS_HINT_KEY[value]);
});

test("candidate texts have no in-house words", () => {
  for (const ns of ["cvStudio", "candidate", "interview"]) {
    for (const lang of ["vi", "en"]) {
      const bad = strings(locale(lang, ns)).filter((s) => /\bJD\b|Resume JSON|\bOCR\b/.test(s));
      assert.deepEqual(bad, [], `${lang}/${ns}`);
    }
    const mixed = strings(locale("vi", ns)).filter((s) => /(?<![\w{])(job|review)(?![\w}])/i.test(s));
    assert.deepEqual(mixed, [], `vi/${ns}`);
  }
});

test("employer screens use one word for the same count", () => {
  const vi = locale("vi", "employer");
  assert.equal(strings(vi).some((s) => /chờ xem xét/i.test(s)), false);
  assert.match(readFileSync(new URL("../../src/pages/employer/EmployerDashboard.jsx", import.meta.url), "utf8"), /const isPending = \(app\) => app\.status === "pending";/);
});
