import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useJobs } from "../../../context/JobContext";
import { companyService } from "../../../services/companyService";
import { countByCategory, filterJobs, sortJobs } from "./home-job-filtering";

const FILTER_KEYS = ["search", "location", "category", "type", "experience", "salary"];
export const JOBS_PER_PAGE = 12; // 4 rows of the 3-column grid
const FEATURED_COMPANY_COUNT = 6;

/**
 * All state of the home job browser: URL-backed filters, sort order, filtered jobs,
 * the current page of results, category counts and the featured hiring companies. The URL stays
 * the source of truth (?search=&location=&category=&type=&experience=&salary=&page=).
 */
const useHomeJobsBrowser = () => {
  const { getPublishedJobs, loading, error, fetchJobs } = useJobs();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sortBy, setSortByState] = useState("newest");
  const [companies, setCompanies] = useState([]);

  const filters = {
    search: searchParams.get("search") || searchParams.get("q") || "",
    location: searchParams.get("location") || "",
    category: searchParams.get("category") || "",
    type: searchParams.get("type") || "",
    experience: searchParams.get("experience") || "",
    salary: searchParams.get("salary") || "",
  };
  const hasActiveFilters = FILTER_KEYS.some((key) => Boolean(filters[key]));

  useEffect(() => {
    let active = true;
    companyService
      .getAll({ limit: 100 })
      .then((response) => {
        if (active) setCompanies(response.data || []);
      })
      .catch(() => {
        if (active) setCompanies([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const publishedJobs = getPublishedJobs();
  const categoryCounts = useMemo(() => countByCategory(publishedJobs), [publishedJobs]);
  const { search, location, category, type, experience, salary } = filters;
  const sortedJobs = useMemo(
    () => sortJobs(filterJobs(publishedJobs, { search, location, category, type, experience, salary }), sortBy),
    [publishedJobs, search, location, category, type, experience, salary, sortBy]
  );

  // Client-side paging: JobContext already holds every published job. Out-of-range pages clamp.
  const totalPages = Math.max(1, Math.ceil(sortedJobs.length / JOBS_PER_PAGE));
  const requestedPage = Number.parseInt(searchParams.get("page"), 10) || 1;
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const pageStart = (page - 1) * JOBS_PER_PAGE;
  const pagedJobs = useMemo(() => sortedJobs.slice(pageStart, pageStart + JOBS_PER_PAGE), [sortedJobs, pageStart]);

  const companyByName = useMemo(
    () => new Map(companies.map((company) => [company.name.toLowerCase(), company])),
    [companies]
  );

  // Featured companies: the organisations with the most open roles in the loaded listings.
  const hiringOrganizations = useMemo(() => {
    const organizations = new Map();
    publishedJobs.forEach((job) => {
      if (!job.company) return;
      const known = organizations.get(job.company);
      if (known) {
        known.rolesInCurrentListings += 1;
        return;
      }
      const profile = companyByName.get(job.company.toLowerCase());
      organizations.set(job.company, {
        ...(profile || {}),
        name: job.company,
        jobId: job.id,
        location: profile?.location || job.location,
        rolesInCurrentListings: 1,
      });
    });
    return Array.from(organizations.values())
      .sort((a, b) => b.rolesInCurrentListings - a.rolesInCurrentListings || a.name.localeCompare(b.name))
      .slice(0, FEATURED_COMPANY_COUNT);
  }, [publishedJobs, companyByName]);

  /** Set (or clear when empty) one or several query params at once. Any change except an explicit page resets to page 1. */
  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    Object.entries(changes).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    setSearchParams(next);
  };

  const toggleCategory = (slug) => updateParams({ category: category === slug ? "" : slug });
  const clearAllFilters = () => setSearchParams(new URLSearchParams());
  const setSortBy = (value) => {
    setSortByState(value);
    updateParams({});
  };
  const setPage = (target) => updateParams({ page: target > 1 ? String(target) : "" });

  return {
    loading,
    error,
    fetchJobs,
    filters,
    hasActiveFilters,
    sortBy,
    setSortBy,
    publishedJobs,
    sortedJobs,
    pagedJobs,
    page,
    totalPages,
    pageStart,
    setPage,
    categoryCounts,
    companyByName,
    hiringOrganizations,
    updateParams,
    toggleCategory,
    clearAllFilters,
  };
};

export default useHomeJobsBrowser;
