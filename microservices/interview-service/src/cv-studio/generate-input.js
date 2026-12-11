// Body of POST /documents/:id/generate (phase 13). Messages name the field only, never a value (facts are private).
const { ID } = require("./review-scope");

const MAX_FACTS = 5;
const MAX_FACT_CHARS = 500;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const sameKeys = (value, keys) => Object.keys(value).length === keys.length && keys.every((k) => k in value);

function parseTarget(task, target) {
  if (!isObject(target) || !sameKeys(target, ["section", "item_id", "bullet_id", "field"])) return "target must have section, item_id, bullet_id and field";
  if (task === "summary") {
    const ok = target.section === "basics" && target.item_id === null && target.bullet_id === null && target.field === "summary";
    return ok ? null : "target must point at basics.summary";
  }
  const ok = ["experience", "projects"].includes(target.section) && typeof target.item_id === "string" && ID.test(target.item_id)
    && target.bullet_id === null && target.field === "bullets";
  return ok ? null : "target must point at the bullets of an experience or project item";
}

function parseFacts(task, facts) {
  if (!Array.isArray(facts) || facts.length > MAX_FACTS) return "user_facts must be a list of at most 5";
  const ids = new Set();
  for (const fact of facts) {
    if (!isObject(fact) || !sameKeys(fact, ["id", "text"])) return "each user fact must have id and text";
    if (typeof fact.id !== "string" || !ID.test(fact.id) || ids.has(fact.id)) return "user fact ids must be valid and unique";
    ids.add(fact.id);
    if (typeof fact.text !== "string" || !fact.text.trim() || [...fact.text].length > MAX_FACT_CHARS) return "each user fact text must be 1 to 500 characters";
  }
  if (task === "summary" && facts.length > 0) return "a summary takes no user facts";
  return task === "bullet" && facts.length === 0 ? "a bullet needs at least one user fact" : null;
}

/** Resolves { input } or { error }. */
function parseGenerateInput(body) {
  if (!isObject(body) || !sameKeys(body, ["revision", "task", "target", "user_facts", "ui_language"])) {
    return { error: "body must be exactly revision, task, target, user_facts and ui_language" };
  }
  if (!Number.isInteger(body.revision) || body.revision < 1) return { error: "revision must be a positive integer" };
  if (!["bullet", "summary"].includes(body.task)) return { error: "task must be bullet or summary" };
  if (!["vi", "en"].includes(body.ui_language)) return { error: "ui_language must be vi or en" };
  const error = parseTarget(body.task, body.target) || parseFacts(body.task, body.user_facts);
  return error ? { error } : { input: { revision: body.revision, task: body.task, target: body.target, userFacts: body.user_facts, uiLanguage: body.ui_language } };
}

module.exports = { parseGenerateInput };
