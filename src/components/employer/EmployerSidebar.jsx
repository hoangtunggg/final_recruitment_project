import React from "react";
import { Link, useLocation } from "react-router-dom";
import { FiX, FiLogOut } from "react-icons/fi";
import {
  CalendarIcon,
  ChartIcon,
  HomeIcon,
  JobsIcon,
  PeopleIcon,
  PostJobIcon,
  SettingsIcon,
} from "../ui/workspace-icons";
import { useTranslation } from "react-i18next";
import SidebarCollapseButton from "../common/SidebarCollapseButton";
import { Brand } from "../ui";

// `key` maps to employer:layout.nav.<key>; hrefs stay unchanged.
const NAVIGATION = [
  { key: "overview", href: "/employer", icon: HomeIcon, exact: true },
  { key: "postJob", href: "/employer/post-job", icon: PostJobIcon, exact: true },
  { key: "myJobs", href: "/employer/jobs", icon: JobsIcon, exact: false },
  { key: "applicants", href: "/employer/applicants", icon: PeopleIcon, exact: false },
  { key: "interviews", href: "/employer/interviews", icon: CalendarIcon, exact: false },
  { key: "analytics", href: "/employer/analytics", icon: ChartIcon, exact: false },
  { key: "settings", href: "/employer/settings", icon: SettingsIcon, exact: false },
];

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500";

/**
 * Fixed left sidebar (off-canvas below lg). Brand, nav links, profile card and sign-out.
 * `collapsed` = icon-only rail (desktop only; EmployerLayout passes false on mobile).
 */
const EmployerSidebar = ({
  open,
  onClose,
  onLogout,
  displayName,
  displayCompany,
  initials,
  collapsed = false,
  onToggleCollapse, // desktop collapse/expand handler for the row above the user card
}) => {
  const { t } = useTranslation(["employer", "common"]);
  const location = useLocation();
  // Rail rows show no text, so the label becomes the accessible name and the tooltip.
  const railLabelProps = (label) => (collapsed ? { "aria-label": label, title: label } : {});

  const isActive = (item) => {
    // Exact items (overview, post job) match only their own path; the rest match any sub-route.
    if (item.exact) {
      return location.pathname === item.href || location.pathname === `${item.href}/`;
    }
    return location.pathname.startsWith(item.href);
  };

  return (
    <aside
      id="employer-navigation"
      aria-label={t("employer:layout.sidebarLabel")}
      className={`fixed bottom-0 left-0 top-2.5 z-50 flex ${
        collapsed ? "w-20" : "w-64"
      } transform flex-col justify-between overflow-x-hidden border-r border-line bg-surface transition-[transform,width] duration-300 ease-in-out motion-reduce:transition-none lg:translate-x-0 ${
        open ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      <div>
        <div
          className={`flex h-16 shrink-0 items-center border-b border-line ${
            collapsed ? "justify-center px-0" : "justify-between px-4"
          }`}
        >
          <Link
            to="/employer"
            onClick={onClose}
            className={`flex items-center rounded-control ${focusRing}`}
            {...railLabelProps(t("employer:layout.brand"))}
          >
            {/* The rail keeps only the logo mark: hide Brand's wordmark span */}
            <Brand className={collapsed ? "[&>span]:hidden" : ""} />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-control text-muted hover:bg-tint hover:text-ink lg:hidden ${focusRing}`}
            aria-label={t("employer:layout.closeSidebar")}
          >
            <FiX className="h-5 w-5" />
          </button>
        </div>

        <nav className="overflow-y-auto px-4 py-6" aria-label={t("employer:layout.sidebarLabel")}>
          {!collapsed && (
            <p className="mb-3 truncate px-4 text-xs font-semibold uppercase tracking-wider text-muted">
              {t("employer:layout.brand")}
            </p>
          )}
          <ul className="space-y-1.5">
            {NAVIGATION.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <li key={item.key}>
                  <Link
                    to={item.href}
                    onClick={onClose}
                    data-testid={`employer-nav-${item.key}`}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-11 w-full items-center rounded-control text-sm transition-colors ${
                      collapsed ? "justify-center px-0" : "px-4"
                    } ${focusRing} ${
                      active
                        ? "bg-tint font-semibold text-primary-text"
                        : "font-medium text-ink hover:bg-tint"
                    }`}
                    {...railLabelProps(t(`employer:layout.nav.${item.key}`))}
                  >
                    <Icon className={`h-5 w-5 shrink-0 ${collapsed ? "" : "mr-3"}`} />
                    {!collapsed && (
                      <span className="truncate">{t(`employer:layout.nav.${item.key}`)}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className={`shrink-0 border-t border-line bg-tint/60 ${collapsed ? "p-3" : "p-4"}`}>
        <SidebarCollapseButton
          collapsed={collapsed}
          onToggle={onToggleCollapse}
          controls="employer-navigation"
          label={t(collapsed ? "employer:layout.expandSidebar" : "employer:layout.collapseSidebar")}
          testId="employer-sidebar-collapse"
        />
        <div
          className={
            collapsed
              ? "mb-3 flex justify-center"
              : "mb-3 flex items-center space-x-3 rounded-card border border-line bg-surface p-2.5"
          }
        >
          <div
            title={collapsed ? displayName : undefined}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary-600 text-xs font-bold tracking-wider text-white"
          >
            {initials}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-ink">{displayName}</p>
              <p className="truncate text-sm text-muted">{displayCompany}</p>
              <span className="mt-0.5 inline-block rounded-pill bg-tint px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary-text">
                {t("employer:layout.roleBadge")}
              </span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onLogout}
          className={`flex min-h-11 w-full items-center justify-center rounded-pill border border-danger/30 text-sm font-semibold text-danger transition-colors hover:bg-danger/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-danger ${
            collapsed ? "px-0" : "space-x-2 px-3"
          }`}
          {...railLabelProps(t("common:nav.signOut"))}
        >
          <FiLogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>{t("common:nav.signOut")}</span>}
        </button>
      </div>
    </aside>
  );
};

export default EmployerSidebar;
