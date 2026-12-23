import { useTranslation } from "react-i18next";
import { Badge } from "../../ui";
import { useValueText } from "./runtime-settings-ui";

/** For a value changed on this screen: a "changed" mark and the value a reset goes back to. An untouched setting shows nothing. */
export const SettingMeta = ({ item }) => {
  const { t } = useTranslation("adminOps");
  const text = useValueText();
  if (item.source !== "ui") return null;
  const original = item.env_value ?? item.default;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <Badge tone="primary" size="sm" data-testid={`runtime-changed-${item.key}`}>{t("settings.runtime.changed")}</Badge>
      {typeof original !== "object" && <span>{t("settings.runtime.defaultValue", { value: text(original) })}</span>}
    </div>
  );
};

/** Message under a field for the reason of a failed check (client or server); `params` fill {{min}} / {{max}} / {{total}}. */
export const FieldError = ({ id, reason, params }) => {
  const { t } = useTranslation("adminOps");
  if (!reason) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-xs font-medium text-danger">
      {t(`settings.runtime.reasons.${reason}`, { defaultValue: t("settings.runtime.reasons.invalid"), ...params })}
    </p>
  );
};
