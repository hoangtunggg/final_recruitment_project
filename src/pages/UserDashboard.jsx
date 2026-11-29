import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiMenu, FiMic, FiUpload } from "react-icons/fi";
import useAuth from "../hooks/useAuth";
import { useJobs } from "../context/JobContext";
import { useSavedJobs } from "../context/SavedJobsContext";
import LanguageToggle from "../components/common/LanguageToggle";
import ThemeToggle from "../components/common/ThemeToggle";
import WorkspaceTopBar from "../components/common/WorkspaceTopBar";
import { WorkspaceHeaderContext } from "../components/common/workspace-header-context";
import { Button, PageHeader, TopBar } from "../components/ui";
import JobSeekerSidebar from "../components/dashboard/JobSeekerSidebar";
import DashboardKpiRow from "../components/dashboard/DashboardKpiRow";
import DashboardOverview from "../components/dashboard/DashboardOverview";
import { RecommendedJobsTab, SavedJobsTab } from "../components/dashboard/DashboardJobTabs";
import ApplicationList from "../components/dashboard/ApplicationList";
import ResumeManager from "../components/dashboard/ResumeManager";
import ProfileIntegrityCard from "../components/dashboard/ProfileIntegrityCard";
import FeedbackBanner from "../components/dashboard/FeedbackBanner";
import DashboardConfirmDialogs from "../components/dashboard/DashboardConfirmDialogs";
import useWithdrawApplication from "../components/dashboard/useWithdrawApplication";
import useCandidateApplications from "../components/dashboard/useCandidateApplications";
import useCandidateResumes from "../components/dashboard/useCandidateResumes";
import {
  computeApplicationStats,
  parseCandidateSkills,
  rankRecommendedJobs,
  resolveSavedJobs,
} from "../components/dashboard/candidate-dashboard-insights";
import "../styles/workspace-ui.css";

const CANDIDATE_TAB_IDS = new Set(["overview", "applications", "saved", "recommended", "resumes"]);
const GREETING_NAME_MAX = 24;

/**
 * Candidate workspace (/dashboard): overview, applications, saved jobs, recommendations and resumes.
 * Same shell as the employer workspace: left sidebar (the tabs) + ONE top bar that carries the page title, a short
 * greeting and the actions (ui/PageHeader portals into it through WorkspaceHeaderContext).
 * Data hooks live in components/dashboard/*; this page wires them to the tabs and the two confirm dialogs.
 */
const UserDashboard = () => {
  const { t } = useTranslation("candidate");
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { getPublishedJobs, loading: jobsLoading } = useJobs();
  const { savedJobs, saveJob, unsaveJob, isJobSaved, getSavedJobsCount } = useSavedJobs();
  const publishedJobs = getPublishedJobs();

  const [activeTab, setActiveTab] = useState(() => {
    const initial = location.hash.replace("#", "");
    return CANDIDATE_TAB_IDS.has(initial) ? initial : "overview";
  });
  const [statusFilter, setStatusFilter] = useState("all");
  const [feedback, setFeedback] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // DOM node of the top bar's title slot; PageHeader portals the title + actions into it.
  const [headerSlot, setHeaderSlot] = useState(null);

  // Escape closes the mobile sidebar drawer.
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  // Deep links such as /dashboard#saved open that tab (also when only the hash changes later).
  const [seenHash, setSeenHash] = useState(location.hash);
  if (location.hash !== seenHash) {
    setSeenHash(location.hash);
    const requested = location.hash.replace("#", "");
    if (CANDIDATE_TAB_IDS.has(requested)) setActiveTab(requested);
  }

  const handleTabChange = useCallback((tabId, filter = "all") => {
    setActiveTab(tabId);
    if (filter) setStatusFilter(filter);
  }, []);

  const showFeedback = useCallback((type, message, duration = 4500) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback((prev) => (prev?.message === message ? null : prev)), duration);
  }, []);

  const applications = useCandidateApplications(user, showFeedback);
  const resumeState = useCandidateResumes(showFeedback);
  const withdraw = useWithdrawApplication(applications.refetch, showFeedback);

  const candidateSkills = useMemo(() => parseCandidateSkills(user?.skills), [user?.skills]);
  const savedResolved = useMemo(() => resolveSavedJobs(savedJobs, publishedJobs), [savedJobs, publishedJobs]);
  const recommendedJobs = useMemo(() => rankRecommendedJobs(publishedJobs, candidateSkills), [publishedJobs, candidateSkills]);
  const stats = computeApplicationStats(applications.applications, getSavedJobsCount());

  const handleSaveJob = (jobOrId) => {
    if (!jobOrId) return;
    const jobId = typeof jobOrId === "object" ? jobOrId.id : jobOrId;
    const job = typeof jobOrId === "object" ? jobOrId : publishedJobs.find((item) => item.id === jobId);
    if (isJobSaved(jobId)) {
      unsaveJob(jobId);
      showFeedback("info", t("feedback.removedSaved"));
    } else if (job) {
      saveJob(job);
      showFeedback("success", t("feedback.saved", { title: job.title }));
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const counts = {
    applications: applications.applications.length,
    saved: getSavedJobsCount(),
    resumes: resumeState.resumes.length,
    recommended: recommendedJobs.length,
  };
  const sectionTitle = t(`sections.${activeTab}`);
  const fullName = user?.name || t("header.fallbackName");
  const greetingName = fullName.length > GREETING_NAME_MAX ? `${fullName.slice(0, GREETING_NAME_MAX - 1)}…` : fullName;
  const defaultResume = resumeState.resumes.find((resume) => resume.isDefault);

  return (
    <WorkspaceHeaderContext.Provider value={headerSlot}>
      <div className="workspace-ui min-h-screen bg-canvas text-ink" data-testid="candidate-dashboard">
        <a
          href="#candidate-main-content"
          className="fixed left-3 top-3 z-[100] -translate-y-24 rounded-pill bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white transition-transform focus:translate-y-0"
        >
          {t("shell.skip")}
        </a>
        <div className="fixed inset-x-0 top-0 z-[60]">
          <TopBar />
        </div>

        {sidebarOpen && (
          <div className="fixed inset-0 z-40 bg-ink/50 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
        )}

        <JobSeekerSidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          counts={counts}
          user={user}
          onLogout={handleLogout}
        />

        <div className="flex min-h-screen flex-col pt-2.5 lg:pl-64">
          <main id="candidate-main-content" tabIndex="-1" className="flex min-w-0 flex-1 flex-col bg-canvas">
            {/* The wrapper carries the test id and the stickiness; the bar inside is the single header layer. */}
            <div data-testid="dashboard-header" className="sticky top-2.5 z-30">
              <WorkspaceTopBar
                slotRef={setHeaderSlot}
                stickyTop="top-2.5"
                leading={
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    aria-controls="candidate-navigation"
                    aria-expanded={sidebarOpen}
                    aria-label={t("sidebar.open")}
                    className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-tint hover:text-ink lg:hidden"
                  >
                    <FiMenu className="h-5 w-5" aria-hidden="true" />
                  </button>
                }
              >
                <LanguageToggle size="sm" />
                <ThemeToggle size="sm" />
                <Button
                  as={Link}
                  to="/interview"
                  size="sm"
                  leftIcon={<FiMic />}
                  className="hidden whitespace-nowrap sm:inline-flex"
                  data-testid="dashboard-interview-cta"
                >
                  {t("header.interviewCta")}
                </Button>
              </WorkspaceTopBar>
            </div>
            <PageHeader
              title={sectionTitle}
              subtitle={t("header.greeting", { name: greetingName })}
              actions={
                activeTab !== "resumes" && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<FiUpload />}
                    onClick={() => handleTabChange("resumes")}
                    className="hidden whitespace-nowrap md:inline-flex"
                  >
                    {t("header.manageResumes")}
                  </Button>
                )
              }
            />

            <div className="flex-1 p-4 sm:p-6 lg:px-8 lg:py-5">
              <div className="mx-auto min-w-0 max-w-[1600px] space-y-4">
                <FeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />
                {activeTab === "overview" && <DashboardKpiRow stats={stats} onTabChange={handleTabChange} />}

                {activeTab === "overview" && (
                  <DashboardOverview
                    applications={applications.applications}
                    applicationsLoading={applications.loading}
                    jobsLoading={jobsLoading}
                    recommendedJobs={recommendedJobs}
                    hasSkills={candidateSkills.length > 0}
                    isJobSaved={isJobSaved}
                    onSaveJob={handleSaveJob}
                    onTabChange={handleTabChange}
                  />
                )}

                {activeTab === "applications" && (
                  <div id="dashboard-panel-applications" role="tabpanel" aria-label={t("tabs.applications")}>
                    <ApplicationList
                      applications={applications.applications}
                      loading={applications.loading}
                      error={applications.error}
                      initialStatus={statusFilter}
                      onRetry={applications.refetch}
                      onExplore={() => handleTabChange("recommended")}
                      onWithdraw={withdraw.request}
                      onFeedback={showFeedback}
                      actionLoadingId={withdraw.busyId}
                    />
                  </div>
                )}

                {activeTab === "saved" && (
                  <SavedJobsTab jobs={savedResolved} onRemove={handleSaveJob} onExplore={() => handleTabChange("recommended")} />
                )}

                {activeTab === "recommended" && (
                  <RecommendedJobsTab
                    jobs={recommendedJobs}
                    loading={jobsLoading}
                    candidateSkills={candidateSkills}
                    isJobSaved={isJobSaved}
                    onToggleSave={handleSaveJob}
                  />
                )}

                {activeTab === "resumes" && (
                  <div id="dashboard-panel-resumes" role="tabpanel" aria-label={t("tabs.resumes")} className="space-y-4">
                    <ResumeManager
                      resumes={resumeState.resumes}
                      loading={resumeState.loading}
                      error={resumeState.error}
                      uploading={resumeState.uploading}
                      actionLoadingId={resumeState.actionLoadingId}
                      onUpload={resumeState.upload}
                      onSetDefault={resumeState.setDefault}
                      onDownload={resumeState.download}
                      onDelete={resumeState.requestDelete}
                      onRetry={resumeState.refetch}
                    />
                    <ProfileIntegrityCard user={{ ...user, resumePath: defaultResume?.filePath || defaultResume?.fileName || user?.resumePath }} />
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>

        <DashboardConfirmDialogs
          resume={{
            toDelete: resumeState.toDelete,
            busy: resumeState.actionLoadingId !== null,
            onCancel: resumeState.cancelDelete,
            onConfirm: resumeState.confirmDelete,
          }}
          withdraw={{
            application: withdraw.application,
            busy: withdraw.busyId !== null,
            onCancel: withdraw.cancel,
            onConfirm: withdraw.confirm,
          }}
        />
      </div>
    </WorkspaceHeaderContext.Provider>
  );
};

export default UserDashboard;
