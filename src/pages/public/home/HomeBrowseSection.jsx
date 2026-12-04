import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FaBriefcase, FaMicrophoneAlt, FaRedo } from "react-icons/fa";
import JobCard from "../../../components/jobs/JobCard";
import JobSkeleton from "../../../components/jobs/JobSkeleton";
import { Button, Card, EmptyState } from "../../../components/ui";
import Pagination from "../../../components/ui/Pagination";
import useAuth from "../../../hooks/useAuth";
import HomeFilterBar from "./HomeFilterBar";

const GRID = "grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3";

/** Empty state shown when there is nothing to list (no jobs at all, or filters match nothing). */
const NoJobs = ({ hasActiveFilters, onClearAll }) => {
  const { t } = useTranslation("public");
  const { isAuthenticated, user } = useAuth();
  const isEmployer = isAuthenticated && user?.role === "employer";

  return (
    <EmptyState
      icon={<FaBriefcase />}
      title={hasActiveFilters ? t("home.browse.noMatchTitle") : t("home.browse.emptyTitle")}
      description={hasActiveFilters ? t("home.browse.noMatchDescription") : t("home.browse.emptyDescription")}
      action={
        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          {hasActiveFilters ? (
            <Button onClick={onClearAll}>{t("home.browse.resetFilters")}</Button>
          ) : (
            <>
              <Button as={Link} to="/interview" leftIcon={<FaMicrophoneAlt />}>
                {t("home.browse.tryInterview")}
              </Button>
              {!(isAuthenticated && !isEmployer) && (
                <Button as={Link} to={isEmployer ? "/employer/post-job" : "/register"} variant="outline">
                  {isEmployer ? t("home.browse.postJob") : t("home.browse.createAccount")}
                </Button>
              )}
            </>
          )}
        </div>
      }
    />
  );
};

/** "Browse open positions": count, filters, one page of the job grid and the pager, with loading / error / empty states. */
const HomeBrowseSection = ({ browser }) => {
  const { t } = useTranslation("public");
  const {
    loading, error, fetchJobs, filters, hasActiveFilters, sortBy, setSortBy, hasKeyword,
    sortedJobs, pagedJobs, page, totalPages, pageStart, setPage, companyOf, updateParams, clearAllFilters,
  } = browser;

  const showing = t("home.browse.showing", {
    from: sortedJobs.length ? pageStart + 1 : 0,
    to: pageStart + pagedJobs.length,
    total: sortedJobs.length,
  });

  const goToPage = (target) => {
    setPage(target);
    document.getElementById("browse-jobs")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section id="browse-jobs" data-testid="browse-jobs" className="scroll-mt-24 bg-canvas pb-6 pt-4 sm:pb-8 sm:pt-5">
      <div id="featured-jobs" className="mx-auto max-w-page px-4">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 className="min-w-0 truncate text-xl font-extrabold leading-tight text-ink sm:text-2xl">{t("home.browse.title")}</h2>
          <p className="shrink-0 text-sm font-semibold text-muted" aria-live="polite">
            {showing}
          </p>
        </div>

        <HomeFilterBar
          filters={filters}
          hasActiveFilters={hasActiveFilters}
          sortBy={sortBy}
          hasKeyword={hasKeyword}
          onSortChange={setSortBy}
          onUpdate={updateParams}
          onClearAll={clearAllFilters}
        />

        {loading ? (
          <div className={GRID}>
            {[...Array(9)].map((_, index) => (
              <JobSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <Card className="mx-auto max-w-lg text-center" role="alert">
            <p className="font-semibold text-danger">{t("home.browse.error")}</p>
            <Button variant="outline" size="sm" className="mt-4" leftIcon={<FaRedo />} onClick={fetchJobs}>
              {t("home.browse.retry")}
            </Button>
          </Card>
        ) : pagedJobs.length > 0 ? (
          <>
            <div className={GRID}>
              {pagedJobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={{ ...job, companyLogoUrl: companyOf(job)?.logoUrl }}
                />
              ))}
            </div>
            {/* Count next to the pager too, so the reader sees where they are without scrolling back up. */}
            <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
              <p className="text-sm font-semibold text-muted">{showing}</p>
              <Pagination page={page} totalPages={totalPages} onChange={goToPage} />
            </div>
          </>
        ) : (
          <NoJobs hasActiveFilters={hasActiveFilters} onClearAll={clearAllFilters} />
        )}
      </div>
    </section>
  );
};

export default HomeBrowseSection;
