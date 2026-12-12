// Moves the editor to the part of the CV the candidate clicked in the live preview.
import { editorItemDomId } from "./live-preview-model";

const FIELD = "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])";

/**
 * Scrolls the item's editor block (or, without an item, the section heading) into view and focuses its first field.
 * Returns false when nothing matching is on the page (e.g. a section the editor does not show).
 */
export function focusEditorTarget({ section, itemId }, doc = globalThis.document) {
  if (!doc) return false;
  const block = (itemId && doc.getElementById(editorItemDomId(section, itemId))) || doc.getElementById(`sec-${section}`)?.closest("section");
  if (!block) return false;
  const reduce = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  block.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  const target = block.querySelector(FIELD) ?? doc.getElementById(`sec-${section}`);
  target?.focus({ preventScroll: true });
  return true;
}
