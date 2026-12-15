import { useTranslation } from "react-i18next";
import { Badge } from "../../ui";
import { useValueText } from "./runtime-settings-ui";

const SOURCE_TONES = { ui: "primary", env: "info", default: "neutral" };

/** Where the value in use comes from: saved on this screen (UI), the service's env, or the default in code. */
export const SourceBadge = ({ source, testId }) => {
  const { t } = useTranslation("adminOps");
  return (
    <Badge tone={SOURCE_TONES[source] || "neutral"} size="sm" data-testid={testId} data-source={source}>
      {t(`settings.runtime.sources.${source}`, { defaultValue: source })}
    </Badge>
  );
};

/** Source badge + the two fallbacks the admin can go back to ("Mặc định: 30 · env: 35"); a weights object only gets the badge. */
export const SettingMeta = ({ item }) => {
  const { t } = useTranslation("adminOps");
  const text = useValueText();
  const scalar = typeof item.default !== "object";
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <SourceBadge source={item.source} testId={`runtime-source-${item.key}`} />
      {scalar && <span>{t("settings.runtime.defaultValue", { value: text(item.default) })}</span>}
      {scalar && item.env_value !== null && item.env_value !== undefined && <span>{t("settings.runtime.envValue", { value: text(item.env_value) })}</span>}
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
