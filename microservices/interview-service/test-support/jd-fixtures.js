// Helpers for the JD review tests: a job whose structured JD is already extracted (a `ready` row of the current version).
const { jobFixture } = require("./fake-job-service");
const { JD_VERSION, jdAnswer } = require("./cv-studio-harness");
const { jobFacts } = require("../src/cv-studio/job-content");
const { canonicalJd, jdHash, jobSource } = require("../src/cv-studio/jd-hash");

const hashOf = (jobId, jd, version = JD_VERSION) => jdHash({ source: jobSource(jobId), extractorVersion: version, jd });

/** Serves `job` from the fake job-service and stores a ready extraction for its live content. Returns { jd, hash }. */
function seedReadyJob(h, job = jobFixture(), over = {}) {
  const jd = over.jd || canonicalJd(jdAnswer(h.state).jd_structured).value;
  h.state.jobs[job.id] = job;
  h.store.seed(job.id, { status: "ready", content_hash: jobFacts(job).hash, extractor_version: JD_VERSION, result: jd, ...over.row });
  return { jd, hash: hashOf(job.id, jd) };
}

module.exports = { seedReadyJob, hashOf };
