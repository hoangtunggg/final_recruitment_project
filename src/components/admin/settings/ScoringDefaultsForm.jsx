import { useTranslation } from "react-i18next";
import { FieldError } from "./RuntimeSettingParts";
import { inputClass } from "./runtime-settings-ui";
import { GROUP_TOTAL, SCORING_GROUPS, groupTotal } from "./scoring-defaults-model";

/**
 * The fields of the scoring defaults: 2 importance weights (1-5), 3 evidence factors (0-1), 4 group weights with a running total.
 * Presentational (no state, no requests): the tab owns the draft.
 * Props: raw (draft, numbers as text), errors ({ path: reason }, see scoringErrors), onChange(group, field, text).
 */
const ScoringDefaultsForm = ({ raw, errors, onChange }) => {
  const { t } = useTranslation("adminOps");
  const total = groupTotal(raw);

  return (
    <div className="space-y-6">
      {SCORING_GROUPS.map((group) => {
        const groupReason = errors[group.id]; // "order" or "sum_not_100": about the group, not one field
        return (
          <fieldset key={group.id} data-testid={`scoring-group-${group.id}`}>
            <legend className="text-sm font-semibold uppercase tracking-wider text-muted">{t(`settings.runtime.scoring.groups.${group.id}.title`)}</legend>
            <p className="mt-1 mb-3 text-xs text-muted">{t(`settings.runtime.scoring.groups.${group.id}.hint`)}</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {group.fields.map((field) => {
                const path = `${group.id}.${field.id}`;
                const id = `scoring-${group.id}-${field.id}`;
                const reason = errors[path];
                return (
                  <div key={path}>
                    <label htmlFor={id} className="block text-sm font-medium text-ink mb-1.5">{t(`settings.runtime.scoring.fields.${field.id}`)}</label>
                    <input
                      type="number"
                      id={id}
                      data-testid={`scoring-field-${path}`}
                      min={field.min}
                      max={field.max}
                      step={group.step}
                      className={inputClass(Boolean(reason) || Boolean(groupReason))}
                      value={raw[group.id][field.id]}
                      aria-invalid={reason || groupReason ? true : undefined}
                      aria-describedby={reason ? `${id}-error` : undefined}
                      onChange={(event) => onChange(group.id, field.id, event.target.value)}
                    />
                    <FieldError id={`${id}-error`} reason={reason} params={{ min: field.min, max: field.max }} />
                  </div>
                );
              })}
            </div>
            {group.id === "group_weight" && (
              <p
                data-testid="scoring-total"
                aria-live="polite"
                className={`mt-3 text-sm font-semibold ${total === GROUP_TOTAL ? "text-success" : "text-danger"}`}
              >
                {t("settings.runtime.scoring.total", { total, target: GROUP_TOTAL })}
              </p>
            )}
            <FieldError id={`scoring-${group.id}-error`} reason={groupReason === "order" ? `order_${group.id}` : groupReason} params={{ total, target: GROUP_TOTAL }} />
          </fieldset>
        );
      })}
    </div>
  );
};

export default ScoringDefaultsForm;
