import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Textarea } from "../ui";
import { FACT_SLOTS, MAX_FACT_CHARS, factProblems } from "../../utils/resume-studio/generate-model";
import { codePointLength } from "../../utils/resume-studio/text-rules";

export const EMPTY_SLOTS = Object.freeze(["", "", "", "", ""]);

/** The facts the user types (memory only, never autofilled): 3 situational prompts, 2 more on request. */
const FactsForm = ({ slots, onChange, fullName }) => {
  const { t } = useTranslation("cvStudio");
  const [more, setMore] = useState(false);
  const shown = more || slots[3] !== "" || slots[4] !== "" ? FACT_SLOTS.length : 3;
  return (
    <div className="space-y-3" data-testid="facts-form">
      {FACT_SLOTS.slice(0, shown).map((kind, index) => {
        const problems = factProblems(slots[index], { fullName });
        const counterId = `fact-${index + 1}-counter`;
        const problemId = `fact-${index + 1}-problems`;
        return (
          <div key={index} className="space-y-1">
            <Textarea
              id={`fact-${index + 1}`} label={t(`generate.prompts.${kind}`)} rows={2} maxLength={2000} autoComplete="off" value={slots[index]}
              onChange={(e) => onChange(index, e.target.value)} aria-invalid={problems.length > 0 ? true : undefined}
              aria-describedby={problems.length > 0 ? `${counterId} ${problemId}` : counterId} data-testid={`fact-input-${index + 1}`}
            />
            <p id={counterId} className="text-xs text-muted">{t("generate.counter", { count: codePointLength(slots[index]), max: MAX_FACT_CHARS })}</p>
            <div id={problemId}>
              {problems.map((problem) => (
                <p key={problem} role="alert" className="text-sm text-danger" data-testid="fact-problem" data-problem={problem}>
                  {t(`generate.problems.${problem}`)}
                </p>
              ))}
            </div>
          </div>
        );
      })}
      {shown < FACT_SLOTS.length && (
        <Button size="sm" variant="outline" onClick={() => setMore(true)} data-testid="add-fact">
          {t("generate.addFact")}
        </Button>
      )}
    </div>
  );
};

export default FactsForm;
