// Does a stored review still match the JD it was made with? "current" / "stale" / "unknown" (null: a review without JD).
// A job's JD is never trusted from storage alone: the job is re-fetched (resolveJobJd = jd-selection.currentJobJd) and its
// current jd_hash compared. Anything that cannot be told is "unknown", never a guess. Phase 09 reuses this file.
function classify({ reviewJdHash, expectedJdHash }) {
  if (reviewJdHash === "") return null;
  if (typeof expectedJdHash !== "string" || expectedJdHash === "") return "unknown";
  return reviewJdHash === expectedJdHash ? "current" : "stale";
}

/** Never throws. review = { jd_hash, job_id }; resolveJobJd(jobId) -> { state: "ready", jdHash } | anything else (= unknown). */
async function jdStatus(review, { requestedJdHash, resolveJobJd }) {
  try {
    if (review.jd_hash === "") return null;
    if (review.job_id) {
      const current = await resolveJobJd(review.job_id);
      if (current?.state !== "ready") return "unknown";
      return classify({ reviewJdHash: review.jd_hash, expectedJdHash: current.jdHash });
    }
    return classify({ reviewJdHash: review.jd_hash, expectedJdHash: requestedJdHash ?? review.jd_hash });
  } catch {
    return "unknown";
  }
}

module.exports = { classify, jdStatus };
