// Pure helpers of the CV Studio live preview (side-by-side A4 next to the editor).

/** A4 width in CSS px (210 mm at 96 dpi): the width the print template is laid out at inside the preview. */
export const A4_WIDTH_PX = 794;

/** Scale that fits the A4 page into `containerWidth` px; never enlarges, never collapses to 0. */
export function previewScale(containerWidth, pageWidth = A4_WIDTH_PX) {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0 || !(pageWidth > 0)) return 1;
  return Math.max(0.3, Math.min(1, containerWidth / pageWidth));
}

/** `data-cv-pick` value of a preview part: "basics", "<section>" or "<section>:<itemId>". */
export const pickValue = (section, itemId) => (itemId ? `${section}:${itemId}` : section);

/** Inverse of pickValue; null for anything that is not a non-empty section name. */
export function parsePick(value) {
  if (typeof value !== "string" || value.length === 0) return null;
  const at = value.indexOf(":");
  const section = at === -1 ? value : value.slice(0, at);
  const itemId = at === -1 ? null : value.slice(at + 1) || null;
  return section ? { section, itemId } : null;
}

/** DOM id of one item's editor block (ResumeSectionEditor); section headings use `sec-<section>`. */
export const editorItemDomId = (section, itemId) => `cv-edit-${section}-${itemId}`;

/** Side pane of the document page: "review" (default, the AI review) or "preview" (live A4). */
export const SIDE_PANES = ["review", "preview"];

