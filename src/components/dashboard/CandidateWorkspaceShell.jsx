import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiMenu } from "react-icons/fi";
import useAuth from "../../hooks/useAuth";
import LanguageToggle from "../common/LanguageToggle";
import ThemeToggle from "../common/ThemeToggle";
import WorkspaceTopBar from "../common/WorkspaceTopBar";
import { TopBar } from "../ui";
import JobSeekerSidebar from "./JobSeekerSidebar";
import "../../styles/workspace-ui.css";

/**
 * One frame for every signed-in candidate page (dashboard, AI interview, history, roadmap, CV Studio): the teal top
 * strip, the left sidebar (off-canvas drawer below lg) and one header bar with the menu button, language, theme and
 * any page controls (`actions`). Before this, the dashboard had a sidebar and the interview pages had the public
 * Navbar, so moving between them changed the whole frame.
 *  - sidebar   props for JobSeekerSidebar on /dashboard (activeTab, onTabChange); other pages pass nothing and
 *              the dashboard tabs become links to /dashboard#<tab>
 *  - slotRef   optional callback ref for the header title slot (each page portals its PageHeader there)
 */
const CandidateWorkspaceShell = ({ children, sidebar = {}, slotRef, actions = null, testId }) => {
  const { t } = useTranslation("candidate");
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  // Escape closes the mobile drawer.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="workspace-ui min-h-screen bg-canvas text-ink" data-testid={testId}>
      <a
        href="#candidate-main-content"
        className="fixed left-3 top-3 z-[100] -translate-y-24 rounded-pill bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white transition-transform focus:translate-y-0"
      >
        {t("shell.skip")}
      </a>
      <div className="fixed inset-x-0 top-0 z-[60] print:hidden">
        <TopBar />
      </div>

      {open && <div className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}

      <JobSeekerSidebar open={open} onClose={() => setOpen(false)} user={user} onLogout={handleLogout} {...sidebar} />

      <div className="flex min-h-screen flex-col pt-2.5 lg:pl-64 print:p-0">
        <main id="candidate-main-content" tabIndex="-1" className="flex min-w-0 flex-1 flex-col bg-canvas">
          {/* The wrapper carries the test id and the stickiness; the bar inside is the single header layer. */}
          <div data-testid="dashboard-header" className="sticky top-2.5 z-30 print:hidden">
            <WorkspaceTopBar
              slotRef={slotRef}
              stickyTop="top-2.5"
              leading={
                <button
                  type="button"
                  onClick={() => setOpen(true)}
                  aria-controls="candidate-navigation"
                  aria-expanded={open}
                  aria-label={t("sidebar.open")}
                  className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-tint hover:text-ink lg:hidden"
                >
                  <FiMenu className="h-5 w-5" aria-hidden="true" />
                </button>
              }
            >
              <LanguageToggle size="sm" />
              <ThemeToggle size="sm" />
              {actions}
            </WorkspaceTopBar>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
};

export default CandidateWorkspaceShell;
