// Reader of the settings an admin changes on the screen (spec 021 T006, research R3).
// get(key) is synchronous: it answers from memory, so a caller that used to read process.env needs no async chain.
// Value order: the admin's value (loaded from user-service) -> the service's own env -> the registry default. A flag whose
// parent flag is off is off whatever its own value is.
// With nothing loaded (store empty, user-service down, USER_SERVICE_URL unset) the answer is exactly what the env gave
// before this module existed, so deploying it changes nothing until an admin saves a value.
const { SETTINGS_REGISTRY, getDefinition, defaultOf } = require("./settings-registry");
const { checkValue } = require("./settings-validate");

const REFRESH_MS = 30000; // a saved value reaches every service within ~30 s (+ one call), inside the 60 s of FR-004
const WARN_EVERY_MS = 60000;
const FETCH_TIMEOUT_MS = 5000;
// user-service mounts its router at /api/users; USER_SERVICE_URL is the host only (like RESUME_SERVICE_URL, JOB_SERVICE_URL).
const INTERNAL_PATH = "/api/users/internal/settings/runtime";

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const copy = (value) => (value !== null && typeof value === "object" ? structuredClone(value) : value);

// The service's own env value for a key, or undefined when it is unset / empty / not a usable number. Same reading as the
// code that used process.env: a flag is on only for the exact text "true"; `Number(text)` for limits. Text that is not a
// whole number (legacy: NaN, which silently disabled the limit) now falls through to the default.
function envValue(definition, env) {
  const raw = definition.env ? env[definition.env] : undefined;
  if (raw === undefined || raw === "") return undefined;
  if (definition.type === "bool") return raw === "true";
  if (definition.type === "int" || definition.type === "number") {
    const number = Number(raw);
    return (definition.type === "int" ? Number.isInteger(number) : Number.isFinite(number)) ? number : undefined;
  }
  return raw;
}

// Every dependency can be replaced by a test: fetchFn, now (warning throttle), env, timers, URL and token.
function createRuntimeSettings({
  fetchFn = (...args) => globalThis.fetch(...args), now = Date.now, env = process.env,
  setIntervalFn = setInterval, clearIntervalFn = clearInterval,
  intervalMs = REFRESH_MS, timeoutMs = FETCH_TIMEOUT_MS, baseUrl, token, logger,
} = {}) {
  let values = new Map(); // key -> value saved on the screen
  let log = logger; // pino-style (object, message); silent until start({ logger }) or the option gives one
  let timer = null;
  let inflight = null;
  let lastWarnAt = -Infinity;
  let idleNoted = false;

  const say = (level, object, message) => log?.[level]?.(object, message);
  function warnThrottled(object, message) {
    if (now() - lastWarnAt < WARN_EVERY_MS) return;
    lastWarnAt = now();
    say("warn", object, message);
  }

  // { value, source } with source ui | env | default | parent (parent = forced off by its parent flag).
  function describe(key) {
    const definition = getDefinition(key);
    if (!definition) throw new Error(`unknown runtime setting: ${key}`);
    if (definition.parent && !describe(definition.parent).value) return { value: false, source: "parent" };
    if (values.has(key)) return { value: copy(values.get(key)), source: "ui" };
    const fromEnv = envValue(definition, env);
    if (fromEnv !== undefined) return { value: fromEnv, source: "env" };
    return { value: defaultOf(definition), source: "default" };
  }
  const get = (key) => describe(key).value;
  const snapshot = () => Object.fromEntries(SETTINGS_REGISTRY.map((definition) => [definition.key, describe(definition.key)]));

  // Keeps only keys the registry knows with a value that passes the same check user-service applies on save.
  function accept(received) {
    const next = new Map();
    for (const [key, entry] of Object.entries(received)) {
      const definition = getDefinition(key);
      if (!definition || !isPlainObject(entry) || !Object.hasOwn(entry, "value")) continue;
      if (checkValue(definition, entry.value)) warnThrottled({ key }, "runtime setting ignored: stored value is invalid");
      else next.set(key, entry.value);
    }
    return next;
  }

  async function load() {
    const base = baseUrl ?? env.USER_SERVICE_URL;
    if (!base) return false;
    try {
      const before = snapshot();
      const response = await fetchFn(`${base.replace(/\/+$/, "")}${INTERNAL_PATH}`, {
        headers: { "x-internal-service-token": token ?? env.INTERNAL_SERVICE_TOKEN ?? "" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`user-service answered ${response.status}`);
      const body = await response.json();
      if (!isPlainObject(body?.values)) throw new Error("unexpected response: no values object");
      values = accept(body.values);
      const after = snapshot();
      for (const [key, current] of Object.entries(after)) {
        if (JSON.stringify(current.value) !== JSON.stringify(before[key].value)) say("info", { key, from: before[key].value, to: current.value, source: current.source }, "runtime setting changed");
      }
      return true;
    } catch (error) {
      warnThrottled({ err: error }, "runtime settings refresh failed; keeping the last values");
      return false;
    }
  }

  // Never rejects. One load at a time: a slow user-service cannot pile up calls.
  function refresh() {
    inflight ??= load().finally(() => { inflight = null; });
    return inflight;
  }

  // Fire-and-forget at service boot (the returned promise may be ignored). No USER_SERVICE_URL = nothing to load, no timer.
  function start({ logger: serviceLogger } = {}) {
    if (serviceLogger) log = serviceLogger;
    if (timer) return inflight ?? Promise.resolve(true); // already started
    if (!(baseUrl ?? env.USER_SERVICE_URL)) {
      if (!idleNoted) say("info", {}, "runtime settings: USER_SERVICE_URL is not set, using env / defaults only");
      idleNoted = true;
      return Promise.resolve(false);
    }
    timer = setIntervalFn(refresh, intervalMs);
    timer.unref?.(); // the timer must never keep the process (or a test run) alive
    return refresh();
  }

  function stop() {
    if (timer) clearIntervalFn(timer);
    timer = null;
  }

  // Test helper: replaces the loaded values directly ({ key: value }), as if user-service had sent them.
  function setValuesForTests(next = {}) { values = new Map(Object.entries(next)); }

  return { get, describe, refresh, start, stop, setValuesForTests, getScoringDefaults: () => get("scoring.defaults") };
}

const runtimeSettings = createRuntimeSettings();
// Effective `scoring.defaults` (copy): spec 022 reads it when it creates a criteria set.
const getScoringDefaults = () => runtimeSettings.getScoringDefaults();

module.exports = { createRuntimeSettings, runtimeSettings, getScoringDefaults, envValue, INTERNAL_PATH };
