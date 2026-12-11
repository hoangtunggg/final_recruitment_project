import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiBookmark, FiBriefcase, FiClock, FiEdit3, FiFileText, FiGrid, FiLogOut, FiMap, FiMic, FiSearch, FiStar, FiX } from "react-icons/fi";
import { Brand, cx } from "../ui";
import { CV_STUDIO_ENABLED } from "../cv-studio/cv-studio-flag";

const TABS = [
  { id: "overview", icon: FiGrid },
  { id: "applications", icon: FiBriefcase, countKey: "applications" },
  { id: "saved", icon: FiBookmark, countKey: "saved" },
  { id: "recommended", icon: FiStar, countKey: "recommended" },
  { id: "resumes", icon: FiFileText, countKey: "resumes" },
];

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500";

const itemClass = (active) =>
  cx(
    "flex min-h-11 w-full items-center rounded-control px-3.5 text-sm font-semibold transition-colors",
    focusRing,
    "border-l-4",
    active ? "border-primary-500 bg-tint text-primary-text" : "border-transparent text-ink hover:bg-tint"
  );

const initialsOf = (user) => {
  if (user?.name) {
    const parts = user.name.trim().split(/\s+/);
    return (parts.length >= 2 ? parts[0][0] + parts[1][0] : user.name.slice(0, 2)).toUpperCase();
  }
  return user?.email ? user.email.slice(0, 2).toUpperCase() : "JS";
};

/**
 * Fixed left navigation of the candidate workspace (off-canvas drawer below lg), same structure as the employer sidebar:
 * brand row, the five dashboard tabs (a vertical tablist: ids `main-dashboard-tab-<id>` control the tab panels),
 * links to the AI interview and the public job list, then the account card and sign-out.
 */
const JobSeekerSidebar = ({ open = false, onClose, activeTab = "overview", onTabChange, counts = {}, user, onLogout }) => {
  const { t } = useTranslation("candidate");

  const select = (tabId) => {
    onTabChange?.(tabId);
    onClose?.();
  };

  return (
    <aside
      id="candidate-navigation"
      aria-label={t("sidebar.aria")}
      className={cx(
        "fixed bottom-0 left-0 top-2.5 z-50 flex w-64 flex-col justify-between overflow-x-hidden border-r border-line bg-surface",
        "transition-transform duration-300 ease-in-out motion-reduce:transition-none lg:translate-x-0",
        open ? "translate-x-0" : "-translate-x-full"
      )}
    >
      <div className="min-h-0">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5">
          <Link to="/" aria-label={t("shell.brandAria")} className={cx("rounded-control", focusRing)}>
            <Brand />
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("sidebar.close")}
            className={cx("inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-tint hover:text-ink lg:hidden", focusRing)}
          >
            <FiX aria-hidden="true" />
          </button>
        </div>

        <nav className="overflow-y-auto px-3 py-4" aria-label={t("sidebar.workspace")}>
          <p className="mb-2 truncate px-3 text-xs font-bold uppercase tracking-wider text-muted">{t("sidebar.workspace")}</p>
          <div role="tablist" aria-orientation="vertical" aria-label={t("tabs.aria")} className="space-y-1">
            {TABS.map((tab) => {
              const { id, countKey } = tab;
              const Icon = tab.icon;
              const active = activeTab === id;
              const count = countKey ? counts[countKey] : undefined;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`main-dashboard-tab-${id}`}
                  aria-selected={active}
                  aria-controls={`dashboard-panel-${id}`}
                  onClick={() => select(id)}
                  className={cx(itemClass(active), "cursor-pointer justify-between")}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className={cx("h-4 w-4 shrink-0", active ? "text-primary-text" : "text-muted")} aria-hidden="true" />
                    <span className="truncate">{t(`sidebar.${id}`)}</span>
                  </span>
                  {typeof count === "number" && count > 0 && (
                    <span className="rounded-full bg-tint px-2 text-xs font-bold text-primary-text">{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          <ul className="mt-3 space-y-1 border-t border-line pt-3">
            <li>
              <Link
                to="/interview"
                id="main-dashboard-interview-link"
                data-testid="main-dashboard-interview-link"
                className={cx(itemClass(false), "gap-3")}
              >
                <FiMic className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">{t("sidebar.interview")}</span>
              </Link>
            </li>
            <li>
              <Link to="/interview/history" data-testid="sidebar-interview-history-link" className={cx(itemClass(false), "gap-3")}>
                <FiClock className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">{t("sidebar.interviewHistory")}</span>
              </Link>
            </li>
            <li>
              <Link to="/interview/roadmap" data-testid="sidebar-roadmap-link" className={cx(itemClass(false), "gap-3")}>
                <FiMap className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">{t("sidebar.roadmap")}</span>
              </Link>
            </li>
            {CV_STUDIO_ENABLED && (
              <li>
                <Link to="/cv-studio" data-testid="sidebar-cv-studio-link" className={cx(itemClass(false), "gap-3")}>
                  <FiEdit3 className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="truncate">{t("sidebar.cvStudio")}</span>
                </Link>
              </li>
            )}
            <li>
              <Link to="/" data-testid="sidebar-browse-link" className={cx(itemClass(false), "gap-3")}>
                <FiSearch className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">{t("sidebar.browseJobs")}</span>
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      <div className="shrink-0 border-t border-line bg-tint/60 p-4">
        <div className="mb-3 flex items-center gap-3 rounded-card border border-line bg-surface p-2.5">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary-600 text-xs font-bold tracking-wider text-white"
          >
            {initialsOf(user)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{user?.name || t("header.fallbackName")}</p>
            <p className="truncate text-xs text-muted">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          data-testid="dashboard-logout"
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-pill border border-danger/30 px-3 text-sm font-semibold text-danger transition-colors hover:bg-danger/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-danger"
        >
          <FiLogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("shell.signOut")}
        </button>
      </div>
    </aside>
  );
};

export default JobSeekerSidebar;
