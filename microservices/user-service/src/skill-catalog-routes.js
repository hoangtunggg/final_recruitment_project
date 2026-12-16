// Skill catalog routes of user-service (spec 021 US6, T038), mounted by settings-routes.js. The gateway maps /api/settings/* to
// /api/users/settings/*, so the admin routes live under /settings/skill-catalog (no gateway change); the internal one is read by
// interview-service with the internal token (never through the gateway), like /internal/settings/runtime.
//   GET    /settings/skill-catalog                         { published, draft, versions }                 admin
//   POST   /settings/skill-catalog/draft                   new draft = copy of the published version      admin
//   DELETE /settings/skill-catalog/draft                   throw the draft away                           admin
//   POST   /settings/skill-catalog/draft/skills            add a skill { slug, name, group, aliases? }    admin
//   PATCH  /settings/skill-catalog/draft/skills/:slug      change name / group / aliases                  admin
//   POST   /settings/skill-catalog/draft/skills/:slug/merge   { into }: aliases move to the other skill   admin
//   POST   /settings/skill-catalog/draft/skills/:slug/retire  stop using it (kept, inactive)              admin
//   POST   /settings/skill-catalog/draft/publish           the draft becomes the live version             admin
//   GET    /internal/skill-catalog/:id                     { id, status, content } of a published / retired version
// Rule failures answer { success: false, error, code, details } with the status of the rule (400 bad value, 404 unknown skill,
// 409 conflict with the data: alias_conflict names the skill that holds the alias). There is no route that deletes a skill.
const crypto = require("node:crypto");
const express = require("express");
const { roles, internalAuth, asyncHandler } = require("@jobportal/service-kit");
const defaultStore = require("./skill-catalog-store");
const edit = require("./skill-catalog-edit");

const { CatalogError } = defaultStore;

const VERSION_ID = /^[0-9a-f]{64}$/;
const iso = (value) => (value ? new Date(value).toISOString() : null);

// A version as the admin screen shows it (the whole skill list, inactive and merged skills included).
const versionView = (row) => row && ({ id: row.id, status: row.status, based_on: row.based_on, created_at: iso(row.created_at), published_at: iso(row.published_at), skills: row.content.skills });
const metaView = (row) => ({
  id: row.id, status: row.status, based_on: row.based_on, skill_count: row.skill_count, created_by: row.created_by, created_at: iso(row.created_at),
  published_by: row.published_by, published_at: iso(row.published_at),
});

// Runs the handler; a rule failure (CatalogError) becomes its own status and code, anything else goes to the error handler.
const handle = (work) => asyncHandler(async (req, res) => {
  try { await work(req, res); } catch (error) {
    if (!(error instanceof CatalogError)) throw error;
    const { code, status, ...details } = error.problem;
    res.status(status).json({ success: false, error: "Skill catalog change rejected", code, details });
  }
});

// options.store: the SQL layer (a test passes an in-memory twin; it must throw the CatalogError of skill-catalog-store.js).
function skillCatalogRouter(pool, { store = defaultStore } = {}) {
  const r = express.Router();
  const draftAnswer = (res, row, status = 200) => res.status(status).json({ success: true, data: { draft: versionView(row) } });
  const change = (work, status = 200) => handle(async (req, res) => draftAnswer(res, await store.editDraft(pool, (content) => work(content, req)), status));

  r.get("/settings/skill-catalog", ...roles("admin"), asyncHandler(async (_req, res) => {
    const { published, draft, versions } = await store.getOverview(pool);
    res.json({ success: true, data: { published: versionView(published), draft: versionView(draft), versions: versions.map(metaView) } });
  }));

  r.post("/settings/skill-catalog/draft", ...roles("admin"), handle(async (req, res) => draftAnswer(res, await store.createDraft(pool, { userId: req.user.id }), 201)));
  r.delete("/settings/skill-catalog/draft", ...roles("admin"), handle(async (_req, res) => { await store.discardDraft(pool); res.json({ success: true, data: { draft: null } }); }));

  r.post("/settings/skill-catalog/draft/skills", ...roles("admin"), change((content, req) => edit.addSkill(content, req.body), 201));
  r.patch("/settings/skill-catalog/draft/skills/:slug", ...roles("admin"), change((content, req) => edit.editSkill(content, req.params.slug, req.body)));
  r.post("/settings/skill-catalog/draft/skills/:slug/merge", ...roles("admin"), change((content, req) => edit.mergeSkill(content, req.params.slug, req.body?.into)));
  // TODO(spec 022): when the employer criteria exist, ask interview-service which open criteria use this skill and report the count here, so
  // the admin sees what retiring affects. It is a warning, not a block: nothing in this API deletes a skill, so a criteria set can always
  // still resolve the slug (and FR-018's "no hard delete of a skill in use" holds by construction). No endpoint is called for it yet.
  r.post("/settings/skill-catalog/draft/skills/:slug/retire", ...roles("admin"), change((content, req) => edit.retireSkill(content, req.params.slug)));

  r.post("/settings/skill-catalog/draft/publish", ...roles("admin"), handle(async (req, res) => {
    const requestId = req.id ?? crypto.randomUUID();
    const { id, based_on: basedOn } = await store.publishDraft(pool, { userId: req.user.id, requestId });
    req.log?.info({ event: "skill_catalog_published", version: id, based_on: basedOn, changed_by: req.user.id, request_id: requestId }, "skill catalog published");
    const { published } = await store.getOverview(pool);
    res.json({ success: true, data: { published: versionView(published) } });
  }));

  // Cacheable for ever: a published / retired version never changes. A draft id (or anything that is not a sha256) is simply not found.
  r.get("/internal/skill-catalog/:id", internalAuth, asyncHandler(async (req, res) => {
    const row = VERSION_ID.test(req.params.id) ? await store.getVersion(pool, req.params.id) : null;
    if (!row) return res.status(404).json({ success: false, error: "Skill catalog version not found" });
    res.json({ id: row.id, status: row.status, content: row.content });
  }));

  return r;
}

module.exports = { skillCatalogRouter };
