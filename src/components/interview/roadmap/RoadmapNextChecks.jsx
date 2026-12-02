// "Nên kiểm tra ở buổi sau" on the roadmap page (spec 016 US6, replaces the plain skill map 2026-12-02). Lists only what
// the candidate can act on: skills the CV claims but the interview found shaky, then skills job postings ask for that
// no interview has checked yet (by share of postings). "Untested" is never shown as weak.
import { FiPlay, FiTarget } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Button } from "../../ui";

const MAX_ROWS = 6;
const GROUP_RANK = { cv_claimed_weak: 0, untested: 1 };

/** Pure: skill_groups entries -> rows to check next (CV-claimed-but-shaky first, then untested by market share). */
function nextChecks(skillGroups) {
  return (skillGroups || [])
    .filter((skill) => skill?.group in GROUP_RANK)
    .sort((a, b) => GROUP_RANK[a.group] - GROUP_RANK[b.group] || (b.market_share || 0) - (a.market_share || 0))
    .slice(0, MAX_ROWS);
}

const RoadmapNextChecks = ({ skillGroups }) => {
  const { t } = useTranslation("interview");
  const rows = nextChecks(skillGroups);

  return (
    <div className="rounded-[16px] border border-tint-line bg-surface px-6 py-7 sm:px-9" data-testid="interview-roadmap-next-checks">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <FiTarget aria-hidden="true" className="text-primary-text" />
        {t("roadmap.nextChecks.title")}
      </h2>
      <p className="mt-1 text-base text-muted">{t("roadmap.nextChecks.hint")}</p>
      {rows.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {rows.map((skill) => {
            const percent = typeof skill.market_share === "number" ? Math.round(skill.market_share * 100) : 0;
            return (
              <li key={`${skill.group}-${skill.key}`} className="flex flex-wrap items-center justify-between gap-3 text-lg">
                <span className="font-semibold">{skill.label || skill.key}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={skill.group === "cv_claimed_weak" ? "warning" : "neutral"}>
                    {t(`roadmap.nextChecks.${skill.group}`)}
                  </Badge>
                  {percent > 0 && <span className="text-muted">{t("report.skillMarketShare", { percent })}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-lg">{t("roadmap.nextChecks.empty")}</p>
      )}
      <Button as={Link} to="/interview" className="mt-6" leftIcon={<FiPlay aria-hidden="true" />} data-testid="interview-roadmap-next-practice">
        {t("roadmap.practice")}
      </Button>
    </div>
  );
};

export default RoadmapNextChecks;
