// "Tạo CV mới": an empty Resume built in the browser (no AI, no quota). Byte-equal to the AI contract example
// fixtures/v1/empty-resume.example.json (same key order) with the chosen language.
import { codePointLength, isBlank } from "./text-rules.js";

const LANGUAGES = ["vi", "en"];
export const MAX_TITLE_CHARS = 200;
export const MANUAL_EXTRACTION_INFO = Object.freeze({ source_format: "manual", extraction_method: "manual", ocr_used: false });

/** A NEW empty resume each call. @throws {TypeError} for a language other than vi / en */
export function createEmptyResume(language) {
  if (!LANGUAGES.includes(language)) throw new TypeError("language must be vi or en");
  return {
    schema_version: "1.0",
    language,
    basics: { full_name: null, headline: null, email: null, phone: null, location: null, links: [], summary: null },
    experience: [],
    projects: [],
    education: [],
    skills: [],
    certifications: [],
    languages: [],
    awards: [],
    custom_sections: [],
  };
}

/** Input of studioService.createDocument for a hand-typed CV. @throws {TypeError} blank / over-200 title or bad language */
export function newDocumentInput({ language, title }) {
  const text = typeof title === "string" ? title.trim() : "";
  if (isBlank(text) || codePointLength(text) > MAX_TITLE_CHARS) throw new TypeError("title must be 1..200 characters");
  return { title: text, sourceResumeId: null, content: createEmptyResume(language), extractionInfo: { ...MANUAL_EXTRACTION_INFO } };
}

/** True for a document that was started empty in CV Studio (shows the guide). */
export const isManualDocument = (document) => document?.extraction_info?.extraction_method === "manual";

const filled = (value) => typeof value === "string" && !isBlank(value);
const has = (list) => Array.isArray(list) && list.length > 0;

/** Checklist of the new-CV guide: [{id, done}] (the preview step is never done). */
export function guideSteps(content) {
  const basics = content?.basics ?? {};
  return [
    { id: "basics", done: filled(basics.full_name) && (filled(basics.email) || filled(basics.phone)) },
    { id: "work", done: has(content?.experience) || has(content?.projects) },
    { id: "skills", done: has(content?.skills) || has(content?.education) },
    { id: "preview", done: false },
  ];
}
/** Creates a hand-typed CV with `createDocument` (the mutation of useStudioParse): no AI call, no source resume, manual extraction info. */
export const createEmptyDocument = (createDocument, values) => createDocument(newDocumentInput(values));

/** The guide starts open while nothing is done; it is decided once, so typing never closes it. */
export const guideOpenInitially = (content) => guideSteps(content).every((s) => !s.done);

/** Which part of the home page shows. The "Tạo CV mới" card needs the consent only: an AI capabilities error hides the picker, not the card. */
export function homeView({ consentLoading, consentError, capabilitiesError, granted, parsing, parsed }) {
  if (consentLoading) return { branch: "loading", showNewCv: false, showPicker: false, capabilitiesError: null };
  if (consentError) return { branch: "error", showNewCv: false, showPicker: false, capabilitiesError: null };
  if (!granted) return { branch: "consent", showNewCv: false, showPicker: false, capabilitiesError: null };
  const free = !parsed;
  return { branch: "granted", showNewCv: free && !parsing, showPicker: free && !capabilitiesError, capabilitiesError: capabilitiesError ?? null };
}
