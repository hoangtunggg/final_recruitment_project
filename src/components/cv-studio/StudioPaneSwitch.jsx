import { useTranslation } from "react-i18next";
import { FiCheckCircle, FiEye } from "react-icons/fi";
import { cx } from "../ui";
import { SIDE_PANES } from "../../utils/resume-studio/live-preview-model";

const ICONS = { review: FiCheckCircle, preview: FiEye };

/**
 * Two-button switch "Chấm điểm & gợi ý | Xem trước" above the side pane (aria-pressed buttons, like the source picker).
 * The choice lives in page state only: CV Studio UI keeps nothing in browser storage.
 */
const StudioPaneSwitch = ({ pane, onChange }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <div role="group" aria-label={t("pane.aria")} className="inline-flex w-full rounded-pill border border-line bg-surface p-1" data-testid="studio-pane-switch">
      {SIDE_PANES.map((id) => {
        const Icon = ICONS[id];
        const active = pane === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(id)}
            data-testid={`studio-pane-${id}`}
            className={cx(
              "inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-pill px-3 text-sm font-semibold transition-colors",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500",
              active ? "bg-primary-600 text-white" : "text-muted hover:bg-tint hover:text-ink"
            )}
          >
            <Icon aria-hidden="true" />
            {t(`pane.${id}`)}
          </button>
        );
      })}
    </div>
  );
};

export default StudioPaneSwitch;
