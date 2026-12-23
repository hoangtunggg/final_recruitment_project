// File rules of the "choose a CV" step; the formats and the size limit come from the AI service capabilities.
export const extensionOf = (name) => {
  const dot = String(name ?? "").lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot).toLowerCase();
};

/** [".pdf", ".docx"] from capabilities.formats (empty until capabilities load). */
export const allowedExtensions = (capabilities) => (capabilities?.formats ?? []).flatMap((f) => f.extensions ?? []).map((e) => e.toLowerCase());

/** The CV library only ever holds PDF and DOCX (resume-service trusts the client MIME, so the extension is checked here). */
const LIBRARY_EXTENSIONS = [".pdf", ".docx"];
export const libraryExtensions = (capabilities) => allowedExtensions(capabilities).filter((e) => LIBRARY_EXTENSIONS.includes(e));

/** i18n key of the message for a checkFile problem. */
export const problemKey = (problem) =>
  problem === "too_large" ? "source.tooLarge" : problem === "pixels" ? "errors.cvImageTooLarge" : problem === "empty" ? "source.emptyFile" : problem === "legacy_doc" ? "source.legacyDoc" : "source.unsupportedFile";

// MIME types the browser file dialog may use per extension. Only for extensions capabilities lists; .doc is never here.
const MIME_BY_EXTENSION = {
  ".pdf": ["application/pdf"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".txt": ["text/plain"],
  ".md": ["text/markdown"],
  ".odt": ["application/vnd.oasis.opendocument.text"],
  ".rtf": ["application/rtf", "text/rtf"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
};
const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

/** True when the server offers OCR (some format has `ocr === true`): image upload and the OCR guidance depend on it. */
export const ocrOffered = (capabilities) => (capabilities?.formats ?? []).some((f) => f.ocr === true);

/** True for an image file (by extension) of a format that capabilities list. */
export const isImageFile = (file, capabilities) => {
  const ext = extensionOf(file?.name);
  return IMAGE_EXTENSIONS.includes(ext) && allowedExtensions(capabilities).includes(ext);
};

// A declared type that is not the image type of the extension means a renamed file; an empty type is allowed (some browsers send none).
const imageTypeMismatch = (file) => Boolean(file.type) && !(MIME_BY_EXTENSION[extensionOf(file.name)] ?? []).includes(file.type);

/** Value for <input accept>: each capabilities extension followed by its MIME types. */
export const acceptAttribute = (capabilities) => allowedExtensions(capabilities).flatMap((e) => [e, ...(MIME_BY_EXTENSION[e] ?? [])]).join(",");

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

/** null when the file may be sent; else "legacy_doc" | "unsupported" | "too_large" | "empty". The server stays the final judge. */
export function checkFile(file, capabilities) {
  if (!file || file.size === 0) return "empty";
  if (!allowedExtensions(capabilities).includes(extensionOf(file.name))) return extensionOf(file.name) === ".doc" ? "legacy_doc" : "unsupported";
  if (isImageFile(file, capabilities) && imageTypeMismatch(file)) return "unsupported";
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
  const ext = extensionOf(resume.name);
  const problem = libraryExtensions(capabilities).includes(ext) ? downloadProblem : ext === ".doc" ? "legacy_doc" : "unsupported";
  return { problem, ready: !problem, unavailable: false };
}

/** Saved documents made from this library CV, newest first (the order of the documents list). */
export const savedCopiesOf = (documents, resumeId) =>
  resumeId ? (documents ?? []).filter((d) => (d.source_resume_id ?? d.sourceResumeId) === resumeId) : [];
