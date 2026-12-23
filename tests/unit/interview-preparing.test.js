// First question: prepared on its own screen, then a 15 s countdown, and only then the clock, the question and its audio.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("the clock, the question screen and the reading all start after the countdown", () => {
  const session = src("hooks/useInterviewSession.js");
  const start = session.slice(session.indexOf("const startInterview"), session.indexOf("const endByButton"));
  const order = [
    'setScreen("preparing")',
    'streamQuestion("start"',
    "await startCountdown()",
    "S.startedAt = Date.now()",
    'setScreen("question")',
    "turns.showQuestion(done)",
  ].map((step) => start.indexOf(step));
  assert.ok(order.every((at) => at >= 0), `missing step: ${order}`);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("the countdown lasts 15 seconds and is dropped when the page is left", () => {
  const hook = src("hooks/useInterviewCountdown.js");
  assert.match(hook, /GET_READY_SECONDS = 15;/);
  assert.match(hook, /useEffect\(\(\) => \(\) => settleRef\.current\?\.\(false\), \[\]\)/);
  assert.match(src("hooks/useInterviewSession.js"), /if \(!\(await startCountdown\(\)\)\) return;/);
});

test("leaving is guarded while preparing as well as during the interview", () => {
  assert.match(
    src("pages/interview/InterviewPage.jsx"),
    /useInterviewLeaveGuard\(screen === "preparing" \|\| screen === "question"/
  );
});

test("waiting and ready texts exist in both languages", () => {
  for (const lang of ["vi", "en"]) {
    const { preparing } = JSON.parse(src(`i18n/locales/${lang}/interview.json`));
    for (const key of ["title", "lead", "readyTitle", "readyLead", "startNow", "tipsTitle"]) {
      assert.ok(preparing[key], `${lang}: preparing.${key}`);
    }
  }
});
