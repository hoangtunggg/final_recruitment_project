import React from "react";
import { useTranslation } from "react-i18next";
import { FiBookmark, FiStar } from "react-icons/fi";
import { Button, Card } from "../ui";
import CompactEmptyState from "../common/CompactEmptyState";
import SavedJobCard from "./SavedJobCard";
import RecommendedJobCard from "./RecommendedJobCard";
import CandidateSkillsEditor from "./CandidateSkillsEditor";

const GRID = "grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3";

/** Saved jobs tab: bookmarked listings (some may be closed) or an empty state. */
export const SavedJobsTab = ({ jobs, onRemove, onExplore }) => {
  const { t } = useTranslation("candidate");
  return (
    <div id="dashboard-panel-saved" role="tabpanel" aria-label={t("tabs.saved")} className="space-y-3">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink">{t("saved.title", { n: jobs.length })}</h2>
          <p className="text-sm text-muted">{t("saved.subtitle")}</p>
        </div>
        {jobs.length > 0 && (
          <Button variant="outline" size="sm" onClick={onExplore} className="self-start sm:self-auto">
            {t("common.exploreRecommended")}
          </Button>
        )}
      </div>

      {jobs.length > 0 ? (
        <div className={GRID}>
          {jobs.map((job) => (
            <SavedJobCard key={job.id} job={job} onRemove={onRemove} isAvailable={job.isAvailable} />
          ))}
        </div>
      ) : (
        <Card padding="none">
          <CompactEmptyState
            icon={<FiBookmark />}
            title={t("saved.emptyTitle")}
            description={t("saved.emptyDescription")}
            action={<Button size="sm" onClick={onExplore}>{t("common.exploreRecommended")}</Button>}
          />
        </Card>
      )}
    </div>
  );
};

/** Recommended jobs tab: skills editor + the jobs matching those skills (or, without skills, a few newest jobs). */
export const RecommendedJobsTab = ({ jobs, loading, profileSkills, isJobSaved, onToggleSave }) => {
  const { t } = useTranslation("candidate");
  const { skills, loading: skillsLoading, loadFailed } = profileSkills;
  const hasSkills = skills.length > 0;
  const subtitle = hasSkills ? "recommended.rankedBySkills" : loadFailed ? "recommended.latest" : "recommended.addSkillsPrompt";
  const pending = loading || skillsLoading;

  return (
    <div id="dashboard-panel-recommended" role="tabpanel" aria-label={t("tabs.recommended")} className="space-y-3">
      <CandidateSkillsEditor profileSkills={profileSkills} />

      {!pending && (
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink">
            {hasSkills ? t("recommended.title", { n: jobs.length }) : t("recommended.latestTitle")}
          </h2>
          <p className="text-sm text-muted">{t(subtitle)}</p>
        </div>
      )}

      {pending ? (
        <div className={GRID} aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-card bg-tint" />
          ))}
        </div>
      ) : jobs.length > 0 ? (
        <div className={GRID}>
          {jobs.map((job) => (
            <RecommendedJobCard key={job.id} job={job} isSaved={isJobSaved(job.id)} onToggleSave={onToggleSave} matchedSkills={job.matchedSkills || []} />
          ))}
        </div>
      ) : (
        <Card padding="none">
          <CompactEmptyState
            icon={<FiStar />}
            title={t(hasSkills ? "recommended.noMatchTitle" : "recommended.emptyTitle")}
            description={t(hasSkills ? "recommended.noMatchDescription" : "recommended.emptyDescription")}
          />
        </Card>
      )}
    </div>
  );
};
