// Settings routes of user-service (moved out of server.js, spec 021 T009 / T010).
// system_settings holds two kinds of rows, told apart by the dot in `category`:
//   - the six legacy admin tabs ("general", "security", ...): no dot, one jsonb object each. GET/PUT /settings and the reset
//     routes below touch ONLY these, so the old settings page never sees (or erases) a runtime key.
//   - runtime keys ("cv_studio.daily_limit", ...): dotted, value stored as {"v": <value>}, edited through /settings/runtime.
const express = require("express");
const { auth, roles, internalAuth, asyncHandler } = require("@jobportal/service-kit");
const { runtimeSettingsRouter } = require("./runtime-settings-routes");
const { skillCatalogRouter } = require("./skill-catalog-routes");
const { publicFlags, publicKeys, uiSettings, STATUS_OPTIONS_KEY } = require("./runtime-settings-view");
const { loadRows } = require("./runtime-settings-store");

const LEGACY_ONLY = "category NOT LIKE '%.%'";

// options.env: the env the admin screen compares against (process.env in production; a test passes its own).
// options.userNames(ids): Promise<Map id -> name> for the history screen (server.js asks identity-service).
// options.catalogStore: replaces the skill catalog SQL layer (tests only).
function settingsRouter(pool, options) {
  const r = express.Router();
  r.use(runtimeSettingsRouter(pool, options)); // /settings/runtime[/reset]: admin editing of the dotted keys
  r.use(skillCatalogRouter(pool, { store: options?.catalogStore })); // /settings/skill-catalog/... (admin) and /internal/skill-catalog/:id

  // The web app asks for its feature flags before anyone has logged in (spec 021 US4, FR-016): NO auth here on purpose, not even an
  // optional one (a stale or garbage Authorization header must not turn this into a 401). It answers only the on / off of the
  // `public: true` flags, never a limit, a weight or a version. The gateway maps /api/settings/* to /api/users/settings/*.
  r.get("/settings/public", asyncHandler(async (_req, res) => {
    const rows = await loadRows(pool, publicKeys());
    res.set("cache-control", "public, max-age=30").json({ flags: publicFlags(rows, options?.env ?? process.env) });
  }));

  // Settings every signed-in screen reads (spec 021 US7): any role, but a token is required (unlike /public). Today: the application status list.
  r.get("/settings/ui", auth(), asyncHandler(async (_req, res) => {
    const rows = await loadRows(pool, [STATUS_OPTIONS_KEY]);
    res.json(uiSettings(rows, options?.env ?? process.env));
  }));

  r.get("/settings", ...roles("admin"), asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT category,value FROM system_settings WHERE ${LEGACY_ONLY} ORDER BY category`);
    res.json({ success: true, data: Object.fromEntries(rows.map((row) => [row.category, row.value])) });
  }));

  r.put("/settings", ...roles("admin"), asyncHandler(async (req, res) => {
    const entries = Object.entries(req.body || {});
    // Checked before the first write: a dotted key must not be saved here (it would bypass the range checks and the
    // history of the runtime routes), and the call is all-or-nothing about it.
    const dotted = entries.map(([category]) => category).filter((category) => category.includes("."));
    if (dotted.length) {
      return res.status(400).json({ success: false, error: "Keys with a dot are runtime settings: use /api/settings/runtime", code: "invalid_setting", details: dotted.map((key) => ({ key, reason: "unknown_key" })) });
    }
    for (const [category, value] of entries) {
      await pool.query(
        "INSERT INTO system_settings(category,value,updated_by) VALUES($1,$2::jsonb,$3) ON CONFLICT(category) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
        [category, JSON.stringify(value), req.user.id]
      );
    }
    res.json({ success: true, message: "Settings updated successfully", data: req.body });
  }));

  const resetSettings = asyncHandler(async (req, res) => {
    if (req.params.category) await pool.query(`DELETE FROM system_settings WHERE category=$1 AND ${LEGACY_ONLY}`, [req.params.category]);
    else await pool.query(`DELETE FROM system_settings WHERE ${LEGACY_ONLY}`);
    res.json({ success: true, message: "Settings reset successfully", data: {} });
  });
  r.post("/settings/reset", ...roles("admin"), resetSettings);
  r.post("/settings/reset/:category", ...roles("admin"), resetSettings);

  // Read by the other services' runtime reader (shared/src/runtime-settings.js) every 30 s; internal token, no JWT.
  // Only keys that have a row: a service applies env / the registry default to the rest. A row without {"v": ...} is skipped.
  r.get("/internal/settings/runtime", internalAuth, asyncHandler(async (_req, res) => {
    const { rows } = await pool.query("SELECT category,value,version FROM system_settings WHERE category LIKE '%.%' ORDER BY category");
    const values = {};
    for (const row of rows) {
      if (row.value !== null && typeof row.value === "object" && Object.hasOwn(row.value, "v")) values[row.category] = { value: row.value.v, version: row.version };
    }
    res.set("cache-control", "no-store").json({ values, at: new Date().toISOString() });
  }));

  return r;
}

module.exports = { settingsRouter };
