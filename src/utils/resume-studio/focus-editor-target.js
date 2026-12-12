// Moves the editor to a part of the CV: the one clicked in the live preview, or the one a review issue is about.
import { editorItemDomId } from "./live-preview-model";

const FIELD = "input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])";
const FLASH = ["ring-2", "ring-primary-500", "ring-offset-2"];
const FLASH_MS = 2000;

/** The bullet row with this id inside `block` (ids come from the CV, so they are compared, never put in a selector). */
const bulletRow = (block, bulletId) => [...block.querySelectorAll("[data-bullet-id]")].find((row) => row.dataset.bulletId === bulletId) ?? null;

/**
 * Scrolls the bullet (when `bulletId` is given and still in the editor), else the item's editor block, else the section
 * heading into view and focuses its first field. `flash` briefly rings the spot so the eye finds it.
 * Returns false when nothing matching is on the page (e.g. a section the editor does not show).
 */
export function focusEditorTarget({ section, itemId, bulletId = null, flash = false }, doc = globalThis.document) {
  if (!doc) return false;
  const block = (itemId && doc.getElementById(editorItemDomId(section, itemId))) || doc.getElementById(`sec-${section}`)?.closest("section");
  if (!block) return false;
  const spot = (bulletId && bulletRow(block, bulletId)) || block;
  const reduce = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  spot.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  const field = spot.querySelector(FIELD) ?? doc.getElementById(`sec-${section}`);
  field?.focus({ preventScroll: true });
  if (flash && spot.classList) {
    spot.classList.add(...FLASH);
    globalThis.setTimeout?.(() => spot.classList.remove(...FLASH), FLASH_MS);
  }
  return true;
}
