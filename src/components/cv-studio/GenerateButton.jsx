import { useTranslation } from "react-i18next";
import { FiZap } from "react-icons/fi";
import { Button } from "../ui";

/** "Gợi ý bullet" / "Gợi ý summary" button. A disabled button explains why in visible text linked by aria-describedby. */
const GenerateButton = ({ testId, label, id, entry, onClick }) => {
  const { t } = useTranslation("cvStudio");
  if (!entry?.show) return null;
  const hintId = `${id}-hint`;
  const hint = entry.reason ?? entry.hint; // a disabled reason wins; a hint (summary: thin CV) leaves the button enabled
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        size="sm" variant="outline" leftIcon={<FiZap aria-hidden="true" />} disabled={!entry.enabled} onClick={onClick}
        aria-describedby={hint ? hintId : undefined} data-testid={testId}
      >
        {label}
      </Button>
      {hint && (
        <span id={hintId} className="text-xs text-muted">
          {t(`generate.reason.${hint}`)}
        </span>
      )}
    </span>
  );
};

export default GenerateButton;
