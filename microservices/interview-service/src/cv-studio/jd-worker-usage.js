// Global daily cap of worker AI calls (all replicas) in interview_db.job_skill_worker_days, plus the lease-reclaim counter.
const { runtimeSettings } = require("@jobportal/service-kit");

// Read on every call: admin screen value -> CV_STUDIO_JD_WORKER_DAILY_LIMIT -> 250.
const dailyLimit = () => runtimeSettings.get("cv_studio.jd_worker.daily_limit");

async function hasBudget(db, limit = dailyLimit()) {
  const { rows } = await db.query("SELECT calls FROM job_skill_worker_days WHERE day = current_date");
  return (rows[0]?.calls ?? 0) < limit;
}

/** Spends one call. One statement, so concurrent workers can never push `calls` past the limit. */
async function take(db, limit = dailyLimit()) {
  const { rowCount } = await db.query(
    `INSERT INTO job_skill_worker_days(day, calls) SELECT current_date, 1 WHERE $1::int >= 1
     ON CONFLICT (day) DO UPDATE SET calls = job_skill_worker_days.calls + 1 WHERE job_skill_worker_days.calls < $1::int`,
    [limit]
  );
  return rowCount === 1;
}

async function refund(db) {
  await db.query("UPDATE job_skill_worker_days SET calls = GREATEST(calls - 1, 0) WHERE day = current_date");
}

/** A lease was reclaimed after expiry: the previous holder may have paid for an AI call that was lost. */
async function countReclaim(db) {
  await db.query(
    "INSERT INTO job_skill_worker_days(day, reclaims) VALUES (current_date, 1) ON CONFLICT (day) DO UPDATE SET reclaims = job_skill_worker_days.reclaims + 1"
  );
}

module.exports = { dailyLimit, hasBudget, take, refund, countReclaim };
