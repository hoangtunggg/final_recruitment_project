// SQL test helper: an own throwaway schema with the interview-service migrations applied (twice: they are rerunnable).
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MIGRATIONS = path.join(__dirname, "../migrations");

async function createTestSchema(url, { files = ["004_cv_studio_usage.sql", "005_job_skill_extractions.sql", "006_job_skill_extractions_failed_version.sql"], max = 12 } = {}) {
  const { Pool } = require(require.resolve("pg", { paths: [require.resolve("@jobportal/service-kit")] }));
  const schema = `cvs_${crypto.randomBytes(6).toString("hex")}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, max, options: `-c search_path=${schema}` });
  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, file), "utf8");
    await pool.query(sql);
    await pool.query(sql);
  }
  const drop = async () => { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); };
  return { pool, schema, drop };
}

module.exports = { createTestSchema };
