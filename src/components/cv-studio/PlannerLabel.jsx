import { useTranslation } from "react-i18next";
import { plannerKey } from "../../utils/resume-studio/generate-result";

/** Says who assembled a generated suggestion: rules ("from your own words") or the AI picking among your words. Nothing for an unknown planner. */
const PlannerLabel = ({ planner }) => {
  const { t } = useTranslation("cvStudio");
  const key = plannerKey(planner);
  if (!key) return null;
  return <p className="text-xs text-muted" data-testid="generate-planner" data-planner={planner}>{t(key)}</p>;
};

export default PlannerLabel;
