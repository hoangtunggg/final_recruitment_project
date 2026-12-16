// Admin routes of the runtime settings (spec 021 T012-T014), mounted by settings-routes.js; the gateway maps /api/settings/* to
// /api/users/settings/*. Shapes and error codes: contracts/settings-api.md. Values are checked by the shared validator before any
// query, so a rejected request writes nothing; the save itself is one transaction (runtime-settings-store.js). Each save / reset
// leaves one structured log line (keys, who, request_id) next to the history rows.
const crypto = require("node:crypto");
const express = require("express");
const { roles, asyncHandler, pageParams, SETTINGS_REGISTRY, getDefinition, validateSettings } = require("@jobportal/service-kit");
const { buildItem, readonlyFlags, historyItem } = require("./runtime-settings-view");
const { loadRows, saveChanges, resetKeys, loadHistory, SettingsConflict } = require("./runtime-settings-store");

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const invalidRequest = (res, error) => res.status(400).json({ success: false, error, code: "invalid_request" });
const invalidSetting = (res, details) => res.status(400).json({ success: false, error: "Invalid setting value", code: "invalid_setting", details });
// Keys that code sets (skills.catalog_version) can be neither saved nor reset here: a reset would drop the pointer to the published version.
const readOnlyKeys = (keys) => keys.filter((key) => getDefinition(key)?.managed).map((key) => ({ key, reason: "read_only" }));

// Body envelope of PUT: { changes: [{ key, value, version }] }. Returns { changes } or { error }.
function parseChanges(body) {
  const list = body?.changes;
  if (!Array.isArray(list) || list.length === 0) return { error: "changes must be a non-empty array" };
  const seen = new Set();
  for (const change of list) {
    const wellFormed = isPlainObject(change) && typeof change.key === "string" && Object.hasOwn(change, "value") && Number.isInteger(change.version) && change.version >= 0;
    if (!wellFormed) return { error: "each change needs key, value and version (an integer >= 0)" };
    if (seen.has(change.key)) return { error: `key sent twice: ${change.key}` };
    seen.add(change.key);
  }
  return { changes: list.map(({ key, value, version }) => ({ key, value, version })) };
}

// userNames(ids) -> Promise<Map id -> name> comes from the caller (names live in identity-service, not in this database). A failed
// lookup must not break the history: those ids simply come back without a name.
async function namesOf(userNames, ids) {
  if (!userNames || ids.length === 0) return new Map();
  try { return await userNames(ids); } catch { return new Map(); }
}

function runtimeSettingsRouter(pool, { env = process.env, userNames } = {}) {
  const r = express.Router();
  const itemsOf = (rows, keys) => keys.map((key) => buildItem(getDefinition(key), rows.get(key), env));
  const requestIdOf = (req) => req.id ?? crypto.randomUUID(); // one id for every history row of the same call

  r.get("/settings/runtime", ...roles("admin"), asyncHandler(async (_req, res) => {
    const keys = SETTINGS_REGISTRY.map((definition) => definition.key);
    const rows = await loadRows(pool, keys);
    res.json({ success: true, data: { items: itemsOf(rows, keys), readonly: readonlyFlags(env) } });
  }));

  r.put("/settings/runtime", ...roles("admin"), asyncHandler(async (req, res) => {
    const parsed = parseChanges(req.body);
    if (parsed.error) return invalidRequest(res, parsed.error);
    const failures = [...validateSettings(parsed.changes), ...readOnlyKeys(parsed.changes.map((change) => change.key))];
    if (failures.length) return invalidSetting(res, failures);
    try {
      const requestId = requestIdOf(req);
      const saved = await saveChanges(pool, { changes: parsed.changes, userId: req.user.id, requestId });
      req.log?.info({ event: "runtime_settings_saved", keys: saved.map((row) => row.category), changed_by: req.user.id, request_id: requestId }, "runtime settings saved");
      const rows = new Map(saved.map((row) => [row.category, row]));
      res.json({ success: true, data: { items: itemsOf(rows, parsed.changes.map((change) => change.key)) } });
    } catch (error) {
      if (!(error instanceof SettingsConflict)) throw error;
      res.status(409).json({ success: false, error: "A setting was changed by someone else; reload and try again", code: "setting_conflict", details: error.details });
    }
  }));

  // { keys: [...] }: back to env / default. A key that has no row is accepted and does nothing (and writes no history).
  r.post("/settings/runtime/reset", ...roles("admin"), asyncHandler(async (req, res) => {
    const keys = req.body?.keys;
    if (!Array.isArray(keys) || keys.length === 0 || !keys.every((key) => typeof key === "string")) return invalidRequest(res, "keys must be a non-empty array of strings");
    const unique = [...new Set(keys)];
    const unknown = unique.filter((key) => !getDefinition(key));
    if (unknown.length) return invalidSetting(res, unknown.map((key) => ({ key, reason: "unknown_key" })));
    if (readOnlyKeys(unique).length) return invalidSetting(res, readOnlyKeys(unique));
    const requestId = requestIdOf(req);
    const removed = await resetKeys(pool, { keys: unique, userId: req.user.id, requestId });
    if (removed.length) req.log?.info({ event: "runtime_settings_reset", keys: removed, changed_by: req.user.id, request_id: requestId }, "runtime settings reset");
    res.json({ success: true, data: { items: itemsOf(new Map(), unique) } }); // the rows are gone: version 0, source env / default
  }));

  // ?key= (optional, a registry key) &page= &limit= (pageParams: 1-100, default 20). Newest save first; values are unwrapped from
  // {"v": ...}; old_value null = the key had no row, new_value null = reset. Declared after /settings/runtime: distinct path.
  r.get("/settings/runtime/history", ...roles("admin"), asyncHandler(async (req, res) => {
    const rawKey = req.query.key;
    if (rawKey !== undefined && typeof rawKey !== "string") return invalidRequest(res, "key must be a single string");
    const key = rawKey || null; // "" = no filter
    if (key !== null && !getDefinition(key)) return invalidSetting(res, [{ key, reason: "unknown_key" }]);
    const { page, limit, offset } = pageParams(req.query);
    const { rows, total } = await loadHistory(pool, { key, limit, offset });
    const names = await namesOf(userNames, [...new Set(rows.map((row) => row.changed_by))]);
    res.json({
      success: true,
      data: {
        items: rows.map((row) => historyItem(row, names)),
        pagination: { currentPage: page, totalPages: Math.ceil(total / limit) || 1, total, limit, hasNext: page * limit < total, hasPrev: page > 1 },
      },
    });
  }));

  return r;
}

module.exports = { runtimeSettingsRouter };
