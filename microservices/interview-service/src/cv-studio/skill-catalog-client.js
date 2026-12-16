// The published skill catalog, as ai-service wants it with a JD extraction (spec 021 US6, T041; contract: research R8).
// What decides whether a catalog is sent: the flag `skill_catalog.enabled` (admin screen or env SKILL_CATALOG_ENABLED, off by default,
// because ai-service rejects a request field it does not know) AND a published version (setting `skills.catalog_version`, set by user-service
// when an admin publishes). The version's content comes from GET ${USER_SERVICE_URL}/api/users/internal/skill-catalog/:id with the
// internal token. A version never changes, so it is cached by id (a handful of them, newest kept).
// Resolves { catalog: { version, skills: [{ slug, name, aliases }] } } to send, { catalog: null } to send nothing (flag off, nothing
// published), { aborted: true } or { unavailable: reason }: the flag is on and a version is published but could not be read. The caller
// must NOT go on without it, or a result would be stored for a catalog it was not extracted with.
const { runtimeSettings } = require("@jobportal/service-kit");
const { readLimited, TooLarge } = require("../upstream-proxy");

const MAX_BYTES = 1048576;
const CACHE_SIZE = 4;
const VERSION_ID = /^[0-9a-f]{64}$/;
const timeoutMs = () => Number(process.env.SKILL_CATALOG_TIMEOUT_MS || 3000);

const isText = (value) => typeof value === "string" && value.length > 0;

// The active skills of a stored version as { slug, name, aliases }, or null when the body is not a catalog of that id.
function snapshotOf(id, body) {
  const skills = body?.id === id && ["published", "retired"].includes(body.status) ? body.content?.skills : null;
  if (!Array.isArray(skills)) return null;
  const active = skills.filter((skill) => skill?.active === true);
  const valid = active.every((skill) => isText(skill.slug) && isText(skill.name) && Array.isArray(skill.aliases) && skill.aliases.every(isText));
  return valid && active.length > 0 ? { version: id, skills: active.map(({ slug, name, aliases }) => ({ slug, name, aliases })) } : null;
}

const cache = new Map(); // id -> snapshot (insertion order = age)
const remember = (snapshot) => {
  cache.set(snapshot.version, snapshot);
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
};

/** Test hook: forgets the cached versions. */
const resetCatalogCache = () => cache.clear();

async function fetchSnapshot(id, { signal, requestId }) {
  const base = process.env.USER_SERVICE_URL;
  if (signal?.aborted) return { aborted: true };
  if (!base) return { unavailable: "USER_SERVICE_URL is not set" };
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs());
  signal?.addEventListener("abort", stop);
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/api/users/internal/skill-catalog/${id}`, {
      headers: { "x-internal-service-token": process.env.INTERNAL_SERVICE_TOKEN || "", ...(requestId ? { "X-Request-ID": requestId } : {}) },
      signal: controller.signal,
    });
    if (response.status !== 200) { await response.body?.cancel().catch(() => {}); return { unavailable: `status ${response.status}` }; }
    const snapshot = snapshotOf(id, JSON.parse(await readLimited(response, MAX_BYTES, controller)));
    return snapshot ? { snapshot } : { unavailable: "unexpected body" };
  } catch (error) {
    if (signal?.aborted) return { aborted: true };
    return { unavailable: error instanceof TooLarge ? "too_large" : error.name === "AbortError" ? "timeout" : "unreachable" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

async function loadCatalog({ signal, requestId } = {}) {
  if (!runtimeSettings.get("skill_catalog.enabled")) return { catalog: null };
  const id = runtimeSettings.get("skills.catalog_version");
  if (!VERSION_ID.test(id)) return { catalog: null };
  if (cache.has(id)) return { catalog: cache.get(id) };
  const out = await fetchSnapshot(id, { signal, requestId });
  if (!out.snapshot) return out;
  remember(out.snapshot);
  return { catalog: out.snapshot };
}

module.exports = { loadCatalog, resetCatalogCache, snapshotOf };
