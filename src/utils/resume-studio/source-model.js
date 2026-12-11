// File rules of the "choose a CV" step; the formats and the size limit come from the AI service capabilities.
export const extensionOf = (name) => {
  const dot = String(name ?? "").lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
};

/** [".pdf", ".docx"] from capabilities.formats (empty until capabilities load). */
export const allowedExtensions = (capabilities) => (capabilities?.formats ?? []).flatMap((f) => f.extensions ?? []).map((e) => e.toLowerCase());

/** Value for <input accept>. */
export const acceptAttribute = (capabilities) => allowedExtensions(capabilities).join(",");

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/** null when the file may be sent; else "unsupported" | "too_large" | "empty". The server stays the final judge. */
export function checkFile(file, capabilities) {
  if (!file || file.size === 0) return "empty";
  if (!allowedExtensions(capabilities).includes(extensionOf(file.name))) return "unsupported";
  const max = capabilities?.max_file_bytes;
  if (Number.isFinite(max) && file.size > max) return "too_large";
  return null;
}

/**
 * What the "choose a CV" step shows and allows, derived from the capabilities loaded now. Same rules for both paths:
 * - capabilities still loading: no error, nothing can be sent;
 * - loaded but unusable (no formats, or parse switched off): `unavailable`, nothing can be sent;
 * - loaded: the chosen upload (or library resume, by extension; `downloadProblem` is what the downloaded file showed) is checked.
 */
export function sourceState({ mode, file, resume, capabilities, downloadProblem = null }) {
  const none = { problem: null, ready: false, unavailable: false };
  if (capabilities == null) return none;
  const allowed = allowedExtensions(capabilities);
  if (allowed.length === 0 || capabilities.features?.parse !== true) return { ...none, unavailable: true };
  if (mode === "upload") {
    if (!file) return none;
    const problem = checkFile(file, capabilities);
    return { problem, ready: !problem, unavailable: false };
  }
  if (!resume) return none;
  const problem = allowed.includes(extensionOf(resume.name)) ? downloadProblem : "unsupported";
  return { problem, ready: !problem, unavailable: false };
}
