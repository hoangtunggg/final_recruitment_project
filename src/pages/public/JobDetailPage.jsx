import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FaArrowLeft } from "react-icons/fa";
import useAuth from "../../hooks/useAuth";
import { useFeatureFlags } from "../../components/cv-studio/cv-studio-flag";
import { canShowJobCta, studioJobUrl } from "../../utils/resume-studio/jd-model";
import { useSavedJobs } from "../../context/SavedJobsContext";
import JobMatchAnalysis from "../../components/candidate/JobMatchAnalysis";
import useJobDetail from "./job-detail/useJobDetail";
import useJobApplication from "./job-detail/useJobApplication";
import { JobDetailSkeleton, JobDetailNotFound } from "./job-detail/JobDetailStates";
import JobDetailHeader from "./job-detail/JobDetailHeader";
import JobDetailBody from "./job-detail/JobDetailBody";
import JobDetailSidebar from "./job-detail/JobDetailSidebar";
import JobApplicationModal from "./job-detail/JobApplicationModal";

/** Where the "back" link of a signed-in user goes (role portals keep their own lists). */
const backTarget = (role) => {
  if (role === "employer") return "/employer/jobs";
  if (role === "admin") return "/admin/jobs";
  return "/dashboard";
};

const JobDetailPage = () => {
  const { id } = useParams();
  const { t } = useTranslation("public");
  const { isAuthenticated, user } = useAuth();
  const { saveJob, unsaveJob, isJobSaved, savedItemsReady } = useSavedJobs();
  const { CV_STUDIO_JD_ENABLED } = useFeatureFlags();
  const navigate = useNavigate();
  const applyResumeId = useLocation().state?.applyResumeId ?? null; // CV just made in CV Studio for this job
  const { job, loading, failed, companyProfile } = useJobDetail(id);
  const application = useJobApplication(id, user?.name, applyResumeId);
  const [fitJobId, setFitJobId] = useState(null); // the job whose fit panel is open: another job starts closed
  const [copied, setCopied] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  // "Optimize my CV for this job": signed-in jobseekers only, behind both CV Studio flags. It follows the fit result; the header
  // keeps it only while the fit panel is off.
  const showAnalysis = import.meta.env.VITE_CVJD_MATCHING_ENABLED === "true" && isAuthenticated && user?.role === "jobseeker";
  const studioEnabled = canShowJobCta({ flag: CV_STUDIO_JD_ENABLED, isAuthenticated, role: user?.role });
  const cvCheckTo = studioEnabled && !showAnalysis ? studioJobUrl(job?.id ?? id) : null;
  const checkFit = () => {
    setFitJobId(id);
    document.getElementById("cvjd-title")?.scrollIntoView({ behavior: "smooth", block: "center" }); // already open: go back to it
  };
  const goBack = () => navigate(backTarget(user?.role));
  const backLabel = isAuthenticated ? t("jobDetail.backToDashboard") : t("jobDetail.backToJobs");

  // Anonymous visitors are sent to login and come back to this job afterwards (behaviour unchanged).
  const handleApply = () => {
    if (!isAuthenticated) {
      navigate(`/login?redirect=/jobs/${id}`);
      return;
    }
    application.openModal();
  };

  const handleShare = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (error) {
      console.warn("Could not copy link:", error);
    }
  };

  if (loading) return <JobDetailSkeleton />;
  if (!job || failed) {
    return (
      <JobDetailNotFound
        onBack={isAuthenticated ? goBack : () => navigate("/#browse-jobs")}
        backLabel={backLabel}
      />
    );
  }

  return (
    <div className="bg-canvas py-3 sm:py-4" data-testid="job-detail">
      <div className="mx-auto max-w-page px-4">
        <div className="mb-1">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={goBack}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold text-muted transition-colors hover:text-primary-text"
            >
              <FaArrowLeft aria-hidden="true" /> {backLabel}
            </button>
          ) : (
            <Link
              to="/#browse-jobs"
              className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-muted transition-colors hover:text-primary-text"
            >
              <FaArrowLeft aria-hidden="true" /> {backLabel}
            </Link>
          )}
        </div>

        <JobDetailHeader
          job={job}
          companyLogoUrl={companyProfile?.logoUrl}
          coverFailed={coverFailed}
          onCoverError={() => setCoverFailed(true)}
          onApply={handleApply}
          onCheckFit={showAnalysis ? checkFit : null}
          cvCheckTo={cvCheckTo}
          canSave={!isAuthenticated || user?.role === "jobseeker"}
          saved={isJobSaved(job.id)}
          saveReady={savedItemsReady}
          onToggleSave={() => isJobSaved(job.id) ? unsaveJob(job.id) : saveJob(job)}
        />

        {showAnalysis && fitJobId === id && <JobMatchAnalysis key={id} jobId={id} studioEnabled={studioEnabled} />}

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <JobDetailBody job={job} />
          <JobDetailSidebar
            job={job}
            companyProfile={companyProfile}
            onShare={handleShare}
            copied={copied}
          />
        </div>
      </div>

      {application.open && <JobApplicationModal job={job} user={user} app={application} />}
    </div>
  );
};

export default JobDetailPage;
