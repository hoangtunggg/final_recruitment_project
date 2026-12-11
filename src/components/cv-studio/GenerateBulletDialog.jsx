import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EMPTY_SLOTS } from "./FactsForm";
import GenerateBody from "./GenerateBody";
import StudioDialog from "./StudioDialog";
import { bulletTarget, buildFacts, canSubmit } from "../../utils/resume-studio/generate-model";

/** "Gợi ý bullet" for one SAVED item. Facts live in this state only: closing, using or unmounting clears them. */
const GenerateBulletDialog = ({ target, resume, language, gen, onUse, onClose }) => {
  const { t } = useTranslation("cvStudio");
  const [slots, setSlots] = useState(EMPTY_SLOTS);
  const facts = buildFacts(slots);
  const finish = () => {
    gen.cancel();
    gen.discard();
    setSlots(EMPTY_SLOTS);
  };
  const close = () => { finish(); onClose(); };
  const use = (variant, sources) => { finish(); onUse(variant, sources); onClose(); };
  return (
    <StudioDialog open={Boolean(target)} title={t("generate.bulletTitle")} onClose={close} testId="generate-bullet-dialog" wide>
      {target && (
        <GenerateBody
          task="bullet" slots={slots} onSlot={(i, v) => setSlots((prev) => prev.map((s, j) => (j === i ? v : s)))}
          fullName={resume?.basics?.full_name ?? null} language={language} resume={resume} gen={gen} canSubmit={canSubmit("bullet", facts, resume)}
          onSubmit={() => gen.generate({ task: "bullet", target: bulletTarget(target.section, target.itemId), facts })} onClose={close} onUse={use}
        />
      )}
    </StudioDialog>
  );
};

export default GenerateBulletDialog;
