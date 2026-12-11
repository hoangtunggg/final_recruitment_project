// Decisions of the document page for "Kiểm tra mục này" and "Gợi ý bullet / summary". Pure (no React, no browser APIs).
import { generateEntry } from "./generate-model.js";
import { sectionFresh, sectionReviewEntry, sectionScopeKey } from "./section-review-model.js";

/** The consent is on only when it is explicitly granted. */
export const isGranted = (consent) => consent?.granted === true;

/**
 * Entries of every AI tool of the saved document. `flags` = build flags {sectionReview, generate}; `serverOff` = {review, generate}.
 * A tool is hidden when its flag, the capabilities or the server say so; otherwise a disabled one carries the reason.
 */
export function toolEntries({ flags, capabilities, consentGranted, contractOk, dirty, savedResume, sectionRunning, generating, serverOff = {} }) {
  const base = { capabilities, consentGranted, contractOk, dirty };
  const gen = { ...base, flag: flags.generate, running: generating, serverOff: serverOff.generate, savedResume };
  return {
    review: sectionReviewEntry({ ...base, flag: flags.sectionReview, running: sectionRunning, serverOff: serverOff.review }),
    bullet: (section, itemId) => generateEntry({ ...gen, task: "bullet", itemRef: { section, itemId } }),
    summary: generateEntry({ ...gen, task: "summary" }),
  };
}

/** A section review starts only from an enabled entry, on a loaded revision, with no other one in flight. */
export const canStartSection = ({ enabled, documentId, revision, busy }) => Boolean(enabled) && Boolean(documentId) && revision != null && !busy;

/** Apply from a section review: the result belongs to the revision on screen and the contract is supported. */
export const sectionApplyAllowed = (result, revision, contractOk) => sectionFresh(result, revision) && contractOk === true;

/** Where a section answer is kept: the ticket's document, the language it was asked in, the section scope. */
export const sectionStorePlan = ({ ticket, language, section }) => ({ id: ticket.id, language, scopeKey: sectionScopeKey(section) });

/** "Kiểm tra lại" after a stale apply: a section origin uses that section's gate and spinner, anything else the whole-CV review. */
export function reviewAgainState({ origin, dirty, wholeRunning, sectionEntry, sectionRunning }) {
  if (origin?.kind === "section") return { can: Boolean(sectionEntry?.enabled), running: sectionRunning };
  return { can: !dirty, running: wholeRunning };
}
