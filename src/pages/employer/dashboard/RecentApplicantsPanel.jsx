import React from "react";
import { Link } from "react-router-dom";
import { FiPlus, FiArrowRight } from "react-icons/fi";
import { PeopleIcon } from "../../../components/ui/workspace-icons";
import { useTranslation } from "react-i18next";
import { Button, Card, StatusBadge } from "../../../components/ui";
import CompactEmptyState from "../../../components/common/CompactEmptyState";
import { useLocale } from "../../../i18n/helpers";

const getInitials = (name) => {
  if (!name || typeof name !== "string") return "CA";
  const parts = name.trim().split(/\s+/);
  return parts.length >= 2
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : name.slice(0, 2).toUpperCase();
};

/** Left column: the five most recent applications with status and a review link (compact rows). */
const RecentApplicantsPanel = ({ applicants, metrics, jobsCount, loading }) => {
  const { t } = useTranslation("employer");
  const locale = useLocale();

  return (
    <Card padding="none" className="flex flex-col lg:col-span-2">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="min-w-0 truncate text-base font-extrabold text-ink">
          {t("dashboard.recent.title")}
          {metrics.isApplicationsTruncated && (
            <span className="ml-2 text-xs font-normal text-muted">
              {t("dashboard.recent.subtitleTruncated", {
                loaded: metrics.loadedApplicationsCount,
                total: metrics.totalApplications,
              })}
            </span>
          )}
        </h2>
        <Link
          to="/employer/applicants"
          className="inline-flex shrink-0 items-center space-x-1 text-xs font-bold text-primary-text hover:underline"
        >
          <span>{t("dashboard.recent.viewAll")}</span>
          <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="divide-y divide-line" role="status" aria-label={t("dashboard.loadingList")}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex animate-pulse items-center gap-3 px-5 py-2.5">
              <div className="h-9 w-9 rounded-full bg-line" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-32 rounded bg-line" />
                <div className="h-3 w-24 rounded bg-line" />
              </div>
              <div className="h-6 w-20 rounded-pill bg-line" />
            </div>
          ))}
        </div>
      ) : applicants.length === 0 ? (
        <CompactEmptyState
          icon={<PeopleIcon />}
          title={t("dashboard.recent.emptyTitle")}
          description={jobsCount === 0 ? t("dashboard.recent.emptyNoJobs") : t("dashboard.recent.emptyWithJobs")}
          action={
            jobsCount === 0 ? (
              <Button as={Link} to="/employer/post-job" size="sm" leftIcon={<FiPlus />}>
                {t("dashboard.recent.createFirstJob")}
              </Button>
            ) : null
          }
        />
      ) : (
        <ul className="divide-y divide-line">
          {applicants.map((application) => {
            const appliedDate = application.applicationDate || application.createdAt;
            const formattedDate = appliedDate
              ? new Date(appliedDate).toLocaleDateString(locale, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : t("dashboard.recent.recently");
            return (
              <li
                key={application.id}
                className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-tint"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xs font-semibold text-white">
                  {getInitials(application.applicantName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">
                    {application.applicantName || t("dashboard.recent.anonymous")}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {application.job?.title || t("dashboard.recent.roleFallback", { id: application.jobId })}
                    {" · "}
                    {t("dashboard.recent.applied", { date: formattedDate })}
                  </p>
                </div>
                <StatusBadge group="applicationStatus" value={application.status || "pending"} />
                <Link
                  to={`/employer/jobs/${application.jobId}/applicants`}
                  className="shrink-0 rounded-pill bg-tint px-3 py-1 text-xs font-bold text-primary-text transition-colors hover:bg-tint-line/40"
                >
                  {t("dashboard.recent.review")}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

export default RecentApplicantsPanel;
