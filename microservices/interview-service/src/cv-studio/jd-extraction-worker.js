// Background extraction of the structured JD of pending jobs (job_skill_extractions): newest job first, one 60 s lease per
// row, at most 3 AI attempts per content, a global daily cap. Off unless cv_studio.enabled (admin screen or env) and CV_STUDIO_JD_WORKER_ENABLED are "true".
// The claim commits first; the job is fetched AFTER it, so the content that is extracted is always the live one.
const crypto = require("node:crypto");
const { runtimeSettings } = require("@jobportal/service-kit");
const defaultStore = require("./jd-extraction-store");
const defaultUsage = require("./jd-worker-usage");
const { fetchJob, JobUnavailable } = require("./job-client");
const { extractJdSkills } = require("./jd-skills-client");
const { getJdExtractorVersion, peekJdExtractorVersion } = require("./ai-json-client");
const { jobFacts } = require("./job-content");

const MAX_ATTEMPTS = 3;
const RETRY_LATER_SECONDS = 60;
// Checked on every tick (the timer always runs), so the CV Studio switch on the admin screen also stops a running worker.
const enabled = () => runtimeSettings.get("cv_studio.enabled") && process.env.CV_STUDIO_JD_WORKER_ENABLED === "true";

function createJdWorker({ pool, logger, deps = {} }) {
  const {
    store = defaultStore, usage = defaultUsage, fetch = fetchJob, extract = extractJdSkills, getVersion = getJdExtractorVersion,
    peekVersion = peekJdExtractorVersion, pollMs = Number(process.env.CV_STUDIO_JD_WORKER_POLL_MS || 5000),
  } = deps;
  let timer = null;
  let running = null;

  async function runOnce() {
    if (!enabled()) return "disabled";
    if (!(await usage.hasBudget(pool, usage.dailyLimit()))) return "daily_limit";
    const token = crypto.randomUUID();
    const claim = await store.claimNext(pool, { token });
    if (!claim) return "idle";
    const { jobId, contentHash, attempts, reclaimed } = claim;
    if (reclaimed) {
      await usage.countReclaim(pool);
      logger.warn({ event: "jd_lease_reclaimed", jobId }, "jd extraction lease reclaimed");
    }
    const lease = { jobId, token, hash: contentHash };
    let fetched;
    try { fetched = await fetch(jobId, { log: logger }); } catch (error) {
      if (!(error instanceof JobUnavailable)) throw error;
      await store.release(pool, { jobId, token, retryInSeconds: RETRY_LATER_SECONDS });
      return "job_unavailable";
    }
    const facts = fetched.notFound ? null : jobFacts(fetched.job);
    if (!facts?.usable) return (await store.deleteLeased(pool, lease)) ? "deleted" : discard(lease);
    if (facts.lengthError) return (await store.markFailed(pool, { ...lease, liveHash: facts.hash, code: facts.lengthError })) ? "failed" : discard(lease);
    if (facts.hash !== contentHash) { await store.repoint(pool, { ...lease, hash: facts.hash, updatedAt: facts.updatedAt }); return "repointed"; }
    if (attempts >= MAX_ATTEMPTS) {
      // Stays failed under the version it was tried with: only a version change or a content change re-queues it.
      return (await store.afterFailure(pool, { ...lease, maxAttempts: MAX_ATTEMPTS, version: peekVersion() || null })) === "lost" ? "lost" : "failed";
    }
    return extractRow({ token, lease, facts });
  }

  // The row changed under the holder (an event re-pointed it): leave it as it is and free the lease.
  async function discard(lease) {
    await store.release(pool, lease);
    return "discarded";
  }

  async function extractRow({ token, lease, facts }) {
    const later = { jobId: lease.jobId, token, retryInSeconds: RETRY_LATER_SECONDS };
    const budget = Number(process.env.CV_STUDIO_JD_TIMEOUT_MS || 12000);
    const loaded = await getVersion(undefined, undefined, budget);
    if (loaded.failure || loaded.aborted) { await store.release(pool, later); return "version_unavailable"; }
    if (!(await usage.take(pool, usage.dailyLimit()))) { await store.release(pool, { jobId: lease.jobId, token }); return "daily_limit"; }
    if ((await store.recordAttempt(pool, lease)) === null) { await usage.refund(pool); return "lost"; }
    const out = await extract(facts.text, { expectedVersion: loaded.version, timeoutMs: budget });
    const failing = { ...lease, maxAttempts: MAX_ATTEMPTS, version: loaded.version };
    if (out.refundable) { await usage.refund(pool); await store.undoAttempt(pool, lease); await store.release(pool, later); return "not_sent"; } // no work done: not an attempt
    if (out.failure) return (await store.afterFailure(pool, failing)) === "failed" ? "failed" : "retry";
    if (out.degraded) { await store.afterFailure(pool, failing); return "degraded"; } // never stored as ready
    if (peekVersion() !== loaded.version) { await store.release(pool, { jobId: lease.jobId, token }); return "discarded"; }
    if (!(await store.saveReady(pool, { ...lease, version: loaded.version, result: out.jd }))) {
      await store.release(pool, { jobId: lease.jobId, token });
      return "discarded";
    }
    return "ready";
  }

  async function tick() {
    if (running) return;
    running = runOnce().catch((error) => logger.error({ err: error }, "jd extraction worker run failed")).finally(() => { running = null; });
    await running;
  }

  return {
    runOnce,
    start() { if (!timer) { timer = setInterval(tick, pollMs); timer.unref?.(); } },
    async stop() { clearInterval(timer); timer = null; await running; },
  };
}

module.exports = { createJdWorker };
