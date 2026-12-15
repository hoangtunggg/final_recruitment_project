import { useTranslation } from "react-i18next";
import { SettingMeta } from "./RuntimeSettingParts";
import RuntimeTabShell from "./RuntimeTabShell";
import ScoringDefaultsForm from "./ScoringDefaultsForm";
import { SCORING_KEY, SCORING_TAB_GROUPS } from "./runtime-settings-model";
import { withField } from "./scoring-defaults-model";
import useRuntimeSettings from "./useRuntimeSettings";

/**
 * Tab "Trọng số chấm" (spec 021 US2): the default weights a new job criteria set starts from. One setting, "scoring.defaults".
 * Save stays off while the draft breaks a rule (total of the group weights not 100, factors out of order, ...): the form shows which.
 */
const ScoringDefaultsTab = () => {
  const { t } = useTranslation("adminOps");
  const state = useRuntimeSettings(SCORING_TAB_GROUPS);
  const item = state.items.find((candidate) => candidate.key === SCORING_KEY);
  const raw = item ? state.rawOf(SCORING_KEY) : null;

  return (
    <RuntimeTabShell state={state} tabLabel={t("settings.tabs.scoring")}>
      {item && (
        <>
          <div className="space-y-2">
            <p className="text-sm text-muted">{t("settings.runtime.scoring.intro")}</p>
            <SettingMeta item={item} />
          </div>
          <ScoringDefaultsForm
            raw={raw}
            errors={state.errorsOf(SCORING_KEY)}
            onChange={(group, field, text) => state.setRaw(SCORING_KEY, withField(raw, group, field, text))}
          />
        </>
      )}
    </RuntimeTabShell>
  );
};

export default ScoringDefaultsTab;
