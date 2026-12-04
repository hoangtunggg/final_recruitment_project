/**
 * 1-3 letters standing for a company name, for the logo fallback. Pure (unit tested with `node --test`).
 * Legal / generic words ("Công ty", "TNHH", "Cổ phần", "Ngân hàng", "Co., Ltd", "Vietnam" ...) are skipped, so
 * "Công ty TNHH Nexlab" gives "N" and "Công ty Công nghệ Minh Triết" gives "MT", not "CT" for everyone.
 * An abbreviation in brackets wins: "Ngân hàng TMCP Thịnh vượng và Phát triển (PGBank)" -> "PG".
 */
const fold = (word) =>
  word.replace(/[đĐ]/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Longest phrases first so "cong ty" is removed before "ty" could matter. Compared on folded words.
const STOP_PHRASES = [
  "trach nhiem huu han", "thanh toan so", "giai phap so", "he thong thong tin", "truong dai hoc",
  "cong ty", "tap doan", "ngan hang", "co phan", "thuong mai", "dich vu", "giai phap", "phan mem", "cong nghe",
  "chung khoan", "dai hoc", "viet nam", "company limited", "co ltd",
  "tnhh", "mtv", "tmcp", "jsc", "truong", "va", "and", "vietnam", "vina", "ltd", "co", "inc", "corp", "corporation",
  "group", "holdings", "company", "technology", "technologies", "solutions",
].map((phrase) => phrase.split(" "));

export const companyInitials = (name) => {
  const text = String(name || "").trim();
  if (!text) return "?";
  const head = text.split(/\s+[-|]\s+|\s*\|\s*/)[0];
  for (const [, inside] of head.matchAll(/\(([^()]+)\)/g)) {
    const short = inside.trim().replace(/bank$/i, "");
    if (/^[A-Za-z0-9]{2,4}$/.test(short) && /^[A-Z]/.test(inside.trim())) return short.toUpperCase();
  }
  const words = head.replace(/\(.*?\)/g, " ").match(/[\p{L}\p{N}]+/gu) || [];
  const keep = [];
  for (let i = 0; i < words.length; ) {
    const phrase = STOP_PHRASES.find((parts) => parts.every((part, k) => words[i + k] && fold(words[i + k]) === part));
    if (phrase) i += phrase.length;
    else keep.push(words[i++]);
  }
  const chosen = keep.length ? keep : words;
  if (!chosen.length) return "?";
  if (chosen.length === 1) {
    const word = chosen[0];
    const isAcronym = word.length <= 4 && (word === word.toUpperCase() || /\d/.test(word));
    return isAcronym ? word.toUpperCase() : word[0].toUpperCase();
  }
  return (chosen[0][0] + chosen[1][0]).toUpperCase();
};
