// Facts typed in a generate dialog live in this state only. Closing, using or cancelling stops the call and clears them.
import { useState } from "react";
import { EMPTY_SLOTS } from "../components/cv-studio/FactsForm";
import { finishGenerate } from "../utils/resume-studio/generate-flow";
import { buildFacts } from "../utils/resume-studio/generate-model";

/** @returns {{slots, facts, setSlot(index, value), close(), use(outcome)}} `gen` = useStudioGenerate(). */
export default function useGenerateDialog({ gen, onUse, onClose }) {
  const [slots, setSlots] = useState(EMPTY_SLOTS);
  const finish = () => finishGenerate(gen, () => setSlots(EMPTY_SLOTS));
  return {
    slots,
    facts: buildFacts(slots),
    setSlot: (index, value) => setSlots((prev) => prev.map((s, i) => (i === index ? value : s))),
    close: () => { finish(); onClose(); },
    use: (outcome) => { finish(); onUse(outcome); onClose(); },
  };
}
