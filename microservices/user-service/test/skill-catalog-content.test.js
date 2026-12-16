// The pure rules of the skill catalog: the matching key (same as ai-service), the canonical form and id, the edits and their checks.
const test = require("node:test");
const assert = require("node:assert/strict");
const { matchKey, canonicalize, catalogId, checkContent, termsOf, toSnapshot } = require("../src/skill-catalog-content");
const { addSkill, editSkill, mergeSkill, retireSkill } = require("../src/skill-catalog-edit");

const cp = (...codes) => String.fromCodePoint(...codes); // code points, not \u escapes: a few of them are line terminators
const skill = (slug, name, aliases = [], over = {}) => ({ slug, name, aliases, group: "backend", active: true, ...over });
const catalog = (...skills) => ({ skills });

// Expected values come from ai-service `skill_normalizer.match_key` (Python 3.11) run on the same inputs.
test("matchKey = match_key of ai-service: NFC, lower case, any whitespace run -> one space", () => {
  const cases = [
    ["Spring Boot", "spring boot"], ["SPRING   BOOT", "spring boot"], ["  Node.js ", "node.js"], ["C#", "c#"], ["", ""], ["   ", ""],
    [`Foo${cp(0x1c)}Bar${cp(0x1f)}Baz${cp(0x85)}Qux`, "foo bar baz qux"], // U+001C-001F and U+0085 are whitespace to Python, not to JS \s
    [`A${cp(0x3000)}B${cp(0xa0)}C${cp(0x2003)}D${cp(0x2028)}E`, "a b c d e"],
    [`${cp(0xfeff)}java`, `${cp(0xfeff)}java`], // U+FEFF is whitespace to JS \s, not to Python: it must stay
    [`ja${cp(0x200b)}va`, `ja${cp(0x200b)}va`], // zero-width space is not whitespace
    [`${cp(0x391, 0x3a3)} ${cp(0x391, 0x3a3)}`, `${cp(0x3b1, 0x3c2)} ${cp(0x3b1, 0x3c2)}`], // final sigma
    [`${cp(0x130)}stanbul`, `i${cp(0x307)}stanbul`], [`Stra${cp(0xdf)}e`, `stra${cp(0xdf)}e`],
    [`C${cp(0x1a1)} s${cp(0x1edf)} d${cp(0x1eef)} li${cp(0x1ec7)}u`, `c${cp(0x1a1)} s${cp(0x1edf)} d${cp(0x1eef)} li${cp(0x1ec7)}u`],
  ];
  for (const [input, expected] of cases) assert.equal(matchKey(input), expected, JSON.stringify(input));
  const decomposed = "Cơ sở dữ liệu".normalize("NFD");
  assert.notEqual(decomposed, "Cơ sở dữ liệu".normalize("NFC"));
  assert.equal(matchKey(decomposed), matchKey("  Cơ   Sở  DỮ LIỆU "));
});

test("canonical form: skills by slug, aliases by key without duplicates or the skill's own slug / name; the id ignores order", () => {
  const a = catalog(skill("b", "Beta", ["Zed", "alpha b", "beta", "ZED", "b"]), skill("a", "Alpha", []));
  const b = catalog(skill("a", "Alpha ", []), skill("b", " Beta", ["alpha b", "Zed"]));
  assert.deepEqual(canonicalize(a).skills.map((s) => s.slug), ["a", "b"]);
  assert.deepEqual(canonicalize(a).skills[1].aliases, ["alpha b", "Zed"]);
  assert.equal(catalogId(a), catalogId(b));
  assert.match(catalogId(a), /^[0-9a-f]{64}$/);
  assert.notEqual(catalogId(a), catalogId(catalog(...a.skills, skill("c", "Gamma"))));
});

test("rules: slug, name, group, alias shapes and the alias that two active skills would share", () => {
  const ok = catalog(skill("java", "Java", ["java core"]), skill("kotlin", "Kotlin"));
  assert.equal(checkContent(ok), null);
  const code = (content) => checkContent(content)?.code;
  assert.equal(code(catalog(skill("Java", "Java"))), "invalid_slug");
  assert.equal(code(catalog(skill("x", "  "))), "invalid_name");
  assert.equal(code(catalog(skill("x", "X", [], { group: "other" }))), "invalid_group");
  assert.equal(code(catalog(skill("x", "X", ["ok", 5]))), "invalid_alias");
  assert.equal(code(catalog(skill("x", "X"), skill("x", "Y"))), "duplicate_slug");
  assert.deepEqual(checkContent(catalog(skill("a", "A", ["shared"]), skill("b", "B", ["SHARED"]))), { code: "alias_conflict", status: 409, slug: "b", term: "shared", owner: "a" });
  assert.equal(code(catalog(skill("a", "A", ["b"]), skill("b", "B"))), "alias_conflict", "an alias equal to another skill's slug conflicts too");
  assert.equal(code(catalog(skill("a", "A", ["x"]), skill("b", "B", ["x"], { active: false, merged_into: "a" }))), undefined, "inactive skills hold no terms");
  assert.equal(code(catalog(skill("a", "A", [], { active: false, merged_into: "nope" }))), "invalid_merge");
});

test("add: a new skill is active and sorted in; a taken slug or alias is refused and names the holder", () => {
  const base = catalog(skill("java", "Java", ["java core"]));
  const added = addSkill(base, { slug: "bun", name: "Bun", group: "backend", aliases: ["bun.sh"] });
  assert.deepEqual(added.content.skills.map((s) => s.slug), ["bun", "java"]);
  assert.equal(addSkill(base, { slug: "java", name: "Other", group: "backend" }).error.code, "duplicate_slug");
  const taken = addSkill(base, { slug: "jc", name: "JC", group: "backend", aliases: ["Java  Core"] }).error;
  assert.deepEqual([taken.code, taken.status, taken.owner, taken.term], ["alias_conflict", 409, "java", "java core"]);
  assert.equal(addSkill(base, null).error.code, "invalid_request");
});

test("edit: name, group and aliases only; the slug and the active flag cannot be changed here", () => {
  const base = catalog(skill("kubernetes", "Kubernetes"), skill("docker", "Docker"));
  const done = editSkill(base, "kubernetes", { aliases: ["k8s", "kube"], name: "Kubernetes (K8s)" });
  assert.deepEqual(done.content.skills.find((s) => s.slug === "kubernetes").aliases, ["k8s", "kube"]);
  assert.equal(editSkill(base, "kubernetes", { slug: "k8s" }).error.code, "invalid_request");
  assert.equal(editSkill(base, "kubernetes", { active: false }).error.code, "invalid_request");
  assert.equal(editSkill(base, "kubernetes", {}).error.code, "invalid_request");
  assert.equal(editSkill(base, "nope", { name: "X" }).error.status, 404);
  assert.deepEqual(editSkill(base, "docker", { aliases: ["kubernetes"] }).error, { code: "alias_conflict", status: 409, slug: "docker", term: "kubernetes", owner: "kubernetes" });
  assert.deepEqual(editSkill(base, "kubernetes", { aliases: ["Docker"] }).error.owner, "docker", "the owner is the other skill whichever sorts first");
  const retired = retireSkill(base, "docker").content;
  assert.equal(editSkill(retired, "docker", { name: "D" }).error.code, "skill_inactive");
});

test("merge: A's slug, name and aliases move to B, A stays as an inactive pointer, earlier pointers follow", () => {
  const base = catalog(skill("reactjs", "ReactJS", ["react js"]), skill("react", "React", ["react.js"]), skill("old", "Old", [], { active: false, merged_into: "reactjs" }));
  const { content } = mergeSkill(base, "reactjs", "react");
  const byslug = Object.fromEntries(content.skills.map((s) => [s.slug, s]));
  assert.deepEqual(byslug.react.aliases, ["react js", "react.js", "reactjs"]);
  assert.deepEqual([byslug.reactjs.active, byslug.reactjs.merged_into, byslug.reactjs.aliases], [false, "react", []]);
  assert.equal(byslug.old.merged_into, "react", "a skill merged into A before now points at B");
  const snapshot = toSnapshot("v2", content);
  assert.deepEqual(snapshot.skills.map((s) => s.slug), ["react"]);
  assert.equal(mergeSkill(base, "react", "react").error.code, "invalid_merge");
  assert.equal(mergeSkill(base, "react", "ghost").error.status, 404);
  assert.equal(mergeSkill(content, "reactjs", "react").error.code, "skill_inactive");
});

test("retire keeps the skill (no delete): inactive, out of the snapshot, its terms free again", () => {
  const base = catalog(skill("cobol", "COBOL", ["cobol85"]), skill("java", "Java"));
  const { content } = retireSkill(base, "cobol");
  assert.equal(content.skills.length, 2);
  assert.deepEqual(toSnapshot("v2", content), { version: "v2", skills: [{ slug: "java", name: "Java", aliases: [] }] });
  assert.equal(addSkill(content, { slug: "cobol-new", name: "COBOL", group: "backend" }).error, undefined, "the retired skill's name can be used again");
  assert.equal(addSkill(content, { slug: "cobol", name: "Again", group: "backend" }).error.code, "duplicate_slug", "but its slug never");
  assert.equal(retireSkill(content, "cobol").error.code, "skill_inactive");
  assert.deepEqual(termsOf(skill("c", "C", ["c language", "ngôn ngữ c"])), ["c", "c language", "ngôn ngữ c"]);
});
