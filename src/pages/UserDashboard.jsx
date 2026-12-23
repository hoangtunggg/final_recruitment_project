import React, { useCallback, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiMic, FiUpload } from "react-icons/fi";
import useAuth from "../hooks/useAuth";
import { useJobs } from "../context/JobContext";
import { useSavedJobs } from "../context/SavedJobsContext";
import { WorkspaceHeaderContext } from "../components/common/workspace-header-context";
import { Button, PageHeader } from "../components/ui";
import CandidateWorkspaceShell from "../components/dashboard/CandidateWorkspaceShell";
import DashboardKpiRow from "../components/dashboard/DashboardKpiRow";
import DashboardOverview from "../components/dashboard/DashboardOverview";
import DashboardNextSteps from "../components/dashboard/DashboardNextSteps";
import { RecommendedJobsTab, SavedJobsTab } from "../components/dashboard/DashboardJobTabs";
import ApplicationList from "../components/dashboard/ApplicationList";
import ResumeManager from "../components/dashboard/ResumeManager";
import ResumeStudioDocumentsCard from "../components/dashboard/ResumeStudioDocumentsCard";
import { useFeatureFlags } from "../components/cv-studio/cv-studio-flag";
import ResumeTextEditor from "../components/dashboard/ResumeTextEditor";
import ProfileIntegrityCard from "../components/dashboard/ProfileIntegrityCard";
import FeedbackBanner from "../components/dashboard/FeedbackBanner";
import DashboardConfirmDialogs from "../components/dashboard/DashboardConfirmDialogs";
import useWithdrawApplication from "../components/dashboard/useWithdrawApplication";
import useCandidateApplications from "../components/dashboard/useCandidateApplications";
import useCandidateResumes from "../components/dashboard/useCandidateResumes";
import useCandidateSkills from "../components/dashboard/useCandidateSkills";
import {
  computeApplicationStats,
  rankRecommendedJobs,
  resolveSavedJobs,
} from "../components/dashboard/candidate-dashboard-insights";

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
  const { user } = useAuth();
  const { CV_STUDIO_ENABLED } = useFeatureFlags();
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
  // DOM node of the top bar's title slot; PageHeader portals the title + actions into it.
  const [headerSlot, setHeaderSlot] = useState(null);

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

  const profileSkills = useCandidateSkills(user);
  const candidateSkills = profileSkills.skills;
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
      <CandidateWorkspaceShell
        testId="candidate-dashboard"
        slotRef={setHeaderSlot}
        sidebar={{ activeTab, onTabChange: handleTabChange, counts }}
        actions={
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
        }
      >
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
              <DashboardNextSteps
                resumesCount={resumeState.resumes.length}
                applicationsCount={applications.applications.length}
                loading={applications.loading || resumeState.loading}
                onTabChange={handleTabChange}
              />
            )}

            {activeTab === "overview" && (
              <DashboardOverview
                applications={applications.applications}
                applicationsLoading={applications.loading}
                jobsLoading={jobsLoading || profileSkills.loading}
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
                profileSkills={profileSkills}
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
                {import.meta.env.VITE_CVJD_MATCHING_ENABLED === "true" && <ResumeTextEditor resumes={resumeState.resumes} onSaved={resumeState.refetch} />}
                {/* CV Studio lives under "CV của tôi": its documents and the way into the studio. */}
                {CV_STUDIO_ENABLED && <ResumeStudioDocumentsCard />}
                <ProfileIntegrityCard user={{ ...user, skills: candidateSkills, resumePath: defaultResume?.filePath || defaultResume?.fileName || user?.resumePath }} />
              </div>
            )}
          </div>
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
      </CandidateWorkspaceShell>
    </WorkspaceHeaderContext.Provider>
  );
};

export default UserDashboard;
