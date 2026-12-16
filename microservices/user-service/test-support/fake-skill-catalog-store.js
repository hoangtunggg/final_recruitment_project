// In-memory twin of src/skill-catalog-store.js for the route tests (same methods, same rules, same CatalogError): it lets the HTTP layer be
// tested without Postgres. The SQL itself (indexes, transactions, the pointer setting) is covered by skill-catalog-sql.test.js.
const crypto = require("node:crypto");
const { CatalogError } = require("../src/skill-catalog-store");
const { canonicalize, catalogId, problem } = require("../src/skill-catalog-content");

const clone = (value) => JSON.parse(JSON.stringify(value));

/** `first` = { id, content } of the published version the store starts with (or null: nothing published yet). */
function fakeSkillCatalogStore(first = null) {
  const rows = [];
  const store = { rows, pointer: first?.id ?? "" };
  const add = (row) => rows.push({ based_on: null, created_by: null, created_at: new Date(), published_by: null, published_at: null, ...clone(row) });
  const find = (status) => rows.find((row) => row.status === status) ?? null;
  if (first) add({ id: first.id, status: "published", content: first.content, published_at: new Date() });

  store.getOverview = async () => ({ published: find("published"), draft: find("draft"), versions: rows.map((row) => ({ ...row, skill_count: row.content.skills.length })) });
  store.getVersion = async (_db, id) => rows.find((row) => row.id === id && row.status !== "draft") ?? null;
  store.createDraft = async (_db, { userId }) => {
    if (find("draft")) throw new CatalogError(problem("draft_exists", 409));
    const published = find("published");
    if (!published) throw new CatalogError(problem("no_published_version", 409));
    add({ id: `draft-${crypto.randomUUID()}`, status: "draft", content: published.content, based_on: published.id, created_by: userId });
    return find("draft");
  };
  store.editDraft = async (_db, apply) => {
    const draft = find("draft");
    if (!draft) throw new CatalogError(problem("no_draft", 409));
    const out = apply(clone(draft.content));
    if (out.error) throw new CatalogError(out.error);
    draft.content = clone(out.content);
    return draft;
  };
  store.discardDraft = async () => {
    const draft = find("draft");
    if (!draft) throw new CatalogError(problem("no_draft", 409));
    rows.splice(rows.indexOf(draft), 1);
  };
  store.publishDraft = async (_db, { userId }) => {
    const draft = find("draft");
    if (!draft) throw new CatalogError(problem("no_draft", 409));
    const id = catalogId(draft.content);
    const live = find("published");
    if (live && catalogId(live.content) === id) throw new CatalogError(problem("no_changes", 409));
    if (live) live.status = "retired";
    Object.assign(draft, { id, status: "published", content: canonicalize(draft.content), published_by: userId, published_at: new Date() });
    store.pointer = id;
    return { id, based_on: draft.based_on };
  };
  return store;
}

module.exports = { fakeSkillCatalogStore };
