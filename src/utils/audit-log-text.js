// Audit details come from the API as an English sentence or as raw JSON; these readers let the screens show plain text.

const DELETED = /^Deleted user: (.*) \(([^()]*)\), ID: (\S+), Role: (\w+)$/;

/** @returns {{ kind: "deleted", name, email, role } | { kind: "role" | "status", value } | null} null = show it as written */
export function readAuditDetails(details) {
  const text = String(details || "");
  const deleted = DELETED.exec(text);
  if (deleted) return { kind: "deleted", name: deleted[1], email: deleted[2], role: deleted[4] };
  try {
    const data = JSON.parse(text);
    if (typeof data?.role === "string") return { kind: "role", value: data.role };
    if (typeof data?.status === "string") return { kind: "status", value: data.status };
  } catch {
    // a plain sentence, not JSON
  }
  return null;
}

/** First block of a UUID: enough to tell accounts apart, short enough for one line. */
export const shortId = (id) => String(id ?? "").split("-")[0];
