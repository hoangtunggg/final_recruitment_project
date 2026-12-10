// jd-hash.js: canonical jd_structured (as strict as ai-service JdStructured) and the jd_hash formula.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { canonicalJd, jdHash, jobSource, PASTED } = require("../src/cv-studio/jd-hash");

const JD = {
  title: "Backend Engineer", seniority: "senior",
  skills_required: [{ name: "Node.js", slug: "node.js" }], skills_nice_to_have: [{ name: "Go", slug: null }],
  responsibilities: ["Own services"], years_experience: { min: 3, max: null },
};
const bad = (jd) => canonicalJd(jd).error;

test("canonical value: fixed key order, unknown keys dropped, defaults filled", () => {
  const { value } = canonicalJd({ extra: 1, years_experience: { max: 5, min: 2, z: 1 }, seniority: "junior", title: "  T " });
  assert.deepEqual(Object.keys(value), ["title", "seniority", "skills_required", "skills_nice_to_have", "responsibilities", "years_experience"]);
  assert.deepEqual(value, { title: "T", seniority: "junior", skills_required: [], skills_nice_to_have: [], responsibilities: [], years_experience: { min: 2, max: 5 } });
  assert.deepEqual(canonicalJd({}).value, { title: null, seniority: null, skills_required: [], skills_nice_to_have: [], responsibilities: [], years_experience: { min: null, max: null } });
  assert.deepEqual(Object.keys(canonicalJd(JD).value.skills_required[0]), ["name", "slug"]);
});

test("strings are NFC and trimmed; array order is kept", () => {
  const { value } = canonicalJd({ ...JD, skills_required: [{ name: "é ", slug: null }, { name: "b", slug: "b" }] });
  assert.equal(value.skills_required[0].name, "é");
  assert.equal(value.skills_required[1].name, "b");
});

test("every ai-service 422 rule is rejected here with a path", () => {
  assert.match(bad(null), /jd_structured/);
  assert.match(bad({ title: "" }), /title/);
  assert.match(bad({ title: "x".repeat(121) }), /title/);
  assert.match(bad({ title: 5 }), /title/);
  assert.match(bad({ seniority: "god" }), /seniority/);
  assert.match(bad({ skills_required: "x" }), /skills_required/);
  assert.match(bad({ skills_required: [{ name: "", slug: null }] }), /skills_required\[0\]\.name/);
  assert.match(bad({ skills_required: [{ name: "x".repeat(81), slug: null }] }), /name/);
  assert.match(bad({ skills_required: [{ name: "a", slug: "Bad Slug" }] }), /slug/);
  assert.match(bad({ skills_nice_to_have: [{ name: "a", slug: "-x" }] }), /skills_nice_to_have\[0\]\.slug/);
  const many = (n) => Array.from({ length: n }, (_, i) => ({ name: `s${i}`, slug: null }));
  assert.equal(canonicalJd({ skills_required: many(12), skills_nice_to_have: many(8) }).error, undefined);
  assert.match(bad({ skills_required: many(12), skills_nice_to_have: many(9) }), /20/);
  assert.match(bad({ responsibilities: Array(11).fill("x") }), /responsibilities/);
  assert.match(bad({ responsibilities: [""] }), /responsibilities\[0\]/);
  assert.match(bad({ responsibilities: ["x".repeat(301)] }), /responsibilities\[0\]/);
  assert.match(bad({ years_experience: { min: -1, max: null } }), /years_experience\.min/);
  assert.match(bad({ years_experience: { min: 1, max: 51 } }), /years_experience\.max/);
  assert.match(bad({ years_experience: { min: 1.5, max: null } }), /years_experience\.min/);
  assert.match(bad({ years_experience: { min: 5, max: 2 } }), /years_experience/);
});

test("jd_hash is sha256 over [source, version, jd] and pins key order", () => {
  const jd = canonicalJd(JD).value;
  const expected = crypto.createHash("sha256").update(JSON.stringify(["pasted", "v1", jd]), "utf8").digest("hex");
  assert.equal(jdHash({ source: PASTED, extractorVersion: "v1", jd }), expected);
  // Regression guard: this literal changes only if the canonical key order or the formula changes.
  assert.equal(jdHash({ source: PASTED, extractorVersion: "v1", jd }), "32a89a69935290787d1a37fef43052f2b09dbb13dfaaeaefe702a64d25263cb0");
});

test("two sources never share a hash", () => {
  const jd = canonicalJd(JD).value;
  const id = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
  assert.equal(jobSource(id), "job:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  const a = jdHash({ source: jobSource(id), extractorVersion: "v1", jd });
  const b = jdHash({ source: jobSource("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"), extractorVersion: "v1", jd });
  const c = jdHash({ source: PASTED, extractorVersion: "v1", jd });
  assert.equal(new Set([a, b, c]).size, 3);
  assert.notEqual(jdHash({ source: PASTED, extractorVersion: "v2", jd }), c);
});

test("canonical defaults are real nulls: no key disappears when the value is sent as JSON", () => {
  const { value } = canonicalJd({ skills_required: [{ name: "Go" }] });
  assert.equal(
    JSON.stringify(value),
    '{"title":null,"seniority":null,"skills_required":[{"name":"Go","slug":null}],"skills_nice_to_have":[],"responsibilities":[],"years_experience":{"min":null,"max":null}}',
  );
  assert.strictEqual(value.title, null);
  assert.strictEqual(value.years_experience.min, null);
  assert.strictEqual(value.years_experience.max, null);
});
