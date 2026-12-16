// How a runtime setting looks to the admin screen (spec 021 T012, contracts/settings-api.md "GET /api/settings/runtime").
// Pure: a registry entry + the stored row (or none) + this service's env -> one item. No I/O.
const { validateSettings, envValue, defaultOf, getDefinition, SETTINGS_REGISTRY } = require("@jobportal/service-kit");

// ai-service flags shown read-only (FR-010). The spec also named RESUME_REWORDING_ENABLED, but no code reads it, so it is left out. user-service holds a copy of their env values (compose passes them); it never writes them.
const READONLY_FLAGS = [
  { key: "ai.roadmap_agent.enabled", env: "ROADMAP_AGENT_ENABLED" },
  { key: "ai.rag_textbook.enabled", env: "RAG_TEXTBOOK_ENABLED" },
];
// ai-service reads a flag as: trimmed, lower-cased, one of 1/true/yes/on; unset or empty = off (llm/settings.py `_flag`).
const aiFlag = (raw) => ["1", "true", "yes", "on"].includes(String(raw ?? "").trim().toLowerCase());

const readonlyFlags = (env) => READONLY_FLAGS.map(({ key, env: name }) => ({ key, value: aiFlag(env[name]), source: "env" }));

// The saved {"v": ...} of a row, or undefined when there is no usable one. A row that is malformed or fails the registry check
// is skipped, exactly as the readers in the other services skip it (shared/src/runtime-settings.js accept()).
function storedValue(definition, row) {
  const saved = row?.value;
  if (saved === null || typeof saved !== "object" || !Object.hasOwn(saved, "v")) return undefined;
  return validateSettings([{ key: definition.key, value: saved.v }]).length ? undefined : saved.v;
}

// value / source are the key's OWN: ui (saved) -> env -> default. The parent-flag rule is not applied here: an admin who saved a
// child flag must see what they saved; `parent` tells the screen which flag can switch it off.
function buildItem(definition, row, env) {
  const stored = storedValue(definition, row);
  const fromEnv = envValue(definition, env);
  let own = { value: defaultOf(definition), source: "default" };
  if (stored !== undefined) own = { value: stored, source: "ui" };
  else if (fromEnv !== undefined) own = { value: fromEnv, source: "env" };
  return {
    key: definition.key, group: definition.group, type: definition.type,
    min: definition.min, max: definition.max, allowed: definition.allowed, parent: definition.parent, // undefined fields drop out of the JSON
    ...own,
    version: row?.version ?? 0, // 0 = no row: the client sends 0 to create it
    default: defaultOf(definition), env_value: fromEnv ?? null,
    updated_by: row?.updated_by ?? null, updated_at: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
    editable: !definition.managed,
  };
}

// GET /api/settings/public (T028): the on / off of every `public: true` flag, as the services themselves read it (ui -> env -> default,
// then a child is off while its parent is off). The name drops the ".enabled" tail of the key and swaps the dots: cv_studio.jd.enabled
// -> cv_studio_jd (contracts/settings-api.md). Only booleans of public keys come out: no limit, weight, version or other value.
const publicName = (key) => key.replace(/\.enabled$/, "").replaceAll(".", "_");
const PUBLIC_DEFINITIONS = SETTINGS_REGISTRY.filter((definition) => definition.public);

// Keys whose rows the endpoint needs: the public flags and the parents that can switch them off.
function publicKeys() {
  const keys = new Set();
  for (const definition of PUBLIC_DEFINITIONS) for (let current = definition; current; current = current.parent ? getDefinition(current.parent) : null) keys.add(current.key);
  return [...keys];
}

function publicFlags(rows, env) {
  const on = (key) => {
    const definition = getDefinition(key);
    return buildItem(definition, rows.get(key), env).value === true && (!definition.parent || on(definition.parent));
  };
  return Object.fromEntries(PUBLIC_DEFINITIONS.map((definition) => [publicName(definition.key), on(definition.key)]));
}

// GET /api/settings/ui (spec 021 US7, contracts/settings-api.md): what any signed-in screen needs to show, today only the application status
// list. The value is the key's own (ui -> default, there is no env for it), sorted by `order`; a saved row that fails the registry check is
// skipped by buildItem, so the answer is always a complete, valid list.
const STATUS_OPTIONS_KEY = "applications.status_options";
const uiSettings = (rows, env) => ({
  status_options: [...buildItem(getDefinition(STATUS_OPTIONS_KEY), rows.get(STATUS_OPTIONS_KEY), env).value].sort((a, b) => a.order - b.order),
});

// A history value as the screen needs it: the {"v": ...} wrapper removed; null stays null (no row before / reset).
const unwrap = (stored) => {
  if (stored === null || stored === undefined) return null;
  return typeof stored === "object" && Object.hasOwn(stored, "v") ? stored.v : stored;
};

// One system_settings_history row -> contract shape. `names` = Map id -> name; an id it does not know keeps name null (the screen shows the id).
function historyItem(row, names) {
  return {
    id: String(row.id), key: row.key, action: row.action,
    old_value: unwrap(row.old_value), new_value: unwrap(row.new_value),
    changed_by: { id: row.changed_by, name: names.get(row.changed_by) ?? null },
    changed_at: new Date(row.changed_at).toISOString(), request_id: row.request_id,
  };
}

module.exports = { buildItem, readonlyFlags, historyItem, publicFlags, publicKeys, uiSettings, STATUS_OPTIONS_KEY };
