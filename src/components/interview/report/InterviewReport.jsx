import { FiMap } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { Button } from "../../ui";
import ReportBlock from "./ReportBlock";
import ReportRoadmapProgress from "./ReportRoadmapProgress";
import ReportRoadmapStages from "./ReportRoadmapStages";
import ReportScoreRow from "./ReportScoreRow";
import ReportSkillGroups from "./ReportSkillGroups";
import ReportStudyPlan from "./ReportStudyPlan";
import ReportTurnDetails from "./ReportTurnDetails";
import { ReportChip, ReportList, ReportPanel } from "./report-parts";

const strip = (text) => String(text ?? "").replace(/[.:;]\s*$/, "");
// Only the groups a candidate can act on next time; "demonstrated" / "needs work" repeat strengths and improvements.
const NEXT_CHECK_GROUPS = ["cv_claimed_weak", "untested"];

/**
 * Candidate-facing report from ai-service /finalize, most useful first: score and summary, strengths and what to
 * improve, the review of every question, scores per part and criterion (all on 0–10), the study roadmap (with a link
 * to the roadmap page), what to check next time and the job-requirement coverage. `turns` = the candidate's answers.
 */
const InterviewReport = ({ report, turns }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  const num = useInterviewNumber();
  const overall = report.overall || {};
  const criteria = Object.entries(report.criteria || {}).filter(([, value]) => value != null);
  const requirements = report.requirements?.items?.length ? report.requirements : null;
  const nextChecks = (report.skill_groups || []).filter((skill) => NEXT_CHECK_GROUPS.includes(skill.group));
  const hasRoadmap = report.roadmap_stages?.length > 0 || report.study_plan?.length > 0;
  const twoColumns = report.strengths?.length > 0 && report.improvements?.length > 0;

  return (
    <ReportPanel testId="interview-report">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-7">
        <div data-testid="interview-score" className="whitespace-nowrap text-[56px] font-extrabold leading-[60px] text-primary-text">
          {overall.score == null ? "–" : num(overall.score)}
          <small className="text-[22px] font-medium text-muted">/10</small>
        </div>
        <div className="font-normal">
          <ReportChip>{label("report.verdict", overall.verdict) || t("report.verdictUnknown")}</ReportChip>
          <p className="mt-2">{overall.summary}</p>
          {report.level_signal && (
            <p className="mt-2 text-sm text-muted">{t("report.levelSignal", { level: report.level_signal.suggested_level })}</p>
          )}
        </div>
      </div>
      {report.status === "partial" && <p className="mt-4 text-sm text-muted">{t("report.partial")}</p>}

      <div className={`mt-8 grid gap-x-10 ${twoColumns ? "md:grid-cols-2" : ""}`}>
        <ReportBlock title={t("report.strengths")}>
          {report.strengths?.length > 0 && <ReportList items={report.strengths} render={(item) => item.point} />}
        </ReportBlock>
        <ReportBlock title={t("report.improvements")} className="md:mt-0">
          {report.improvements?.length > 0 && (
            <ReportList
              items={report.improvements}
              render={(item) => (
                <>
                  <b>{strip(item.point)}</b>
                  {item.why ? `: ${item.why}` : ""}
                </>
              )}
            />
          )}
        </ReportBlock>
      </div>

      <ReportTurnDetails reportTurns={report.turns || []} answers={turns} />

      <div className="mt-2 grid gap-x-10 md:grid-cols-2">
        <ReportBlock title={t("report.bySection")}>
          {report.sections?.length > 0 &&
            report.sections.map((section) => (
              <ReportScoreRow key={section.phase} label={label("phase", section.phase)} score={section.score} />
            ))}
        </ReportBlock>
        <ReportBlock title={t("report.byCriterion")} className="md:mt-6">
          {criteria.length > 0 &&
            criteria.map(([key, value]) => <ReportScoreRow key={key} label={label("report.criteria", key)} score={value} />)}
        </ReportBlock>
      </div>

      <ReportBlock title={t("report.studyPlan")}>
        {hasRoadmap && (
          <>
            {report.roadmap_stages?.length > 0 ? (
              <ReportRoadmapStages stages={report.roadmap_stages} />
            ) : (
              <ReportStudyPlan items={report.study_plan} />
            )}
            <Button as={Link} to="/interview/roadmap" variant="outline" size="sm" className="mt-4" leftIcon={<FiMap aria-hidden="true" />}>
              {t("report.openRoadmap")}
            </Button>
          </>
        )}
      </ReportBlock>
      <ReportBlock title={t("report.progressTitle")}>
        {report.roadmap_progress?.items?.length > 0 && <ReportRoadmapProgress items={report.roadmap_progress.items} />}
      </ReportBlock>
      <ReportBlock title={t("roadmap.nextChecks.title")}>
        {nextChecks.length > 0 && <ReportSkillGroups skills={nextChecks} />}
      </ReportBlock>
      <ReportBlock title={t("report.requirements")}>
        {requirements && (
          <>
            <p className="mb-2 text-sm text-muted">{requirements.summary}</p>
            <ReportList
              items={requirements.items}
              render={(item) => (
                <>
                  {item.text}{" "}
                  <ReportChip soft>
                    {item.status === "assessed" ? `${label("report.verdict", item.band)} • ${num(item.score)}/10` : t("report.notAsked")}
                  </ReportChip>
                </>
              )}
            />
          </>
        )}
      </ReportBlock>
      {report.meta?.disclaimer && <p className="mt-6 text-sm text-muted">{report.meta.disclaimer}</p>}
    </ReportPanel>
  );
};

export default InterviewReport;
