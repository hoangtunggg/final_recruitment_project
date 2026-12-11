import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Input } from "../ui";
import { previewAfter } from "../../utils/resume-studio/apply-flow";
import { applyReady, initialTicked, placeholderState, showsSources } from "../../utils/resume-studio/generate-flow";
import { PLACEHOLDER_KEYS } from "../../utils/resume-studio/generate-tokens";
import GenerationDiff from "./GenerationDiff";
import GenerationSources from "./GenerationSources";
import PlannerLabel from "./PlannerLabel";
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
  const state = placeholderState(suggestion, inputs);
  const generated = showsSources(suggestion);
  return (
    <>
      {suggestion.placeholders.length > 0 && (
        <fieldset className="space-y-3">
          <legend className="mb-1 font-semibold text-ink">{t("apply.inputs")}</legend>
          {generated && <p className="text-sm text-muted" data-testid="placeholder-hint">{t("generate.placeholder.hint")}</p>}
          {suggestion.placeholders.map((p) => {
            const value = inputs[p.key] ?? "";
            // A generated suggestion labels its blanks from i18n (the server label is not rendered); other suggestions keep theirs.
            const label = generated && PLACEHOLDER_KEYS.includes(p.key) ? t(`generate.placeholder.${p.key}`) : p.label;
            return (
              <Input
                type="text"
                key={p.key}
                label={label}
                value={value}
                maxLength={2000}
                aria-required="true"
                onChange={(e) => setInputs((prev) => ({ ...prev, [p.key]: e.target.value }))}
                error={state[p.key] === "invalid" ? t("apply.invalidInput") : undefined}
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

const Body = ({ suggestion, sources, tokens, planner, resume, onConfirm, onCancel }) => {
  const { t } = useTranslation("cvStudio");
  const [inputs, setInputs] = useState({});
  const [ticked, setTicked] = useState(initialTicked);
  const ready = applyReady({ suggestion, inputs, ticked, sources });
  return (
    <>
      {showsSources(suggestion) && <PlannerLabel planner={planner} />}
      {showsSources(suggestion) && <GenerationDiff tokens={tokens} sources={sources} />}
      <BeforeAfter before={suggestion.original_text} after={previewAfter(suggestion, inputs)} />
      {showsSources(suggestion) && (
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
const SuggestionDialog = ({ suggestion, sources = [], tokens = [], planner = null, resume, onConfirm, onCancel }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <StudioDialog open={Boolean(suggestion)} title={t("apply.title")} onClose={onCancel} testId="suggestion-dialog" wide>
      {suggestion && <Body suggestion={suggestion} sources={sources} tokens={tokens} planner={planner} resume={resume} onConfirm={onConfirm} onCancel={onCancel} />}
    </StudioDialog>
  );
};

export default SuggestionDialog;
