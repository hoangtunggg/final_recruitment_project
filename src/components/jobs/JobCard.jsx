import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FaMapMarkerAlt, FaMoneyBillWave } from "react-icons/fa";
import CompanyLogo from "../common/CompanyLogo";
import { Badge, cx } from "../ui";
import { useEnumLabel } from "../../i18n/helpers";
import { splitSkills, useTimeAgo } from "./job-format-helpers";

/**
 * Compact job card for the home listing grid (about 150px tall): logo + title + company on the first row,
 * one meta line (location, level), the salary with the posting age, then at most three skill chips.
 * The whole card is one link to /jobs/:id (no nested buttons, so it is valid HTML and keyboard friendly).
 * `job.companyLogoUrl` is optional and injected by the listing page.
 */
const JobCard = ({ job }) => {
  const { t } = useTranslation("public");
  const enumLabel = useEnumLabel();
  const timeAgo = useTimeAgo();

  if (!job) return null;

  const skills = splitSkills(job.skills).slice(0, 3);
  const level = job.experience ? enumLabel("experienceLevel", job.experience) : null;

  return (
    <Link
      to={`/jobs/${job.id}`}
      data-testid="job-card"
      className={cx(
        "group flex min-w-0 flex-col rounded-card border border-line bg-surface p-4",
        "shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-primary-500 hover:shadow-md motion-reduce:transition-none"
      )}
    >
      <div className="flex items-start gap-3">
        <CompanyLogo name={job.company} src={job.companyLogoUrl} className="h-11 w-11" imageClassName="p-1" />
        <div className="min-w-0 flex-1">
          {/* Always two lines tall (one-line titles get the same height) so cards in a row line up; full title on hover. */}
          <h3
            title={job.title}
            className="line-clamp-2 min-h-[2.75em] text-base font-bold leading-snug text-ink transition-colors group-hover:text-primary-text"
          >
            {job.title}
          </h3>
          <p className="mt-0.5 truncate text-sm text-muted">{job.company}</p>
        </div>
      </div>

      <div className="mt-3 space-y-1 text-[13px]">
        <p className="flex min-w-0 items-center gap-1.5 text-muted">
          <FaMapMarkerAlt className="shrink-0 text-xs" aria-hidden="true" />
          <span className="truncate">{job.location || t("jobCard.remoteFallback")}</span>
          {level && (
            <>
              <span aria-hidden="true" className="h-1 w-1 shrink-0 rounded-full bg-line-strong" />
              <span className="shrink-0">{level}</span>
            </>
          )}
        </p>
        <p className="flex min-w-0 items-center gap-2">
          {job.salary && (
            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-success">
              <FaMoneyBillWave className="shrink-0 text-xs" aria-hidden="true" />
              <span className="truncate">{job.salary}</span>
            </span>
          )}
          <span className="ml-auto shrink-0 whitespace-nowrap text-xs text-muted">{timeAgo(job.createdAt || job.posted)}</span>
        </p>
      </div>

      {skills.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
          {skills.map((skill) => (
            <Badge key={skill} tone="primary" size="sm" className="max-w-[9.5rem] truncate">
              {skill}
            </Badge>
          ))}
        </div>
      )}
    </Link>
  );
};

export default JobCard;
