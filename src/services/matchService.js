// Fit of an uploaded CV with a job (POST /matches/jobs/:id/resumes/:id). The server stores each result, so asking again for the
// same CV file and the same job returns the stored one. It uses no daily allowance.
import axios from "axios";
import { API_URL } from "../utils/apiConfig";

const TIMEOUT_MS = 60000;

export const matchService = {
  scoreResume: async (jobId, resumeId, signal) => {
    const token = localStorage.getItem("token");
    const response = await axios.post(
      `${API_URL}/matches/jobs/${jobId}/resumes/${resumeId}`,
      {},
      { headers: { Authorization: `Bearer ${token}` }, timeout: TIMEOUT_MS, signal }
    );
    return response.data.data;
  },
};
