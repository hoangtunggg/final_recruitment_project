// Shared helpers for the CV Studio tests (not a test file: lives outside test/ so `node --test` skips it).
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const express = require("express");
const { createPool } = require("@jobportal/service-kit");

const SECRET = "x".repeat(40);
const INTERNAL_TOKEN = "internal-test-token";
process.env.JWT_SECRET = SECRET;
process.env.INTERNAL_SERVICE_TOKEN = INTERNAL_TOKEN;

const HAS_DB = Boolean(process.env.TEST_DATABASE_URL);
const uuid = () => crypto.randomUUID();
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const identities = new Map();
let identityFixture;
let identityUsers = 0;

// The shared auth middleware now validates current account status with identity-service.
// Keep this domain test double local; never bypass account checks in production code.
async function openIdentityFixture() {
  if (!identityFixture) {
    const previousUrl = process.env.IDENTITY_SERVICE_URL;
    identityFixture = (async () => {
      const server = http.createServer((req, res) => {
        const id = req.url.match(/^\/api\/auth\/internal\/users\/([^/?]+)$/)?.[1];
        const account = identities.get(id);
        const authorized = req.headers["x-internal-service-token"] === INTERNAL_TOKEN;
        res.writeHead(!authorized ? 401 : account ? 200 : 404, { "content-type": "application/json" });
        res.end(JSON.stringify({ success: authorized && Boolean(account), data: account }));
      });
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
      return { server, previousUrl };
    })();
  }
  identityUsers++;
  return identityFixture;
}

async function closeIdentityFixture() {
  if (--identityUsers) return;
  const { server, previousUrl } = await identityFixture;
  await new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
  if (previousUrl === undefined) delete process.env.IDENTITY_SERVICE_URL;
  else process.env.IDENTITY_SERVICE_URL = previousUrl;
  identityFixture = undefined;
  identities.clear();
}

// HS256 JWT signed by hand so the tests need no direct jsonwebtoken dependency.
function token(user) {
  identities.set(user.id, { status: "active", ...user });
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ ...user, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${crypto.createHmac("sha256", SECRET).update(body).digest("base64url")}`;
}
const user = (role = "jobseeker") => ({ id: uuid(), role });

function validResume(name = "Nguyen Van A") {
  return {
    schema_version: "1.0", language: "vi",
    basics: { full_name: name, headline: null, email: null, phone: null, location: null, links: [], summary: null },
    experience: [], projects: [], education: [], skills: [], certifications: [], languages: [], awards: [], custom_sections: [],
  };
}
const EXTRACTION = { source_format: "pdf", extraction_method: "text", ocr_used: false };

// Creates an isolated schema in the database named by TEST_DATABASE_URL: every top-level migration, or only those up to
// `through` (a 3-digit prefix such as "002"), so a migration test can seed data before applying the next file.
async function createSchema({ through } = {}) {
  const schema = `cvs_${crypto.randomBytes(6).toString("hex")}`;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.DB_POOL_MAX = "10";
  const pool = createPool("resume-studio-test");
  pool.on("connect", (client) => client.query(`SET search_path TO ${schema}`));
  const admin = await pool.connect();
  try {
    // Test files run in parallel and 001 does CREATE EXTENSION: serialize the migrations across processes.
    await admin.query("SELECT pg_advisory_lock(424242)");
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.query(`SET search_path TO ${schema}, public`);
    const dir = path.join(__dirname, "..", "migrations");
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql") && (!through || f.slice(0, 3) <= through)).sort()) await admin.query(fs.readFileSync(path.join(dir, file), "utf8"));
  } finally {
    await admin.query("SELECT pg_advisory_unlock(424242)").catch(() => {});
    admin.release();
  }
  return { pool, schema, drop: async () => { await pool.query(`DROP SCHEMA ${schema} CASCADE`); await pool.end(); } };
}

// Runs one SQL file (path relative to migrations/) on the test schema. `runner: true` wraps it like shared/src/migrate.js:
// BEGIN, file, schema_migrations row, COMMIT (ROLLBACK on error); the schema needs its own schema_migrations table.
async function applySql(pool, relPath, { runner = false } = {}) {
  const sql = fs.readFileSync(path.join(__dirname, "..", "migrations", relPath), "utf8");
  const client = await pool.connect();
  try {
    if (!runner) return await client.query(sql);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(version) VALUES ($1)", [path.basename(relPath)]);
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; }
  } finally { client.release(); }
}

async function insertResume(pool, userId) {
  const id = uuid();
  await pool.query(
    "INSERT INTO resumes(id,user_id,original_name,object_key,file_size,mime_type,content_hash) VALUES($1,$2,'cv.pdf',$3,10,'application/pdf',$4)",
    [id, userId, `k/${id}`, "a".repeat(64)],
  );
  return id;
}

// Express app mounting only the studio router (same mount point as server.js: router mounted at "/").
async function startApp(router, { logger } = {}) {
  await openIdentityFixture();
  const app = express();
  if (logger) app.use((req, _res, next) => { req.log = logger; next(); });
  app.use(express.json({ limit: "6mb" }));
  app.use("/api/resumes", router);
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ success: false, error: "Server error", code: "server_error" }));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/resumes`;
  const call = async (method, url, { as, internal, body } = {}) => {
    const headers = { "content-type": "application/json" };
    if (as) headers.authorization = `Bearer ${token(as)}`;
    if (internal) headers["x-internal-service-token"] = INTERNAL_TOKEN;
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };
  return { call, close: async () => {
    await new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
    await closeIdentityFixture();
  } };
}

// Logger double that records everything it is given (fully expanded), to prove CV text never reaches the logs.
function captureLogger() {
  const lines = [];
  const record = (...args) => lines.push(require("node:util").inspect(args, { depth: 10, showHidden: true, maxStringLength: null }));
  return { lines, error: record, warn: record, info: record, debug: record, trace: record, fatal: record };
}

// Run `fn` with an env override (restored afterwards).
async function withEnv(vars, fn) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try { return await fn(); } finally { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
}

module.exports = { HAS_DB, uuid, token, user, validResume, EXTRACTION, createSchema, applySql, insertResume, startApp, captureLogger, withEnv, INTERNAL_TOKEN };
