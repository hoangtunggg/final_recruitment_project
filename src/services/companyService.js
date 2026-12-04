import axios from "axios";
import { API_URL as API_BASE_URL } from "../utils/apiConfig";

const authHeaders = () => {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const companyService = {
  getAll: async (params = {}) => {
    const response = await axios.get(`${API_BASE_URL}/companies`, { params });
    return response.data;
  },

  /** Every company: the API returns at most 100 per request, so read page after page until a short page. */
  getAllPages: async (pageSize = 100, maxPages = 20) => {
    const all = [];
    for (let page = 1; page <= maxPages; page += 1) {
      const response = await axios.get(`${API_BASE_URL}/companies`, { params: { limit: pageSize, page } });
      const rows = response.data?.data || [];
      all.push(...rows);
      if (rows.length < pageSize) break;
    }
    return all;
  },

  getMine: async () => {
    const response = await axios.get(`${API_BASE_URL}/companies/mine`, {
      headers: authHeaders(),
    });
    return response.data;
  },

  create: async (data) => {
    const response = await axios.post(`${API_BASE_URL}/companies`, data, {
      headers: authHeaders(),
    });
    return response.data;
  },

  update: async (id, data) => {
    const response = await axios.put(`${API_BASE_URL}/companies/${id}`, data, {
      headers: authHeaders(),
    });
    return response.data;
  },

  uploadMedia: async (id, type, file) => {
    const data = new FormData();
    data.append("image", file);
    const response = await axios.post(
      `${API_BASE_URL}/companies/${id}/media/${type}`,
      data,
      { headers: authHeaders() }
    );
    return response.data;
  },
};
