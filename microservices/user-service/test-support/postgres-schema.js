// A throwaway Postgres schema holding the user-service tables up to migration 003 (needs TEST_DATABASE_URL; the SQL tests skip
// without it). `drop()` removes the schema and closes both pools.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const url = process.env.TEST_DATABASE_URL;
const MIGRATIONS = path.join(__dirname, "../migrations");

async function createSchema() {
  const { Pool } = require(require.resolve("pg", { paths: [require.resolve("@jobportal/service-kit")] }));
  const schema = `us_${crypto.randomBytes(6).toString("hex")}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, max: 4, options: `-c search_path=${schema},public` });
  await pool.query(fs.readFileSync(path.join(MIGRATIONS, "001_users.sql"), "utf8").replace(/CREATE EXTENSION[^;]*;/, ""));
  const runtime = fs.readFileSync(path.join(MIGRATIONS, "003_runtime_settings.sql"), "utf8");
  await pool.query(runtime);
  await pool.query(runtime); // rerunnable
  const catalog = fs.readFileSync(path.join(MIGRATIONS, "004_skill_catalog_versions.sql"), "utf8");
  await pool.query(catalog);
  await pool.query(catalog); // rerunnable
  return { pool, drop: async () => { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); } };
}

module.exports = { url, createSchema };
