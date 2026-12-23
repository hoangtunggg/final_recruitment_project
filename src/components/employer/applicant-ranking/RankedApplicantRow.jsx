import { useId, useState } from "react";
import { FiChevronDown, FiDownload, FiEdit3, FiEye } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Badge, Button, StatusBadge } from "../../ui";
import { useLocale } from "../../../i18n/helpers";
import { getInitials } from "../applicant-tracker/applicant-tracker-helpers";
import RankedApplicantDetail from "./RankedApplicantDetail";

const SHOWN_SKILLS = 3;

/** One ranked applicant: who, pipeline status, skills seen in the CV, score; expands to the evidence and the actions. */
const RankedApplicantRow = ({ row, downloading, onReview, onChangeStatus, onDownloadResume }) => {
  const { t } = useTranslation("employer");
  const locale = useLocale();
  const detailId = useId();
  const [open, setOpen] = useState(false);
  const { applicant, result, rank, score, skills } = row;
  const applied = applicant && new Date(applicant.applicationDate || applicant.createdAt).toLocaleDateString(locale);

  return (
    <li data-testid="ranked-applicant">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((value) => !value)}
        className="grid w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-4 text-left transition-colors hover:bg-tint sm:px-5 lg:grid-cols-[2rem_minmax(0,5fr)_minmax(0,5fr)_9rem_1.25rem] lg:gap-x-5"
      >
        <span className="text-center text-base font-bold tabular-nums text-muted">
          {rank ? <><span className="sr-only">{t("ranking.rankLabel")} </span>{rank}</> : "–"}
        </span>

        <span className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xs font-semibold text-white sm:flex">
            {getInitials(row.name)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold text-ink" title={row.name}>{row.name}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {applicant && <StatusBadge group="applicationStatus" value={applicant.status} />}
              {applied && <span className="whitespace-nowrap">{t("ranking.appliedOn", { date: applied })}</span>}
            </span>
          </span>
        </span>

        <span className="col-span-2 col-start-2 row-start-2 min-w-0 lg:col-span-1 lg:col-start-3 lg:row-start-1">
          {result ? (
            <>
              <span className="block text-sm text-ink">{t("ranking.skillCount", { found: skills.found.length, total: skills.total })}</span>
              {skills.found.length > 0 && (
                <span className="mt-1.5 flex flex-wrap gap-1.5">
                  {skills.found.slice(0, SHOWN_SKILLS).map((skill) => <Badge key={skill.name} size="sm" tone="primary">{skill.name}</Badge>)}
                  {skills.found.length > SHOWN_SKILLS && <Badge size="sm">+{skills.found.length - SHOWN_SKILLS}</Badge>}
                </span>
              )}
            </>
          ) : (
            <span className="text-sm text-muted">{t(`ranking.rowError.${row.errorKey}`)}</span>
          )}
        </span>

        <span className="col-start-3 row-start-1 text-right lg:col-start-4 lg:text-left">
          {score === null ? (
            <span className="whitespace-nowrap text-sm text-muted">{t("ranking.notScored")}</span>
          ) : (
            <>
              <span className="whitespace-nowrap text-xl font-bold tabular-nums text-ink">
                {score}<span className="text-sm font-medium text-muted">/100</span>
              </span>
              <span aria-hidden="true" className="mt-1 block h-1.5 w-16 overflow-hidden rounded-full bg-line lg:w-full">
                <span className="block h-full rounded-full bg-primary-600 dark:bg-primary-400" style={{ width: `${score}%` }} />
              </span>
            </>
          )}
        </span>

        <FiChevronDown aria-hidden="true" className={`hidden h-5 w-5 text-muted transition-transform lg:block ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div id={detailId} className="space-y-5 border-t border-line bg-tint px-4 py-5 sm:px-5 lg:pl-[4.5rem]">
          {result && <RankedApplicantDetail result={result} skills={skills} declaredExperience={applicant?.experience} />}
          {applicant && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" leftIcon={<FiEye />} onClick={() => onReview(applicant)}>{t("applicants.review")}</Button>
              <Button size="sm" variant="outline" leftIcon={<FiEdit3 />} onClick={() => onChangeStatus(applicant)}>
                {t("applicants.detail.updateStatus")}
              </Button>
              {applicant.resumePath && (
                <Button size="sm" variant="outline" leftIcon={<FiDownload />} loading={downloading} onClick={() => onDownloadResume(applicant)}>
                  {t("applicants.detail.downloadResume")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
};

export default RankedApplicantRow;
