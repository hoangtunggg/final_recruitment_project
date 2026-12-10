// POST /cv-studio/jd: the structured JD of a job (job_id) or of pasted text (jd_text). Order: JD flag -> body -> consent ->
// extractor version -> branch. A job is extracted at most once per (content, extractor version) through a lease in
// job_skill_extractions shared with the worker; a ready result of the current version is free. Pasted text is never stored.
const crypto = require("node:crypto");
const { isUuid } = require("@jobportal/service-kit");
const { getJdExtractorVersion } = require("./ai-json-client");
const { extractJdSkills } = require("./jd-skills-client");
const { jobFacts, MIN_CHARS, MAX_CHARS } = require("./job-content");
const { jdHash, jobSource, PASTED } = require("./jd-hash");
const { JobUnavailable } = require("./job-client");
const usageStore = require("./usage-store");
const { failure, success } = require("./failure");

const waitMs = () => Number(process.env.CV_STUDIO_JD_TIMEOUT_MS || 12000);
const processing = () => failure(409, "jd_processing", "This job is being analysed; try again shortly", { retry_after_ms: 2000 });
const quotaExceeded = () => failure(429, "cv_studio_quota_exceeded", "Daily CV Studio limit reached");
const invalid = (message) => failure(400, "invalid_request", message);
const present = (value) => value !== undefined && value !== null;

function parseBody(body) {
  const { job_id: jobId, jd_text: text } = body || {};
  if (present(jobId) === present(text)) return invalid("Send exactly one of job_id or jd_text");
  if (present(jobId)) return isUuid(jobId) ? { jobId } : invalid("job_id must be a uuid");
  const size = typeof text === "string" ? [...text].length : 0;
  return size >= MIN_CHARS && size <= MAX_CHARS ? { text } : invalid(`jd_text must be a text of ${MIN_CHARS}..${MAX_CHARS} characters`);
}

const payload = (jd, jobId, source, version, degraded) => success({ jd_structured: jd, job_id: jobId, jd_hash: jdHash({ source, extractorVersion: version, jd }), degraded });

async function postJd({ pool, usage, store, jobs, userId, body, signal, ctx, consentFailure }) {
  if (process.env.CV_STUDIO_JD_ENABLED !== "true") return failure(404, "cv_studio_jd_disabled", "JD analysis is not available");
  const input = parseBody(body);
  if (input.status) return input;
  const denied = await consentFailure(userId, ctx);
  if (denied) return denied;
  const loaded = await getJdExtractorVersion(signal, ctx.requestId);
  if (loaded.aborted) return null;
  if (loaded.failure) return loaded.failure;
  const run = { pool, usage, store, jobs, userId, signal, ctx, consentFailure, version: loaded.version };
  return input.text !== undefined ? pasted(run, input.text) : fromJob(run, input.jobId);
}

async function refund({ pool, usage, userId, ctx }) {
  try { await usage.refund(pool, userId); } catch (error) { ctx.log?.error({ err: error }, "cv studio quota refund failed"); }
}

const ask = (run, text) => extractJdSkills(text, { expectedVersion: run.version, signal: run.signal, requestId: run.ctx.requestId, timeoutMs: waitMs() });

async function pasted(run, text) {
  const { pool, usage, userId, ctx } = run;
  if (!(await usage.take(pool, userId, usageStore.dailyLimit()))) return quotaExceeded();
  const out = await ask(run, text);
  if (out.refundable) await refund(run);
  if (out.aborted) return null;
  if (out.failure) return out.failure;
  return (await run.consentFailure(userId, ctx)) || payload(out.jd, null, PASTED, run.version, out.degraded);
}

async function fromJob(run, jobId) {
  const { pool, usage, store, userId, ctx } = run;
  let fetched;
  try { fetched = await run.jobs.fetchJob(jobId, { signal: run.signal, requestId: ctx.requestId, log: ctx.log }); } catch (error) {
    if (error instanceof JobUnavailable) return failure(503, "job_unavailable", "The job could not be loaded; try again");
    throw error;
  }
  const facts = fetched.notFound ? null : jobFacts(fetched.job);
  if (!facts?.usable) return failure(404, "job_not_available", "This job is not available");
  if (facts.lengthError) return failure(422, facts.lengthError, "The job description cannot be analysed");
  const done = (jd, degraded = false) => payload(jd, jobId, jobSource(jobId), run.version, degraded);
  const row = await store.getRow(pool, jobId);
  if (row?.status === "ready" && row.content_hash === facts.hash && row.extractor_version === run.version) return done(row.result);

  const token = crypto.randomUUID();
  const claim = await store.claimJob(pool, { jobId, hash: facts.hash, version: run.version, updatedAt: facts.updatedAt, token });
  if (claim.state === "ready") return done(claim.result);
  if (claim.state !== "claimed") return processing();
  const lease = { jobId, token, hash: facts.hash };
  if (!(await usage.take(pool, userId, usageStore.dailyLimit()))) { await store.release(pool, lease); return quotaExceeded(); }
  if ((await store.recordAttempt(pool, lease)) === null) return processing();
  const out = await ask(run, facts.text);
  if (out.refundable) await refund(run);
  if (out.aborted || out.refundable) { await store.release(pool, lease); return out.aborted ? null : out.failure; }
  if (out.failure) { await store.afterFailure(pool, lease); return out.failure; }
  if (out.degraded) { await store.afterFailure(pool, lease); return done(out.jd, true); } // used once, never stored as ready
  if (!(await store.saveReady(pool, { ...lease, version: run.version, result: out.jd }))) { await store.release(pool, lease); return processing(); }
  return (await run.consentFailure(userId, ctx)) || done(out.jd);
}

module.exports = { postJd };
