// Glue of the document page for the AI helpers: "Kiểm tra mục này" and "Gợi ý bullet / summary". Builds the props the editor
// needs and owns which generate dialog is open. Nothing here calls the AI by itself: every request starts from a click.
// Which tool shows and when it is enabled is decided by toolEntries (pure, unit tested).
import { useState } from "react";
import { CV_STUDIO_GENERATE_ENABLED, CV_STUDIO_SECTION_REVIEW_ENABLED } from "../components/cv-studio/cv-studio-flag";
import { toolEntries } from "../utils/resume-studio/section-tools-model";
import useSectionReview from "./useSectionReview";
import useStudioGenerate from "./useStudioGenerate";

const FLAGS = Object.freeze({ sectionReview: CV_STUDIO_SECTION_REVIEW_ENABLED, generate: CV_STUDIO_GENERATE_ENABLED });

/**
 * @param {{documentId, revision, uiLanguage, savedResume, dirty, capabilities, consentGranted, contractOk, isConflictDisabled, onApply}} options
 * @returns {{editorTools, sectionReviewOn, reviewEntry, sectionRunning, gen, dialog, closeDialog, rerunSection}}
 *  dialog = {task: "bullet", section, itemId} | {task: "summary"} | null
 */
export default function useSectionTools({ documentId, revision, uiLanguage, savedResume, dirty, capabilities, consentGranted, contractOk, isConflictDisabled, onApply }) {
  const sections = useSectionReview({ documentId, revision, uiLanguage, enabled: FLAGS.sectionReview });
  const gen = useStudioGenerate({ documentId, revision, uiLanguage });
  const [dialog, setDialog] = useState(null);
  const entries = toolEntries({
    flags: FLAGS, capabilities, consentGranted, contractOk, dirty, savedResume,
    sectionRunning: sections.runningSection !== null, generating: gen.generating, serverOff: { review: sections.serverOff, generate: gen.serverOff },
  });

  const editorTools = {
    sectionReview: (section) =>
      !entries.review.show ? null : {
        section, entry: entries.review, revision, contractOk, isConflictDisabled, onApply,
        result: sections.resultFor(section), error: sections.errorFor(section), running: sections.runningSection === section,
        onRun: () => sections.run(section),
      },
    generateBullet: (section, itemId) => ({
      entry: entries.bullet(section, itemId),
      onGenerate: () => setDialog({ task: "bullet", section, itemId }),
    }),
    generateSummary: { entry: entries.summary, onGenerate: () => setDialog({ task: "summary" }) },
  };
  return {
    editorTools,
    sectionReviewOn: entries.review.show,
    reviewEntry: entries.review,
    sectionRunning: sections.runningSection !== null,
    gen,
    dialog,
    closeDialog: () => setDialog(null),
    // "Kiểm tra lại" from the apply notice goes through the same gate as the section's own button (consent, capabilities, contract, saved)
    rerunSection: (section) => (entries.review.enabled ? sections.run(section) : null),
  };
}
