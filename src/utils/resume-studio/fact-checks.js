// Checks of one typed fact before anything is sent (email, phone, web address, own name, length, characters). Pure.
// Facts exist only in memory: nothing here stores or logs them.
import { codePointLength, hasForbiddenChars } from "./text-rules.js";

export const MAX_FACT_CHARS = 500;

export const collapse = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/u;
const HOST = String.raw`[\p{L}\d-]+(?:\.[\p{L}\d-]+)*`;
// Tech names share endings with web addresses (ASP.NET, Socket.IO): those endings count only with a path after them.
const URL_LIKE = new RegExp(String.raw`https?://|\bwww\.|\b${HOST}\.(?:com|vn|org|edu|info|biz|me|co)\b|\b${HOST}\.(?:net|io|dev|app)/`, "iu");
const PHONE_RUN = /\+?\d[\d\s.()-]*\d/gu;
const MONEY = /^\d{1,3}(?:\.\d{3}){2,}$/u; // 500.000.000 (a phone starts with 0 or +)
const YEARS = /^(?:(?:19|20)\d{2}\s*-\s*)+(?:19|20)\d{2}$/u; // 2019-2020-2021
const norm = (s) => s.normalize("NFC").toLocaleLowerCase();

function isPhoneRun(run) {
  if (MONEY.test(run) && !run.startsWith("0")) return false;
  if (YEARS.test(run)) return false;
  return run.replace(/\D/gu, "").length >= 9;
}

/** Problems of one fact (subset of too_long, invalid_chars, email, phone, url, name). Nothing is sent while any remains. */
export function factProblems(text, { fullName = null } = {}) {
  const value = collapse(text);
  const out = [];
  if (codePointLength(value) > MAX_FACT_CHARS) out.push("too_long");
  if (hasForbiddenChars(value)) out.push("invalid_chars");
  if (EMAIL.test(value)) out.push("email");
  if ((value.match(PHONE_RUN) ?? []).some(isPhoneRun)) out.push("phone");
  if (URL_LIKE.test(value)) out.push("url");
  const name = typeof fullName === "string" ? collapse(fullName) : "";
  if (name.split(" ").length >= 2 && norm(value).includes(norm(name))) out.push("name");
  return out;
}
