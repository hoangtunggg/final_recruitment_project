import { useTranslation } from "react-i18next";
import useGenerateDialog from "../../hooks/useGenerateDialog";
import { generateRequest, summaryOptionsEstimate } from "../../utils/resume-studio/generate-model";
import GenerateBody from "./GenerateBody";
import StudioDialog from "./StudioDialog";

/** "Gợi ý phần tóm tắt": built from the saved CV only (titles and skills). There is no facts form and the request always sends `user_facts: []`. */
const GenerateSummaryDialog = ({ open, resume, language, gen, onUse, onClose }) => {
  const { t } = useTranslation("cvStudio");
  const dialog = useGenerateDialog({ gen, onUse, onClose });
  const request = generateRequest({ task: "summary", facts: [], resume });
  return (
    <StudioDialog open={open} title={t("generate.summaryTitle")} onClose={dialog.close} testId="generate-summary-dialog" wide>
      {open && (
        <GenerateBody
          task="summary" facts={[]} fullName={resume?.basics?.full_name ?? null} language={language} resume={resume}
          gen={gen} canSubmit={request !== null} noSources={summaryOptionsEstimate(resume) < 1}
          onSubmit={() => request && gen.generate(request)} onClose={dialog.close} onUse={dialog.use}
        />
      )}
    </StudioDialog>
  );
};

export default GenerateSummaryDialog;
