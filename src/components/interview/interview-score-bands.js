// Score bands of the interview report on its 0–10 scale. ai-service scores each answer on a 0–4 band and shows it as
// band x 2.5 (evaluation_checks.py), with "weak" below 1.5/4 and "strong" (pass) from 2.75/4 (score_thresholds.py,
// POLICY_WEAK_BELOW / POLICY_STRONG_FROM). Keep these in step with ai-service when its thresholds change.

/** Below this a score is weak (1.5/4). */
export const WEAK_BELOW = 3.75;
/** From this a score is good: the pass mark of a roadmap checkpoint (2.75/4). */
export const PASS_SCORE = 6.875;

/** Tone for a 0–10 score: "danger" (weak), "warning" (in between), "primary" (pass); null when there is no score. */
export const scoreTone = (score) => {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  if (score < WEAK_BELOW) return "danger";
  return score < PASS_SCORE ? "warning" : "primary";
};

/** Tone for the report's overall verdict, so "Chưa đạt" never shows in the brand (success-looking) colour. */
export const VERDICT_TONES = { exceeds: "success", meets: "primary", near: "warning", below: "danger" };

/**
 * ai-service writes the pass mark of a roadmap item's done_when on its 0–4 band ("trung bình ≥ 2.75/4"); the report
 * and roadmap pages show every score on 0–10, so rewrite that figure on 0–10 (band x 2.5) with the page's formatter.
 */
export const doneWhenOnTen = (text, num) =>
  String(text ?? "").replace(/(≥|>=)\s*(\d+(?:[.,]\d+)?)\s*\/\s*4\b/g, (_, sign, value) => `${sign} ${num(Number(value.replace(",", ".")) * 2.5)}/10`);
