import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EMPTY_SLOTS } from "./FactsForm";
import GenerateBody from "./GenerateBody";
import StudioDialog from "./StudioDialog";
import { SUMMARY_TARGET, buildFacts, canSubmit, summarySourceEstimate } from "../../utils/resume-studio/generate-model";

/** "Gợi ý phần tóm tắt": facts are optional, the saved CV supplies the sources. Closing, using or unmounting clears the facts. */
const GenerateSummaryDialog = ({ open, resume, language, gen, onUse, onClose }) => {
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
    <StudioDialog open={open} title={t("generate.summaryTitle")} onClose={close} testId="generate-summary-dialog" wide>
      {open && (
        <GenerateBody
          task="summary" slots={slots} onSlot={(i, v) => setSlots((prev) => prev.map((s, j) => (j === i ? v : s)))}
          fullName={resume?.basics?.full_name ?? null} language={language} resume={resume} gen={gen} canSubmit={canSubmit("summary", facts, resume)}
          noSources={summarySourceEstimate(resume, facts.length) < 2}
          onSubmit={() => gen.generate({ task: "summary", target: SUMMARY_TARGET, facts })} onClose={close} onUse={use}
        />
      )}
    </StudioDialog>
  );
};

export default GenerateSummaryDialog;
