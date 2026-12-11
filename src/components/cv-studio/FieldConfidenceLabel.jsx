import { useContext } from "react";
import { useTranslation } from "react-i18next";
import { FiAlertTriangle } from "react-icons/fi";
import LowOcrContext from "./LowOcrContext";

const KNOWN = new Set(["exact_match", "normalized_match", "needs_review", "missing"]);

/** Text badge for a line the OCR could not read clearly: words + icon + outline, never colour only. */
export const LowOcrBadge = ({ testId = "ocr-low", fieldKey }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <span data-testid={testId} data-key={fieldKey} className="inline-flex items-center gap-1 rounded-pill border-2 border-dashed border-warning px-2 py-0.5 text-xs font-semibold text-warning">
      <FiAlertTriangle aria-hidden="true" />
      {t("confirm.lowOcrBadge")}
    </span>
  );
};

/**
 * Text label for how a parsed value was obtained (never a percentage, score or bar). Shown on the confirmation
 * screen only; the caller stops rendering it when the field is edited. Colour is never the only signal.
 * `fieldKey` (the confidence key) adds the "hard to read" badge when the OCR marked that field.
 */
const FieldConfidenceLabel = ({ value, fieldKey }) => {
  const { t } = useTranslation("cvStudio");
  const low = useContext(LowOcrContext).has(fieldKey);
  const known = KNOWN.has(value);
  if (!known && !low) return null;
  const tone = value === "needs_review" || value === "missing" ? "border-warning/40 text-warning" : "border-line text-muted";
  return (
    <>
      {known && (
        <span data-testid="field-confidence" data-confidence={value} className={`inline-flex rounded-pill border px-2 py-0.5 text-xs font-semibold ${tone}`}>
          {t(`confidence.${value}`)}
        </span>
      )}
      {low && <LowOcrBadge fieldKey={fieldKey} />}
    </>
  );
};

export default FieldConfidenceLabel;
