// Stands in for pg in the settings route tests: the `system_settings` + `system_settings_history` tables and the statements of
// settings-routes.js / runtime-settings-store.js. It applies the dot filter only when the SQL text asks for it (a route that forgets
// `category NOT LIKE '%.%'` is caught), enforces UNIQUE(category) like the table, and implements BEGIN / COMMIT / ROLLBACK by
// snapshot, so "all or nothing" is observable. A statement it does not know throws: new SQL needs a line here.
//   pool.rows      Map category -> { value, version, updated_by?, updated_at? }
//   pool.history   [{ id, key, action, old_value, new_value, changed_by, changed_at, request_id }]; like now(), changed_at is the same for
//                  every row written in one transaction (and later transactions are one second later), id counts up
//   pool.calls     every { sql, params }; pool.events: "BEGIN" | "COMMIT" | "ROLLBACK" in order
//   pool.failWhen  (sql, params) => boolean: the matching statement throws (a failure in the middle of a transaction)
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function fakeSettingsPool(initial = {}) {
  const pool = { rows: new Map(Object.entries(initial)), history: [], calls: [], events: [], failWhen: null };
  let snapshot = null;
  let tick = 0; // one per transaction
  const legacyOnly = (sql) => sql.includes("category NOT LIKE '%.%'");
  const visible = (sql) => [...pool.rows].filter(([category]) => !legacyOnly(sql) || !category.includes("."));
  const row = (category) => ({ category, ...pool.rows.get(category) });

  async function query(sql, params = []) {
    pool.calls.push({ sql, params });
    if (pool.failWhen?.(sql, params)) throw new Error("injected failure");
    if (sql === "BEGIN") { tick += 1; snapshot = { rows: clone([...pool.rows]), history: clone(pool.history) }; pool.events.push(sql); return { rows: [] }; }
    if (sql === "COMMIT") { snapshot = null; pool.events.push(sql); return { rows: [] }; }
    if (sql === "ROLLBACK") {
      pool.rows = new Map(snapshot.rows); pool.history = snapshot.history; snapshot = null; pool.events.push(sql); return { rows: [] };
    }
    if (/^SELECT pg_advisory_xact_lock/.test(sql)) return { rows: [{}] };
    // legacy tab rows (system_settings.value only)
    if (/^SELECT category,value FROM system_settings/.test(sql)) return { rows: visible(sql).map(([category, r]) => ({ category, value: r.value })) };
    if (/^INSERT INTO system_settings\(category,value,updated_by\)/.test(sql)) { pool.rows.set(params[0], { value: JSON.parse(params[1]), version: 1 }); return { rowCount: 1 }; }
    if (/^DELETE FROM system_settings WHERE category NOT LIKE|^DELETE FROM system_settings WHERE category=\$1 AND/.test(sql)) {
      for (const [category] of visible(sql)) if (!sql.includes("category=$1") || category === params[0]) pool.rows.delete(category);
      return { rowCount: 1 };
    }
    // reader of the other services
    if (/^SELECT category,value,version FROM system_settings WHERE category LIKE/.test(sql)) {
      return { rows: [...pool.rows].filter(([category]) => category.includes(".")).map(([category, r]) => ({ category, ...r })) };
    }
    // runtime settings (runtime-settings-store.js)
    if (/^SELECT category, value, version, updated_by, updated_at FROM system_settings WHERE category = ANY/.test(sql)) {
      return { rows: params[0].filter((category) => pool.rows.has(category)).map(row) };
    }
    if (/^UPDATE system_settings SET value=\$2::jsonb, version=version\+1/.test(sql)) {
      const [category, value, userId] = params;
      if (!pool.rows.has(category)) return { rows: [] };
      const before = pool.rows.get(category);
      pool.rows.set(category, { ...before, value: JSON.parse(value), version: before.version + 1, updated_by: userId, updated_at: new Date() });
      return { rows: [row(category)] };
    }
    if (/^INSERT INTO system_settings\(category, value, version, updated_by\)/.test(sql)) {
      const [category, value, userId] = params;
      if (pool.rows.has(category)) throw Object.assign(new Error("duplicate key value violates unique constraint"), { code: "23505" });
      pool.rows.set(category, { value: JSON.parse(value), version: 1, updated_by: userId, updated_at: new Date() });
      return { rows: [row(category)] };
    }
    if (/^DELETE FROM system_settings WHERE category = ANY/.test(sql)) {
      const gone = params[0].filter((category) => pool.rows.has(category)).map(row);
      for (const { category } of gone) pool.rows.delete(category);
      return { rows: gone.map(({ category, value }) => ({ category, value })) };
    }
    if (/^INSERT INTO system_settings_history/.test(sql)) {
      const [key, action, oldValue, newValue, changedBy, requestId] = params;
      const id = pool.history.length ? Math.max(...pool.history.map((entry) => entry.id)) + 1 : 1;
      pool.history.push({
        id, key, action, old_value: oldValue === null ? null : JSON.parse(oldValue), new_value: newValue === null ? null : JSON.parse(newValue),
        changed_by: changedBy, changed_at: new Date(Date.UTC(2026, 0, 1) + tick * 1000), request_id: requestId,
      });
      return { rowCount: 1 };
    }
    // history screen (runtime-settings-store.js loadHistory): newest first, equal times in id order; ids are strings like pg's bigint
    const historyOf = (key) => pool.history.filter((entry) => key === null || entry.key === key);
    if (/^SELECT id, key, action, old_value, new_value, changed_by, changed_at, request_id FROM system_settings_history WHERE \(\$1::text IS NULL OR key = \$1\) ORDER BY changed_at DESC, id ASC LIMIT \$2 OFFSET \$3$/.test(sql)) {
      const [key, limit, offset] = params;
      const sorted = historyOf(key).sort((a, b) => new Date(b.changed_at) - new Date(a.changed_at) || a.id - b.id);
      return { rows: clone(sorted.slice(offset, offset + limit)).map((entry) => ({ ...entry, id: String(entry.id), changed_at: new Date(entry.changed_at) })) };
    }
    if (/^SELECT count\(\*\) AS total FROM system_settings_history WHERE \(\$1::text IS NULL OR key = \$1\)$/.test(sql)) {
      return { rows: [{ total: String(historyOf(params[0]).length) }] }; // count(*) is a bigint: pg returns it as a string
    }
    throw new Error(`unexpected SQL: ${sql}`);
  }

  pool.query = query;
  pool.connect = async () => ({ query, release() {} });
  return pool;
}

module.exports = { fakeSettingsPool };
