import { useReducer, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, Input } from "../ui";
import {
  buildResumeToSave, confirmationReducer, createConfirmationState, getBlockers, looksLikeHomeAddress, summaryWarnings,
} from "../../utils/resume-studio/parse-confirmation-state";
import { invalidFieldRef, isTitleValid } from "../../utils/resume-studio/invalid-field";
import { validateResume } from "../../utils/resume-studio/validate-resume";
import { invalidFieldText } from "./invalid-field-text";
import OcrNotice from "./OcrNotice";
import OriginalFilePane from "./OriginalFilePane";
import ResumeEditor from "./ResumeEditor";
import ResumeLanguageSelect from "./ResumeLanguageSelect";
import StudioError from "./StudioError";
import UnassignedLines from "./UnassignedLines";

const BLOCKER_KEYS = {
  language_required: "confirm.needLanguage",
  name_required: "confirm.nameMissing",
  location_is_address: "confirm.locationLooksLikeAddress",
  not_reviewed: "confirm.needNameConfirm",
  invalid_resume: "errors.invalidDocument",
  title_required: "errors.titleRequired",
};

/**
 * The parse result as a form: every field is shown, edited here and must be confirmed before anything is saved.
 * Confidence labels live only in this component's state (never saved). `onSave({title, content})` creates the document.
 * `original` (optional) = {file, url}: the File that was parsed and its object URL, shown beside the form to compare.
 */
const ParseConfirmation = ({ parsed, defaultTitle, saving, error, onSave, onCancel, original = null }) => {
  const { t } = useTranslation("cvStudio");
  const [state, dispatch] = useReducer(confirmationReducer, parsed, createConfirmationState);
  const [title, setTitle] = useState(defaultTitle);
  const titleOk = isTitleValid(title);
  const blockers = [...getBlockers(state), ...(titleOk ? [] : ["title_required"])];
  const problem = blockers.includes("invalid_resume") ? validateResume({ ...state.resume, language: state.language }) : null;
  const addressLike = looksLikeHomeAddress(state.resume.basics.location);
  const flags = parsed.flags ?? {};
  const warnings = summaryWarnings(state);

  return (
    <div data-testid="parse-confirmation" className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-ink">{t("confirm.title")}</h2>
        <p className="mt-1 text-muted">{t("confirm.lead")}</p>
        <p className="mt-1 text-sm text-muted">{t("confidence.note")}</p>
      </div>
      {state.ocrUsed && <OcrNotice />}
      {(flags.degraded || flags.injection_suspected || warnings.length > 0) && (
        <Card padding="sm" tone="tint" data-testid="parse-warnings" role="region" aria-label={t("confirm.warnings")}>
          <h3 className="font-bold text-ink">{t("confirm.warnings")}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
            {flags.degraded && <li>{t("confirm.degraded")}</li>}
            {flags.injection_suspected && <li>{t("confirm.injection")}</li>}
            {warnings.map((w, i) => (
              <li key={`${w.code}-${i}`}>{t(`confirm.warningCodes.${w.code}`, { count: w.count, defaultValue: t("confirm.warningUnknown") })}</li>
            ))}
          </ul>
        </Card>
      )}
      <div className={original ? "grid gap-5 lg:grid-cols-2" : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]"}>
        <div className="space-y-5">
          <Card padding="sm" className="grid gap-4 sm:grid-cols-2">
            <Input label={t("confirm.docTitle")} value={title} maxLength={200} onChange={(e) => { setTitle(e.target.value); dispatch({ type: "set_reviewed", reviewed: false }); }} required error={titleOk ? undefined : t("errors.titleRequired")} data-testid="doc-title" />
            <ResumeLanguageSelect value={state.language} uncertain={state.languageUncertain} confidence={state.confidence.language} onChange={(language) => dispatch({ type: "set_language", language })} />
          </Card>
          <ResumeEditor
            value={state.resume}
            confidence={state.confidence}
            lowOcrKeys={state.lowOcrKeys}
            onChange={(resume, confidenceKey) => dispatch({ type: "replace_resume", resume, confidenceKey })}
          />
        </div>
        <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
          {original && <OriginalFilePane file={original.file} url={original.url} />}
          <UnassignedLines
            lines={state.unassignedLines}
            lowOcrLines={state.lowOcrLines}
            resume={state.resume}
            onAdd={(resume, confidenceKey) => dispatch({ type: "replace_resume", resume, confidenceKey })}
          />
        </div>
      </div>
      <Card padding="sm" className="space-y-3">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={state.reviewed}
            onChange={(e) => dispatch({ type: "set_reviewed", reviewed: e.target.checked })}
            className="mt-1 h-5 w-5 accent-primary-600"
            data-testid="confirm-reviewed"
          />
          <span className="text-ink">{t("confirm.confirmAll")}</span>
        </label>
        {addressLike && (
          <label className="flex cursor-pointer items-start gap-3 rounded-control bg-tint p-3" data-testid="location-confirm">
            <input
              type="checkbox"
              checked={state.locationConfirmed}
              onChange={(e) => dispatch({ type: "confirm_location", confirmed: e.target.checked })}
              className="mt-1 h-5 w-5 accent-primary-600"
              data-testid="confirm-location"
            />
            <span className="text-ink">{t("confirm.locationConfirm", { location: state.resume.basics.location })}</span>
          </label>
        )}
        {blockers.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-warning" data-testid="confirm-blockers">
            {blockers.map((b) => (
              <li key={b}>{b === "invalid_resume" ? invalidFieldText(t, invalidFieldRef(problem?.path)) : t(BLOCKER_KEYS[b])}</li>
            ))}
          </ul>
        )}
        <StudioError error={error} />
        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => onSave({ title: title.trim(), content: buildResumeToSave(state) })}
            disabled={blockers.length > 0}
            loading={saving}
            data-testid="confirm-save"
          >
            {saving ? t("confirm.saving") : t("confirm.save")}
          </Button>
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            {t("actions.chooseOtherFile")}
          </Button>
        </div>
      </Card>
    </div>
  );
};

export default ParseConfirmation;
