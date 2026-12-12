import { FiMap } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { Button } from "../../ui";
import ReportBlock from "./ReportBlock";
import ReportFoldout from "./ReportFoldout";
import ReportRoadmapProgress from "./ReportRoadmapProgress";
import ReportRoadmapStages from "./ReportRoadmapStages";
import ReportScoreRow from "./ReportScoreRow";
import ReportSkillGroups from "./ReportSkillGroups";
import ReportStudyPlan from "./ReportStudyPlan";
import ReportTurnDetails from "./ReportTurnDetails";
import { ReportChip, ReportList, ReportPanel } from "./report-parts";
import { VERDICT_TONES, scoreTone } from "../interview-score-bands";

const strip = (text) => String(text ?? "").replace(/[.:;]\s*$/, "");
// Only the groups a candidate can act on next time; "demonstrated" / "needs work" repeat strengths and improvements.
const NEXT_CHECK_GROUPS = ["cv_claimed_weak", "untested"];
const SCORE_TEXT = { danger: "text-danger", warning: "text-warning", primary: "text-primary-text" };

/**
 * Candidate-facing report from ai-service /finalize, summary first: score, verdict and summary, then the score bars
 * per part and criterion (all on 0–10), what to improve before the strengths, the study roadmap (with a link to the
 * roadmap page); the per-question review, what to check next time and the job-requirement coverage are folded below.
 * `turns` = the candidate's answers.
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
        <div data-testid="interview-score" className={`whitespace-nowrap text-[56px] font-extrabold leading-[60px] ${SCORE_TEXT[scoreTone(overall.score)] || "text-primary-text"}`}>
          {overall.score == null ? "–" : num(overall.score)}
          <small className="text-[22px] font-medium text-muted">/10</small>
        </div>
        <div className="font-normal">
          <ReportChip tone={VERDICT_TONES[overall.verdict]}>{label("report.verdict", overall.verdict) || t("report.verdictUnknown")}</ReportChip>
          <p className="mt-2">{overall.summary}</p>
          {report.level_signal && (
            <p className="mt-2 text-sm text-muted">{t("report.levelSignal", { level: report.level_signal.suggested_level })}</p>
          )}
        </div>
      </div>
      {report.status === "partial" && <p className="mt-4 text-sm text-muted">{t("report.partial")}</p>}

      {/* 1. Where the score comes from: bars per part and per criterion, right under the headline score. */}
      <div className="mt-6 grid gap-x-10 md:grid-cols-2" data-testid="interview-report-scores">
        <ReportBlock title={t("report.bySection")}>
          {report.sections?.length > 0 &&
            report.sections.map((section) => (
              <ReportScoreRow key={section.phase} label={label("phase", section.phase)} score={section.score} />
            ))}
        </ReportBlock>
        <ReportBlock title={t("report.byCriterion")} className="md:mt-0">
          {criteria.length > 0 &&
            criteria.map(([key, value]) => <ReportScoreRow key={key} label={label("report.criteria", key)} score={value} />)}
        </ReportBlock>
      </div>

      {/* 2. What to do next comes before what went well. */}
      <div className={`mt-8 grid gap-x-10 ${twoColumns ? "md:grid-cols-2" : ""}`}>
        <ReportBlock title={t("report.improvements")}>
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
        <ReportBlock title={t("report.strengths")} className="md:mt-0">
          {report.strengths?.length > 0 && <ReportList items={report.strengths} render={(item) => item.point} />}
        </ReportBlock>
      </div>

      {/* 3. The study roadmap and how it moved since last time. */}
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

      {/* 4. Detail on demand, folded: every question, what to check next time, the job-requirement coverage. */}
      <div className="mt-8">
        <ReportTurnDetails reportTurns={report.turns || []} answers={turns} />
        <ReportFoldout title={t("roadmap.nextChecks.title")} testId="interview-next-checks">
          {nextChecks.length > 0 && <ReportSkillGroups skills={nextChecks} />}
        </ReportFoldout>
        <ReportFoldout title={t("report.requirements")} testId="interview-requirements">
          {requirements && (
            <>
              <p className="mb-2 text-sm text-muted">{requirements.summary}</p>
              <ReportList
                items={requirements.items}
                render={(item) => (
                  <>
                    {item.text}{" "}
                    <ReportChip soft tone={item.status === "assessed" ? VERDICT_TONES[item.band] : undefined}>
                      {item.status === "assessed" ? `${label("report.verdict", item.band)} • ${num(item.score)}/10` : t("report.notAsked")}
                    </ReportChip>
                  </>
                )}
              />
            </>
          )}
        </ReportFoldout>
      </div>
      {report.meta?.disclaimer && <p className="mt-6 text-sm text-muted">{report.meta.disclaimer}</p>}
    </ReportPanel>
  );
};

export default InterviewReport;
