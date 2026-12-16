// Spec 021 US6 (T041-T042): the "Danh mục kỹ năng" tab's pure helpers, its wiring in the settings page, and its vi / en texts.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { SKILL_GROUPS, SLUG_PATTERN, countDiff, describeCatalogError, diffCatalogs, matchesQuery, parseAliases } from "../../src/components/admin/settings/skill-catalog-model.js";

const content = createRequire(import.meta.url)("../../microservices/user-service/src/skill-catalog-content.js");
const text = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const locale = (lng) => JSON.parse(text(`src/i18n/locales/${lng}/adminOps.json`)).settings;
const skill = (slug, extra = {}) => ({ slug, name: slug.toUpperCase(), group: "backend", aliases: [], active: true, merged_into: null, ...extra });

test("groups and slug rule are the same as user-service's", () => {
  assert.deepEqual(SKILL_GROUPS, [...content.GROUPS]);
  assert.equal(SLUG_PATTERN.source, content.SLUG_PATTERN.source);
});

test("parseAliases splits on commas and new lines, trims and drops duplicates / empties", () => {
  assert.deepEqual(parseAliases(" nodejs, node.js\nnodejs ,, \n"), ["nodejs", "node.js"]);
});

test("matchesQuery looks at slug, name and aliases, case-insensitive; empty matches all", () => {
  const node = skill("node", { name: "Node.js", aliases: ["nodejs"] });
  assert.ok(matchesQuery(node, ""));
  assert.ok(matchesQuery(node, "NODEJS"));
  assert.ok(!matchesQuery(node, "python"));
});

test("diffCatalogs marks added / changed / retired / merged; countDiff folds merged into retired", () => {
  const published = { skills: [skill("a"), skill("b"), skill("c"), skill("d")] };
  const draft = { skills: [skill("a"), skill("b", { name: "Bee" }), skill("c", { active: false }), skill("d", { active: false, merged_into: "a" }), skill("e")] };
  const marks = diffCatalogs(published, draft);
  assert.deepEqual(Object.fromEntries(marks), { b: "changed", c: "retired", d: "merged", e: "added" });
  assert.deepEqual(countDiff(marks), { added: 1, changed: 1, retired: 2 });
  assert.deepEqual(Object.fromEntries(diffCatalogs(null, { skills: [skill("x")] })), { x: "added" });
});

test("describeCatalogError reads the server's code, request_failed otherwise", () => {
  assert.deepEqual(describeCatalogError({ response: { data: { code: "alias_conflict", details: { term: "js" } } } }), { code: "alias_conflict", details: { term: "js" } });
  assert.deepEqual(describeCatalogError(new Error("network")), { code: "request_failed", details: {} });
});

test("the settings page shows the tab as a runtime tab", () => {
  const page = text("src/pages/admin/SystemSettings.jsx");
  assert.match(page, /\{ id: "skillCatalog", icon: FiTag \}/);
  assert.match(page, /activeTab === "skillCatalog" && <SkillCatalogTab \/>/);
});

test("every text key the tab uses, every group / mark / view and every server rule code has a vi and en text", () => {
  const dir = new URL("../../src/components/admin/settings/", import.meta.url);
  const sources = readdirSync(dir).filter((name) => /^(SkillCatalog|useSkillCatalog)/.test(name)).map((name) => readFileSync(new URL(name, dir), "utf8")).join("\n");
  const used = new Set([...sources.matchAll(/"settings\.skillCatalog\.([A-Za-z_.]+[A-Za-z_])"/g)].map((match) => match[1]));
  for (const group of SKILL_GROUPS) used.add(`groups.${group}`);
  for (const mark of ["added", "changed", "retired", "merged"]) used.add(`marks.${mark}`);
  for (const view of ["published", "draft"]) used.add(`view.${view}`);
  const backend = ["content", "edit", "store"].map((name) => text(`microservices/user-service/src/skill-catalog-${name}.js`)).join("\n");
  for (const match of backend.matchAll(/(?:problem|bad)\("([a-z_]+)"/g)) used.add(`errors.${match[1]}`);
  for (const lng of ["vi", "en"]) {
    const settings = locale(lng);
    assert.equal(typeof settings.tabs.skillCatalog, "string", `${lng}: tab name`);
    for (const key of used) {
      const value = key.split(".").reduce((node, part) => node?.[part], settings.skillCatalog);
      assert.equal(typeof value, "string", `${lng}: no text for settings.skillCatalog.${key}`);
    }
  }
});
