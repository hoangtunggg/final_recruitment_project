import { useTranslation } from "react-i18next";

const KNOWN = new Set(["exact_match", "normalized_match", "needs_review", "missing"]);

/**
 * Text label for how a parsed value was obtained (never a percentage, score or bar). Shown on the confirmation
 * screen only; the caller stops rendering it when the field is edited. Colour is never the only signal.
 */
const FieldConfidenceLabel = ({ value }) => {
  const { t } = useTranslation("cvStudio");
  if (!KNOWN.has(value)) return null;
  const tone = value === "needs_review" || value === "missing" ? "border-warning/40 text-warning" : "border-line text-muted";
  return (
    <span data-testid="field-confidence" data-confidence={value} className={`inline-flex rounded-pill border px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {t(`confidence.${value}`)}
    </span>
  );
};

export default FieldConfidenceLabel;
