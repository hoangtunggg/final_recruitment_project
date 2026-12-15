import { useTranslation } from "react-i18next";
import { FlagRow, LimitRow } from "./RuntimeSettingRows";
import RuntimeTabShell from "./RuntimeTabShell";
import { useValueText } from "./runtime-settings-ui";
import { LIMITS_TAB_GROUPS, labelKey, parentIsOff } from "./runtime-settings-model";
import useRuntimeSettings from "./useRuntimeSettings";

const Section = ({ title, hint, children, testId }) => (
  <section data-testid={testId}>
    <h4 className="text-sm font-semibold uppercase tracking-wider text-muted">{title}</h4>
    {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    <div className="mt-2 divide-y divide-line">{children}</div>
  </section>
);

// ai-service flags: shown for information (env of the service), never editable here.
const ReadonlyFlags = ({ flags }) => {
  const { t } = useTranslation("adminOps");
  const text = useValueText();
  return (
    <Section title={t("settings.runtime.sections.readonly")} hint={t("settings.runtime.sections.readonlyHint")} testId="runtime-readonly">
      {flags.map((flag) => (
        <div key={flag.key} className="py-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-sm text-ink">{t(`settings.runtime.labels.${labelKey(flag.key)}`)}</p>
            <p className="text-xs text-muted"><code>{flag.key}</code></p>
          </div>
          <span className="text-sm font-medium text-ink" data-testid={`runtime-readonly-${flag.key}`}>{text(flag.value)}</span>
        </div>
      ))}
    </Section>
  );
};

/** Tab "AI & hạn mức" (spec 021 US1): feature flags, daily limits, the ai-service flags read-only. */
const RuntimeLimitsTab = () => {
  const { t } = useTranslation("adminOps");
  const state = useRuntimeSettings(LIMITS_TAB_GROUPS);
  const { items, readonly, rawOf, setRaw, errorsOf } = state;
  const flags = items.filter((item) => item.type === "bool");
  const limits = items.filter((item) => item.type === "int");

  return (
    <RuntimeTabShell state={state} tabLabel={t("settings.tabs.runtimeLimits")}>
      <Section title={t("settings.runtime.sections.flags")} hint={t("settings.runtime.sections.flagsHint")} testId="runtime-flags">
        {flags.map((item) => (
          <FlagRow key={item.key} item={item} raw={rawOf(item.key)} parentOff={parentIsOff(item, rawOf)} onChange={(value) => setRaw(item.key, value)} />
        ))}
      </Section>
      <Section title={t("settings.runtime.sections.limits")} hint={t("settings.runtime.sections.limitsHint")} testId="runtime-limits">
        {limits.map((item) => (
          <LimitRow key={item.key} item={item} raw={rawOf(item.key)} errors={errorsOf(item.key)} onChange={(value) => setRaw(item.key, value)} />
        ))}
      </Section>
      {readonly.length > 0 && <ReadonlyFlags flags={readonly} />}
    </RuntimeTabShell>
  );
};

export default RuntimeLimitsTab;
