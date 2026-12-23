// Glue of the document page for "Kiểm tra mục này". Builds the props the editor needs. Nothing here calls the AI by itself:
// every request starts from a click. Which tool shows and when it is enabled is decided by toolEntries (pure, unit tested).
import { useFeatureFlags } from "../components/cv-studio/cv-studio-flag";
import { toolEntries } from "../utils/resume-studio/section-tools-model";
import useSectionReview from "./useSectionReview";

/**
 * @param {{documentId, revision, uiLanguage, dirty, capabilities, consentGranted, contractOk, isConflictDisabled, onApply}} options
 * @returns {{editorTools, sectionReviewOn, reviewEntry, sectionRunning, rerunSection}}
 */
export default function useSectionTools({ documentId, revision, uiLanguage, dirty, capabilities, consentGranted, contractOk, isConflictDisabled, onApply }) {
  const { CV_STUDIO_SECTION_REVIEW_ENABLED } = useFeatureFlags();
  const FLAGS = { sectionReview: CV_STUDIO_SECTION_REVIEW_ENABLED };
  const sections = useSectionReview({ documentId, revision, uiLanguage, enabled: FLAGS.sectionReview });
  const entries = toolEntries({
    flags: FLAGS, capabilities, consentGranted, contractOk, dirty,
    sectionRunning: sections.runningSection !== null, serverOff: { review: sections.serverOff },
  });

  const editorTools = {
    sectionReview: (section) =>
      !entries.review.show ? null : {
        section, entry: entries.review, revision, contractOk, isConflictDisabled, onApply,
        result: sections.resultFor(section), error: sections.errorFor(section), running: sections.runningSection === section,
        onRun: () => sections.run(section),
      },
  };
  return {
    editorTools,
    sectionReviewOn: entries.review.show,
    reviewEntry: entries.review,
    sectionRunning: sections.runningSection !== null,
    // "Kiểm tra lại" from the apply notice goes through the same gate as the section's own button (consent, capabilities, contract, saved)
    rerunSection: (section) => (entries.review.enabled ? sections.run(section) : null),
  };
}
