// The text of a job that is sent to the JD extractor, and its hash. Pure: no I/O.
// Only CONTENT_FIELDS are ever read (never contact data); the text is never stored or logged, only its hash.
const crypto = require("node:crypto");

const CONTENT_FIELDS = ["title", "description", "requirements", "responsibilities", "skills"];
const LABELS = { title: null, description: "Description", requirements: "Requirements", responsibilities: "Responsibilities", skills: "Skills" };
const MIN_CHARS = 50; // = ai-service JdSkillsRequest
const MAX_CHARS = 20000;
const USABLE_STATUS = ["active", "Published"];

function normalizeField(value) {
  if (value === null || value === undefined) return "";
  let text;
  if (Array.isArray(value)) text = value.map(String).join(", ");
  else if (typeof value === "object") return "";
  else text = String(value);
  return text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
}

function buildJobContent(job) {
  const parts = [];
  for (const field of CONTENT_FIELDS) {
    const value = normalizeField(job?.[field]);
    if (!value) continue;
    parts.push(LABELS[field] ? `${LABELS[field]}:\n${value}` : value);
  }
  return parts.join("\n\n");
}

// The hash is of EXACTLY the text sent to ai-service.
const contentHash = (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex");

function lengthError(text) {
  const length = [...text].length; // code points, like the ai-service validator
  if (length < MIN_CHARS) return "job_description_too_short";
  if (length > MAX_CHARS) return "job_description_too_long";
  return null;
}

const isUsableJob = (job) => USABLE_STATUS.includes(job?.status) && job?.approvalStatus === "approved";

// Only years 0001..9999 (UTC): extended years ("+010000-...", "-000001-...") and year 0 parse in JS but Postgres rejects them.
function validIso(value) {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  const year = new Date(time).getUTCFullYear();
  return year >= 1 && year <= 9999 ? new Date(time).toISOString() : null;
}

function jobFacts(job) {
  const text = buildJobContent(job);
  return {
    jobId: job?.id, text, hash: contentHash(text), lengthError: lengthError(text), usable: isUsableJob(job), updatedAt: validIso(job?.updatedAt),
  };
}

module.exports = { CONTENT_FIELDS, MIN_CHARS, MAX_CHARS, normalizeField, buildJobContent, contentHash, lengthError, isUsableJob, jobFacts };
