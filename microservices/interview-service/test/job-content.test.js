// job-content.js: which job fields feed the extractor, how they are normalised, and the content hash.
const test = require("node:test");
const assert = require("node:assert/strict");
const jc = require("../src/cv-studio/job-content");

const JOB = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", title: "Backend Engineer", description: "Build APIs for the platform team.",
  requirements: "3 years of Node.js", responsibilities: "Own services end to end", skills: "node, sql",
  contactEmail: "secret-contact@example.test", contactPhone: "0900-MARKER-PHONE", company: "Acme", salary: "1000",
  status: "active", approvalStatus: "approved", imageUrl: "a.png", updatedAt: "2026-01-01T00:00:00.000Z",
};

test("only the allowlisted fields are read; contact data never appears", () => {
  const text = jc.buildJobContent(JOB);
  assert.ok(!text.includes("secret-contact"));
  assert.ok(!text.includes("MARKER-PHONE"));
  assert.ok(!text.includes("Acme"));
  assert.deepEqual(jc.CONTENT_FIELDS, ["title", "description", "requirements", "responsibilities", "skills"]);
});

test("order and labels: unlabeled title first, empty fields skipped", () => {
  assert.equal(
    jc.buildJobContent(JOB),
    "Backend Engineer\n\nDescription:\nBuild APIs for the platform team.\n\nRequirements:\n3 years of Node.js\n\nResponsibilities:\nOwn services end to end\n\nSkills:\nnode, sql"
  );
  assert.equal(jc.buildJobContent({ title: "T", description: "  ", requirements: null }), "T");
});

test("normalisation: NFC, CRLF, trailing blanks, trim", () => {
  assert.equal(jc.normalizeField("é"), "é");
  assert.equal(jc.normalizeField("a  \r\nb\t\rc \n"), "a\nb\nc");
  assert.equal(jc.normalizeField(null), "");
  assert.equal(jc.normalizeField({ x: 1 }), "");
});

test("skills as an array or as a string give the same text", () => {
  const a = jc.buildJobContent({ ...JOB, skills: ["node", "sql"] });
  const b = jc.buildJobContent({ ...JOB, skills: "node, sql" });
  assert.equal(a, b);
});

test("length is counted in code points", () => {
  assert.equal(jc.lengthError("x".repeat(49)), "job_description_too_short");
  assert.equal(jc.lengthError("x".repeat(50)), null);
  assert.equal(jc.lengthError("x".repeat(20000)), null);
  assert.equal(jc.lengthError("x".repeat(20001)), "job_description_too_long");
  assert.equal(jc.lengthError("\u{1F600}".repeat(20000)), null); // 20 000 emoji = 40 000 UTF-16 units
  assert.equal(jc.lengthError("\u{1F600}".repeat(20001)), "job_description_too_long");
  assert.equal(jc.lengthError("\u{1F600}".repeat(49)), "job_description_too_short");
});

test("the hash is sha256 of the exact text and tracks the five fields only", () => {
  const base = jc.jobFacts(JOB).hash;
  assert.match(base, /^[0-9a-f]{64}$/);
  assert.equal(jc.contentHash("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(jc.jobFacts({ ...JOB }).hash, base);
  for (const field of jc.CONTENT_FIELDS) assert.notEqual(jc.jobFacts({ ...JOB, [field]: `${JOB[field]} changed` }).hash, base, field);
  const same = { status: "inactive", imageUrl: "b.png", contactEmail: "x@y.test", contactPhone: "1", company: "Other", salary: "9", updatedAt: "2027-01-01T00:00:00.000Z" };
  assert.equal(jc.jobFacts({ ...JOB, ...same }).hash, base);
});

test("isUsableJob needs a live status and approval", () => {
  for (const status of ["active", "Published"]) assert.equal(jc.isUsableJob({ status, approvalStatus: "approved" }), true);
  for (const status of ["inactive", "filled", "Draft", "Closed"]) assert.equal(jc.isUsableJob({ status, approvalStatus: "approved" }), false);
  for (const approvalStatus of ["pending", "rejected", undefined]) assert.equal(jc.isUsableJob({ status: "active", approvalStatus }), false);
});

test("jobFacts: id, hash, length error, usability and a validated updatedAt", () => {
  const facts = jc.jobFacts(JOB);
  assert.equal(facts.jobId, JOB.id);
  assert.equal(facts.usable, true);
  assert.equal(facts.lengthError, null);
  assert.equal(facts.updatedAt, "2026-01-01T00:00:00.000Z");
  assert.equal(jc.jobFacts({ ...JOB, updatedAt: "garbage" }).updatedAt, null);
  assert.equal(jc.jobFacts({ ...JOB, description: "", requirements: "", responsibilities: "", skills: "" }).lengthError, "job_description_too_short");
});
