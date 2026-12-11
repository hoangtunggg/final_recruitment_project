// Hand-written validator for Resume JSON 1.0 (mirror of ai-service models_resume.py + resume_limits.py).
// Returns null when valid, else {code, path}. Messages never contain CV content, only the path.
import {
  isPlainObject, isValidDate, isValidId, isValidText, isValidUrl,
} from "./text-rules.js";

export const SUPPORTED_CONTRACT_VERSION = "1.0";
export const MAX_TOTAL_CHARS = 30000;
export const MAX_TOTAL_BULLETS = 60;
const UNCOUNTED_KEYS = new Set(["id", "type", "language", "schema_version", "start_date", "end_date", "date"]);

const text = (max, allowNewline = false) => ({ kind: "text", max, allowNewline, nullable: false });
const nullable = (spec) => ({ ...spec, nullable: true });
const ID = { kind: "id" };
const DATE = nullable({ kind: "date", allowPresent: false });
const END_DATE = nullable({ kind: "date", allowPresent: true });
const URL = { kind: "url", nullable: false };
const list = (item, max) => ({ kind: "list", item, max });
const model = (fields) => ({ kind: "model", fields });

const T80 = text(80);
const T120 = text(120);
const T200 = text(200);
const TEXT_ENTRY = model({ id: ID, text: text(1000) });
const BULLETS = list(TEXT_ENTRY, 20);
const TECH = list(T80, 20);

export const LINK_MODEL = model({ id: ID, type: { kind: "enum", values: ["github", "linkedin", "portfolio", "other"] }, url: URL });
export const BASICS_MODEL = model({
  full_name: nullable(T120), headline: nullable(T200), email: nullable(text(254)), phone: nullable(text(40)),
  location: nullable(T120), links: list(LINK_MODEL, 10), summary: nullable(text(2000, true)),
});

/** Item models per list section. */
export const SECTION_MODEL = {
  basics: BASICS_MODEL,
  experience: model({
    id: ID, company: nullable(T200), title: nullable(T200), start_date: DATE, end_date: END_DATE, bullets: BULLETS, tech_stack: TECH,
  }),
  projects: model({
    id: ID, name: nullable(T200), role: nullable(T200), url: nullable(URL), start_date: DATE, end_date: END_DATE,
    bullets: BULLETS, tech_stack: TECH,
  }),
  education: model({
    id: ID, school: nullable(T200), degree: nullable(T200), major: nullable(T200), gpa: nullable(text(40)),
    start_date: DATE, end_date: END_DATE,
  }),
  skills: model({ id: ID, group: nullable(T120), items: list(T80, 40) }),
  certifications: model({ id: ID, name: nullable(T200), issuer: nullable(T200), date: DATE }),
  languages: model({ id: ID, name: nullable(T80), level: nullable(T80) }),
  awards: model({ id: ID, name: nullable(T200), issuer: nullable(T200), date: DATE }),
  custom_sections: model({ id: ID, title: nullable(T120), items: list(TEXT_ENTRY, 20) }),
};
export const LIST_SECTION_MAX = {
  experience: 15, projects: 15, education: 8, skills: 12, certifications: 20, languages: 10, awards: 20, custom_sections: 6,
};
export const LIST_SECTIONS = Object.keys(LIST_SECTION_MAX);

const fail = (code, path) => ({ code, path });

/** Validates `value` against a spec node. Returns null or {code, path}. */
export function checkSpec(spec, value, path) {
  if (value === null && spec.nullable) return null;
  switch (spec.kind) {
    case "text": return isValidText(value, spec.max, spec.allowNewline) ? null : fail("invalid_value", path);
    case "id": return isValidId(value) ? null : fail("invalid_value", path);
    case "date": return isValidDate(value, spec.allowPresent) ? null : fail("invalid_value", path);
    case "url": return isValidUrl(value) ? null : fail("invalid_value", path);
    case "enum": return spec.values.includes(value) ? null : fail("invalid_value", path);
    case "list": {
      if (!Array.isArray(value)) return fail("not_array", path);
      if (value.length > spec.max) return fail("too_many_items", path);
      for (let i = 0; i < value.length; i += 1) {
        const err = checkSpec(spec.item, value[i], `${path}[${i}]`);
        if (err) return err;
      }
      return null;
    }
    default: return checkModel(spec.fields, value, path);
  }
}

/** Exact key set (no unknown, none missing) plus every field valid. */
export function checkModel(fields, value, path) {
  if (!isPlainObject(value)) return fail("not_object", path);
  const keys = Object.keys(value);
  const names = Object.keys(fields);
  if (keys.some((k) => !Object.hasOwn(fields, k))) return fail("unknown_key", path);
  if (names.some((k) => !Object.hasOwn(value, k))) return fail("missing_key", path);
  for (const name of names) {
    const err = checkSpec(fields[name], value[name], path ? `${path}.${name}` : name);
    if (err) return err;
  }
  return null;
}

export function collectIds(node, out = []) {
  if (Array.isArray(node)) {
    node.forEach((v) => collectIds(v, out));
  } else if (isPlainObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k === "id" && typeof v === "string") out.push(v);
      else collectIds(v, out);
    }
  }
  return out;
}

export function countChars(node) {
  if (typeof node === "string") return [...node].length;
  if (Array.isArray(node)) return node.reduce((n, v) => n + countChars(v), 0);
  if (isPlainObject(node)) {
    return Object.entries(node).reduce((n, [k, v]) => (UNCOUNTED_KEYS.has(k) ? n : n + countChars(v)), 0);
  }
  return 0;
}

const RESUME_FIELDS = {
  schema_version: { kind: "enum", values: [SUPPORTED_CONTRACT_VERSION] },
  language: { kind: "enum", values: ["vi", "en"] },
  basics: BASICS_MODEL,
  ...Object.fromEntries(LIST_SECTIONS.map((s) => [s, list(SECTION_MODEL[s], LIST_SECTION_MAX[s])])),
};

export function validateResume(resume) {
  const err = checkModel(RESUME_FIELDS, resume, "");
  if (err) return err;
  const ids = collectIds(resume);
  if (ids.length !== new Set(ids).size) return fail("duplicate_id", "");
  const bullets = ["experience", "projects"].reduce((n, k) => n + resume[k].reduce((m, i) => m + i.bullets.length, 0), 0);
  if (bullets > MAX_TOTAL_BULLETS) return fail("too_many_bullets", "");
  if (countChars(resume) > MAX_TOTAL_CHARS) return fail("resume_too_long", "");
  return null;
}
