import { useTranslation } from "react-i18next";
import { FieldError, SettingMeta } from "./RuntimeSettingParts";
import { inputClass } from "./runtime-settings-ui";
import { labelKey, SCALAR_PATH } from "./runtime-settings-model";

// Rows of the "AI & hạn mức" tab (spec 021 US1). Presentational: the tab owns the drafts.

// One feature flag. A child flag is indented under its parent and disabled while the parent is off in the draft (the services read it as off).
export const FlagRow = ({ item, raw, parentOff, onChange }) => {
  const { t } = useTranslation("adminOps");
  const id = `runtime-${item.key}`;
  return (
    <div className={`py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 ${item.parent ? "pl-6 sm:pl-8" : ""}`}>
      <div className="flex items-start">
        <input
          type="checkbox"
          id={id}
          data-testid={`runtime-field-${item.key}`}
          className="h-4 w-4 mt-0.5 accent-primary-600 focus:ring-primary-500 border-line rounded disabled:opacity-60"
          checked={raw === true}
          disabled={parentOff}
          onChange={(event) => onChange(event.target.checked)}
        />
        <div className="ml-2.5">
          <label htmlFor={id} className="text-sm text-ink">{t(`settings.runtime.labels.${labelKey(item.key)}`)}</label>
          <p className="text-xs text-muted">
            <code>{item.key}</code>
            {parentOff && (
              <span className="ml-2 font-medium text-warning" data-testid={`runtime-needs-parent-${item.key}`}>
                {t("settings.runtime.needsParent", { parent: t(`settings.runtime.labels.${labelKey(item.parent)}`) })}
              </span>
            )}
          </p>
        </div>
      </div>
      <SettingMeta item={item} />
    </div>
  );
};

// One daily limit: a whole number between min and max; 0 blocks every new call.
export const LimitRow = ({ item, raw, errors, onChange }) => {
  const { t } = useTranslation("adminOps");
  const id = `runtime-${item.key}`;
  const reason = errors[SCALAR_PATH];
  return (
    <div className="py-3 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-x-6 gap-y-2 items-start">
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-ink">{t(`settings.runtime.labels.${labelKey(item.key)}`)}</label>
        <p className="text-xs text-muted"><code>{item.key}</code> · {t("settings.runtime.range", { min: item.min, max: item.max })}</p>
        <SettingMeta item={item} />
      </div>
      <div className="w-full md:w-40">
        <input
          type="number"
          id={id}
          data-testid={`runtime-field-${item.key}`}
          min={item.min}
          max={item.max}
          step={1}
          inputMode="numeric"
          className={inputClass(Boolean(reason))}
          value={raw}
          aria-invalid={reason ? true : undefined}
          aria-describedby={reason ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <FieldError id={`${id}-error`} reason={reason} params={{ min: item.min, max: item.max }} />
      </div>
    </div>
  );
};

// Consent notice versions that need a re-agreement from users (cv_studio, interview_handoff); the screening notice (spec 022) only applies from the next application.
const effectKey = (item) => (item.key === "consent.screening.notice_version" ? "nextApplications" : "reconsent");

// One consent notice version (spec 021 US5): a select over `item.allowed` (versions whose text exists in the app) and what changing it does.
// A value outside `allowed` (the empty "not set") is shown as a disabled first option and can never be picked. The effect text turns into
// a warning once the draft differs from the saved value (`pending`).
export const ConsentRow = ({ item, raw, errors, onChange }) => {
  const { t } = useTranslation("adminOps");
  const id = `runtime-${item.key}`;
  const reason = errors[SCALAR_PATH];
  const pending = raw !== "" && raw !== item.value;
  return (
    <div className="py-3 grid grid-cols-1 md:grid-cols-[1fr_auto] gap-x-6 gap-y-2 items-start">
      <div>
        <label htmlFor={id} className="block text-sm font-medium text-ink">{t(`settings.runtime.labels.${labelKey(item.key)}`)}</label>
        <p className="text-xs text-muted"><code>{item.key}</code></p>
        <SettingMeta item={item} />
        <p
          data-testid={`consent-effect-${item.key}`}
          data-pending={pending ? "true" : "false"}
          className={`mt-1 text-xs ${pending ? "font-medium text-warning" : "text-muted"}`}
        >
          {pending && <span className="mr-1">{t("settings.runtime.consent.pending")}.</span>}
          {t(`settings.runtime.consent.effect.${effectKey(item)}`)}
        </p>
      </div>
      <div className="w-full md:w-48">
        <select
          id={id}
          data-testid={`runtime-field-${item.key}`}
          className={inputClass(Boolean(reason))}
          value={raw}
          aria-invalid={reason ? true : undefined}
          aria-describedby={reason ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        >
          {!item.allowed.includes(raw) && <option value={raw} disabled>{raw || t("settings.runtime.consent.unset")}</option>}
          {item.allowed.map((version) => <option key={version} value={version}>{version}</option>)}
        </select>
        <FieldError id={`${id}-error`} reason={reason} />
        {item.value === "" && <p className="mt-1 text-xs text-muted" data-testid={`consent-unset-${item.key}`}>{t("settings.runtime.consent.unsetNote")}</p>}
      </div>
    </div>
  );
};
