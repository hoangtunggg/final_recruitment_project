const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const mimeOf = (contentType) => String(contentType || "").split(";")[0].trim().toLowerCase();

/** Browsers show PDF only. Anything else is offered as a download, never opened: the file comes from the applicant. */
export const isPreviewable = (contentType) => mimeOf(contentType) === PDF;

/** "CV - Phạm Hữu Phúc.pdf": keeps Vietnamese letters, drops what file systems refuse, extension follows the real type. */
export function resumeFileName(applicantName, contentType) {
  const name = String(applicantName || "").replace(/[\\/:*?"<>|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim();
  return `CV${name ? ` - ${name}` : ""}.${mimeOf(contentType) === DOCX ? "docx" : "pdf"}`;
}
