// Which JD a review / rewrite is made against: the stored ready result of a job (job_id) or a pasted jd_structured, never both.
// The job is fetched from job-service on EVERY call (also when a stored review will answer) so a closed or edited job is noticed.
// Extraction never happens here: no ready current result -> 409 jd_not_ready and the browser calls POST /jd first.
const { isUuid, runtimeSettings } = require("@jobportal/service-kit");
const { getJdExtractorVersion } = require("./ai-json-client");
const { jobFacts } = require("./job-content");
const { clientJd } = require("./jd-client-input");
const { storedJd, jdHash, jobSource, PASTED } = require("./jd-hash");
const { JobUnavailable } = require("./job-client");
const { failure } = require("./failure");

const present = (value) => value !== undefined && value !== null;
const invalid = (message) => failure(400, "invalid_request", message);
const disabled = () => failure(404, "cv_studio_jd_disabled", "JD analysis is not available");

/** Shape check of the browser body: { none: true } | { jobId } | { pasted } | { failure }. With the JD flag off any JD input is
 * 404 cv_studio_jd_disabled (before it is looked at); a bad jd_structured is 400 invalid_jd, nothing is spent. */
function parseJdInput(body) {
  const { job_id: jobId, jd_structured: structured } = body || {};
  if (!present(jobId) && !present(structured)) return { none: true };
  if (!runtimeSettings.get("cv_studio.jd.enabled")) return { failure: disabled() };
  if (present(jobId) && present(structured)) return { failure: invalid("Send job_id or jd_structured, not both") };
  if (present(jobId)) return isUuid(jobId) ? { jobId: jobId.toLowerCase() } : { failure: invalid("job_id must be a uuid") };
  const canonical = clientJd(structured);
  return canonical.error ? { failure: failure(400, "invalid_jd", `jd_structured: ${canonical.error}`) } : { pasted: canonical.value };
}

/** The job's stored JD if it is ready and current. Never extracts. Resolves { state: "ready", jd, jdHash, version } |
 * { state: "not_ready" | "unusable" } | { state: "too_long", code } | { failure } | { aborted }. */
async function currentJobJd({ store, jobs, pool, jobId, ctx, signal }) {
  const loaded = await getJdExtractorVersion(signal, ctx.requestId);
  if (loaded.aborted) return { aborted: true };
  if (loaded.failure) return { failure: loaded.failure };
  let fetched;
  try { fetched = await jobs.fetchJob(jobId, { signal, requestId: ctx.requestId, log: ctx.log }); } catch (error) {
    if (error instanceof JobUnavailable) return { failure: failure(503, "job_unavailable", "The job could not be loaded; try again") };
    throw error;
  }
  const facts = fetched.notFound ? null : jobFacts(fetched.job);
  if (!facts?.usable) return { state: "unusable" };
  if (facts.lengthError) return { state: "too_long", code: facts.lengthError };
  const row = await store.getRow(pool, jobId);
  if (row?.status !== "ready" || row.content_hash !== facts.hash || row.extractor_version !== loaded.version) return { state: "not_ready" };
  const jd = storedJd(row.result); // jsonb key order is not ours: always hash the canonical form
  if (!jd) return { state: "not_ready" };
  return { state: "ready", jd, jdHash: jdHash({ source: jobSource(jobId), extractorVersion: loaded.version, jd }), version: loaded.version };
}

const NOT_AVAILABLE = {
  unusable: () => failure(404, "job_not_available", "This job is not available"),
  not_ready: () => failure(409, "jd_not_ready", "This job has not been analysed yet; call POST /cv-studio/jd first"),
};

/** Resolves { jd: null, jdHash: "", jobId: null } | { jd, jdHash, jobId } | { failure } | { aborted }. `input` = parseJdInput(body). */
async function resolveJd({ store, jobs, pool, input, ctx, signal }) {
  if (input.none) return { jd: null, jdHash: "", jobId: null };
  if (!runtimeSettings.get("cv_studio.jd.enabled")) return { failure: disabled() };
  if (input.pasted) {
    const loaded = await getJdExtractorVersion(signal, ctx.requestId);
    if (loaded.aborted) return { aborted: true };
    if (loaded.failure) return { failure: loaded.failure };
    return { jd: input.pasted, jdHash: jdHash({ source: PASTED, extractorVersion: loaded.version, jd: input.pasted }), jobId: null };
  }
  const current = await currentJobJd({ store, jobs, pool, jobId: input.jobId, ctx, signal });
  if (current.aborted || current.failure) return current;
  if (current.state === "ready") return { jd: current.jd, jdHash: current.jdHash, jobId: input.jobId };
  if (current.state === "too_long") return { failure: failure(422, current.code, "The job description cannot be analysed") };
  return { failure: NOT_AVAILABLE[current.state]() };
}

module.exports = { parseJdInput, currentJobJd, resolveJd };
