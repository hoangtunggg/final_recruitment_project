// /interview/roadmap: the candidate's learning roadmap in one place (spec 016, US6). Shows the newest roadmap, the
// progress on the one before it (confirmed by re-interviewing, never ticked by hand), the skill map and the score of
// recent sessions. Everything comes from the saved interview reports.
import { FiArrowLeft, FiMap, FiPlay } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import InterviewHistoryLayout from "../../components/interview/history/InterviewHistoryLayout";
import InterviewHistoryStatus from "../../components/interview/history/InterviewHistoryStatus";
import InterviewRoleGate from "../../components/interview/InterviewRoleGate";
import { formatDateTime } from "../../components/interview/interview-format";
import ReportBlock from "../../components/interview/report/ReportBlock";
import ReportRoadmapProgress from "../../components/interview/report/ReportRoadmapProgress";
import ReportRoadmapStages from "../../components/interview/report/ReportRoadmapStages";
import ReportSkillGroups from "../../components/interview/report/ReportSkillGroups";
import ReportStudyPlan from "../../components/interview/report/ReportStudyPlan";
import { ReportPanel } from "../../components/interview/report/report-parts";
import { fetchLearningRoadmap } from "../../components/interview/roadmap/learning-roadmap-data";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import useInterviewHistoryLoader from "../../hooks/useInterviewHistoryLoader";
import useInterviewLabel from "../../hooks/useInterviewLabel";
import useInterviewNumber from "../../hooks/useInterviewNumber";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import { useLocale } from "../../i18n/helpers";

const Stat = ({ label, children }) => (
  <div className="rounded-[10px] border border-tint-line bg-surface px-5 py-4">
    <p className="text-sm text-muted">{label}</p>
    <p className="mt-1 text-2xl font-extrabold text-primary-text">{children}</p>
  </div>
);

/** Score of recent sessions as bars on the report's 0–10 scale, newest first. */
const SessionScores = ({ sessions }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  const num = useInterviewNumber();
  const locale = useLocale();
  return (
    <ul className="space-y-3" data-testid="interview-roadmap-sessions">
      {sessions.map((item) => {
        const pct = typeof item.score === "number" ? Math.max(0, Math.min(100, item.score * 10)) : 0;
        return (
          <li key={item.session_id}>
            <Link
              to={`/interview/history/${encodeURIComponent(item.session_id)}`}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-2 py-1 hover:bg-tint"
            >
              <span className="w-44 shrink-0 text-sm text-muted">{formatDateTime(item.started_at, locale)}</span>
              <span className="w-40 shrink-0 truncate text-sm font-bold">
                {label("tracks", item.track) || t("history.unknownTrack")}
              </span>
              <span className="h-2 min-w-[120px] flex-1 overflow-hidden rounded-full bg-tint" aria-hidden="true">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </span>
              <span className="w-14 text-right font-bold text-primary-text">
                {num(item.score)}
                <small className="text-xs font-medium text-muted">/10</small>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
};

const PracticeButton = () => {
  const { t } = useTranslation("interview");
  return (
    <Button as={Link} to="/interview" size="sm" leftIcon={<FiPlay aria-hidden="true" />} data-testid="interview-roadmap-practice">
      {t("roadmap.practice")}
    </Button>
  );
};

const RoadmapView = ({ view }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  const locale = useLocale();
  const { source } = view;
  const itemCount = view.stages.reduce((n, stage) => n + (stage.items?.length || 0), 0) || view.studyPlan.length;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label={t("roadmap.statSessions")}>{view.finishedCount}</Stat>
        <Stat label={t("roadmap.statItems")}>{itemCount}</Stat>
        <Stat label={t("roadmap.statStages")}>{view.stages.length || 1}</Stat>
      </div>

      <ReportPanel testId="interview-roadmap-current">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-2xl font-bold">{t("roadmap.currentTitle")}</h2>
            <p className="mt-1 text-sm text-muted">
              {t("roadmap.fromSession")}{" "}
              <Link
                to={`/interview/history/${encodeURIComponent(source.session_id)}`}
                className="text-primary-text underline underline-offset-2"
              >
                {[label("tracks", source.track), formatDateTime(source.started_at, locale)].filter(Boolean).join(" · ")}
              </Link>
            </p>
          </div>
          <PracticeButton />
        </div>
        <div className="mt-5">
          {view.stages.length > 0 ? <ReportRoadmapStages stages={view.stages} /> : <ReportStudyPlan items={view.studyPlan} />}
        </div>
      </ReportPanel>

      <ReportPanel testId="interview-roadmap-progress">
        <h2 className="text-2xl font-bold">{t("roadmap.progressTitle")}</h2>
        <p className="mb-4 mt-1 text-sm text-muted">{t("roadmap.progressLead")}</p>
        {view.progress.length > 0 ? (
          <ReportRoadmapProgress items={view.progress} />
        ) : (
          <p className="rounded-lg bg-tint px-4 py-3 text-sm">{t("roadmap.progressEmpty")}</p>
        )}
      </ReportPanel>

      <ReportPanel testId="interview-roadmap-skills">
        <ReportBlock title={t("roadmap.skillsTitle")}>
          {view.skillGroups.length > 0 && <ReportSkillGroups skills={view.skillGroups} />}
        </ReportBlock>
        <ReportBlock title={t("roadmap.sessionsTitle")} className="mt-8">
          {view.sessions.length > 0 && <SessionScores sessions={view.sessions} />}
        </ReportBlock>
      </ReportPanel>
    </>
  );
};

const Roadmap = () => {
  const { t } = useTranslation("interview");
  const handleUnauthorized = useInterviewUnauthorizedRedirect();
  const { state, reload } = useInterviewHistoryLoader(fetchLearningRoadmap, handleUnauthorized);
  const view = state.phase === "ready" ? state.data : null;

  return (
    <InterviewHistoryLayout testId="interview-roadmap">
      <PageHeader
        align="center"
        title={t("roadmap.title")}
        subtitle={t("roadmap.lead")}
        actions={
          <Button as={Link} to="/interview/history" variant="outline" size="sm" leftIcon={<FiArrowLeft aria-hidden="true" />}>
            {t("history.link")}
          </Button>
        }
        className="mb-8 sm:mb-10"
      />
      <InterviewHistoryStatus state={state} onRetry={reload} />
      {view &&
        (view.source ? (
          <RoadmapView view={view} />
        ) : (
          <EmptyState
            icon={<FiMap />}
            title={t("roadmap.empty.title")}
            description={t("roadmap.empty.text")}
            action={<PracticeButton />}
          />
        ))}
    </InterviewHistoryLayout>
  );
};

/** Candidates and admins only (the interview API rejects other roles). */
const InterviewRoadmapPage = () => (
  <InterviewRoleGate>
    <Roadmap />
  </InterviewRoleGate>
);

export default InterviewRoadmapPage;
