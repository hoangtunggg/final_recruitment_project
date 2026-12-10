// GET ${JOB_SERVICE_URL}/api/jobs/:id (public in job-service; returns any job, also inactive / pending).
const { readLimited, TooLarge } = require("../upstream-proxy");
const { isUuid } = require("@jobportal/service-kit");

const MAX_BYTES = 262144;
const timeoutMs = () => Number(process.env.JOB_SERVICE_TIMEOUT_MS || 5000);

class JobUnavailable extends Error {}

/** Resolves { job } or { notFound: true }; throws JobUnavailable (network, timeout, 5xx, non-JSON, id mismatch, too large). */
async function fetchJob(jobId, { signal, requestId, log } = {}) {
  const base = process.env.JOB_SERVICE_URL;
  if (!base || !isUuid(jobId)) throw new JobUnavailable(base ? "invalid job id" : "JOB_SERVICE_URL is not set");
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs());
  signal?.addEventListener("abort", stop);
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/api/jobs/${jobId}`, {
      headers: { Accept: "application/json", ...(requestId ? { "X-Request-ID": requestId } : {}) },
      signal: controller.signal,
    });
    if (response.status === 404) { await response.body?.cancel().catch(() => {}); return { notFound: true }; }
    if (response.status !== 200) throw new JobUnavailable(`status ${response.status}`);
    const json = JSON.parse(await readLimited(response, MAX_BYTES, controller));
    const job = json?.data ?? json;
    if (!job || typeof job !== "object" || String(job.id).toLowerCase() !== jobId.toLowerCase()) throw new JobUnavailable("unexpected body");
    return { job };
  } catch (error) {
    const reason = error instanceof TooLarge ? "too_large" : error instanceof JobUnavailable ? error.message : error.name === "AbortError" ? "timeout" : "unreachable";
    log?.warn({ upstream: "job-service", reason }, "job fetch failed");
    throw error instanceof JobUnavailable ? error : new JobUnavailable(reason);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

module.exports = { fetchJob, JobUnavailable };
