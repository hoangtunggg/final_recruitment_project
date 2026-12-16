import axios from "axios";
import { API_BASE_URL } from "../utils/apiConfig";

const getAuthHeaders = () => {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Skill catalog (spec 021 US6, admin only): the published version, the one draft an admin edits, and the edits themselves. Every call that
// changes the draft answers `{ data: { draft } }`; publish answers `{ data: { published } }`. The error is rethrown untouched: callers read
// error.response.data.code / .details (alias_conflict names the skill that holds the alias; see skill-catalog-model.js).
const call = async (label, method, path, data) => {
  try {
    const response = await axios({ method, url: `${API_BASE_URL}/api/settings/skill-catalog${path}`, data, headers: getAuthHeaders() });
    return response.data;
  } catch (error) {
    console.error(`Error ${label}:`, error);
    throw error;
  }
};

const skillPath = (slug) => `/draft/skills/${encodeURIComponent(slug)}`;

const skillCatalogService = {
  // { data: { published: version | null, draft: version | null, versions: [...] } }; a version = { id, status, based_on, created_at, published_at, skills }
  getOverview: () => call("fetching the skill catalog", "get", ""),
  // A new draft = a copy of the published version (409 draft_exists / no_published_version otherwise)
  createDraft: () => call("creating a skill catalog draft", "post", "/draft"),
  discardDraft: () => call("discarding the skill catalog draft", "delete", "/draft"),
  // input: { slug, name, group, aliases? }
  addSkill: (input) => call("adding a skill", "post", "/draft/skills", input),
  // patch: any of { name, group, aliases } (aliases = the whole new list)
  editSkill: (slug, patch) => call("editing a skill", "patch", skillPath(slug), patch),
  // slug's name, slug and aliases become aliases of `into`; slug stays as an inactive record
  mergeSkill: (slug, into) => call("merging a skill", "post", `${skillPath(slug)}/merge`, { into }),
  retireSkill: (slug) => call("retiring a skill", "post", `${skillPath(slug)}/retire`),
  // The draft becomes the live version; every service uses it from then on (within ~30 s)
  publish: () => call("publishing the skill catalog", "post", "/draft/publish"),
};

export default skillCatalogService;
