// The placeholder fields of a suggestion are plain text inputs.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

test("the placeholder <Input> declares type=\"text\"", () => {
  const source = readFileSync(new URL("../../src/components/cv-studio/SuggestionDialog.jsx", import.meta.url), "utf8");
  const tag = source.match(/<Input\b[\s\S]*?\/>/);
  assert.ok(tag, "placeholder Input found");
  assert.match(tag[0], /\btype="text"/);
});
