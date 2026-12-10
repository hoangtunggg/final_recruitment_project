import { useTranslation } from "react-i18next";
import { Select } from "../ui";
import FieldConfidenceLabel from "./FieldConfidenceLabel";

const LANGUAGES = ["vi", "en"];

/** CV language. `value` null = not chosen yet (language_uncertain): the placeholder stays selected and saving is blocked. */
const ResumeLanguageSelect = ({ value, uncertain, confidence, onChange }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <div className="space-y-1">
    <Select
      label={t("confirm.languageTitle")}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
      hint={uncertain ? t("confirm.languageUncertain") : undefined}
      error={uncertain && value === null ? t("confirm.needLanguage") : undefined}
      required={uncertain}
      data-testid="resume-language"
    >
      <option value="">{t("confirm.languagePlaceholder")}</option>
      {LANGUAGES.map((code) => (
        <option key={code} value={code}>
          {t(`language.${code}`)}
        </option>
      ))}
    </Select>
    <FieldConfidenceLabel value={confidence} />
    </div>
  );
};

export default ResumeLanguageSelect;
