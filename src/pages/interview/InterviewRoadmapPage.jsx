// /interview/roadmap: the candidate's learning roadmap as a winding path of checkpoints (spec 016, US6). A banner says
// which checkpoint they are at; clicking a checkpoint opens its study details. Checkpoints turn "done" only when a
// later interview confirmed them (roadmap_progress), never by hand. Data comes from the saved interview reports.
import { useMemo, useState } from "react";
import { FiArrowLeft, FiMap, FiPlay } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import InterviewHistoryLayout from "../../components/interview/history/InterviewHistoryLayout";
import InterviewHistoryStatus from "../../components/interview/history/InterviewHistoryStatus";
import InterviewRoleGate from "../../components/interview/InterviewRoleGate";
import { formatDateTime } from "../../components/interview/interview-format";
import ReportBlock from "../../components/interview/report/ReportBlock";
import ReportRoadmapProgress from "../../components/interview/report/ReportRoadmapProgress";
import ReportSkillGroups from "../../components/interview/report/ReportSkillGroups";
import { ReportPanel } from "../../components/interview/report/report-parts";
import { fetchLearningRoadmap } from "../../components/interview/roadmap/learning-roadmap-data";
import RoadmapCheckpointDetail from "../../components/interview/roadmap/RoadmapCheckpointDetail";
import RoadmapCheckpointPath from "../../components/interview/roadmap/RoadmapCheckpointPath";
import { buildCheckpoints } from "../../components/interview/roadmap/roadmap-checkpoints";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import useInterviewHistoryLoader from "../../hooks/useInterviewHistoryLoader";
import useInterviewLabel from "../../hooks/useInterviewLabel";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import { useLocale } from "../../i18n/helpers";

/** "You are at checkpoint n/total: topic" + done ratio bar. */
const RoadmapBanner = ({ checkpoints, currentIndex, doneCount, onJump }) => {
  const { t } = useTranslation("interview");
  const total = checkpoints.length;
  const current = currentIndex >= 0 ? checkpoints[currentIndex] : null;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  return (
    <div
      className="rounded-[14px] bg-primary-800 px-6 py-5 text-white dark:bg-primary-900"
      data-testid="interview-roadmap-banner"
    >
      <p className="text-sm font-bold uppercase tracking-wide text-primary-200">{t("roadmap.bannerEyebrow")}</p>
      {current ? (
        <p className="mt-1 text-xl font-bold leading-7 sm:text-2xl">
          {t("roadmap.bannerCurrent", { n: current.index + 1, total })}{" "}
          <button type="button" onClick={() => onJump(current.index)} className="underline underline-offset-4">
            {current.item.topic}
          </button>
        </p>
      ) : (
        <p className="mt-1 text-xl font-bold sm:text-2xl">{t("roadmap.bannerAllDone")}</p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
          <span className="block h-full rounded-full bg-primary-300" style={{ width: `${pct}%` }} />
        </span>
        <span className="whitespace-nowrap text-sm font-bold">{t("roadmap.doneCount", { done: doneCount, total })}</span>
      </div>
    </div>
  );
};

const RoadmapView = ({ view }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  const locale = useLocale();
  const { source } = view;
  const { checkpoints, currentIndex, doneCount } = useMemo(
    () => buildCheckpoints(view.stages, view.studyPlan, view.progress),
    [view]
  );
  // The view is loaded once per page visit, so the current checkpoint is the right initial selection
  const [selected, setSelected] = useState(Math.max(currentIndex, 0));

  return (
    <div className="flex flex-col gap-8">
      <RoadmapBanner checkpoints={checkpoints} currentIndex={currentIndex} doneCount={doneCount} onJump={setSelected} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="min-w-0 rounded-[14px] border border-tint-line bg-surface px-3 py-6 sm:px-6">
          <p className="mb-2 text-center text-sm text-muted">
            {t("roadmap.fromSession")}{" "}
            <Link
              to={`/interview/history/${encodeURIComponent(source.session_id)}`}
              className="text-primary-text underline underline-offset-2"
            >
              {[label("tracks", source.track), formatDateTime(source.started_at, locale)].filter(Boolean).join(" · ")}
            </Link>
          </p>
          <RoadmapCheckpointPath
            checkpoints={checkpoints}
            currentIndex={currentIndex}
            selectedIndex={selected}
            onSelect={setSelected}
          />
        </div>
        <div className="min-w-0 lg:sticky lg:top-6 lg:self-start">
          <RoadmapCheckpointDetail checkpoint={checkpoints[selected]} total={checkpoints.length} />
        </div>
      </div>

      <ReportPanel testId="interview-roadmap-extra">
        <ReportBlock title={t("roadmap.progressTitle")}>
          {view.progress.length > 0 ? (
            <>
              <p className="mb-3 text-sm text-muted">{t("roadmap.progressLead")}</p>
              <ReportRoadmapProgress items={view.progress} />
            </>
          ) : (
            <p className="rounded-lg bg-tint px-4 py-3 text-sm">{t("roadmap.progressEmpty")}</p>
          )}
        </ReportBlock>
        <ReportBlock title={t("roadmap.skillsTitle")} className="mt-8">
          {view.skillGroups.length > 0 && <ReportSkillGroups skills={view.skillGroups} />}
        </ReportBlock>
      </ReportPanel>
    </div>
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
            action={
              <Button as={Link} to="/interview" leftIcon={<FiPlay aria-hidden="true" />}>
                {t("roadmap.practice")}
              </Button>
            }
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
