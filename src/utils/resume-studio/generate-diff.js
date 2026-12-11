// Word diff of a generated suggestion, drawn from the `tokens[]` provenance (no text matching, no LCS). Pure (no React).
// sourcesView: per used source, the whole quote as words: kept | replaced (a verb token took its place) | dropped.
// resultView: the suggestion as words: kept | changed (verb, `from` = the replaced word) | added (joiner / frame) | placeholder | computed.
// Every word has `gap` = the whitespace before it, so joining gap + text gives the suggestion back.
import { cpLength, cpSlice } from "./generate-tokens.js";

// start / end are code-point offsets (the unit of the tokens); `at` is the UTF-16 index, used only to slice the gap.
const WORD = /\S+/g;
const wordsOf = (text) => [...text.matchAll(WORD)].map((m) => {
  const start = cpLength(text.slice(0, m.index));
  return { text: m[0], start, end: start + cpLength(m[0]), at: m.index, atEnd: m.index + m[0].length };
});
const overlaps = (w, a, b) => w.start < b && a < w.end;
const isRange = (t) => Number.isInteger(t.start) && Number.isInteger(t.end);

function sourceWords(source, tokens) {
  const own = tokens.filter((t) => t.refs?.includes(source.ref));
  const whole = own.some((t) => t.origin === "computed"); // years are computed from the whole dates quote
  return {
    ref: source.ref,
    words: wordsOf(source.quote).map((w, i, all) => {
      const hit = (origin) => own.some((t) => t.origin === origin && isRange(t) && overlaps(w, t.start, t.end));
      const verb = own.some((t) => t.origin === "allowlist" && isRange(t) && overlaps(w, t.start, t.end));
      return { text: w.text, gap: source.quote.slice(all[i - 1]?.atEnd ?? w.at, w.at), state: whole || hit("source") ? "kept" : verb ? "replaced" : "dropped" };
    }),
  };
}

function resultWords(tokens, quoteOf) {
  const out = [];
  let gap = "";
  const push = (text, state, extra = {}) => { out.push({ text, state, gap, ...extra }); gap = ""; };
  for (const t of tokens) {
    if (t.origin === "source") {
      for (const m of t.text.matchAll(/(\s*)(\S+)/g)) { gap += m[1]; push(m[2], "kept", { refs: t.refs }); }
      gap += t.text.match(/\s*$/)[0];
      continue;
    }
    const lead = t.text.match(/^\s*/)[0];
    const core = t.text.trim();
    gap += lead;
    if (core === "") continue; // a whitespace-only joiner is a gap, not a word
    if (t.origin === "placeholder") push(core, "placeholder", { key: t.rule });
    else if (t.origin === "computed") push(core, "computed", { refs: t.refs });
    else if (t.rule?.startsWith("verb:")) push(core, "changed", { from: quoteOf(t) });
    else push(core, "added");
    gap += t.text.slice(lead.length + core.length);
  }
  return out;
}

/** @returns {{sourcesView: {ref, words}[], resultView: {text, state, gap, from?, key?, refs?}[]}} */
export function diffView(tokens, sources) {
  if (!Array.isArray(tokens) || !Array.isArray(sources)) return { sourcesView: [], resultView: [] };
  const byRef = new Map(sources.map((s) => [s.ref, s]));
  const quoteOf = (t) => cpSlice(byRef.get(t.refs?.[0])?.quote ?? "", t.start, t.end);
  return { sourcesView: sources.map((s) => sourceWords(s, tokens)), resultView: resultWords(tokens, quoteOf) };
}

/** Numbers (1-based, in the order typed) of the facts no source of the suggestion uses: the plan left them out. */
export function unusedFacts(facts, sources) {
  const used = new Set((Array.isArray(sources) ? sources : []).filter((s) => s.kind === "user_fact").map((s) => s.fact_id));
  return (Array.isArray(facts) ? facts : []).flatMap((f, i) => (used.has(f.id) ? [] : [i + 1]));
}

/** True when the suggestion is the user's own words only: nothing dropped, replaced, added, computed or left to fill. */
export const isUnchanged = ({ sourcesView, resultView }) =>
  sourcesView.every((s) => s.words.every((w) => w.state === "kept")) && resultView.every((w) => w.state === "kept");
