import { useId, useState } from "react";
import { FiUpload } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import useStudioLibrary from "../../hooks/useStudioLibrary";
import { Select } from "../ui";
import { NO_CV, UPLOADED, cvFromValue, isReadableCv, orderedCvs, selectValueOf } from "./interview-cv-source";

/**
 * CV of the interview (and, with its own texts, of a job application): one of the user's saved CVs, or a new PDF / DOCX.
 * `value` = see interview-cv-source.js.
 * The CV is read only when the form is submitted; the caller decides whether one is preselected. The native file input is
 * visually hidden but stays focusable. If the saved CVs cannot be loaded, uploading still works.
 */
const InterviewCvPicker = ({ value, onChange, label, hint, noneText, error, required, testId = "interview-cv" }) => {
  const { t } = useTranslation("interview");
  const inputId = useId();
  const library = useStudioLibrary();
  const [uploaded, setUploaded] = useState(value?.kind === "file" ? value.file : null);
  const resumes = orderedCvs(library.resumes);

  const onFile = (event) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = ""; // choosing the same file again must fire a change
    if (!file) return;
    if (onChange({ kind: "file", file }) !== false) setUploaded(file); // false = the form refused this file
  };
  const optionText = (resume) =>
    !isReadableCv(resume) ? t("setup.cvUnsupported", { name: resume.name }) : resume.isDefault ? t("setup.cvDefault", { name: resume.name }) : resume.name;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Select
          label={label ?? t("setup.cv")}
          required={required}
          error={error}
          className="min-w-0 flex-1"
          inputClassName="truncate"
          data-testid={`${testId}-select`}
          aria-describedby={`${inputId}-hint`}
          value={selectValueOf(value)}
          onChange={(event) => onChange(cvFromValue(event.target.value, resumes, uploaded))}
        >
          <option value={NO_CV}>{library.isLoading ? t("setup.cvLoading") : noneText ?? t("setup.cvNone")}</option>
          {uploaded && <option value={UPLOADED}>{t("setup.cvUploaded", { name: uploaded.name })}</option>}
          {resumes.length > 0 && (
            <optgroup label={t("setup.cvSaved")}>
              {resumes.map((resume) => (
                <option key={resume.id} value={String(resume.id)} disabled={!isReadableCv(resume)}>
                  {optionText(resume)}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
        <div className="shrink-0">
          <input id={inputId} data-testid={`${testId}-input`} type="file" accept=".pdf,.docx" aria-describedby={`${inputId}-hint`} className="peer sr-only" onChange={onFile} />
          <label
            htmlFor={inputId}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-pill border border-primary-600 bg-surface px-4 text-sm font-semibold text-primary-text hover:bg-tint peer-focus-visible:shadow-focus"
          >
            <FiUpload aria-hidden="true" />
            {t("setup.cvUpload")}
          </label>
        </div>
      </div>
      <p id={`${inputId}-hint`} className="text-sm text-muted">
        {library.error ? t("setup.cvListFailed") : hint ?? t("setup.cvHint")}
      </p>
    </div>
  );
};

export default InterviewCvPicker;
