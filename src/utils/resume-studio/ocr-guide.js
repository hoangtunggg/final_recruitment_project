const UNKNOWN = "\u0000pages\u0000";

/** Tips for photos and scans from the translated "a; b; c" list. The page tip is left out when the server gave no page limit. */
export function ocrGuideTips(t, capabilities) {
  const pages = capabilities?.max_pages;
  const known = Number.isFinite(pages);
  return t("source.ocrGuide", { pages: known ? pages : UNKNOWN })
    .split("; ")
    .filter((tip) => known || !tip.includes(UNKNOWN));
}
