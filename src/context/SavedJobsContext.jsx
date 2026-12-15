import React, { createContext, useContext, useState, useEffect } from "react";
import useAuth from "../hooks/useAuth";
import { API_URL } from "../utils/apiConfig";

const SavedJobsContext = createContext();

export const useSavedJobs = () => {
  const context = useContext(SavedJobsContext);
  if (!context) {
    throw new Error("useSavedJobs must be used within a SavedJobsProvider");
  }
  return context;
};

export const SavedJobsProvider = ({ children }) => {
  const { user } = useAuth();
  const jobsStorageKey = user?.id ? `savedJobs_user_${user.id}` : "savedJobs_guest";
  const companiesStorageKey = user?.id ? `savedCompanies_user_${user.id}` : "savedCompanies_guest";

  const [savedJobs, setSavedJobs] = useState([]);
  const [savedCompanies, setSavedCompanies] = useState([]);
  const [hydratedKey, setHydratedKey] = useState(null);
  const [syncError, setSyncError] = useState(false);
  useEffect(() => {
    let active = true;
    const read = (key) => {
      try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; }
      catch { return []; }
    };
    const request = user?.id
      ? fetch(`${API_URL}/users/saved-items`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
        .then(async (response) => { if (!response.ok) throw new Error('Saved items unavailable'); return response.json(); })
      : Promise.resolve({ data: { jobs: read(jobsStorageKey), companies: read(companiesStorageKey) } });
    request
      .then(({ data }) => { if (active) { setSavedJobs(data.jobs); setSavedCompanies(data.companies); setHydratedKey(jobsStorageKey); setSyncError(false); } })
      .catch(() => { if (active) { setSavedJobs(read(jobsStorageKey)); setSavedCompanies(read(companiesStorageKey)); setSyncError(true); setHydratedKey(jobsStorageKey); } });
    return () => { active = false; };
  }, [jobsStorageKey, companiesStorageKey, user?.id]);
  useEffect(() => {
    if (hydratedKey !== jobsStorageKey) return;
    try { localStorage.setItem(jobsStorageKey, JSON.stringify(savedJobs)); }
    catch (error) { console.error("Failed to save jobs", error); }
  }, [savedJobs, jobsStorageKey, hydratedKey]);
  useEffect(() => {
    if (hydratedKey !== jobsStorageKey) return;
    try { localStorage.setItem(companiesStorageKey, JSON.stringify(savedCompanies)); }
    catch (error) { console.error("Failed to save companies", error); }
  }, [savedCompanies, companiesStorageKey, jobsStorageKey, hydratedKey]);
  useEffect(() => {
    if (!user?.id || hydratedKey !== jobsStorageKey || syncError) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${API_URL}/users/saved-items`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` }, body: JSON.stringify({ jobs: savedJobs, companies: savedCompanies }), signal: controller.signal })
        .then((response) => { if (!response.ok) throw new Error('Sync failed'); })
        .catch((error) => { if (error.name !== 'AbortError') setSyncError(true); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [savedJobs, savedCompanies, hydratedKey, jobsStorageKey, user?.id, syncError]);

  // Save a job
  const saveJob = (job) => {
    if (!job || !job.id) return false;
    const isAlreadySaved = savedJobs.some((savedJob) => savedJob.id === job.id);
    if (!isAlreadySaved) {
      setSavedJobs((prev) => [
        ...prev,
        { ...job, savedAt: new Date().toISOString() },
      ]);
      return true;
    }
    return false;
  };

  // Unsave a job
  const unsaveJob = (jobId) => {
    if (!jobId) return;
    setSavedJobs((prev) => prev.filter((job) => job.id !== jobId));
  };

  // Check if job is saved
  const isJobSaved = (jobId) => {
    if (!jobId) return false;
    return savedJobs.some((job) => job.id === jobId);
  };

  // Save a company
  const saveCompany = (company) => {
    if (!company || !company.name) return false;
    const isAlreadySaved = savedCompanies.some(
      (savedCompany) => savedCompany.name === company.name
    );
    if (!isAlreadySaved) {
      setSavedCompanies((prev) => [
        ...prev,
        { ...company, savedAt: new Date().toISOString() },
      ]);
      return true;
    }
    return false;
  };

  // Unsave a company
  const unsaveCompany = (companyName) => {
    if (!companyName) return;
    setSavedCompanies((prev) =>
      prev.filter((company) => company.name !== companyName)
    );
  };

  // Check if company is saved
  const isCompanySaved = (companyName) => {
    if (!companyName) return false;
    return savedCompanies.some((company) => company.name === companyName);
  };

  // Get saved jobs count
  const getSavedJobsCount = () => savedJobs.length;

  // Get saved companies count
  const getSavedCompaniesCount = () => savedCompanies.length;

  // Get recently saved jobs (last 7 days)
  const getRecentlySavedJobs = () => {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    return savedJobs
      .filter((job) => new Date(job.savedAt) > sevenDaysAgo)
      .sort((a, b) => new Date(b.savedAt) - new Date(a.savedAt));
  };

  // Get saved jobs by category/type
  const getSavedJobsByType = (type) => {
    return savedJobs.filter((job) => job.type === type);
  };

  // Clear all saved jobs
  const clearAllSavedJobs = () => {
    setSavedJobs([]);
  };

  // Clear all saved companies
  const clearAllSavedCompanies = () => {
    setSavedCompanies([]);
  };

  const value = {
    savedItemsReady: hydratedKey === jobsStorageKey,
    savedJobs,
    savedCompanies,
    saveJob,
    unsaveJob,
    isJobSaved,
    saveCompany,
    unsaveCompany,
    isCompanySaved,
    getSavedJobsCount,
    getSavedCompaniesCount,
    getRecentlySavedJobs,
    getSavedJobsByType,
    clearAllSavedJobs,
    clearAllSavedCompanies,
  };

  return (
    <SavedJobsContext.Provider value={value}>
      {syncError && <p role="status" className="bg-tint px-4 py-2 text-sm text-warning">Chưa đồng bộ mục đã lưu. Thay đổi chỉ lưu trên thiết bị này; tải lại trang để thử kết nối lại. / Saved items are local until connection recovers.</p>}
      {children}
    </SavedJobsContext.Provider>
  );
};

export default SavedJobsContext;
