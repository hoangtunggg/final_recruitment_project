// Postgres refuses NUL in text and jsonb, and jsonb refuses lone surrogates (JSON.stringify writes them as \udXXX escapes).
// Reject such strings with a plain 400 before any SQL, so the driver never builds an error that quotes user text.
const { fail } = require("./api-error");

const NUL = String.fromCharCode(0);
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const isUnsafe = (text) => text.includes(NUL) || LONE_SURROGATE.test(text);

function hasUnsafeText(value) {
  const stack = [value];
  while (stack.length) {
    const item = stack.pop();
    if (typeof item === "string") { if (isUnsafe(item)) return true; }
    else if (Array.isArray(item)) stack.push(...item);
    else if (item && typeof item === "object") {
      for (const key of Object.keys(item)) { if (isUnsafe(key)) return true; stack.push(item[key]); }
    }
  }
  return false;
}

function requireSafeText(value) {
  if (hasUnsafeText(value)) fail(400, "invalid_document", "Text contains characters that cannot be stored");
  return value;
}

module.exports = { hasUnsafeText, requireSafeText };
