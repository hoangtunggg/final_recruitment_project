// Daily budget of CV Studio AI attempts per user (interview_db.cv_studio_usage).
const { runtimeSettings } = require("@jobportal/service-kit");

// Read on every call (admin screen value -> CV_STUDIO_DAILY_LIMIT -> 30, see shared/src/settings-registry.js), so a saved limit
// applies without a restart and no code path caches it. Default 30 ~ 2 sessions of 1 parse + 5 reviews + 9 rewrites.
const dailyLimit = () => runtimeSettings.get("cv_studio.daily_limit");

async function usedToday(db, userId) {
  const { rows } = await db.query("SELECT calls FROM cv_studio_usage WHERE user_id=$1 AND day=current_date", [userId]);
  return rows[0]?.calls ?? 0;
}

/** Spends one attempt. One statement, so concurrent requests can never push `calls` past the limit. */
async function take(db, userId, limit = dailyLimit()) {
  const { rowCount } = await db.query(
    `INSERT INTO cv_studio_usage(user_id, day, calls) SELECT $1, current_date, 1 WHERE $2::int >= 1
     ON CONFLICT (user_id, day) DO UPDATE SET calls = cv_studio_usage.calls + 1 WHERE cv_studio_usage.calls < $2::int`,
    [userId, limit]
  );
  return rowCount === 1;
}

/** Gives one attempt back (only when no AI work was done: resume_busy, 404, request never sent). Never goes below zero. */
async function refund(db, userId) {
  await db.query("UPDATE cv_studio_usage SET calls = GREATEST(calls - 1, 0) WHERE user_id=$1 AND day=current_date", [userId]);
}

module.exports = { dailyLimit, usedToday, take, refund };
