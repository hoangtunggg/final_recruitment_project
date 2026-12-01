import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import { ReportChip } from "./report-parts";

const GROUP_ORDER = ["demonstrated", "needs_work", "cv_claimed_weak", "untested", "out_of_catalog"];

/**
 * Skills grouped by what the interview showed, one chip per skill. "untested" means the interview did not ask about
 * it (never presented as weak); market_share is the share of job postings that mention the skill, not a score.
 */
const ReportSkillGroups = ({ skills, showHints = true }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  // Known groups in a fixed order; a group value this version does not know yet goes last (nothing is hidden).
  const present = [...new Set(skills.map((skill) => skill.group))];
  const groups = [...GROUP_ORDER.filter((g) => present.includes(g)), ...present.filter((g) => !GROUP_ORDER.includes(g))];

  return (
    <div className="space-y-3" data-testid="interview-skill-groups">
      {groups.map((group) => (
        <div key={group}>
          <p className="mb-1 text-sm font-medium">{label("report.skillGroup", group) || group}</p>
          {showHints && group === "untested" && <p className="mb-1 text-sm text-muted">{t("report.skillUntestedHint")}</p>}
          <div className="flex flex-wrap gap-2 font-normal">
            {skills
              .filter((skill) => skill.group === group)
              .map((skill, index) => {
                const percent = typeof skill.market_share === "number" ? Math.round(skill.market_share * 100) : 0;
                return (
                  <ReportChip soft key={`${skill.key}-${index}`}>
                    {skill.label || skill.key}
                    {percent > 0 && <span className="text-muted"> • {t("report.skillMarketShare", { percent })}</span>}
                  </ReportChip>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
};

export default ReportSkillGroups;
