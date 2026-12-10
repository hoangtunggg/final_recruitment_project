// Request validation for CV Studio documents. Structure only: ai-service validates the full Resume schema on every call.
const { fail } = require("./api-error");
const { requireSafeText } = require("./text-safety");

const MAX_CONTENT_BYTES = 256 * 1024;
const MAX_TITLE = 200;
const ROOT_KEYS = ["schema_version", "language", "basics", "experience", "projects", "education", "skills", "certifications", "languages", "awards", "custom_sections"];
const LIST_KEYS = ROOT_KEYS.slice(3);
const SOURCE_FORMATS = ["pdf", "docx", "txt", "md", "rtf", "odt", "image", "manual", "unknown"];
const EXTRACTION_METHODS = ["text", "ocr", "mixed", "manual", "unknown"];
const SCHEMA_VERSION = "1.0";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = (message) => fail(400, "invalid_request", message);

function validateTitle(title) {
  if (typeof title !== "string" || !title.trim() || [...title].length > MAX_TITLE) invalid("title must be a non-empty string of at most 200 characters");
  return requireSafeText(title);
}

function validateContent(content) {
  if (!isObject(content)) invalid("content must be an object");
  if (Buffer.byteLength(JSON.stringify(content), "utf8") > MAX_CONTENT_BYTES) fail(413, "document_too_large", "Document is larger than 256 KiB");
  const keys = Object.keys(content);
  if (keys.length !== ROOT_KEYS.length || !ROOT_KEYS.every((key) => keys.includes(key))) invalid("content must have exactly the Resume JSON root keys");
  if (content.schema_version !== SCHEMA_VERSION) invalid("unsupported schema_version");
  if (!["vi", "en"].includes(content.language)) invalid("language must be vi or en");
  if (!isObject(content.basics)) invalid("basics must be an object");
  if (!LIST_KEYS.every((key) => Array.isArray(content[key]))) invalid("sections must be arrays");
  return requireSafeText(content);
}

function validateExtractionInfo(info) {
  const keys = isObject(info) ? Object.keys(info) : [];
  const ok = isObject(info) && keys.length === 3 && SOURCE_FORMATS.includes(info.source_format)
    && EXTRACTION_METHODS.includes(info.extraction_method) && typeof info.ocr_used === "boolean";
  if (!ok) invalid("extraction_info is invalid");
  return { source_format: info.source_format, extraction_method: info.extraction_method, ocr_used: info.ocr_used };
}

function validateDocumentInput(body) {
  const input = isObject(body) ? body : {};
  const title = validateTitle(input.title);
  const content = validateContent(input.content);
  const extractionInfo = validateExtractionInfo(input.extraction_info);
  return { title, content, extraction_info: extractionInfo, source_resume_id: input.source_resume_id ?? null };
}

function validateUpdateInput(body) {
  const input = isObject(body) ? body : {};
  if (!Number.isInteger(input.revision) || input.revision < 1) invalid("revision must be a positive integer");
  return { revision: input.revision, title: validateTitle(input.title), content: validateContent(input.content) };
}

module.exports = { MAX_CONTENT_BYTES, validateTitle, validateContent, validateExtractionInfo, validateDocumentInput, validateUpdateInput };
