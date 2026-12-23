const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { applicationEventHandlers: handlers } = require("../src/application-events");

const run = async (type, payload) => {
  const rows = [];
  const client = { query: async (_sql, [userId, title, message, kind, link, metadata]) => rows.push({ userId, title, message, kind, link, metadata: JSON.parse(metadata) }) };
  await handlers[type](client, { payload });
  return rows;
};
const submitted = { applicationId: "a1", userId: "candidate", jobId: "j1", status: "pending" };

test("a new application is reported to the candidate and to the job's employer", async () => {
  const [candidate, employer, ...rest] = await run("application.submitted", { ...submitted, employerId: "boss", applicantName: "Lê An", jobTitle: "Backend" });
  assert.equal(rest.length, 0);
  assert.equal(candidate.userId, "candidate");
  assert.deepEqual(candidate.metadata, submitted); // the employer's id is not passed on to the candidate
  assert.deepEqual(employer, {
    userId: "boss", title: "New application received", message: "Lê An applied for Backend.", kind: "info",
    link: "/employer/jobs/j1/applicants", metadata: { applicationId: "a1", jobId: "j1", applicantName: "Lê An", jobTitle: "Backend" },
  });
});

test("a job without an owner, or an older event, only notifies the candidate", async () => {
  assert.deepEqual((await run("application.submitted", submitted)).map((row) => row.userId), ["candidate"]);
  assert.deepEqual((await run("application.submitted", { ...submitted, employerId: null, applicantName: "A", jobTitle: "B" })).length, 1);
});

test("a status change is reported to the candidate only", async () => {
  const rows = await run("application.status_changed", { ...submitted, status: "hired" });
  assert.deepEqual(rows.map((row) => [row.userId, row.message]), [["candidate", "Your application is now hired."]]);
});

test("every notification type is one the table accepts", async () => {
  const sql = fs.readFileSync(path.join(__dirname, "../migrations/001_notifications.sql"), "utf8");
  const allowed = sql.match(/CHECK\(type IN \(([^)]*)\)/)[1].split(",").map((value) => value.replaceAll("'", "").trim());
  const rows = [
    ...(await run("application.submitted", { ...submitted, employerId: "boss", applicantName: "A", jobTitle: "B" })),
    ...(await run("application.status_changed", submitted)),
  ];
  assert.equal(rows.length, 3);
  for (const row of rows) assert.ok(allowed.includes(row.kind), row.kind);
});
