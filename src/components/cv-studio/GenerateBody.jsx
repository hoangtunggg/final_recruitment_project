import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, Spinner } from "../ui";
import { focusIdFor, generatePhase } from "../../utils/resume-studio/generate-flow";
import { generateReasonKey, reasonAction } from "../../utils/resume-studio/generate-result";
import FactsForm from "./FactsForm";
import GenerationDiff from "./GenerationDiff";
import GenerationSources from "./GenerationSources";
import PlannerLabel from "./PlannerLabel";
import StudioError from "./StudioError";

/**
 * Shared body of both generate dialogs: form -> generating -> result | problem. `gen` = useStudioGenerate().
 * Facts stay in the dialog's own state (`slots`); "Bỏ qua kết quả" drops the answer and keeps them. A summary has no facts form.
 */
const GenerateBody = ({ task, slots, onSlot, facts, fullName, language, resume, gen, canSubmit, noSources, onSubmit, onClose, onUse }) => {
  const { t } = useTranslation("cvStudio");
  const { outcome, generating, error } = gen;
  const variant = outcome?.variant ?? null;
  const problem = outcome && !variant ? outcome : null;
  const action = problem ? reasonAction(problem.reasonCode, task) : null;
  // Focus follows the phase (form -> running -> result / problem -> form) so a keyboard user is never left on <body>.
  const phase = generatePhase({ generating, variant, problem });
  const previous = useRef(phase);
  useEffect(() => {
    const id = focusIdFor(previous.current, phase, action);
    previous.current = phase;
    if (id) document.getElementById(id)?.focus();
  }, [phase, action, problem]);

  if (generating) {
    return (
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-muted" role="status"><Spinner size="sm" /> {t("generate.running")}</p>
        <Button id="generate-cancel" variant="outline" onClick={onClose} data-testid="generate-cancel">{t("generate.cancel")}</Button>
      </div>
    );
  }
  if (variant) {
    return (
      <>
        <div className="rounded-control border border-primary-500 bg-tint p-3" data-testid="generate-preview">
          <p className="text-xs font-bold uppercase text-muted">{task === "bullet" ? t("generate.newBullet") : t("generate.preview")}</p>
          {task === "summary" && variant.original_text && <p className="mt-1 text-sm text-muted line-through">{variant.original_text}</p>}
          <PlannerLabel planner={outcome.planner} />
          <div className="mt-2"><GenerationDiff tokens={outcome.tokens} sources={outcome.sources} facts={facts} /></div>
          {variant.needs_user_input && <p className="mt-2 text-sm text-ink" data-testid="generate-fill-note">{t("generate.status.readyFill")}</p>}
        </div>
        <GenerationSources sources={outcome.sources} resume={resume} />
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" onClick={gen.discard} data-testid="generate-discard">{t("generate.discard")}</Button>
          <Button id="generate-use" onClick={() => onUse(outcome)} data-testid="generate-use">{t("generate.use")}</Button>
        </div>
      </>
    );
  }
  return (
    <>
      <p className="text-sm text-ink">{t("generate.intro")}</p>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted">
        <li>{t("generate.language", { language: t(`language.${language}`) })}</li>
        {task === "bullet" ? <li>{t("generate.privacy")}</li> : <li>{t("generate.summaryNote")}</li>}
        {task === "bullet" && <li>{t("generate.truth")}</li>}
        <li>{t("generate.quotaNote")}</li>
      </ul>
      {problem && (
        <p role="alert" className="rounded-control border border-warning/40 bg-warning/10 p-3 text-sm text-ink" data-testid="generate-problem" data-reason={problem.reasonCode ?? problem.status}>
          {t(generateReasonKey(problem.status, problem.reasonCode, task))}
        </p>
      )}
      <StudioError error={error} />
      {task === "bullet" && <FactsForm slots={slots} onChange={onSlot} fullName={fullName} />}
      {noSources && <p className="text-sm text-muted" data-testid="generate-no-sources">{t("generate.reason.no_sources")}</p>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onClose}>{t("generate.cancel")}</Button>
        <Button id="generate-submit" disabled={!canSubmit} onClick={onSubmit} data-testid="generate-submit">
          {action === "retry" ? t("generate.retry") : t("generate.submit")}
        </Button>
      </div>
    </>
  );
};

export default GenerateBody;
