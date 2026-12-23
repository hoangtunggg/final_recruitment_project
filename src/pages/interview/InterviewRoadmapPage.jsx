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
import { buildRoadmapView, fetchLearningRoadmap } from "../../components/interview/roadmap/learning-roadmap-data";
import RoadmapAchievements from "../../components/interview/roadmap/RoadmapAchievements";
import RoadmapCheckpointDetail from "../../components/interview/roadmap/RoadmapCheckpointDetail";
import RoadmapPresentationItems from "../../components/interview/roadmap/RoadmapPresentationItems";
import RoadmapTrackMap from "../../components/interview/roadmap/RoadmapTrackMap";
import { buildTrackMap } from "../../components/interview/roadmap/roadmap-track-map";
import RoadmapCheckpointPath from "../../components/interview/roadmap/RoadmapCheckpointPath";
import { buildCheckpoints } from "../../components/interview/roadmap/roadmap-checkpoints";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import useInterviewHistoryLoader from "../../hooks/useInterviewHistoryLoader";
import useInterviewLabel from "../../hooks/useInterviewLabel";
import useInterviewNumber from "../../hooks/useInterviewNumber";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";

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
      ) : total > 0 ? (
        <p className="mt-1 text-xl font-bold sm:text-2xl">{t("roadmap.bannerAllDone")}</p>
      ) : (
        // Only presentation items: no technical checkpoint to be "at"
        <p className="mt-1 text-xl font-bold sm:text-2xl">{t("roadmap.presentation.hint")}</p>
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
  const { checkpoints, extras, currentIndex, doneCount } = useMemo(
    () => buildCheckpoints(view.stages, view.studyPlan, view.progress, view.topicHistory, view.source?.started_at),
    [view]
  );
  const trackMap = useMemo(
    () => buildTrackMap(view.trackTopics, view.topicHistory, view.skillGroups, checkpoints.map((cp) => cp.item)),
    [view, checkpoints]
  );
  const all = [...checkpoints, ...extras];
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

      <RoadmapTrackMap map={trackMap} />

      <RoadmapAchievements achievements={view.achievements} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="min-w-0 self-start rounded-[14px] border border-tint-line bg-surface px-3 py-6 sm:px-6">
          <h2 className="px-3 text-2xl font-bold" data-testid="interview-roadmap-plan-title">{t("roadmap.planTitle")}</h2>
          <p className="mb-2 px-3 text-base text-muted">{t("roadmap.planHint")}</p>
          {checkpoints.length > 0 && (
            <RoadmapCheckpointPath
              checkpoints={checkpoints}
              currentIndex={currentIndex}
              selectedIndex={selected}
              onSelect={setSelected}
            />
          )}
          <RoadmapPresentationItems extras={extras} selectedIndex={selected} onSelect={setSelected} />
        </div>
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <RoadmapCheckpointDetail checkpoint={all[selected]} total={checkpoints.length} />
        </div>
      </div>
    </div>
  );
};

/** One tab per track (position practised) that has a roadmap; hidden when there is only one. */
const RoadmapTrackTabs = ({ tracks, track, onChange }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  if (tracks.length < 2) return null;
  return (
    <div className="mb-6 flex flex-col items-center gap-2" data-testid="interview-roadmap-tracks">
      <p className="text-sm text-muted">{t("roadmap.tracks.hint")}</p>
      <div role="tablist" aria-label={t("roadmap.tracks.label")} className="flex flex-wrap justify-center gap-2">
        {tracks.map((id) => {
          const active = id === track;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(id)}
              className={
                "rounded-full border px-4 py-2 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 " +
                (active ? "border-primary bg-primary text-white" : "border-tint-line bg-surface text-ink hover:border-primary")
              }
              data-testid="interview-roadmap-track-tab"
            >
              {label("tracks", id) || t("history.unknownTrack")}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const Roadmap = () => {
  const { t } = useTranslation("interview");
  const handleUnauthorized = useInterviewUnauthorizedRedirect();
  const { state, reload } = useInterviewHistoryLoader(fetchLearningRoadmap, handleUnauthorized);
  const [track, setTrack] = useState(null);
  const data = state.phase === "ready" ? state.data : null;
  // Built per selected track from the same loaded sessions: switching tracks sends no request
  const view = useMemo(() => (data ? buildRoadmapView(data.list, data.details, track) : null), [data, track]);

  return (
    <InterviewHistoryLayout testId="interview-roadmap" wide>
      <PageHeader
        align="center"
        title={t("roadmap.title")}
        subtitle={t("roadmap.lead")}
        actions={
          // The page's only "practise" button (the empty state has its own when there is no roadmap yet)
          <>
            <Button as={Link} to="/interview/history" variant="outline" size="sm" leftIcon={<FiArrowLeft aria-hidden="true" />}>
              {t("history.link")}
            </Button>
            {view?.source && (
              <Button as={Link} to="/interview" size="sm" leftIcon={<FiPlay aria-hidden="true" />} data-testid="interview-roadmap-practice">
                {t("roadmap.practiceNew")}
              </Button>
            )}
          </>
        }
        className="mb-8 sm:mb-10"
      />
      <InterviewHistoryStatus state={state} onRetry={reload} />
      {view && <RoadmapTrackTabs tracks={view.tracks} track={view.track} onChange={setTrack} />}
      {view &&
        (view.source ? (
          // key: a new track starts at its own current checkpoint (RoadmapView keeps the selection in state)
          <RoadmapView key={view.track} view={view} />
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
