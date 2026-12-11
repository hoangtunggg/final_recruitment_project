import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input } from "../ui";
import { previewAfter } from "../../utils/resume-studio/apply-flow";
import { canApplyGenerated } from "../../utils/resume-studio/generate-result";
import { isValidInputText } from "../../utils/resume-studio/text-rules";
import GenerationSources from "./GenerationSources";
import StudioDialog from "./StudioDialog";

const BeforeAfter = ({ before, after }) => {
  const { t } = useTranslation("cvStudio");
  if (before === null && after === null) return null;
  return (
    <dl className="grid gap-3 sm:grid-cols-2" data-testid="before-after">
      <div className="rounded-control border border-line p-3">
        <dt className="text-xs font-bold uppercase text-muted">{t("apply.before")}</dt>
        <dd className="mt-1 whitespace-pre-wrap break-words text-ink">{before ?? "—"}</dd>
      </div>
      <div className="rounded-control border border-primary-500 bg-tint p-3">
        <dt className="text-xs font-bold uppercase text-muted">{t("apply.after")}</dt>
        <dd className="mt-1 whitespace-pre-wrap break-words text-ink">{after ?? "—"}</dd>
      </div>
    </dl>
  );
};

/** Inputs and confirmations the suggestion asks for. Every checkbox starts unticked; apply stays disabled until all are done. */
const Form = ({ suggestion, inputs, setInputs, ticked, setTicked }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <>
      {suggestion.placeholders.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-1 font-semibold text-ink">{t("apply.inputs")}</legend>
          {suggestion.placeholders.map((p) => {
            const value = inputs[p.key] ?? "";
            return (
              <Input
                type="text"
                key={p.key}
                label={p.label}
                value={value}
                maxLength={2000}
                onChange={(e) => setInputs((prev) => ({ ...prev, [p.key]: e.target.value }))}
                error={value !== "" && !isValidInputText(value) ? t("apply.invalidInput") : undefined}
                data-testid={`input-${p.key}`}
              />
            );
          })}
        </fieldset>
      )}
      {suggestion.confirmations.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="mb-1 font-semibold text-ink">{t("apply.confirmations")}</legend>
          {suggestion.confirmations.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-start gap-3 rounded-control bg-tint p-3">
              <input
                type="checkbox"
                checked={ticked.has(c.id)}
                onChange={(e) =>
                  setTicked((prev) => {
                    const next = new Set(prev);
                    if (e.target.checked) next.add(c.id);
                    else next.delete(c.id);
                    return next;
                  })
                }
                className="mt-1 h-5 w-5 shrink-0 accent-primary-600"
                data-testid={`confirmation-${c.id}`}
              />
              <span className="text-ink">{c.statement}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
};

const Body = ({ suggestion, sources, resume, onConfirm, onCancel }) => {
  const { t } = useTranslation("cvStudio");
  const [inputs, setInputs] = useState({});
  const [ticked, setTicked] = useState(() => new Set());
  const ready =
    suggestion.placeholders.every((p) => isValidInputText(inputs[p.key] ?? "") && (inputs[p.key] ?? "").trim() !== "") &&
    suggestion.confirmations.every((c) => ticked.has(c.id)) &&
    canApplyGenerated(suggestion, sources);
  return (
    <>
      <BeforeAfter before={suggestion.original_text} after={previewAfter(suggestion, inputs)} />
      {suggestion.grounding === "generated" && (
        <>
          <p className="text-sm text-muted">{t("apply.sources")}</p>
          <GenerationSources sources={sources} resume={resume} />
        </>
      )}
      <Form suggestion={suggestion} inputs={inputs} setInputs={setInputs} ticked={ticked} setTicked={setTicked} />
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onCancel}>
          {t("apply.cancel")}
        </Button>
        <Button disabled={!ready} onClick={() => onConfirm(inputs, [...ticked])} data-testid="apply-confirm">
          {t("apply.confirm")}
        </Button>
      </div>
    </>
  );
};

/** The one dialog for applying a suggestion (review issue, rewritten or generated bullet), with a before/after preview;
 * a generated suggestion also lists its sources and cannot be applied without one. */
const SuggestionDialog = ({ suggestion, sources = [], resume, onConfirm, onCancel }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <StudioDialog open={Boolean(suggestion)} title={t("apply.title")} onClose={onCancel} testId="suggestion-dialog" wide>
      {suggestion && <Body suggestion={suggestion} sources={sources} resume={resume} onConfirm={onConfirm} onCancel={onCancel} />}
    </StudioDialog>
  );
};

export default SuggestionDialog;
