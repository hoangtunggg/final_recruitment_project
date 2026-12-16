// v1 of the catalog built from the bundled YAML: same id as ai-service reports for the file, same term -> slug map as ai-service builds.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildV1, yamlVersion, V1_ID } = require("../scripts/seed-skill-catalog-v1");
const { matchKey, termsOf, checkContent, toSnapshot } = require("../src/skill-catalog-content");

const YAML_FILE = path.join(__dirname, "../data/skill_dictionary.v1.yaml");
const termMap = (content) => new Map(content.skills.flatMap((skill) => termsOf(skill).map((term) => [term, skill.slug])));

test("the bundled YAML is the pinned v1: its sha256 (CRLF read as LF) is the id ai-service reports as skill_dictionary_version()", () => {
  const bytes = fs.readFileSync(YAML_FILE); // LF or CRLF, depending on how git checked it out
  const lf = bytes.toString("utf8").replaceAll("\r\n", "\n");
  assert.equal(yamlVersion(bytes), V1_ID);
  assert.equal(yamlVersion(Buffer.from(lf)), V1_ID, "an LF checkout hashes the same");
  assert.equal(yamlVersion(Buffer.from(lf.replaceAll("\n", "\r\n"))), V1_ID, "a CRLF (Windows) checkout hashes the same");
  assert.equal(buildV1(bytes).id, V1_ID);
});

test("v1 has the 162 skills of the file, valid by every catalog rule, all active", () => {
  const { content } = buildV1();
  assert.equal(content.skills.length, 162);
  assert.equal(checkContent(content), null);
  assert.ok(content.skills.every((skill) => skill.active && !skill.merged_into));
  assert.equal(termMap(content).size, 431); // what ai-service's alias_to_slug holds for the same file (checked when this was written)
  assert.equal(toSnapshot(V1_ID, content).skills.length, 162);
});

// The cases of ai-service tests/test_matching_skill_normalizer.py, resolved through the v1 content instead of the file.
test("v1 resolves names like ai-service does (spring boot variants, aliases, NFD Vietnamese, digits stay text)", () => {
  const terms = termMap(buildV1().content);
  const slugOf = (name) => terms.get(matchKey(name));
  assert.deepEqual(["Spring Boot", "springboot", "spring-boot", "SPRING   BOOT"].map(slugOf), Array(4).fill("spring-boot"));
  assert.deepEqual(["Postgres", "k8s", "ReactJS", "Node.js"].map(slugOf), ["postgresql", "kubernetes", "react", "nodejs"]);
  assert.equal(slugOf("Cơ sở dữ liệu".normalize("NFD")), "database");
  assert.equal(slugOf("  Cơ   Sở  DỮ LIỆU "), "database");
  assert.equal(slugOf("Quantum Basket Weaving"), undefined);
});

test("every scalar stays a string whatever YAML would make of it, and a broken dictionary is refused", () => {
  const text = "- {slug: yes, name: 'No', category: X, group: backend, aliases: [on, 1.5, null]}\n";
  const { content } = buildV1(Buffer.from(text));
  assert.deepEqual(content.skills[0].aliases, ["1.5", "null", "on"]);
  const clash = "- {slug: a, name: A, group: backend, aliases: [x]}\n- {slug: b, name: B, group: backend, aliases: [X]}\n";
  assert.throws(() => buildV1(Buffer.from(clash)), /alias_conflict/);
  assert.throws(() => buildV1(Buffer.from("slug: a\n")), /list of skills/);
});
