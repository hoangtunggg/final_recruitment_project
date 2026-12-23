import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FaMapMarkerAlt,
  FaBriefcase,
  FaMoneyBillWave,
  FaGraduationCap,
  FaCalendarAlt,
  FaPaperPlane,
  FaMicrophoneAlt,
  FaFileAlt,
  FaChartPie,
  FaHeart,
  FaRegHeart,
} from "react-icons/fa";
import CompanyLogo from "../../../components/common/CompanyLogo";
import { Badge, Button } from "../../../components/ui";
import { jobTypeTone, useTimeAgo } from "../../../components/jobs/job-format-helpers";
import { useEnumLabel, useLocale } from "../../../i18n/helpers";
import { resolveMediaUrl } from "../../../utils/mediaUrl";

const Fact = ({ icon, label, value }) => (
  <div className="flex min-w-0 items-center gap-3">
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-sm text-primary-text"
    >
      {icon}
    </span>
    <div className="min-w-0">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="break-words text-[15px] font-semibold leading-snug text-ink">{value}</p>
    </div>
  </div>
);

/**
 * Hero card of the job detail page, built to fit above the fold: identity (logo, badges, title, company + posted age),
 * a heart to save the job, one row of key facts (location, level, salary, deadline) and the actions: apply, check how well
 * a CV fits (`onCheckFit`, null when that check is off) and practise an AI interview for this exact job.
 */
const JobDetailHeader = ({ job, companyLogoUrl, coverFailed, onCoverError, onApply, onCheckFit = null, cvCheckTo = null, canSave, saved, saveReady, onToggleSave }) => {
  const { t } = useTranslation("public");
  const enumLabel = useEnumLabel();
  const locale = useLocale();
  const timeAgo = useTimeAgo();
  const coverUrl = resolveMediaUrl(job.imageUrl);
  const date = (value) => {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime())
      ? parsed.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })
      : null;
  };
  const saveLabel = t(saved ? "jobDetail.unsaveJob" : "jobDetail.saveJob");
  const deadline = date(job.applicationDeadline);

  return (
    <section
      aria-labelledby="job-title"
      className="overflow-hidden rounded-card border border-line bg-surface shadow-sm"
    >
      {coverUrl && !coverFailed && (
        // Capped height: a full-width 16:5 cover would push the actions below the fold.
        <div className="h-28 bg-tint sm:h-32">
          <img
            src={coverUrl}
            alt={t("jobCard.coverAlt", { title: job.title, company: job.company })}
            className="h-full w-full object-cover"
            onError={onCoverError}
          />
        </div>
      )}
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          <CompanyLogo name={job.company} src={companyLogoUrl} className="h-14 w-14 sm:h-16 sm:w-16" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {job.type && <Badge tone={jobTypeTone(job.type)} size="sm">{enumLabel("jobType", job.type)}</Badge>}
              {job.experience && <Badge tone="neutral" size="sm">{enumLabel("experienceLevel", job.experience)}</Badge>}
            </div>
            <h1 id="job-title" className="mt-1.5 break-words text-2xl font-extrabold leading-tight text-ink sm:text-[1.75rem]">
              {job.title}
            </h1>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-sm text-muted">
              {job.companyId ? (
                <Link to={`/companies/${job.companyId}`} className="text-base font-semibold text-primary-text hover:underline">
                  {job.company}
                </Link>
              ) : (
                <span className="text-base font-semibold text-primary-text">{job.company}</span>
              )}
              {(job.createdAt || job.posted) && <span>{t("jobDetail.postedAgo", { when: timeAgo(job.createdAt || job.posted) })}</span>}
            </p>
          </div>
          {canSave && (
            <button
              type="button"
              disabled={!saveReady}
              onClick={onToggleSave}
              aria-pressed={saved}
              aria-label={saveLabel}
              title={saveLabel}
              className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full border border-line text-xl text-muted transition-colors hover:border-brand-red hover:text-brand-red focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-brand-red aria-pressed:text-brand-red"
              data-testid="job-save-button"
            >
              {saved ? <FaHeart aria-hidden="true" /> : <FaRegHeart aria-hidden="true" />}
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 border-t border-line pt-4 min-[480px]:grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
          <Fact icon={<FaMapMarkerAlt />} label={t("jobDetail.facts.location")} value={job.location || t("jobCard.remoteFallback")} />
          <Fact icon={<FaBriefcase />} label={t("jobDetail.facts.experience")} value={job.experience ? enumLabel("experienceLevel", job.experience) : t("jobDetail.facts.notSpecified")} />
          <Fact icon={<FaMoneyBillWave />} label={t("jobDetail.facts.salary")} value={job.salary || t("jobDetail.facts.negotiable")} />
          {deadline && <Fact icon={<FaCalendarAlt />} label={t("jobDetail.facts.deadline")} value={deadline} />}
          {job.education && <Fact icon={<FaGraduationCap />} label={t("jobDetail.facts.education")} value={job.education} />}
        </div>

        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:flex-wrap sm:items-center">
          <Button leftIcon={<FaPaperPlane />} onClick={onApply} data-testid="job-apply-button">
            {t("jobDetail.applyNow")}
          </Button>
          {onCheckFit && (
            <Button variant="outline" leftIcon={<FaChartPie />} onClick={onCheckFit} data-testid="job-check-fit">
              {t("jobDetail.checkFit")}
            </Button>
          )}
          <Button
            as={Link}
            to={`/interview?jobId=${encodeURIComponent(job.id)}`}
            variant="outline"
            leftIcon={<FaMicrophoneAlt />}
            title={t("jobDetail.practiceHint")}
            data-testid="job-ai-interview-cta"
          >
            {t("jobDetail.practiceInterview")}
          </Button>
          {cvCheckTo && (
            <Button as={Link} to={cvCheckTo} variant="outline" leftIcon={<FaFileAlt />} data-testid="job-cv-check-cta" title={t("jobDetail.checkCvHint")}>
              {t("jobDetail.checkCv")}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
};

export default JobDetailHeader;
