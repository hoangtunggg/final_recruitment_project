// The API stores notification text in English. The texts it writes itself are recognised here and shown in the
// language of the page; any other notification (for example one typed by an admin) stays as written.

/** @returns {{ kind: "statusUpdated", status: string } | { kind: "submitted" }
 *   | { kind: "newApplication", name: string, job: string } | null} */
export function knownNotification({ title, message, metadata } = {}) {
  if (title === "Application submitted") return { kind: "submitted" };
  if (title === "New application received" && metadata?.applicantName) {
    return { kind: "newApplication", name: metadata.applicantName, job: metadata.jobTitle };
  }
  if (title === "Application status updated") {
    const status = metadata?.status || /^Your application is now (\w+)\.$/.exec(message || "")?.[1];
    if (status) return { kind: "statusUpdated", status };
  }
  return null;
}

/** Only paths of this site can be opened from a notification. */
export const notificationPath = (link) => (/^\/(?![/\\])/.test(link || "") ? link : null);
