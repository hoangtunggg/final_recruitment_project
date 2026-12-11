import { useTranslation } from "react-i18next";
import { FiHelpCircle } from "react-icons/fi";
import { Button } from "../ui";
import StudioError from "./StudioError";

/**
 * "Gợi ý cách viết": one button on the saved-document screen. `entry` = {show, enabled, reason}; `result` = {hints} | null.
 * Click only. The hints themselves appear under the bullets, the items and the summary of the editor.
 */
const HintsBar = ({ entry, running, error, result, onRun, onRelogin }) => {
  const { t } = useTranslation("cvStudio");
  if (!entry.show) return null;
  const label = running ? t("hints.running") : result ? t("hints.again") : t("hints.button");
  const count = result ? (result.hints.length === 0 ? t("hints.none") : t(result.hints.length === 1 ? "hints.countOne" : "hints.countMany", { count: result.hints.length })) : "";
  return (
    <div className="space-y-2" data-testid="hints-bar">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm" variant="outline" leftIcon={<FiHelpCircle aria-hidden="true" />} disabled={!entry.enabled} loading={running} onClick={onRun}
          aria-describedby="hints-bar-note" data-testid="hints-button"
        >
          {label}
        </Button>
        <span id="hints-bar-note" className="text-xs text-muted">{entry.reason ? t(`hints.reason.${entry.reason}`) : t("hints.note")}</span>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-muted" data-testid="hints-status">{running ? t("hints.running") : count}</p>
      <StudioError error={error} onRetry={entry.enabled ? onRun : undefined} onRelogin={onRelogin} />
    </div>
  );
};

export default HintsBar;
