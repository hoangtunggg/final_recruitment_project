import { useTranslation } from "react-i18next";
import useGenerateDialog from "../../hooks/useGenerateDialog";
import { generateRequest } from "../../utils/resume-studio/generate-model";
import GenerateBody from "./GenerateBody";
import StudioDialog from "./StudioDialog";

/** "Gợi ý bullet" for one SAVED item. Facts live in the dialog hook's state only: closing, using or unmounting clears them. */
const GenerateBulletDialog = ({ target, resume, language, gen, onUse, onClose }) => {
  const { t } = useTranslation("cvStudio");
  const dialog = useGenerateDialog({ gen, onUse, onClose });
  const request = target ? generateRequest({ task: "bullet", facts: dialog.facts, resume, itemRef: { section: target.section, itemId: target.itemId } }) : null;
  return (
    <StudioDialog open={Boolean(target)} title={t("generate.bulletTitle")} onClose={dialog.close} testId="generate-bullet-dialog" wide>
      {target && (
        <GenerateBody
          task="bullet" slots={dialog.slots} onSlot={dialog.setSlot} facts={dialog.facts} fullName={resume?.basics?.full_name ?? null} language={language} resume={resume}
          gen={gen} canSubmit={request !== null} onSubmit={() => request && gen.generate(request)} onClose={dialog.close} onUse={dialog.use}
        />
      )}
    </StudioDialog>
  );
};

export default GenerateBulletDialog;
