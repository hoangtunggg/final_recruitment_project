import React, { useState, useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { FiMenu, FiPlus } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";
import ThemeToggle from "../../components/common/ThemeToggle";
import LanguageToggle from "../../components/common/LanguageToggle";
import WorkspaceTopBar from "../../components/common/WorkspaceTopBar";
import { WorkspaceHeaderContext } from "../../components/common/workspace-header-context";
import { Button, TopBar } from "../../components/ui";
import EmployerSidebar from "../../components/employer/EmployerSidebar";
import useCollapsibleSidebar from "../../hooks/useCollapsibleSidebar";
import "../../styles/workspace-ui.css";

/** Two-letter avatar initials from the first available of name / company / email. */
const getInitials = (user) => {
  const source = user?.name || user?.company;
  if (source) {
    const parts = source.trim().split(/\s+/);
    return parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : source.slice(0, 2).toUpperCase();
  }
  return user?.email ? user.email.slice(0, 2).toUpperCase() : "EM";
};

// Pages that already carry their own "post a job" action (or are the form itself): no global CTA there.
const NO_GLOBAL_CTA_PATHS = ["/employer/post-job", "/employer/jobs"];

const EmployerLayout = () => {
  const { t } = useTranslation(["employer", "common"]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // DOM node of the top bar's title slot; ui/PageHeader portals the page title + actions into it.
  const [headerSlot, setHeaderSlot] = useState(null);
  // Desktop collapse (icon rail), remembered in localStorage; the mobile drawer is unaffected.
  const { collapsed, rail, toggleCollapsed } = useCollapsibleSidebar("sidebar:employer");
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  // Support Escape key to close mobile drawer
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && sidebarOpen) setSidebarOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [sidebarOpen]);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const displayName =
    user?.name ||
    user?.company ||
    (user?.email ? user.email.split("@")[0] : t("employer:layout.employerFallback"));
  const displayCompany = user?.company || user?.email || t("employer:layout.portal");
  const showGlobalCta = !NO_GLOBAL_CTA_PATHS.includes(location.pathname.replace(/\/$/, ""));

  return (
    <WorkspaceHeaderContext.Provider value={headerSlot}>
      <div className="workspace-ui min-h-screen bg-canvas text-ink transition-colors duration-200">
        <a className="workspace-skip-link" href="#employer-main-content">
          {t("employer:layout.skipToMain")}
        </a>
        <div className="fixed inset-x-0 top-0 z-[60]">
          <TopBar />
        </div>

        {sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-sm transition-opacity lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        <EmployerSidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onLogout={handleLogout}
          displayName={displayName}
          displayCompany={displayCompany}
          initials={getInitials(user)}
          collapsed={rail}
          onToggleCollapse={toggleCollapsed}
        />

        <div
          className={`flex min-h-screen flex-col pt-2.5 transition-[padding] duration-300 ease-in-out motion-reduce:transition-none ${
            collapsed ? "lg:pl-20" : "lg:pl-64"
          }`}
        >
          {/* The top bar (page title + actions + controls) is the first child of <main>, so the page h1 sits inside it. */}
          <main id="employer-main-content" tabIndex="-1" className="flex flex-1 flex-col bg-canvas transition-colors">
            <WorkspaceTopBar
              slotRef={setHeaderSlot}
              stickyTop="top-2.5"
              leading={
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-controls="employer-navigation"
                  aria-expanded={sidebarOpen}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-muted hover:bg-tint hover:text-ink lg:hidden"
                  aria-label={t("employer:layout.openSidebar")}
                >
                  <FiMenu className="h-5 w-5" />
                </button>
              }
            >
              <LanguageToggle size="sm" />
              <ThemeToggle size="sm" />
              {showGlobalCta && (
                <Button
                  as={Link}
                  to="/employer/post-job"
                  size="sm"
                  leftIcon={<FiPlus />}
                  className="hidden whitespace-nowrap sm:inline-flex"
                >
                  {t("employer:layout.nav.postJob")}
                </Button>
              )}
            </WorkspaceTopBar>
            <div className="flex-1 p-4 sm:p-6 lg:px-8 lg:py-6">
              <div className="mx-auto min-w-0 max-w-[1600px]">
                <Outlet />
              </div>
            </div>
          </main>
        </div>
      </div>
    </WorkspaceHeaderContext.Provider>
  );
};

export default EmployerLayout;
