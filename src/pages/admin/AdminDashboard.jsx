import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import DashboardStats from "../../components/admin/DashboardStats";
import AuditActionBadge from "../../components/admin/AuditActionBadge";
import CompactEmptyState from "../../components/common/CompactEmptyState";
import { Badge, Button, Card, PageHeader } from "../../components/ui";
import { API_URL } from "../../utils/apiConfig";
import auditService from "../../services/auditService";
import { useEnumLabel, useLocale } from "../../i18n/helpers";
import useAuth from "../../hooks/useAuth";
import useAuditText from "../../hooks/useAuditText";
import { shortId } from "../../utils/audit-log-text";
import {
  FiRefreshCw,
  FiActivity,
  FiUser,
  FiAlertCircle,
  FiCheckCircle,
  FiArrowRight,
  FiClock,
} from "react-icons/fi";

const ROLE_TONES = { admin: "primary", employer: "warning", jobseeker: "info" };

/** Panel title row shared by the audit trail and the recent registrations cards. */
const PanelHeader = ({ icon, title, to, linkLabel }) => {
  const Icon = icon;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
      <div className="flex min-w-0 items-center space-x-2">
        <Icon className="h-4 w-4 shrink-0 text-primary-text" aria-hidden="true" />
        <h2 className="truncate text-base font-extrabold text-ink">{title}</h2>
      </div>
      <Link
        to={to}
        className="inline-flex shrink-0 items-center whitespace-nowrap text-xs font-semibold text-primary-text hover:underline"
      >
        {linkLabel}
        <FiArrowRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
};

const AdminDashboard = () => {
  const { t } = useTranslation("adminOps");
  const enumLabel = useEnumLabel();
  const locale = useLocale();
  const auditText = useAuditText();
  const { user } = useAuth();
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalJobs: 0,
    totalApplications: 0,
    recentActivity: 0,
    activeUsers: 0,
    inactiveUsers: 0,
    blockedUsers: 0,
    roleStats: [],
    recentUsers: [],
    registrationTrend: [],
  });
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("token");
      const [statsRes, auditRes] = await Promise.allSettled([
        fetch(`${API_URL}/users/statistics`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
        auditService.getAuditLogs({ limit: 10 }),
      ]);

      if (statsRes.status === "fulfilled" && statsRes.value.ok) {
        const statsData = await statsRes.value.json();
        if (statsData.success && statsData.data) {
          setStats(statsData.data);
        }
      } else if (statsRes.status === "rejected" || (statsRes.value && !statsRes.value.ok)) {
        console.warn("Failed to retrieve user statistics from server");
      }

      if (auditRes.status === "fulfilled" && auditRes.value?.success) {
        setAuditLogs(auditRes.value.data?.logs || []);
      } else {
        console.warn("Failed to retrieve audit trail from server");
      }
    } catch (err) {
      console.error("Dashboard fetch error:", err);
      setError(t("dashboard.loadError"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // The log holds account ids only: name the signed-in admin, shorten the others (full id in the tooltip)
  const userLabel = (id) => (id === user?.id && user?.name) || t("dashboard.audit.userId", { id: shortId(id) });

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("dashboard.title")}
        subtitle={t("dashboard.subtitle")}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={fetchDashboardData}
            disabled={loading}
            title={t("dashboard.refreshTitle")}
            aria-label={loading ? t("dashboard.refreshing") : t("dashboard.refresh")}
            className="h-10 w-10 !px-0"
          >
            <FiRefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          </Button>
        }
      />

      {error && (
        <div
          role="alert"
          className="p-4 bg-danger/10 border border-danger/30 rounded-card flex items-center justify-between gap-3"
        >
          <div className="flex items-center space-x-3">
            <FiAlertCircle className="w-5 h-5 text-danger flex-shrink-0" />
            <p className="text-sm text-danger">{error}</p>
          </div>
          <Button variant="danger" size="sm" onClick={fetchDashboardData}>
            {t("common:states.retry")}
          </Button>
        </div>
      )}

      <DashboardStats stats={stats} loading={loading} />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        {/* Audit trail (2 cols) */}
        <Card padding="none" className="lg:col-span-2 overflow-hidden flex flex-col">
          <PanelHeader
            icon={FiActivity}
            title={t("dashboard.audit.title")}
            to="/admin/reports"
            linkLabel={t("dashboard.audit.viewAll")}
          />

          {loading && auditLogs.length === 0 ? (
            <div className="divide-y divide-line">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-14 animate-pulse bg-tint/60"></div>
              ))}
            </div>
          ) : auditLogs.length > 0 ? (
            <ul className="divide-y divide-line">
              {auditLogs.map((log) => {
                const performedBy =
                  log.performedByUser?.name ||
                  log.performedByUser?.email ||
                  (log.performedBy ? userLabel(log.performedBy) : t("dashboard.audit.system"));
                const targetUser =
                  log.targetUser?.name ||
                  log.targetUser?.email ||
                  (log.targetUserId ? userLabel(log.targetUserId) : null);

                return (
                  <li
                    key={log.id}
                    className="flex flex-col gap-2 px-5 py-3 transition-colors hover:bg-tint sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                  >
                    <div className="flex min-w-0 items-start space-x-3">
                      <AuditActionBadge action={log.action} className="shrink-0 whitespace-nowrap" />
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium text-ink" title={log.details || undefined}>
                          {auditText(log) || log.action?.replace(/_/g, " ")}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          <span title={log.performedBy || undefined}>
                            {t("dashboard.audit.by")}: <strong className="font-medium text-ink">{performedBy}</strong>
                          </span>
                          {targetUser && (
                            <span title={log.targetUserId || undefined}>
                              • {t("dashboard.audit.target")}: <strong className="font-medium text-ink">{targetUser}</strong>
                            </span>
                          )}
                          {log.ipAddress && (
                            <span className="hidden md:inline">
                              • {t("dashboard.audit.ip")}: {log.ipAddress}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center whitespace-nowrap pt-0.5 text-xs text-muted sm:text-right">
                      <FiClock className="mr-1 h-3 w-3" aria-hidden="true" />
                      {new Date(log.createdAt).toLocaleString(locale, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <CompactEmptyState
              icon={<FiCheckCircle />}
              title={t("dashboard.audit.emptyTitle")}
              description={t("dashboard.audit.emptyDesc")}
            />
          )}
        </Card>

        {/* Recent registrations (1 col) */}
        <Card padding="none" className="overflow-hidden flex flex-col">
          <PanelHeader
            icon={FiUser}
            title={t("dashboard.recent.title")}
            to="/admin/users"
            linkLabel={t("dashboard.recent.all")}
          />

          {loading && (!stats.recentUsers || stats.recentUsers.length === 0) ? (
            <div className="divide-y divide-line">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse bg-tint/60"></div>
              ))}
            </div>
          ) : stats.recentUsers && stats.recentUsers.length > 0 ? (
            <ul className="divide-y divide-line">
              {stats.recentUsers.map((u) => {
                const initials = u.name
                  ? u.name
                      .trim()
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()
                  : "U";

                return (
                  <li
                    key={u.id}
                    className="flex items-center justify-between px-5 py-2.5 transition-colors hover:bg-tint"
                  >
                    <div className="flex min-w-0 items-center space-x-3">
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-tint text-xs font-semibold text-primary-text">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {u.name || t("dashboard.recent.unnamed")}
                        </p>
                        <p className="truncate text-xs text-muted">{u.email}</p>
                      </div>
                    </div>

                    <div className="ml-2 flex-shrink-0 text-right">
                      <Badge tone={ROLE_TONES[(u.role || "").toLowerCase()] || "neutral"} size="sm">
                        {enumLabel("userRole", u.role)}
                      </Badge>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {new Date(u.createdAt).toLocaleDateString(locale, {
                          month: "short",
                          day: "numeric",
                        })}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <CompactEmptyState icon={<FiUser />} title={t("dashboard.recent.empty")} />
          )}
        </Card>
      </div>
    </div>
  );
};

export default AdminDashboard;
