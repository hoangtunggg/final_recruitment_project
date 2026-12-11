// Phase 11 FE review fixes (logic): abort lifecycle under StrictMode, cancel, waiting timer, focus target, device pixel check, state rules.
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const mod = (p) => import(`../../src/${p}`);
const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const baseResume = () => JSON.parse(readFileSync(file, "utf8")).resumes.base;
const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });
// A parse that waits until its signal aborts (the server is "still reading").
const hanging = (seen) => (f, signal) => new Promise((resolve, reject) => {
  seen.push({ f, signal, abortedAtStart: signal.aborted });
  if (signal.aborted) return reject(abortError());
  signal.addEventListener("abort", () => reject(abortError()));
});

test("H1: mount -> cleanup -> mount (StrictMode) leaves a live controller; the next request is not aborted", async () => {
  const { attachParseAbort, runParse } = await mod("utils/resume-studio/parse-abort.js");
  const ref = { current: null };
  const cleanup1 = attachParseAbort(ref);
  const first = ref.current;
  cleanup1();
  const cleanup2 = attachParseAbort(ref);
  assert.notEqual(ref.current, first, "second mount creates its own controller");
  const seen = [];
  const run = runParse(ref.current, hanging(seen), "f");
  assert.equal(seen[0].abortedAtStart, false);
  cleanup2(); // real unmount mid-request
  await assert.rejects(run, { name: "AbortError" });
  assert.equal(seen[0].signal.aborted, true);
});

test("H1: unmount mid-request aborts; a request that finished is left alone; the file and signal reach the parse function", async () => {
  const { attachParseAbort, runParse } = await mod("utils/resume-studio/parse-abort.js");
  const ref = { current: null };
  const cleanup = attachParseAbort(ref);
  const seen = [];
  const ok = await runParse(ref.current, (f, signal) => { seen.push({ f, signal }); return Promise.resolve("done"); }, "cv.pdf");
  assert.equal(ok, "done");
  assert.equal(seen[0].f, "cv.pdf");
  assert.ok(seen[0].signal instanceof AbortSignal);
  cleanup();
  assert.equal(seen[0].signal.aborted, false);
  const again = runParse(ref.current, hanging([]), "g"); // after real unmount nothing may start
  await assert.rejects(again, { name: "AbortError" });
});

test("M1: cancel() aborts the running request but the controller stays usable; isParseAbort tells aborts apart", async () => {
  const { createParseAbort, runParse, isParseAbort } = await mod("utils/resume-studio/parse-abort.js");
  const abort = createParseAbort();
  const seen = [];
  const run = runParse(abort, hanging(seen), "f");
  abort.cancel();
  await assert.rejects(run, (e) => isParseAbort(e));
  assert.equal(seen[0].signal.aborted, true);
  assert.equal(abort.next().aborted, false);
  assert.equal(isParseAbort(abortError()), true);
  assert.equal(isParseAbort(new Error("x")), false);
  assert.equal(isParseAbort(null), false);
});

test("M2/L-timer: the elapsed timer ticks real elapsed time and stop() clears exactly its interval", async () => {
  const { startElapsedTimer } = await mod("utils/resume-studio/parse-waiting.js");
  let now = 1000;
  const ticks = [];
  let fn = null;
  const cleared = [];
  const stop = startElapsedTimer((ms) => ticks.push(ms), { now: () => now, setIntervalFn: (cb, ms) => { fn = cb; assert.equal(ms, 1000); return 77; }, clearIntervalFn: (id) => cleared.push(id) });
  now = 4200;
  fn();
  assert.deepEqual(ticks, [3200]);
  assert.deepEqual(cleared, []);
  stop();
  assert.deepEqual(cleared, [77]);
});

test("M3: focus goes to the error after a failed parse, to the parse button after cancel, and nowhere while parsing or unchanged", async () => {
  const { parseFocusTarget } = await mod("utils/resume-studio/parse-waiting.js");
  assert.equal(parseFocusTarget({ wasParsing: true, parsing: false, hasError: true }), "error");
  assert.equal(parseFocusTarget({ wasParsing: true, parsing: false, hasError: false }), "button");
  assert.equal(parseFocusTarget({ wasParsing: true, parsing: true, hasError: false }), null);
  assert.equal(parseFocusTarget({ wasParsing: false, parsing: false, hasError: true }), null);
});

test("L1: device pixel check: more than 20 MP is refused, exactly 20 MP and unreadable sizes go to the server", async () => {
  const { MAX_PIXELS, pixelProblem, readImageSize } = await mod("utils/resume-studio/image-pixels.js");
  assert.equal(MAX_PIXELS, 20_000_000);
  const img = { name: "a.png", type: "image/png" };
  const sized = (width, height) => async () => ({ width, height });
  assert.equal(await pixelProblem(img, sized(5000, 4001)), "pixels");
  assert.equal(await pixelProblem(img, sized(5000, 4000)), null);
  assert.equal(await pixelProblem(img, async () => null), null);
  assert.equal(await pixelProblem(img, async () => { throw new Error("x"); }), null);
  let closed = 0;
  const size = await readImageSize(img, { createImageBitmapFn: async () => ({ width: 3, height: 4, close: () => { closed += 1; } }) });
  assert.deepEqual(size, { width: 3, height: 4 });
  assert.equal(closed, 1);
  assert.equal(await readImageSize(img, { createImageBitmapFn: async () => { throw new Error("undecodable"); } }), null);
  assert.equal(await readImageSize(img, {}), null); // no way to read dimensions here
});

test("L1: the pixel problem uses the same message key as the server's pixels error", async () => {
  const { problemKey } = await mod("utils/resume-studio/source-model.js");
  assert.equal(problemKey("pixels"), "errors.cvImageTooLarge");
});

test("L4/L5/L6/M13/M9: low-OCR state rules", async () => {
  const { confirmationReducer, createConfirmationState, summaryWarnings } = await mod("utils/resume-studio/parse-confirmation-state.js");
  const resp = (warnings) => ({ resume: baseResume(), extraction_info: { ocr_used: true }, field_confidence: {}, warnings, unassigned_lines: [] });
  const s = createConfirmationState(resp([
    { code: "low_ocr_confidence", target: null, lines: [1, 2, 3] },
    { code: "low_ocr_confidence", target: "basics/headline", lines: [1] },
  ]));
  assert.deepEqual(summaryWarnings(s), [{ code: "low_ocr_confidence", count: 3 }]); // lines (3), not keys (1)
  const keysOnly = createConfirmationState(resp([{ code: "low_ocr_confidence", target: "a/b", lines: [4] }, { code: "low_ocr_confidence", target: "a/c", lines: [5] }]));
  assert.deepEqual(summaryWarnings(keysOnly), [{ code: "low_ocr_confidence", count: 2 }]); // no doc-level entry: number of marked places
  const noTarget = createConfirmationState(resp([{ code: "low_ocr_confidence", lines: [9] }]));
  assert.deepEqual([...noTarget.lowOcrLines], [9]); // missing target = doc-level
  assert.equal(createConfirmationState(resp([{ code: "low_ocr_confidence", target: null, lines: [0, 2] }])).lowOcrLines.has(0), false); // lines are 1-based
  const parent = createConfirmationState(resp([{ code: "low_ocr_confidence", target: "experience/exp_1/bullets", lines: [4] }]));
  const edited = confirmationReducer(parent, { type: "edit_field", path: ["basics", "headline"], confidenceKey: "experience/exp_1/bullets/exp_1_b1/text", value: "x" });
  assert.equal(edited.lowOcrKeys.has("experience/exp_1/bullets"), false); // the list-level mark above an edited child goes too
  const other = confirmationReducer(parent, { type: "edit_field", path: ["basics", "headline"], confidenceKey: "basics/headline", value: "x" });
  assert.equal(other.lowOcrKeys.has("experience/exp_1/bullets"), true);
});

test("L6: guidance leaves out the page tip when the server gave no page limit", async () => {
  const { ocrGuideTips } = await mod("utils/resume-studio/ocr-guide.js");
  const t = (_k, o) => `Straight; PDF up to ${o.pages} pages; Use a text PDF`;
  assert.deepEqual(ocrGuideTips(t, { max_pages: 4 }), ["Straight", "PDF up to 4 pages", "Use a text PDF"]);
  assert.deepEqual(ocrGuideTips(t, {}), ["Straight", "Use a text PDF"]);
  assert.deepEqual(ocrGuideTips(t, null), ["Straight", "Use a text PDF"]);
});
