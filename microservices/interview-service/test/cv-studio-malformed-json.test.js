// A malformed JSON body sent to a CV Studio route must never put the body (CV text) into the logs: it is answered
// 400 invalid_json and only the error type is logged. Runs the real createService in a child process and scans
// everything it printed. Other routes keep the kit's behaviour.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const MARKER = "SECRET_CV_SUMMARY_9f3a";

test("malformed JSON to /api/interviews/cv-studio routes: 400 invalid_json, and the body text is nowhere in the output", () => {
  const probe = path.join(__dirname, "..", "test-support", "malformed-json-probe.js");
  const run = spawnSync(process.execPath, [probe, MARKER], { encoding: "utf8", timeout: 30000, env: { PATH: process.env.PATH, LOG_LEVEL: "debug" } });
  const output = run.stdout + run.stderr;
  const line = run.stdout.split("\n").find((l) => l.startsWith("RESULT "));
  assert.ok(line, `probe did not finish: ${output.slice(0, 2000)}`);
  const results = JSON.parse(line.slice(7));
  assert.equal(results.length, 3);
  for (const r of results) {
    assert.equal(r.status, 400, `${r.method} ${r.path}`);
    assert.equal(JSON.parse(r.body).code, "invalid_json", `${r.method} ${r.path}`);
  }
  assert.doesNotMatch(output, new RegExp(MARKER), "malformed body text reached the logs");
  assert.match(output, /entity\.parse\.failed/, "the error type is logged");
});
