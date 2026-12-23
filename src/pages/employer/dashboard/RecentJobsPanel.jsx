import React from "react";
import { Link } from "react-router-dom";
import { FiPlus, FiArrowRight } from "react-icons/fi";
import { JobsIcon, PeopleIcon } from "../../../components/ui/workspace-icons";
import { useTranslation } from "react-i18next";
import { jobDisplayStatus } from "../../../utils/job-visibility";
import { Button, Card, StatusBadge } from "../../../components/ui";
import CompactEmptyState from "../../../components/common/CompactEmptyState";

/** Right column: newest postings with real application and pending counts (compact rows). */
const RecentJobsPanel = ({ jobs, loading }) => {
  const { t } = useTranslation("employer");

  return (
    <Card padding="none" className="flex flex-col lg:col-span-1">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="min-w-0 truncate text-base font-extrabold text-ink">{t("dashboard.postings.title")}</h2>
        <Link
          to="/employer/jobs"
          className="inline-flex shrink-0 items-center space-x-1 text-xs font-bold text-primary-text hover:underline"
        >
          <span>{t("dashboard.postings.manage")}</span>
          <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="divide-y divide-line" role="status" aria-label={t("dashboard.loadingList")}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse space-y-2 px-5 py-3">
              <div className="h-3.5 w-28 rounded bg-line" />
              <div className="h-3 w-20 rounded bg-line" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <CompactEmptyState
          icon={<JobsIcon />}
          title={t("dashboard.postings.emptyTitle")}
          description={t("dashboard.postings.emptyText")}
          action={
            <Button as={Link} to="/employer/post-job" size="sm" leftIcon={<FiPlus />}>
              {t("dashboard.postings.postJob")}
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-line">
          {jobs.map((job) => (
            <li key={job.id} className="px-5 py-2.5 transition-colors hover:bg-tint">
              <div className="flex items-center justify-between gap-2">
                <Link
                  to={`/employer/jobs/${job.id}/applicants`}
                  className="block min-w-0 truncate text-sm font-semibold text-ink transition-colors hover:text-primary-text"
                  title={job.title}
                >
                  {job.title}
                </Link>
                <StatusBadge {...jobDisplayStatus(job)} className="shrink-0" />
              </div>
              <div className="mt-0.5 flex items-center justify-between text-xs text-muted">
                <span className="flex items-center space-x-1">
                  <PeopleIcon className="h-3.5 w-3.5 text-primary-text" aria-hidden="true" />
                  <span className="font-semibold text-ink">{job.applicationsCount}</span>
                  <span>{t("dashboard.postings.applications")}</span>
                </span>
                <span className={job.pendingCount > 0 ? "font-semibold text-warning" : "text-muted"}>
                  {t("dashboard.postings.pending", { n: job.pendingCount })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export default RecentJobsPanel;
