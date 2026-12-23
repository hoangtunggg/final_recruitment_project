import React from "react";
import { CalendarIcon, ClockIcon, JobsIcon, PeopleIcon } from "../../../components/ui/workspace-icons";
import { useTranslation } from "react-i18next";
import { Card } from "../../../components/ui";
import StatCard from "../../../components/employer/EmployerStatCard";

/** The four headline metrics (jobs, applicants, pending reviews, interviews), compact: 2 per row on tablet, 4 on desktop. */
const DashboardStatCards = ({ metrics, loading }) => {
  const { t } = useTranslation("employer");

  if (loading) {
    return (
      <div
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        role="status"
        aria-label={t("dashboard.loadingStats")}
      >
        {[1, 2, 3, 4].map((i) => (
          <Card key={i} padding="sm" className="h-[100px] animate-pulse space-y-2 py-3">
            <div className="flex items-center gap-2">
              <div className="h-7 w-7 rounded-control bg-line" />
              <div className="h-3.5 w-28 rounded bg-line" />
            </div>
            <div className="h-7 w-14 rounded bg-line" />
          </Card>
        ))}
      </div>
    );
  }

  const applicantsFootnote = metrics.isApplicationsTruncated
    ? t("dashboard.stats.applicantsTruncated", {
        shortlisted: metrics.shortlisted,
        hired: metrics.offersOrHired,
        loaded: metrics.loadedApplicationsCount,
      })
    : t("dashboard.stats.applicantsFootnote", {
        shortlisted: metrics.shortlisted,
        hired: metrics.offersOrHired,
      });

  // Only numbers go in the caption line (no decorative badges): jobs show their total next to the draft / closed split.
  const jobsFootnote = `${t("dashboard.stats.jobsTotal", { total: metrics.totalJobs })} · ${t(
    "dashboard.stats.jobsFootnote",
    { draft: metrics.draftJobs, closed: metrics.closedJobs }
  )}`;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        to="/employer/jobs"
        icon={JobsIcon}
        tone="primary"
        label={t("dashboard.stats.activeJobs")}
        value={metrics.activeJobs}
        footnote={jobsFootnote}
      />
      <StatCard
        to="/employer/applicants"
        icon={PeopleIcon}
        tone="success"
        label={t("dashboard.stats.totalApplicants")}
        value={metrics.totalApplications}
        footnote={applicantsFootnote}
      />
      <StatCard
        to="/employer/applicants"
        icon={ClockIcon}
        tone="warning"
        label={t("dashboard.stats.pendingReviews")}
        value={metrics.pendingReviews}
        footnote={t("dashboard.stats.pendingFootnote")}
      />
      <StatCard
        to="/employer/interviews"
        icon={CalendarIcon}
        tone="primary"
        label={t("dashboard.stats.interviewsActive")}
        value={metrics.interviews}
        footnote={t("dashboard.stats.interviewsFootnote")}
      />
    </div>
  );
};

export default DashboardStatCards;
