import axios from "axios";
import { API_URL as API_BASE_URL } from "../utils/apiConfig";
import { resumeFileName } from "../utils/applicant-resume-file";

const getAuthHeaders = () => {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const applicationService = {
  // Get all applications (admin/employer)
  getAllApplications: async (filters = {}) => {
    try {
      const params = {};
      if (filters.page) params.page = filters.page;
      if (filters.limit) params.limit = filters.limit;
      if (filters.search && filters.search.trim()) params.search = filters.search.trim();
      if (filters.status && filters.status !== "all") params.status = filters.status;
      if (filters.jobId && filters.jobId !== "all") params.jobId = filters.jobId;

      const response = await axios.get(`${API_BASE_URL}/applications`, {
        params,
        headers: {
          ...getAuthHeaders(),
        },
      });
      return response.data;
    } catch (error) {
      console.error("Error fetching applications:", error);
      throw error;
    }
  },

  // Get single application
  getApplicationById: async (id) => {
    try {
      const response = await axios.get(`${API_BASE_URL}/applications/${id}`, {
        headers: {
          ...getAuthHeaders(),
        },
      });
      return response.data;
    } catch (error) {
      console.error("Error fetching application:", error);
      throw error;
    }
  },

  // Submit application - REQUIRES AUTHENTICATED USER (Supports FormData with real resume file)
  submitApplication: async (applicationData) => {
    try {
      let requestData;
      let headers = {
        ...getAuthHeaders(),
      };

      if (applicationData.resume instanceof File) {
        const formData = new FormData();
        Object.keys(applicationData).forEach((key) => {
          if (key === "resume" && applicationData.resume) {
            formData.append("resume", applicationData.resume);
          } else if (
            applicationData[key] !== undefined &&
            applicationData[key] !== null
          ) {
            formData.append(key, applicationData[key]);
          }
        });
        requestData = formData;
        headers["Content-Type"] = "multipart/form-data";
      } else {
        requestData = applicationData;
      }

      const response = await axios.post(
        `${API_BASE_URL}/applications`,
        requestData,
        { headers }
      );
      return response.data;
    } catch (error) {
      console.error("Error submitting application:", error);
      const errMsg =
        error.response?.data?.error || error.message || "Failed to submit application";
      throw new Error(errMsg);
    }
  },

  /** The CV of an application as { data: Blob, contentType }; used by both the preview and the download. */
  getResumeFile: async (applicationId, signal) => {
    const response = await axios.get(`${API_BASE_URL}/applications/${applicationId}/resume`, {
      headers: getAuthHeaders(),
      responseType: "blob",
      signal,
    });
    return { data: response.data, contentType: response.headers["content-type"] || "application/pdf" };
  },

  // Download application resume (Employer or Applicant or Admin)
  downloadResume: async (applicationId, applicantName = "Applicant") => {
    try {
      const { data, contentType } = await applicationService.getResumeFile(applicationId);
      const blob = new Blob([data], { type: contentType });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", resumeFileName(applicantName, contentType));
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      return true;
    } catch (error) {
      if (error.response && error.response.data instanceof Blob) {
        try {
          const text = await error.response.data.text();
          const parsed = JSON.parse(text);
          throw new Error(parsed.error || "Failed to download resume");
        } catch (e) {
          if (e.message && e.message !== "Failed to download resume") {
            throw e;
          }
        }
      }
      console.error("Error downloading application resume:", error);
      throw error;
    }
  },

  // Update application status
  updateApplicationStatus: async (id, statusData) => {
    try {
      const response = await axios.put(
        `${API_BASE_URL}/applications/${id}/status`,
        statusData,
        {
          headers: {
            ...getAuthHeaders(),
          },
        }
      );
      return response.data;
    } catch (error) {
      console.error("Error updating application status:", error);
      throw error;
    }
  },

  // Get applications by email
  getApplicationsByEmail: async (email) => {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/applications/email/${email}`,
        {
          headers: getAuthHeaders(),
        }
      );
      return response.data;
    } catch (error) {
      console.error("Error fetching applications by email:", error);
      throw error;
    }
  },

  // Get applications by job ID
  getApplicationsByJobId: async (jobId) => {
    try {
      const response = await axios.get(
        `${API_BASE_URL}/applications?jobId=${jobId}`,
        {
          headers: getAuthHeaders(),
        }
      );
      return response.data;
    } catch (error) {
      console.error("Error fetching applications by job ID:", error);
      throw error;
    }
  },

  // Withdraw application (Candidate action)
  withdrawApplication: async (id) => {
    try {
      const response = await axios.put(
        `${API_BASE_URL}/applications/${id}/withdraw`,
        {},
        {
          headers: getAuthHeaders(),
        }
      );
      return response.data;
    } catch (error) {
      console.error("Error withdrawing application:", error);
      const errMsg =
        error.response?.data?.error || error.message || "Failed to withdraw application";
      throw new Error(errMsg);
    }
  },

  // Delete application
  deleteApplication: async (id) => {
    try {
      const response = await axios.delete(
        `${API_BASE_URL}/applications/${id}`,
        {
          headers: {
            ...getAuthHeaders(),
          },
        }
      );
      return response.data;
    } catch (error) {
      console.error("Error deleting application:", error);
      throw error;
    }
  },
};
