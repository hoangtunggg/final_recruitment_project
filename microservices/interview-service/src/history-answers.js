// Pure helpers for the interview history: clean the answers the browser sends with /finalize and parse the report
// ai-service returns. No dependencies, so they are unit-tested without a database.
const MAX_ANSWERS = 60; // a session has at most ~12-24 turns; the cap only stops an oversized body
const MAX_QUESTION = 2000;
const MAX_ANSWER = 4000;
const MAX_END_REASON = 64;
const SOURCES = new Set(["text", "voice"]);

const isTurnNumber = (value) => Number.isInteger(value) && value >= 1;
// Postgres text / jsonb reject U+0000: one pasted NUL would roll back the whole history save (report included).
const noNul = (text) => text.split("\u0000").join("");

/**
 * Raw `answers` of the finalize body -> at most MAX_ANSWERS rows { turn_number, question, answer, answer_source,
 * turn_score }. Strings are clipped, never dropped. An item is dropped only when turn_number or answer is unusable;
 * a bad optional field (unknown source, score outside 0..10) becomes null so the answer itself is still kept.
 * Duplicated turn numbers: the last one wins (a retried finalize re-sends the same list).
 */
function sanitizeAnswers(raw) {
  if (!Array.isArray(raw)) return [];
  const byTurn = new Map();
  for (const item of raw) {
    if (!item || typeof item !== "object" || !isTurnNumber(item.turn_number)) continue;
    if (typeof item.answer !== "string" || !item.answer.trim()) continue;
    byTurn.set(item.turn_number, {
      turn_number: item.turn_number,
      question: typeof item.question === "string" && item.question ? noNul(item.question).slice(0, MAX_QUESTION) : null,
      answer: noNul(item.answer).slice(0, MAX_ANSWER),
      answer_source: SOURCES.has(item.answer_source) ? item.answer_source : null,
      turn_score:
        typeof item.turn_score === "number" && item.turn_score >= 0 && item.turn_score <= 10 ? item.turn_score : null,
    });
  }
  return [...byTurn.values()].sort((a, b) => a.turn_number - b.turn_number).slice(0, MAX_ANSWERS);
}

/** Whole seconds >= 0, or null (an odd value must not make the history INSERT fail). */
const sanitizeDuration = (value) => (Number.isInteger(value) && value >= 0 && value <= 86400 ? value : null);

const sanitizeEndReason = (value) => (typeof value === "string" && value ? value.slice(0, MAX_END_REASON) : null);

/** Body text of ai-service /finalize -> the report object, or null when it is not a JSON object. */
function parseReport(text) {
  try {
    const value = JSON.parse(text, (_key, v) => (typeof v === "string" ? noNul(v) : v));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

module.exports = { MAX_ANSWERS, sanitizeAnswers, sanitizeDuration, sanitizeEndReason, parseReport };
