import axios from "axios";
import { API_BASE_URL } from "../utils/apiConfig";

const getAuthHeaders = () => {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Runtime settings (spec 021): limits, feature flags, consent versions and status labels that take effect on the services without a deploy.
// The error is rethrown untouched: callers read error.response.status / .data.code / .data.details (400 invalid_setting, 409 setting_conflict).
const runtimeRequest = async (label, method, path, { data, params } = {}) => {
  try {
    const response = await axios({
      method,
      url: `${API_BASE_URL}/api/settings/runtime${path}`,
      data,
      params,
      headers: getAuthHeaders(),
    });
    return response.data;
  } catch (error) {
    console.error(`Error ${label}:`, error);
    throw error;
  }
};

const settingService = {
  // Feature flags for the web app, before anyone logs in (spec 021 US4): no token, nothing but `{ flags }` in the answer.
  // Rejects on any error: the caller (runtime-flags-loader.js) turns that into "use the build flags". `options.signal` aborts it.
  getPublicFlags: async ({ signal } = {}) => (await axios.get(`${API_BASE_URL}/api/settings/public`, { signal })).data,

  // Settings any signed-in screen needs (spec 021 US7): { status_options: [{ code, label_vi, label_en, order, visible }] }, sorted by order.
  // Rejects on any error: the caller (useApplicationStatusOptions) falls back to the built-in status list.
  getUiSettings: async () => (await axios.get(`${API_BASE_URL}/api/settings/ui`, { headers: getAuthHeaders() })).data,

  // Every runtime key with its effective value, source (ui | env | default) and version, plus the read-only ai-service flags (admin only)
  getRuntime: () => runtimeRequest("fetching runtime settings", "get", ""),

  // changes: [{ key, value, version }] saved together or not at all; version = the one the screen last loaded (0 = no saved value yet)
  updateRuntime: (changes) => runtimeRequest("updating runtime settings", "put", "", { data: { changes } }),

  // keys: back to env / default for these keys
  resetRuntime: (keys) => runtimeRequest("resetting runtime settings", "post", "/reset", { data: { keys } }),

  // Change log, newest first. params: { key?, page?, limit? }
  getRuntimeHistory: (params = {}) => runtimeRequest("fetching runtime settings history", "get", "/history", { params }),

  // Get all system settings (admin only)
  getSettings: async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/api/settings`, {
        headers: getAuthHeaders(),
      });
      return response.data;
    } catch (error) {
      console.error("Error fetching system settings:", error);
      throw error;
    }
  },

  // Update system settings (admin only)
  updateSettings: async (settingsData) => {
    try {
      const response = await axios.put(`${API_BASE_URL}/api/settings`, settingsData, {
        headers: getAuthHeaders(),
      });
      return response.data;
    } catch (error) {
      console.error("Error updating system settings:", error);
      throw error;
    }
  },

  // Reset category or all settings to defaults (admin only)
  resetSettings: async (category = "all") => {
    try {
      const url = category && category !== "all"
        ? `${API_BASE_URL}/api/settings/reset/${category}`
        : `${API_BASE_URL}/api/settings/reset`;

      const response = await axios.post(url, {}, {
        headers: getAuthHeaders(),
      });
      return response.data;
    } catch (error) {
      console.error(`Error resetting ${category} settings:`, error);
      throw error;
    }
  },
};

export default settingService;
