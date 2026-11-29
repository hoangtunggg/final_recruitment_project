import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { FaArrowLeft, FaBriefcase, FaGlobe, FaMapMarkerAlt } from "react-icons/fa";
import CompanyLogo from "../../components/common/CompanyLogo";
import JobCard from "../../components/jobs/JobCard";
import JobSkeleton from "../../components/jobs/JobSkeleton";
import { EmptyState } from "../../components/ui";
import { useJobs } from "../../context/JobContext";
import API_BASE_URL from "../../utils/apiConfig";

/**
 * Public company page (/companies/:id): company identity + every open job of that employer.
 * Jobs come from the already-loaded public list (JobContext) filtered by `companyId`, so no extra job API is needed.
 */
const CompanyJobsPage = () => {
  const { id } = useParams();
  const { t } = useTranslation("public");
  const { getPublishedJobs, loading: jobsLoading } = useJobs();
  // Result of the last company request, tagged with its id: a different route id means "still loading".
  const [loaded, setLoaded] = useState({ id: null, company: null });

  useEffect(() => {
    let active = true;
    axios
      .get(`${API_BASE_URL}/api/companies/${id}`)
      .then((response) => active && setLoaded({ id, company: response.data?.data || null }))
      .catch(() => active && setLoaded({ id, company: null }));
    return () => {
      active = false;
    };
  }, [id]);

  const company = loaded.id === id ? loaded.company : null;
  const status = loaded.id !== id ? "loading" : company ? "ready" : "missing";

  const jobs = useMemo(() => getPublishedJobs().filter((job) => job.companyId === id), [getPublishedJobs, id]);

  if (status === "missing") {
    return (
      <div className="mx-auto max-w-page px-4 py-16">
        <EmptyState
          icon={<FaBriefcase />}
          title={t("companyPage.notFound")}
          action={<Link className="font-semibold text-primary-text" to="/">{t("companyPage.back")}</Link>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-page px-4 py-6 sm:py-8">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-primary-text hover:underline">
        <FaArrowLeft aria-hidden="true" /> {t("companyPage.back")}
      </Link>

      <header className="mt-4 flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:flex-row sm:items-center">
        <CompanyLogo name={company?.name} src={company?.logoUrl} className="h-16 w-16 shrink-0" imageClassName="p-1.5" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-extrabold leading-tight text-ink">{company?.name || "…"}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {company?.location && (
              <span className="inline-flex items-center gap-1.5"><FaMapMarkerAlt aria-hidden="true" /> {company.location}</span>
            )}
            {company?.website && (
              <a className="inline-flex items-center gap-1.5 text-primary-text hover:underline" href={company.website} target="_blank" rel="noreferrer">
                <FaGlobe aria-hidden="true" /> {t("companyPage.website")}
              </a>
            )}
            <span className="font-semibold text-primary-text">{t("companyPage.openRoles", { n: jobs.length })}</span>
          </p>
          {company?.description && <p className="mt-2 line-clamp-3 text-sm text-ink">{company.description}</p>}
        </div>
      </header>

      <section className="mt-6" aria-labelledby="company-jobs-title">
        <h2 id="company-jobs-title" className="text-lg font-bold text-ink">{t("companyPage.jobsTitle")}</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {jobsLoading || status === "loading"
            ? Array.from({ length: 3 }, (_, index) => <JobSkeleton key={index} />)
            : jobs.map((job) => <JobCard key={job.id} job={{ ...job, companyLogoUrl: company?.logoUrl }} />)}
        </div>
        {!jobsLoading && status === "ready" && jobs.length === 0 && (
          <p className="mt-3 text-sm text-muted">{t("companyPage.noJobs")}</p>
        )}
      </section>
    </div>
  );
};

export default CompanyJobsPage;
