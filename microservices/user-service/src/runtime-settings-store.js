// SQL of the runtime settings (spec 021 T012-T014): system_settings rows with a dotted category, value {"v": ...}, plus the
// append-only system_settings_history. Every write runs in ONE transaction together with its history rows (FR-005, FR-007).
const { withTransaction } = require("@jobportal/service-kit");

const COLUMNS = "category, value, version, updated_by, updated_at";
// Admin saves are rare; one transaction-level lock per writer makes "read the versions, then write" race-free (also for a key
// that has no row yet, where a row lock has nothing to hold) and removes any deadlock between two multi-key saves.
const LOCK = "SELECT pg_advisory_xact_lock(hashtext('system_settings.runtime'))";
const HISTORY = "INSERT INTO system_settings_history(key, action, old_value, new_value, changed_by, request_id) VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6)";

// Thrown inside the transaction so it rolls back; the route turns it into the 409 of the contract.
class SettingsConflict extends Error {
  constructor(details) { super("setting_conflict"); this.details = details; }
}

const json = (value) => (value === undefined ? null : JSON.stringify(value));
const byCategory = (rows) => new Map(rows.map((row) => [row.category, row]));

async function loadRows(db, keys) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM system_settings WHERE category = ANY($1::text[])`, [keys]);
  return byCategory(rows);
}

/** `changes` = [{ key, value, version }], already validated. Returns the saved rows. Throws SettingsConflict, nothing written. */
function saveChanges(pool, { changes, userId, requestId }) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    const current = await loadRows(client, changes.map((change) => change.key));
    // A key without a row is at version 0. Every stale key is reported at once, before the first write.
    const stale = [];
    for (const { key, version } of changes) {
      const now = current.get(key)?.version ?? 0;
      if (now !== version) stale.push({ key, current_version: now });
    }
    if (stale.length) throw new SettingsConflict(stale);

    const saved = [];
    for (const { key, value } of changes) saved.push(await writeRow(client, { key, value, before: current.get(key), userId, requestId }));
    return saved;
  });
}

// Writes one key (insert or version + 1) and its history row; the caller holds LOCK inside a transaction. `before` = the row as loaded, or undefined.
async function writeRow(client, { key, value, before, userId, requestId }) {
  const stored = json({ v: value });
  const { rows } = before
    ? await client.query(`UPDATE system_settings SET value=$2::jsonb, version=version+1, updated_by=$3, updated_at=now() WHERE category=$1 RETURNING ${COLUMNS}`, [key, stored, userId])
    : await client.query(`INSERT INTO system_settings(category, value, version, updated_by) VALUES ($1, $2::jsonb, 1, $3) RETURNING ${COLUMNS}`, [key, stored, userId]);
  await client.query(HISTORY, [key, "set", json(before?.value), stored, userId, requestId]);
  return rows[0];
}

/** Sets ONE key from code that runs its own transaction (publishing a skill catalog version moves `skills.catalog_version`), skipping the version check of an admin save. */
async function setValue(client, { key, value, userId, requestId }) {
  await client.query(LOCK);
  const before = (await loadRows(client, [key])).get(key);
  return writeRow(client, { key, value, before, userId, requestId });
}

/** Deletes the rows of `keys` (a key without a row is skipped: nothing to reset, no history). Returns the keys that had a row. */
function resetKeys(pool, { keys, userId, requestId }) {
  return withTransaction(pool, async (client) => {
    await client.query(LOCK);
    const { rows } = await client.query("DELETE FROM system_settings WHERE category = ANY($1::text[]) RETURNING category, value", [keys]);
    for (const row of rows) await client.query(HISTORY, [row.category, "reset", json(row.value), null, userId, requestId]);
    return rows.map((row) => row.category);
  });
}

// One page of the history, newest save first. `now()` is fixed for a whole transaction, so the rows of one save share their
// changed_at; the id keeps them in the order they were written and keeps paging stable. `key` null = every key.
const HISTORY_COLUMNS = "id, key, action, old_value, new_value, changed_by, changed_at, request_id";
async function loadHistory(db, { key, limit, offset }) {
  const [page, count] = await Promise.all([
    db.query(`SELECT ${HISTORY_COLUMNS} FROM system_settings_history WHERE ($1::text IS NULL OR key = $1) ORDER BY changed_at DESC, id ASC LIMIT $2 OFFSET $3`, [key, limit, offset]),
    db.query("SELECT count(*) AS total FROM system_settings_history WHERE ($1::text IS NULL OR key = $1)", [key]),
  ]);
  return { rows: page.rows, total: Number(count.rows[0].total) };
}

module.exports = { loadRows, saveChanges, setValue, resetKeys, loadHistory, SettingsConflict };
