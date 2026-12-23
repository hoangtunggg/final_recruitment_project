// The CV of the print view (PrintableResume) as a pdfmake document: same sections, order and wording, real text (not a picture),
// so employers can search it and the matching can read it. Pure; the PDF library is loaded only by cv-pdf-file.js.
import { safeHttpUrl } from "./review-model.js";

const MM = 72 / 25.4;
const CONTENT_WIDTH = (210 - 2 * 14) * MM;
const DARK = "#111111";
const GREY = "#444444";

const joined = (parts, separator) => parts.filter(Boolean).join(separator);
const range = (start, end) => joined([start, end], " – ");
const meta = (text) => ({ text, color: GREY, fontSize: 9.5, margin: [0, 2, 0, 0] });
const line = (text) => ({ text, margin: [0, 2, 0, 0] });
const link = (url) => {
  const href = safeHttpUrl(url);
  return href ? { text: url, link: href, decoration: "underline" } : { text: url };
};
const bullets = (entries, top = 3) => (entries.length ? [{ ul: entries.map((e) => e.text), margin: [6, top, 0, 0] }] : []);
// The first bullet stays with what is above it; the others may go to the next page.
const splitBullets = (entries) => [bullets(entries.slice(0, 1)), bullets(entries.slice(1), 0)];

/** The heading stays with the first entry of its section when a page ends there. */
const section = (title, blocks) => {
  if (!blocks.length) return [];
  const heading = {
    stack: [
      { text: title.toUpperCase(), bold: true, fontSize: 11.5, characterSpacing: 0.3 },
      { canvas: [{ type: "line", x1: 0, y1: 2, x2: CONTENT_WIDTH, y2: 2, lineWidth: 0.75, lineColor: DARK }] },
    ],
    margin: [0, 13, 0, 5],
  };
  return [{ stack: [heading, blocks[0]], unbreakable: true }, ...blocks.slice(1)];
};

/** Blocks of one entry. Only its head is kept in one piece: an entry can be longer than a page. */
const entry = ({ title, sub, dates, items, tech, url }) => {
  const [first, rest] = splitBullets(items ?? []);
  return [
    { stack: [{ text: joined([title, sub], " — "), bold: true }, ...(dates ? [meta(dates)] : []), ...first], unbreakable: true },
    ...rest,
    ...(tech?.length ? [meta(tech.join(", "))] : []),
    ...(url ? [{ ...meta(""), text: [link(url)] }] : []),
    { text: "", fontSize: 5 },
  ];
};

// Symbols the PDF font does not have: arrows keep their meaning, the others become a bullet instead of an empty box.
const ARROWS = { "→": "->", "➜": "->", "⇒": "=>", "←": "<-", "↔": "<->", "℃": "°C" };
const printable = (text) => text.replace(/[→➜⇒←↔℃]/g, (c) => ARROWS[c]).replace(/[✓✔★☆▪◦‣➢\uf0b7\uf0a7]/g, "•").replace(/\p{Extended_Pictographic}\ufe0f?/gu, (c) => (/[©®™]/.test(c) ? c : ""));
/** NFC: text copied from another PDF can hold letter + accent, which the font draws badly. */
const prepared = (value) => {
  if (typeof value === "string") return printable(value.normalize("NFC"));
  if (Array.isArray(value)) return value.map(prepared);
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, prepared(v)])) : value;
};

/** @param {object} content valid CV Studio content  @param {(key: string) => string} t `cvStudio` texts in the CV's own language */
export function cvPdfDefinition(content, t) {
  const resume = prepared(content);
  const { basics } = resume;
  const heading = (name) => t(`editor.sections.${name}`);
  const contact = joined([basics.email, basics.phone, basics.location], " · ");
  const listOf = (items, fields) => items.map((x) => line(joined(fields.map((f) => x[f]), " — ")));
  return {
    pageSize: "A4",
    pageMargins: [14 * MM, 14 * MM, 14 * MM, 14 * MM],
    defaultStyle: { font: "Roboto", fontSize: 10.5, lineHeight: 1.2, color: DARK },
    info: { title: basics.full_name || "CV" },
    content: [
      { text: basics.full_name ?? "", bold: true, fontSize: 21 },
      ...(basics.headline ? [line(basics.headline)] : []),
      ...(contact ? [meta(contact)] : []),
      ...(basics.links.length ? [{ ...meta(""), text: basics.links.flatMap((l, i) => [...(i ? [" · "] : []), link(l.url)]) }] : []),
      ...section(t("print.summary"), basics.summary ? [line(basics.summary)] : []),
      ...section(heading("experience"), resume.experience.flatMap((x) => entry({ title: x.title, sub: x.company, dates: range(x.start_date, x.end_date), items: x.bullets, tech: x.tech_stack }))),
      ...section(heading("projects"), resume.projects.flatMap((x) => entry({ title: x.name, sub: x.role, dates: range(x.start_date, x.end_date), items: x.bullets, tech: x.tech_stack, url: x.url }))),
      ...section(heading("education"), resume.education.flatMap((x) => entry({ title: x.school, sub: joined([x.degree, x.major], ", "), dates: joined([range(x.start_date, x.end_date), x.gpa && `GPA ${x.gpa}`], " · ") }))),
      ...section(heading("skills"), resume.skills.map((x) => line([...(x.group ? [{ text: `${x.group}: `, bold: true }] : []), x.items.join(", ")]))),
      ...section(heading("certifications"), listOf(resume.certifications, ["name", "issuer", "date"])),
      ...section(heading("languages"), listOf(resume.languages, ["name", "level"])),
      ...section(heading("awards"), listOf(resume.awards, ["name", "issuer", "date"])),
      ...resume.custom_sections.flatMap((s) => section(s.title ?? heading("custom_sections"), splitBullets(s.items).flat())),
    ],
  };
}

/** "CV Nguyễn Khoa" -> "CV-Nguyen-Khoa.pdf"; numbered when the library already has that name. Plain letters: upload mangles accents. */
export function cvPdfName(title, existingNames = []) {
  const base =
    String(title ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
      .replace(/\.(pdf|docx?)$/i, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "CV";
  const taken = new Set(existingNames.map((name) => String(name).toLowerCase()));
  let name = `${base}.pdf`;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base}-${n}.pdf`;
  return name;
}
