import { useTranslation } from "react-i18next";
import { FiZap } from "react-icons/fi";
import { Button } from "../ui";

/** "Gợi ý bullet" / "Gợi ý summary" button. A disabled button explains why in visible text linked by aria-describedby. */
const GenerateButton = ({ testId, label, id, entry, onClick }) => {
  const { t } = useTranslation("cvStudio");
  if (!entry?.show) return null;
  const hintId = `${id}-hint`;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        size="sm" variant="outline" leftIcon={<FiZap aria-hidden="true" />} disabled={!entry.enabled} onClick={onClick}
        aria-describedby={entry.reason ? hintId : undefined} data-testid={testId}
      >
        {label}
      </Button>
      {entry.reason && (
        <span id={hintId} className="text-xs text-muted">
          {t(`generate.reason.${entry.reason}`)}
        </span>
      )}
    </span>
  );
};

export default GenerateButton;
