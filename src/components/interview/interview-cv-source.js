// The CV of an interview: null (none), {kind: "file", file} just uploaded here, or {kind: "saved", resume} from the user's CV library.
import { extensionOf } from "../../utils/resume-studio/source-model.js";

const READABLE = [".pdf", ".docx"];
export const NO_CV = "";
export const UPLOADED = "uploaded"; // select value of the file uploaded here; library ids are UUIDs

/** ai-service reads PDF and DOCX only; an old .doc of the library is listed but cannot be picked. */
export const isReadableCv = (resume) => READABLE.includes(extensionOf(resume?.name));

/** Default CV first, the rest in the order of the library. */
export const orderedCvs = (resumes) => [...resumes].sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)));

export const selectValueOf = (cv) => (cv?.kind === "saved" ? String(cv.resume.id) : cv ? UPLOADED : NO_CV);

/** What picking `value` in the select means; the uploaded file stays available while another CV is chosen. */
export function cvFromValue(value, resumes, uploaded) {
  if (value === UPLOADED) return uploaded ? { kind: "file", file: uploaded } : null;
  const resume = resumes.find((r) => String(r.id) === value);
  return resume ? { kind: "saved", resume } : null;
}

/** The File to read. A failed download keeps its status (401 = sign in again) and gets its own message. */
export async function cvFileOf(cv, fetchResumeFile) {
  if (!cv) return null;
  if (cv.kind === "file") return cv.file;
  try {
    return await fetchResumeFile(cv.resume.id, cv.resume.name);
  } catch (error) {
    throw Object.assign(new Error("saved CV download failed"), { code: "saved_cv_unavailable", status: error?.response?.status });
  }
}
