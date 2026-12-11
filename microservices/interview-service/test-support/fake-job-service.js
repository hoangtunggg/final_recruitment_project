// A fake job-service on 127.0.0.1 for the JD tests: GET /api/jobs/:id answers state.jobs[id] (any status, like the real one).
const http = require("node:http");

const JOB_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_JOB_ID = "55555555-5555-4555-8555-555555555555";

// Contact fields are markers: no test may ever see them in an AI request, a stored row or a log.
function jobFixture(over = {}) {
  return {
    id: JOB_ID, title: "Backend Developer", description: "Build and run payment APIs for a retail platform.",
    requirements: "3 years of Node.js and PostgreSQL experience.", responsibilities: "Design services and review code.",
    skills: "Node.js, PostgreSQL", status: "active", approvalStatus: "approved", contactEmail: "hr-secret@example.com",
    contactPhone: "0900000000", updatedAt: "2026-01-01T00:00:00.000Z", ...over,
  };
}

async function fakeJobService(state) {
  const server = http.createServer((req, res) => {
    const id = new URL(req.url, "http://x").pathname.split("/").pop();
    state.calls.jobs.push(id);
    res.writeHead(state.jobStatus || (state.jobs[id] ? 200 : 404), { "Content-Type": "application/json" });
    res.end(JSON.stringify(state.jobStatus ? { success: false } : state.jobs[id] ? { success: true, data: state.jobs[id] } : { success: false }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port };
}

module.exports = { fakeJobService, jobFixture, JOB_ID, OTHER_JOB_ID };
