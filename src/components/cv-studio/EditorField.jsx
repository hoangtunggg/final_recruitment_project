import { useTranslation } from "react-i18next";
import { Input, Textarea } from "../ui";
import { isDateField } from "../../utils/resume-studio/editor-model";
import FieldConfidenceLabel from "./FieldConfidenceLabel";

/** One labelled text field. `confidence` (confirmation screen only) shows the parse label until the value is edited. */
const EditorField = ({ section, field, max, multiline, value, onChange, confidence, fieldKey, testId, describedBy }) => {
  const { t } = useTranslation("cvStudio");
  const Control = multiline ? Textarea : Input;
  return (
    <div className="space-y-1">
      <Control
        label={t(`editor.fields.${field}`)}
        value={value ?? ""}
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
        hint={isDateField(field) ? t("editor.dateHint") : undefined}
        data-testid={testId ?? `field-${section}-${field}`}
        {...(describedBy ? { "aria-describedby": describedBy } : {})}
        {...(multiline ? { rows: 4 } : {})}
      />
      <FieldConfidenceLabel value={confidence} fieldKey={fieldKey} />
    </div>
  );
};

export default EditorField;
