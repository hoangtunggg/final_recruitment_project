// Decisions of the document page for "Kiểm tra mục này". Pure (no React, no browser APIs).
import { sectionFresh, sectionReviewEntry, sectionScopeKey } from "./section-review-model.js";

/** The consent is on only when it is explicitly granted. */
export const isGranted = (consent) => consent?.granted === true;

/**
 * Entry of the section review tool. `flags` = build flags {sectionReview}; `serverOff` = {review}.
 * The tool is hidden when its flag, the capabilities or the server say so; otherwise a disabled one carries the reason.
 */
export function toolEntries({ flags, capabilities, consentGranted, contractOk, dirty, sectionRunning, serverOff = {} }) {
  const base = { capabilities, consentGranted, contractOk, dirty };
  return { review: sectionReviewEntry({ ...base, flag: flags.sectionReview, running: sectionRunning, serverOff: serverOff.review }) };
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
