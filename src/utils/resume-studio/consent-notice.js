// The consent text the FE shows is versioned. The FE sends the version of the text it displays, never the server's
// current one, so a server-side text bump can never record agreement to words the user did not read.
export const CV_STUDIO_NOTICE_VERSION = "v1"; // same as the backend default

/** "current" (server's version = shown text) | "outdated" (differs, or the server said so on grant) | "unknown". */
export function noticeStatus(consent, grantError) {
  if (grantError?.code === "notice_version_outdated") return "outdated";
  const version = consent?.notice_version;
  if (typeof version !== "string" || version === "") return "unknown";
  return version === CV_STUDIO_NOTICE_VERSION ? "current" : "outdated";
}

// Interview handoff consent (purpose interview_handoff): own text, own version; must equal the resume-service env
// INTERVIEW_HANDOFF_NOTICE_VERSION. Any change to the consent text bumps it on both sides.
export const INTERVIEW_HANDOFF_NOTICE_VERSION = "handoff-v1";

/** Same as noticeStatus, against the handoff text version. */
export function handoffNoticeStatus(consent, grantError) {
  if (grantError?.code === "notice_version_outdated") return "outdated";
  const version = consent?.notice_version;
  if (typeof version !== "string" || version === "") return "unknown";
  return version === INTERVIEW_HANDOFF_NOTICE_VERSION ? "current" : "outdated";
}

/** Accept is enabled only when the box is ticked, the server has a notice to agree to and no request is running. */
export const canAcceptConsent = ({ ticked, busy, version }) => ticked === true && !busy && Boolean(version);

/** Body of the handoff grant: the version of the text on screen (an empty one is a bug, not a request). */
export function handoffGrantBody(noticeVersion) {
  if (typeof noticeVersion !== "string" || !noticeVersion) throw new TypeError("notice_version is required");
  return { notice_version: noticeVersion };
}
