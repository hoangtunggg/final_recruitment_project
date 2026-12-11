// Shapes `result.skill_matches` for the evidence table (pure). A weak skill can offer one confirm button (a patch the
// user must confirm with `skill_used`); a missing skill never can.
import { ENTRY_LIST_FIELD, getEntry } from "./suggestion-targets.js";
import { issueSuggestion } from "./review-model.js";

export const STATUS_ORDER = ["strong", "weak", "missing"];

function skillSuggestion(issue, name) {
  const suggestion = issueSuggestion(issue);
  if (!suggestion || suggestion.grounding !== "confirmed_skill") return null;
  const confirmed = (suggestion.confirmations ?? []).some((c) => c?.type === "skill_used" && c.skill === name);
  return confirmed ? suggestion : null;
}

/** One row per skill match, in server order, joined with its `category: "jd"` issue by `Issue.skill`. */
export function skillRows(result) {
  const matches = Array.isArray(result?.skill_matches) ? result.skill_matches : [];
  const issues = Array.isArray(result?.issues) ? result.issues : [];
  return matches.map((m) => {
    const issue = issues.find((i) => i?.category === "jd" && i.skill === m.name) ?? null;
    return {
      name: m.name,
      importance: m.importance,
      status: m.status,
      score: m.score,
      max: m.max,
      evidenceIds: m.evidence_ids ?? [],
      relatedIds: m.related_ids ?? [],
      issue,
      suggestion: m.status === "weak" ? skillSuggestion(issue, m.name) : null,
    };
  });
}

/** "confirm" (weak + patch + allowed) | "see_issue" (weak/missing with an issue) | "none". Missing never confirms. */
export function rowAction(row, { applyAllowed, conflictDisabled }) {
  if (row.status === "weak" && row.suggestion && applyAllowed && !conflictDisabled) return "confirm";
  if ((row.status === "weak" || row.status === "missing") && row.issue) return "see_issue";
  return "none";
}

/** Bullet ids -> {id, section, itemId, label (1-based number in its item), exists} from the saved draft. */
export function evidenceTargets(resume, ids) {
  return (ids ?? []).map((id) => {
    for (const section of Object.keys(ENTRY_LIST_FIELD)) {
      for (const item of resume?.[section] ?? []) {
        const entry = getEntry(item, section, id);
        if (entry) return { id, section, itemId: item.id, label: item[ENTRY_LIST_FIELD[section]].indexOf(entry) + 1, exists: true };
      }
    }
    return { id, section: null, itemId: null, label: null, exists: false };
  });
}

/** Cell of the evidence column: strong -> evidence links, missing -> a note (never an action), weak -> links + action. */
export function skillCell(row, opts) {
  if (row.status === "strong") return { kind: "evidence", action: "none" };
  if (row.status === "missing") return { kind: "note", action: "none" };
  return { kind: "weak", action: rowAction(row, opts) };
}

/** Evidence links want every id (a removed bullet shows "edited"); related links only the ids that still exist. */
export const evidenceLinks = (resume, ids, related) => evidenceTargets(resume, ids).filter((target) => target.exists || !related);

/** Apply buttons: only on a review of the saved revision and a supported suggestion contract. */
export const canApplySuggestion = ({ docFresh, contractOk }) => Boolean(docFresh) && Boolean(contractOk);

/** The skill table belongs to reviews that were run against a JD. */
export const showSkillTable = (review) => Boolean(review?.jdHash || review?.jobId);
