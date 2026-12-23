import { FiArrowDown, FiArrowUp } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { FieldError } from "./RuntimeSettingParts";
import { inputClass } from "./runtime-settings-ui";
import { ALWAYS_VISIBLE, STATUS_LABEL_MAX } from "./status-options-model";

// A label problem as the reason key of the message: "type" here means empty (the number message of the other tabs does not fit).
const LABEL_REASONS = { type: "label_required", above_max: "label_too_long" };

const MoveButton = ({ code, direction, disabled, onClick }) => {
  const { t } = useTranslation("adminOps");
  const Icon = direction === "up" ? FiArrowUp : FiArrowDown;
  return (
    <button
      type="button"
      data-testid={`status-${direction}-${code}`}
      aria-label={t(`settings.runtime.statusOptions.move.${direction}`, { code })}
      disabled={disabled}
      onClick={onClick}
      className="rounded-control p-1 text-muted transition-colors hover:bg-tint hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
};

const LabelField = ({ row, field, errors, onChange }) => {
  const { t } = useTranslation("adminOps");
  const id = `runtime-status-${row.code}-${field}`;
  const failed = errors[`${row.code}.${field}`];
  const reason = failed && (LABEL_REASONS[failed] || failed);
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-muted">{t(`settings.runtime.statusOptions.${field}`)}</label>
      <input
        id={id}
        type="text"
        data-testid={`status-${field}-${row.code}`}
        className={inputClass(Boolean(failed))}
        value={row[field]}
        maxLength={STATUS_LABEL_MAX * 2} // a hard stop far past the cap: the message, not the input, says the limit
        aria-invalid={failed ? true : undefined}
        aria-describedby={failed ? `${id}-error` : undefined}
        onChange={(event) => onChange(field, event.target.value)}
      />
      <FieldError id={`${id}-error`} reason={reason} params={{ max: STATUS_LABEL_MAX }} />
    </div>
  );
};

/**
 * One application status (spec 021 US7): its place in the list (up / down), the code (fixed), the label in both languages and whether
 * employers can pick it. pending and withdrawn are always shown: their checkbox is locked on. Presentational: the tab owns the draft.
 * Props: row { code, label_vi, label_en, visible }, index, last (index of the final row), errors { path: reason }, onChange(field, value), onMove(delta).
 */
const StatusOptionRow = ({ row, index, last, errors, onChange, onMove }) => {
  const { t } = useTranslation("adminOps");
  const locked = ALWAYS_VISIBLE.includes(row.code);
  const visibleId = `runtime-status-${row.code}-visible`;
  const visibleReason = errors[`${row.code}.visible`];
  return (
    <li className="py-3 grid grid-cols-1 lg:grid-cols-[auto_12rem_1fr_1fr_auto] gap-x-4 gap-y-2 items-start" data-testid={`status-row-${row.code}`}>
      <div className="flex items-center gap-1">
        <span className="w-5 text-sm font-semibold text-muted" data-testid={`status-position-${row.code}`}>{index + 1}</span>
        <MoveButton code={row.code} direction="up" disabled={index === 0} onClick={() => onMove(-1)} />
        <MoveButton code={row.code} direction="down" disabled={index === last} onClick={() => onMove(1)} />
      </div>
      <p className="pt-1 text-sm font-medium text-ink">{t(`common:enums.applicationStatus.${row.code}`, { defaultValue: row.code })}</p>
      <LabelField row={row} field="label_vi" errors={errors} onChange={onChange} />
      <LabelField row={row} field="label_en" errors={errors} onChange={onChange} />
      <div className="pt-5">
        <label htmlFor={visibleId} className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            id={visibleId}
            data-testid={`status-visible-${row.code}`}
            className="h-4 w-4 accent-primary-600 focus:ring-primary-500 border-line rounded disabled:opacity-60"
            checked={row.visible === true}
            disabled={locked}
            onChange={(event) => onChange("visible", event.target.checked)}
          />
          {t("settings.runtime.statusOptions.visible")}
        </label>
        {locked && <p className="mt-1 text-xs text-muted" data-testid={`status-locked-${row.code}`}>{t("settings.runtime.statusOptions.alwaysVisible")}</p>}
        <FieldError id={`${visibleId}-error`} reason={visibleReason} />
      </div>
    </li>
  );
};

export default StatusOptionRow;
