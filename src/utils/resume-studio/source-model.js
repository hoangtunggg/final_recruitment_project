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
 * Problem and readiness of the chosen upload, derived from the capabilities loaded now.
 * While capabilities are still loading there is no format error, but nothing can be sent either.
 */
export function uploadState(file, capabilities) {
  if (!file || allowedExtensions(capabilities).length === 0) return { problem: null, ready: false };
  const problem = checkFile(file, capabilities);
  return { problem, ready: !problem };
}
