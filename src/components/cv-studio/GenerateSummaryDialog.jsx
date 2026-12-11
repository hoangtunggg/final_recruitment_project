import { useTranslation } from "react-i18next";
import useGenerateDialog from "../../hooks/useGenerateDialog";
import { generateRequest, summarySourceEstimate } from "../../utils/resume-studio/generate-model";
import GenerateBody from "./GenerateBody";
import StudioDialog from "./StudioDialog";

/**
 * "Gợi ý phần tóm tắt": facts are optional when the saved CV has enough content; otherwise the facts plus the CV sources must reach 2
 * (the AI's own rule) before anything is sent. Closing, using or unmounting clears the facts.
 */
const GenerateSummaryDialog = ({ open, resume, language, gen, onUse, onClose }) => {
  const { t } = useTranslation("cvStudio");
  const dialog = useGenerateDialog({ gen, onUse, onClose });
  const request = generateRequest({ task: "summary", facts: dialog.facts, resume });
  return (
    <StudioDialog open={open} title={t("generate.summaryTitle")} onClose={dialog.close} testId="generate-summary-dialog" wide>
      {open && (
        <GenerateBody
          task="summary" slots={dialog.slots} onSlot={dialog.setSlot} fullName={resume?.basics?.full_name ?? null} language={language} resume={resume}
          gen={gen} canSubmit={request !== null} noSources={summarySourceEstimate(resume, dialog.facts.length) < 2}
          onSubmit={() => request && gen.generate(request)} onClose={dialog.close} onUse={dialog.use}
        />
      )}
    </StudioDialog>
  );
};

export default GenerateSummaryDialog;
