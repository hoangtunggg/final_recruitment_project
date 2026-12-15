import { useTranslation } from "react-i18next";
import { ConsentRow } from "./RuntimeSettingRows";
import RuntimeTabShell from "./RuntimeTabShell";
import { CONSENT_TAB_GROUPS } from "./runtime-settings-model";
import useRuntimeSettings from "./useRuntimeSettings";

/**
 * Tab "Consent" (spec 021 US5, FR-017): the notice version in force for each consent purpose, picked from the versions that have a
 * text in the app. The notice text itself is not editable here. Each row says what a change does to users who already agreed.
 */
const ConsentTab = () => {
  const { t } = useTranslation("adminOps");
  const state = useRuntimeSettings(CONSENT_TAB_GROUPS);
  const { items, rawOf, setRaw, errorsOf } = state;

  return (
    <RuntimeTabShell state={state} tabLabel={t("settings.tabs.consent")} resetNote={t("settings.runtime.consent.resetNote")}>
      <section data-testid="runtime-consent">
        <p className="text-sm text-muted">{t("settings.runtime.consent.intro")}</p>
        <div className="mt-2 divide-y divide-line">
          {items.map((item) => (
            <ConsentRow key={item.key} item={item} raw={rawOf(item.key)} errors={errorsOf(item.key)} onChange={(value) => setRaw(item.key, value)} />
          ))}
        </div>
      </section>
    </RuntimeTabShell>
  );
};

export default ConsentTab;
