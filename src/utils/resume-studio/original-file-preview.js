// What the confirmation screen can show of the file the candidate just sent to the parser (it never leaves the browser).

const PDF_TYPES = new Set(["application/pdf"]);
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"]);

const extensionOf = (name) => (typeof name === "string" && name.includes(".") ? name.split(".").pop().toLowerCase() : "");

/** "pdf" | "image" | "none" (DOCX, TXT ... browsers cannot render them) | null when there is no file. */
export function originalPreviewKind(file) {
  if (!file) return null;
  const type = typeof file.type === "string" ? file.type.toLowerCase() : "";
  const ext = extensionOf(file.name);
  if (PDF_TYPES.has(type) || ext === "pdf") return "pdf";
  if (IMAGE_TYPES.has(type) || ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) return "image";
  return "none";
}

/** Upper-case extension for the "cannot preview .DOCX" note ("" when the name has none). */
export const originalExtension = (file) => extensionOf(file?.name).toUpperCase();
