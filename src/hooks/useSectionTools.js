// Glue of the document page for the AI helpers: "Kiểm tra mục này" and "Gợi ý bullet / summary". Builds the props the editor
// needs and owns which generate dialog is open. Nothing here calls the AI by itself: every request starts from a click.
import { useState } from "react";
import { CV_STUDIO_GENERATE_ENABLED, CV_STUDIO_SECTION_REVIEW_ENABLED } from "../components/cv-studio/cv-studio-flag";
import { generateEntry } from "../utils/resume-studio/generate-model";
import { sectionReviewEntry } from "../utils/resume-studio/section-review-model";
import useSectionReview from "./useSectionReview";
import useStudioGenerate from "./useStudioGenerate";

/**
 * @param {{documentId, revision, uiLanguage, savedResume, dirty, capabilities, consentGranted, contractOk, isConflictDisabled, onApply}} options
 * @returns {{editorTools, sectionReviewOn, gen, dialog, closeDialog, rerunSection}}
 *  dialog = {task: "bullet", section, itemId} | {task: "summary"} | null
 */
export default function useSectionTools({ documentId, revision, uiLanguage, savedResume, dirty, capabilities, consentGranted, contractOk, isConflictDisabled, onApply }) {
  const sections = useSectionReview({ documentId, revision, uiLanguage, enabled: CV_STUDIO_SECTION_REVIEW_ENABLED });
  const gen = useStudioGenerate({ documentId, revision, uiLanguage });
  const [dialog, setDialog] = useState(null);
  const base = { capabilities, consentGranted, contractOk, dirty };
  const reviewEntry = (running) =>
    sectionReviewEntry({ flag: CV_STUDIO_SECTION_REVIEW_ENABLED, ...base, running, serverOff: sections.serverOff });
  const genEntry = (extra) =>
    generateEntry({ flag: CV_STUDIO_GENERATE_ENABLED, ...base, running: gen.generating, serverOff: gen.serverOff, savedResume, ...extra });

  const editorTools = {
    sectionReview: (section) => {
      const entry = reviewEntry(sections.runningSection !== null);
      if (!entry.show) return null;
      return {
        section, entry, revision, contractOk, isConflictDisabled, onApply,
        result: sections.resultFor(section), error: sections.errorFor(section), running: sections.runningSection === section,
        onRun: () => sections.run(section),
      };
    },
    generateBullet: (section, itemId) => ({
      entry: genEntry({ task: "bullet", itemRef: { section, itemId } }),
      onGenerate: () => setDialog({ task: "bullet", section, itemId }),
    }),
    generateSummary: { entry: genEntry({ task: "summary" }), onGenerate: () => setDialog({ task: "summary" }) },
  };
  return {
    editorTools,
    sectionReviewOn: reviewEntry(false).show,
    gen,
    dialog,
    closeDialog: () => setDialog(null),
    rerunSection: sections.run,
  };
}
