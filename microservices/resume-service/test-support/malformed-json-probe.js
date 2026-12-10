// Child process for studio-malformed-json.test.js: the REAL createService (kit body parser, pino logger, kit error
// handler) with resume-service's router, hit with malformed JSON. Everything it logs goes to stdout/stderr, which the
// test scans for the CV text. (Other routes are not probed: the kit logs their parse errors, body included, as before.) Prints one `RESULT <json>` line.
process.env.JWT_SECRET = "x".repeat(40);
process.env.INTERNAL_SERVICE_TOKEN = "internal-test-token";
process.env.DATABASE_URL = "postgres://nobody:nobody@127.0.0.1:1/none"; // never connected: these requests stop before any query
process.env.CV_STUDIO_ENABLED = "true";
const { createService } = require("@jobportal/service-kit");
const { router } = require("../src/server");

const marker = process.argv[2];
const bad = `{"content":{"basics":{"summary":"${marker}"}},,}`;
const service = createService({ name: "resume-service", mount: "/api/resumes", router });
const server = service.app.listen(0, "127.0.0.1", async () => {
  const base = `http://127.0.0.1:${server.address().port}/api/resumes`;
  const results = [];
  for (const [method, path] of [["POST", "/studio/documents"], ["PUT", "/internal/studio/reviews"], ["PUT", "/studio/documents/x"]]) {
    const res = await fetch(base + path, { method, headers: { "content-type": "application/json" }, body: bad });
    results.push({ method, path, status: res.status, body: await res.text() });
  }
  process.stdout.write(`RESULT ${JSON.stringify(results)}\n`);
  setTimeout(() => process.exit(0), 200); // let pino flush
});
