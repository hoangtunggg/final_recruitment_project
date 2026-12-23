import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiHeart, FiBriefcase, FiChevronRight } from "react-icons/fi";
import { Badge, Button, StatusBadge, cx } from "../ui";
import CompactEmptyState from "../common/CompactEmptyState";
import { useLocale } from "../../i18n/helpers";
import DashboardPanel, { PanelSkeleton } from "./DashboardPanel";

const rowClass = "flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-tint";
const iconButton = "inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors";

/** Right-hand chevron link to the job page (the row stays one line; the text lives in the aria-label). */
const ViewJobLink = ({ jobId, label }) => (
  <Link to={`/jobs/${jobId}`} aria-label={label} title={label} className={cx(iconButton, "border-line text-muted hover:border-primary-500 hover:text-primary-text")}>
    <FiChevronRight aria-hidden="true" />
  </Link>
);

/** Title (one line, truncated) with a muted second line: company and details. */
const RowText = ({ title, children }) => (
  <div className="min-w-0 flex-1">
    <p className="truncate font-semibold text-ink">{title}</p>
    <p className="flex min-w-0 items-center gap-x-2 truncate text-[13px] text-muted">{children}</p>
  </div>
);

const ApplicationRow = ({ application, locale }) => {
  const { t } = useTranslation("candidate");
  const applied = application.applicationDate
    ? new Date(application.applicationDate).toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric" })
    : t("overview.recently");
  const details = [application.job?.company || t("applications.fallbackCompany"), t("overview.applied", { date: applied }), application.job?.location]
    .filter(Boolean)
    .join(" · ");
  const label = t("overview.viewJob");
  return (
    <li className={rowClass}>
      <RowText title={application.job?.title || t("applications.fallbackTitle")}>
        <span className="truncate">{details}</span>
      </RowText>
      <StatusBadge group="applicationStatus" value={application.status || "pending"} size="sm" className="shrink-0" />
      {application.jobId && <ViewJobLink jobId={application.jobId} label={label} />}
    </li>
  );
};

const RecommendedRow = ({ job, saved, onSave }) => {
  const { t } = useTranslation("candidate");
  return (
    <li className={rowClass}>
      <RowText title={job.title}>
        <span className="truncate">{[job.company, job.location].filter(Boolean).join(" · ")}</span>
        {job.salary && <span className="shrink-0 font-semibold text-success">{job.salary}</span>}
      </RowText>
      {job.matchedSkills?.length > 0 && (
        <Badge tone="success" size="sm" className="hidden shrink-0 sm:inline-flex">
          {t("overview.skillMatch", { n: job.matchedSkills.length })}
        </Badge>
      )}
      <button
        type="button"
        onClick={() => onSave(job)}
        aria-pressed={saved}
        aria-label={saved ? t("recommended.unsaveAria", { title: job.title }) : t("recommended.saveAria", { title: job.title })}
        className={cx(iconButton, saved ? "border-primary-500 bg-tint text-primary-text" : "border-line text-muted hover:border-primary-500 hover:text-primary-text")}
      >
        <FiHeart className={saved ? "fill-current" : ""} aria-hidden="true" />
      </button>
      <ViewJobLink jobId={job.id} label={t("overview.viewJob")} />
    </li>
  );
};

/** Overview tab: latest applications + top recommended jobs side by side on wide screens, each with loading / empty states. */
const DashboardOverview = ({ applications, applicationsLoading, jobsLoading, recommendedJobs, hasSkills, isJobSaved, onSaveJob, onTabChange }) => {
  const { t } = useTranslation("candidate");
  const locale = useLocale();

  return (
    <div id="dashboard-panel-overview" role="tabpanel" aria-label={t("tabs.overview")} className="grid items-start gap-4 xl:grid-cols-2">
      <DashboardPanel
        title={t("overview.recentTitle")}
        subtitle={t("overview.recentSubtitle")}
        actionLabel={t("overview.viewAll", { n: applications.length })}
        onAction={() => onTabChange("applications")}
      >
        {applicationsLoading ? (
          <PanelSkeleton />
        ) : applications.length > 0 ? (
          <ul className="divide-y divide-line">
            {applications.slice(0, 4).map((application) => (
              <ApplicationRow key={application.id || application._id} application={application} locale={locale} />
            ))}
          </ul>
        ) : (
          <CompactEmptyState
            icon={<FiBriefcase />}
            title={t("overview.noApplications")}
            description={t("overview.noApplicationsHint")}
            action={<Button size="sm" onClick={() => onTabChange("recommended")}>{t("common.exploreRecommended")}</Button>}
            className="!py-4"
          />
        )}
      </DashboardPanel>

      <DashboardPanel
        title={hasSkills ? t("overview.recommendedTitle") : t("recommended.latestTitle")}
        subtitle={hasSkills ? t("overview.recommendedBySkills") : t("overview.recommendedLatest")}
        actionLabel={t("overview.viewAllPlain")}
        onAction={() => onTabChange("recommended")}
      >
        {jobsLoading ? (
          <PanelSkeleton />
        ) : recommendedJobs.length > 0 ? (
          <ul className="divide-y divide-line">
            {recommendedJobs.slice(0, 4).map((job) => (
              <RecommendedRow key={job.id} job={job} saved={isJobSaved(job.id)} onSave={onSaveJob} />
            ))}
          </ul>
        ) : (
          <CompactEmptyState icon={<FiBriefcase />} title={t(hasSkills ? "recommended.noMatchTitle" : "overview.noJobs")} description={t(hasSkills ? "recommended.noMatchDescription" : "overview.noJobsHint")} className="!py-4" />
        )}
      </DashboardPanel>
    </div>
  );
};

export default DashboardOverview;
