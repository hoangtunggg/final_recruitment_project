import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card, Input } from "../ui";
import { isBlank } from "../../utils/resume-studio/text-rules";
import StudioError from "./StudioError";

/**
 * "Tạo CV mới": an empty CV typed by hand (no AI, no daily use). `onCreate({language, title})` creates the document at once.
 * Shown only after the CV Studio consent; the language is preselected from the UI language and fixed after creation.
 */
const NewResumeStart = ({ uiLanguage, creating, error, onCreate, onRelogin }) => {
  const { t } = useTranslation("cvStudio");
  const [language, setLanguage] = useState(uiLanguage);
  const [title, setTitle] = useState(() => t("newCv.defaultTitle"));
  const valid = !isBlank(title);
  return (
    <Card as="section" padding="sm" aria-labelledby="new-cv-title-h" data-testid="new-cv-card">
      <h2 id="new-cv-title-h" className="text-xl font-bold text-ink">{t("newCv.title")}</h2>
      <p className="mt-1 text-sm text-muted">{t("newCv.lead")}</p>
      <fieldset className="mt-3 space-y-1">
        <legend className="mb-1 font-semibold text-ink">{t("newCv.language")}</legend>
        {["vi", "en"].map((code) => (
          <label key={code} className="mr-4 inline-flex cursor-pointer items-center gap-2 text-ink">
            <input
              type="radio" name="new-cv-language" value={code} checked={language === code} onChange={() => setLanguage(code)}
              className="h-4 w-4 accent-primary-600" data-testid={`new-cv-language-${code}`}
            />
            {t(`language.${code}`)}
          </label>
        ))}
        <p className="text-xs text-muted">{t("newCv.languageHint")}</p>
      </fieldset>
      <div className="mt-3 max-w-md">
        <Input label={t("newCv.titleLabel")} value={title} maxLength={200} autoComplete="off" onChange={(e) => setTitle(e.target.value)} data-testid="new-cv-title" />
      </div>
      <p className="mt-2 text-sm text-muted">{t("newCv.noAi")}</p>
      <StudioError error={error} onRelogin={onRelogin} className="mt-3" />
      <div className="mt-3">
        <Button disabled={!valid} loading={creating} onClick={() => onCreate({ language, title })} data-testid="new-cv-create">
          {creating ? t("newCv.creating") : t("newCv.create")}
        </Button>
      </div>
    </Card>
  );
};

export default NewResumeStart;
