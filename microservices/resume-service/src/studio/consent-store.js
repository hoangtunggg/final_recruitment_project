// Per-purpose consent. Every write path locks the active consent row FOR SHARE; revoking UPDATEs that same row,
// so a revoke waits for in-flight writers and writers that start later find no active row.
const { withTransaction, addOutbox, runtimeSettings } = require("@jobportal/service-kit");
const { fail } = require("./api-error");

const PURPOSES = ["cv_studio", "interview_handoff"];
// Read on every call: admin screen value -> CV_STUDIO_ENABLED -> off.
const studioEnabled = () => runtimeSettings.get("cv_studio.enabled");

// Registry key of each purpose's notice version (spec 021 US5).
const NOTICE_KEYS = { cv_studio: "consent.cv_studio.notice_version", interview_handoff: "consent.interview_handoff.notice_version" };

// Current notice version of a purpose ("" = purpose unavailable). Read on every call: admin screen value -> the service's env
// (CV_STUDIO_NOTICE_VERSION / INTERVIEW_HANDOFF_NOTICE_VERSION) -> registry default. A new version makes every older grant stop
// counting at the next read (consent_required), and a client that still sends the old one gets 409 notice_version_outdated.
function noticeVersion(purpose) {
  return String(runtimeSettings.get(purpose === "cv_studio" ? NOTICE_KEYS.cv_studio : NOTICE_KEYS.interview_handoff) ?? "").trim();
}

async function lockActiveConsent(client, userId, purpose, version) {
  if (!version) return null;
  const { rows } = await client.query(
    `SELECT granted_at FROM cv_studio_consents
      WHERE user_id = $1 AND purpose = $2 AND notice_version = $3 AND revoked_at IS NULL FOR SHARE`,
    [userId, purpose, version],
  );
  return rows[0] || null;
}

async function requireConsent(client, userId) {
  if (!(await lockActiveConsent(client, userId, "cv_studio", noticeVersion("cv_studio")))) {
    fail(403, "consent_required", "CV Studio consent is required");
  }
}

async function consentState(db, userId, purpose) {
  const version = noticeVersion(purpose);
  const { rows } = await db.query(
    `SELECT granted_at FROM cv_studio_consents
      WHERE user_id = $1 AND purpose = $2 AND notice_version = $3 AND revoked_at IS NULL`,
    [userId, purpose, version],
  );
  return { purpose, notice_version: version, granted: Boolean(rows[0] && version), granted_at: rows[0]?.granted_at ?? null };
}

async function grantConsent(pool, userId, purpose) {
  const version = noticeVersion(purpose);
  await withTransaction(pool, async (client) => {
    if (purpose === "interview_handoff") await requireConsent(client, userId);
    // An active grant is left untouched (granted_at stays); a revoked one is re-granted with a new granted_at.
    await client.query(
      `INSERT INTO cv_studio_consents (user_id, purpose, notice_version) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, purpose, notice_version)
       DO UPDATE SET granted_at = now(), revoked_at = NULL WHERE cv_studio_consents.revoked_at IS NOT NULL`,
      [userId, purpose, version],
    );
  });
  return consentState(pool, userId, purpose);
}

// One outbox event per revoke that changed something (no content: ids, purposes, time). interview-service removes its
// review links on it. Also used by user.deleted. Same transaction as the change.
async function emitConsentRevoked(client, userId, purposes, revokedAt) {
  if (purposes.length) await addOutbox(client, "user", userId, "cv_studio.consent_revoked", { userId, purposes, revokedAt });
}

// Revoking cv_studio revokes interview_handoff in the same transaction (cv_studio row first: same order as writers).
async function revokeConsent(pool, userId, purpose) {
  const purposes = purpose === "cv_studio" ? ["cv_studio", "interview_handoff"] : [purpose];
  await withTransaction(pool, async (client) => {
    const changed = [];
    let revokedAt = null;
    for (const item of purposes) {
      const { rows } = await client.query(
        "UPDATE cv_studio_consents SET revoked_at = now() WHERE user_id = $1 AND purpose = $2 AND revoked_at IS NULL RETURNING purpose, revoked_at",
        [userId, item],
      );
      if (rows.length) { changed.push(item); revokedAt = new Date(rows[0].revoked_at).toISOString(); }
    }
    await emitConsentRevoked(client, userId, changed, revokedAt);
  });
}

// Shape pinned for interview-service. cv_studio counts as not granted while the flag is off, and
// interview_handoff never counts without a granted cv_studio (same rule as the grant route).
async function internalConsents(pool, userId) {
  const out = {};
  let studioGranted = false;
  for (const purpose of PURPOSES) {
    const state = await consentState(pool, userId, purpose);
    const granted = purpose === "cv_studio" ? state.granted && studioEnabled() : state.granted && studioGranted;
    if (purpose === "cv_studio") studioGranted = granted;
    out[purpose] = { granted, notice_version: state.notice_version || null, granted_at: granted ? state.granted_at : null };
  }
  return out;
}

async function hasActiveConsent(db, userId) {
  return studioEnabled() && (await consentState(db, userId, "cv_studio")).granted;
}

module.exports = { PURPOSES, studioEnabled, noticeVersion, lockActiveConsent, requireConsent, consentState, grantConsent, revokeConsent, emitConsentRevoked, internalConsents, hasActiveConsent };
