// Pure helpers of the "check CV against a job" flow (no React, no browser APIs): selection keys / request bodies,
// pasted-JD checks, the 409 jd_processing backoff and review freshness notices.
// Privacy: the only JD data allowed in a URL is the job uuid (plus the uuid of an uploaded CV); pasted text and jd_structured never reach a key or URL.
import { isJdDisabled, isJdNotReady, isJdProcessing, retryAfterMsOf } from "../../services/studio-errors.js";

export const MAX_JD_RETRIES = 5;
export const PASTED_MIN = 50;
export const PASTED_MAX = 20000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The job uuid (lower-case) from `?jobId=`, or null for anything else. */
export const parseJobIdParam = (value) => (typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null);

/** `/cv-studio[/<document>][?jobId=<uuid>][&resumeId=<uuid>]`; invalid ids are dropped. `resumeId` preselects an uploaded CV. */
export function studioJobUrl(jobId, documentId, resumeId) {
  const base = documentId ? `/cv-studio/${encodeURIComponent(documentId)}` : "/cv-studio";
  const job = parseJobIdParam(jobId);
  const resume = parseJobIdParam(resumeId); // same uuid rule
  const query = [job && `jobId=${job}`, resume && `resumeId=${resume}`].filter(Boolean).join("&");
  return query ? `${base}?${query}` : base;
}

/** Selection: {kind:"none"} | {kind:"job", jobId} | {kind:"pasted", jdHash, jdStructured, degraded}. */
export function jdSelectionKey(selection) {
  if (selection?.kind === "job") return `job:${selection.jobId}`;
  if (selection?.kind === "pasted") return `pasted:${selection.jdHash}`;
  return "none";
}

/** Fields added to the review / rewrite body. */
export function jdRequestBody(selection) {
  if (selection?.kind === "job") return { job_id: selection.jobId };
  if (selection?.kind === "pasted") return { jd_structured: selection.jdStructured };
  return {};
}

/** Query of GET .../reviews/latest for a JD review: exactly one of job_id / jd_hash, plus ui_language. */
export function latestJdQuery({ jobId, jdHash, uiLanguage }) {
  const query = new URLSearchParams();
  if (jobId) query.set("job_id", jobId);
  else if (jdHash) query.set("jd_hash", jdHash);
  else throw new Error("latestJdQuery needs a job id or a jd hash");
  query.set("ui_language", uiLanguage);
  return query;
}

// Mirrors PASTED_FORBIDDEN of the interview-service (only \t \n \r allowed as control characters; no lone surrogates).
// eslint-disable-next-line no-control-regex -- the control range is the point
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** {size (code points after BOM strip), ok, reason: "too_short"|"too_long"|"invalid_chars"|null} */
export function pastedJdState(text) {
  const clean = typeof text === "string" ? text.replaceAll("\uFEFF", "") : "";
  const size = [...clean].length;
  let reason = null;
  if (FORBIDDEN.test(clean)) reason = "invalid_chars";
  else if (size < PASTED_MIN) reason = "too_short";
  else if (size > PASTED_MAX) reason = "too_long";
  return { size, ok: reason === null, reason };
}

/** Wait before retry number `attempt + 1` (0-based): 2, 4, 8, 10, 10 s; null after MAX_JD_RETRIES. */
export function nextJdRetryDelay(attempt, retryAfterMs = null) {
  if (attempt >= MAX_JD_RETRIES) return null;
  return Math.min(10000, Math.max(retryAfterMs ?? 2000, 2000 * 2 ** attempt));
}

const abortError = () => Object.assign(new Error("aborted"), { name: "AbortError" });

/** Resolves after `ms`; rejects with an AbortError as soon as `signal` aborts. */
export function abortableDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Request body of POST /jd: a job id (free when ready) or pasted text. */
export const prepareJdBody = ({ jobId, jdText }) => (jobId ? { job_id: jobId } : { jd_text: jdText });

/** Runs `request` and repeats it only on 409 jd_processing; any other error is thrown at once. */
export async function prepareWithBackoff({ request, signal, wait = abortableDelay, onWaiting }) {
  for (let attempt = 0; ; attempt += 1) {
    if (signal?.aborted) throw abortError();
    try {
      return await request(signal);
    } catch (error) {
      const ms = isJdProcessing(error) ? nextJdRetryDelay(attempt, retryAfterMsOf(error)) : null;
      if (ms === null) throw error;
      onWaiting?.({ attempt: attempt + 1, ms });
      await wait(ms, signal);
    }
  }
}

/** `call()`; on 409 jd_not_ready runs `prepare()` once and calls again (a second failure is thrown). */
export async function runWithJd({ call, prepare }) {
  try {
    return await call();
  } catch (error) {
    if (!isJdNotReady(error)) throw error;
    await prepare();
    return call();
  }
}

/** Ordered notices: "document_stale" | "jd_stale" | "jd_unknown". */
export function reviewNotices(review, revision) {
  if (!review) return [];
  const notices = [];
  if (review.documentStale || review.documentRevision !== revision) notices.push("document_stale");
  if (review.jdStatus === "stale") notices.push("jd_stale");
  if (review.jdStatus === "unknown") notices.push("jd_unknown");
  return notices;
}

export function reviewFreshness(review, revision) {
  return {
    docFresh: Boolean(review) && !review.documentStale && review.documentRevision === revision,
    jdFresh: !review || review.jdStatus === null || review.jdStatus === "current",
  };
}

/** JD checks are on only with the build flag, `features.job_check` and no 404 cv_studio_jd_disabled seen. */
export const jdAvailableFrom = ({ flag, capabilities, disabledByServer = false }) =>
  Boolean(flag) && capabilities?.features?.job_check === true && !disabledByServer;

/** 404 cv_studio_jd_disabled from ANY JD route (POST /jd, review, rewrite, GET latest): the server has JD off. */
export const isJdDisabledError = (error) => error?.status === 404 && isJdDisabled(error);

/** The `?jobId` only counts while JD checks are available (banner, job fetch, links, first selection). */
export const jobIdIfAvailable = (jobId, available) => (jobId && available ? jobId : null);

export const initialJdSelection = (jobId, available) => {
  const job = jobIdIfAvailable(jobId, available);
  return job ? { kind: "job", jobId: job } : { kind: "none" };
};

/** Picker choice "none" | "job" -> selection (job only while available and arrived with a job id). */
export const selectJdKind = (kind, { jobId, available }) => (kind === "job" ? initialJdSelection(jobId, available) : { kind: "none" });

/** Which "latest review" route a selection reads: the JD route or the phase-07 (no JD) route. */
export const latestRoute = (jd) => (jd?.latest ? "jd" : "plain");

/** A cancelled wait is not an error to show. */
export const visibleError = (error) => (error?.name === "AbortError" ? null : (error ?? null));

/** "Optimize my CV for this job" button: signed-in jobseeker, JD flag on. */
export const canShowJobCta = ({ flag, isAuthenticated, role }) => Boolean(flag) && Boolean(isAuthenticated) && role === "jobseeker";
