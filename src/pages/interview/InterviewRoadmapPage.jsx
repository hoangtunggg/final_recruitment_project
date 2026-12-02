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
import ReportSkillGroups from "../../components/interview/report/ReportSkillGroups";
import { fetchLearningRoadmap } from "../../components/interview/roadmap/learning-roadmap-data";
import RoadmapAchievements from "../../components/interview/roadmap/RoadmapAchievements";
import RoadmapCheckpointDetail from "../../components/interview/roadmap/RoadmapCheckpointDetail";
import RoadmapCheckpointPath from "../../components/interview/roadmap/RoadmapCheckpointPath";
import { buildCheckpoints } from "../../components/interview/roadmap/roadmap-checkpoints";
import { Badge, Button, EmptyState, PageHeader } from "../../components/ui";
import useInterviewHistoryLoader from "../../hooks/useInterviewHistoryLoader";
import useInterviewLabel from "../../hooks/useInterviewLabel";
import useInterviewNumber from "../../hooks/useInterviewNumber";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";

const PROGRESS_TONE = { done: "success", not_yet: "warning", not_rechecked: "neutral" };

/** "You are at checkpoint n/total: topic" + done ratio bar. */
const RoadmapBanner = ({ checkpoints, currentIndex, doneCount, scoreTrend, onJump }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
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
      {scoreTrend.length > 1 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-lg" data-testid="interview-roadmap-trend">
          <span className="text-primary-200">{t("roadmap.overallTrend")}</span>
          {scoreTrend.map((score, index) => (
            <span key={index} className="flex items-center gap-3">
              {index > 0 && <span aria-hidden="true">→</span>}
              <b className={index === scoreTrend.length - 1 ? "text-2xl" : ""}>{num(score)}</b>
            </span>
          ))}
          <span className="text-primary-200">/10</span>
        </p>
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
  const { checkpoints, currentIndex, doneCount } = useMemo(
    () => buildCheckpoints(view.stages, view.studyPlan, view.progress, view.topicHistory),
    [view]
  );
  // The view is loaded once per page visit, so the current checkpoint is the right initial selection
  const [selected, setSelected] = useState(Math.max(currentIndex, 0));

  return (
    <div className="flex flex-col gap-8">
      <RoadmapBanner
        checkpoints={checkpoints}
        currentIndex={currentIndex}
        doneCount={doneCount}
        scoreTrend={view.scoreTrend}
        onJump={setSelected}
      />

      <RoadmapAchievements achievements={view.achievements} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="min-w-0 rounded-[14px] border border-tint-line bg-surface px-3 py-6 sm:px-6">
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

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="rounded-[16px] border border-tint-line bg-surface px-6 py-7 sm:px-9" data-testid="interview-roadmap-progress">
          <h2 className="mb-4 text-2xl font-bold">{t("roadmap.progressTitle")}</h2>
          {view.progress.length > 0 ? (
            <ul className="space-y-3">
              {view.progress.map((entry) => (
                <li key={entry.item_id || entry.topic_ref} className="flex flex-wrap items-center justify-between gap-3 text-lg">
                  <span className="font-semibold">{entry.title || entry.topic_ref}</span>
                  <Badge tone={PROGRESS_TONE[entry.status] || "neutral"}>
                    {label("report.progressStatus", entry.status) || entry.status}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-lg">{t("roadmap.progressEmpty")}</p>
          )}
        </div>
        <div className="rounded-[16px] border border-tint-line bg-surface px-6 py-7 text-lg sm:px-9" data-testid="interview-roadmap-skills">
          <h2 className="mb-4 text-2xl font-bold">{t("roadmap.skillsTitle")}</h2>
          {view.skillGroups.length > 0 && <ReportSkillGroups skills={view.skillGroups} showHints={false} />}
        </div>
      </div>
    </div>
  );
};

const Roadmap = () => {
  const { t } = useTranslation("interview");
  const handleUnauthorized = useInterviewUnauthorizedRedirect();
  const { state, reload } = useInterviewHistoryLoader(fetchLearningRoadmap, handleUnauthorized);
  const view = state.phase === "ready" ? state.data : null;

  return (
    <InterviewHistoryLayout testId="interview-roadmap" wide>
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
