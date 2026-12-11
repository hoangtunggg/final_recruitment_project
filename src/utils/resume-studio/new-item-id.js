// New item id: `<prefix>_<uuid without dashes>` (matches the contract id pattern, 64 chars max).
export function newItemId(prefix) {
  return `${prefix}_${globalThis.crypto.randomUUID().replaceAll("-", "")}`;
}
