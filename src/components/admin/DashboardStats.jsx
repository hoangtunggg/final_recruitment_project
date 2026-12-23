import React from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIcon,
  DocumentIcon,
  JobsIcon,
  PeopleIcon,
  PersonCheckIcon,
  ShieldIcon,
} from "../ui/workspace-icons";
import { Card } from "../ui";
import StatCard from "../employer/EmployerStatCard";
import { useLocale } from "../../i18n/helpers";

const MiniStat = ({ label, value, tone }) => (
  <div className={`min-w-0 rounded-control border px-2 py-1.5 text-center ${tone.box}`}>
    <p className="truncate text-xs text-muted">{label}</p>
    <p className={`text-lg font-bold leading-6 ${tone.value}`}>{value}</p>
  </div>
);

const TONE_BRAND = { box: "bg-tint border-tint-line", value: "text-primary-text" };
const TONE_WARM = { box: "bg-warning/10 border-warning/30", value: "text-warning" };
const TONE_OK = { box: "bg-success/10 border-success/30", value: "text-success" };
const TONE_NEUTRAL = { box: "bg-tint border-line", value: "text-ink" };
const TONE_BAD = { box: "bg-danger/10 border-danger/30", value: "text-danger" };

/** A titled group of three mini counters (role split / account status split). */
const BreakdownGroup = ({ icon, iconClass, title, children }) => {
  const Icon = icon;
  return (
    <div className="min-w-0">
      <h3 className="mb-2 flex items-center text-[13px] font-medium text-muted">
        <Icon className={`mr-1.5 h-[18px] w-[18px] ${iconClass}`} aria-hidden="true" />
        {title}
      </h3>
      <div className="grid grid-cols-3 gap-2">{children}</div>
    </div>
  );
};

/** Admin dashboard metrics: 4 compact KPI cards (2 per row on tablet) + one card with the role / status breakdown. */
const DashboardStats = ({ stats, loading = false }) => {
  const { t } = useTranslation("adminOps");
  const locale = useLocale();
  const fmt = (n) => (n ?? 0).toLocaleString(locale);

  const roleCount = (role) => stats?.roleStats?.find((r) => r.role === role)?.count ?? 0;

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} padding="sm" className="h-[100px] animate-pulse space-y-2 py-3">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-control bg-tint" />
                <div className="h-3.5 w-24 rounded bg-tint" />
              </div>
              <div className="h-7 w-14 rounded bg-tint" />
            </Card>
          ))}
        </div>
        <Card padding="sm" className="h-[112px] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          icon={JobsIcon}
          label={t("dashboard.stats.totalJobs")}
          value={fmt(stats?.totalJobs)}
          footnote={t("dashboard.stats.jobsDesc")}
        />
        <StatCard
          icon={PeopleIcon}
          tone="success"
          label={t("dashboard.stats.totalUsers")}
          value={fmt(stats?.totalUsers)}
          footnote={t("dashboard.stats.activeBadge", { n: fmt(stats?.activeUsers) })}
        />
        <StatCard
          icon={DocumentIcon}
          label={t("dashboard.stats.totalApplications")}
          value={fmt(stats?.totalApplications)}
          footnote={t("dashboard.stats.appsDesc")}
        />
        <StatCard
          icon={ActivityIcon}
          tone="warning"
          label={t("dashboard.stats.recentTitle")}
          value={fmt(stats?.recentActivity)}
          footnote={t("dashboard.stats.recentDesc")}
        />
      </div>

      <Card padding="sm" className="grid gap-4 md:grid-cols-2 md:gap-0 md:divide-x md:divide-line">
        <div className="md:pr-5">
          <BreakdownGroup icon={ShieldIcon} iconClass="text-primary-text" title={t("dashboard.stats.roleTitle")}>
            <MiniStat label={t("dashboard.stats.seekers")} value={fmt(roleCount("jobseeker"))} tone={TONE_BRAND} />
            <MiniStat label={t("dashboard.stats.employers")} value={fmt(roleCount("employer"))} tone={TONE_WARM} />
            <MiniStat label={t("dashboard.stats.admins")} value={fmt(roleCount("admin"))} tone={TONE_BRAND} />
          </BreakdownGroup>
        </div>
        <div className="md:pl-5">
          <BreakdownGroup icon={PersonCheckIcon} iconClass="text-success [--icon-accent:currentColor]" title={t("dashboard.stats.statusTitle")}>
            <MiniStat label={t("userStatus.active")} value={fmt(stats?.activeUsers)} tone={TONE_OK} />
            <MiniStat label={t("userStatus.inactive")} value={fmt(stats?.inactiveUsers)} tone={TONE_NEUTRAL} />
            <MiniStat label={t("userStatus.blocked")} value={fmt(stats?.blockedUsers)} tone={TONE_BAD} />
          </BreakdownGroup>
        </div>
      </Card>
    </div>
  );
};

export default DashboardStats;
