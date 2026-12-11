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
