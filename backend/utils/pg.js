/**
 * Low-level Postgres helpers. Returns { data, error } to match prior supabase shape.
 */
const pool = require("../db");

/**
 * node-postgres serializes a JS array parameter as a Postgres ARRAY literal (`{...}`),
 * which is INVALID for `json`/`jsonb` columns (they expect a JSON string). Plain objects
 * happen to serialize as JSON, but arrays do not — so writing `stages`, `services`,
 * `assigned_staff_ids`, etc. as raw arrays fails with `invalid input syntax for type json`.
 *
 * To fix this everywhere at once (all tiers, job creation + handling), the write helpers
 * below auto-JSON.stringify object/array values that target a `json`/`jsonb` column.
 * We look up real column types from the catalog so genuine Postgres array columns
 * (int[]/text[]/uuid[], e.g. alerts.target_tiers, staff.assigned_locations) are left
 * untouched and handled natively by node-postgres.
 */
let jsonbColumnsPromise = null;

async function loadJsonbColumns() {
  const sql = `
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND data_type IN ('json', 'jsonb')`;
  const set = new Set();
  try {
    const result = await pool.query(sql);
    for (const row of result.rows) {
      set.add(`${row.table_name}.${row.column_name}`);
    }
  } catch (error) {
    // If the catalog can't be read, fall back to no-op serialization (prior behavior).
    console.error("pg.js: failed to load jsonb column metadata:", error.message || error);
  }
  return set;
}

function getJsonbColumns() {
  if (!jsonbColumnsPromise) {
    jsonbColumnsPromise = loadJsonbColumns();
  }
  return jsonbColumnsPromise;
}

/** Reset the cached jsonb column metadata (e.g. after a migration). */
function resetJsonbColumnCache() {
  jsonbColumnsPromise = null;
}

function isPlainJsonValue(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !(value instanceof Date) &&
    !Buffer.isBuffer(value)
  );
}

/**
 * Return a shallow copy of `row` with any object/array value that targets a
 * `json`/`jsonb` column converted to a JSON string. Already-stringified values and
 * values bound for non-JSON columns are left unchanged.
 */
async function serializeJsonbRow(table, row) {
  if (!row || typeof row !== "object") return row;
  const jsonbColumns = await getJsonbColumns();
  if (!jsonbColumns.size) return row;

  let changed = false;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (isPlainJsonValue(value) && jsonbColumns.has(`${table}.${key}`)) {
      out[key] = JSON.stringify(value);
      changed = true;
    } else {
      out[key] = value;
    }
  }
  return changed ? out : row;
}

function isTransientPgError(error) {
  if (!error) return false;
  const code = error.code || "";
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "ECONNREFUSED" ||
    code === "ECONNRESET" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "57P01" ||
    code === "57P03" ||
    code === "08000" ||
    code === "08003" ||
    code === "08006" ||
    msg.includes("connection terminated") ||
    msg.includes("timeout")
  );
}

async function query(sql, params = []) {
  try {
    const result = await pool.query(sql, params);
    return { data: result.rows, error: null, count: result.rowCount };
  } catch (error) {
    return { data: null, error, count: 0 };
  }
}

async function queryOne(sql, params = []) {
  const { data, error, count } = await query(sql, params);
  if (error) return { data: null, error };
  return { data: data?.[0] ?? null, error: null, count };
}

async function queryMaybeOne(sql, params = []) {
  return queryOne(sql, params);
}

async function insert(table, row, returning = "*") {
  const serializedRow = await serializeJsonbRow(table, row);
  const keys = Object.keys(serializedRow);
  const cols = keys.join(", ");
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ");
  const sql = `INSERT INTO ${table} (${cols}) VALUES (${placeholders}) RETURNING ${returning}`;
  const { data, error } = await query(sql, Object.values(serializedRow));
  if (error) return { data: null, error };
  return { data: data?.[0] ?? null, error: null };
}

async function insertMany(table, rows, returning = "*") {
  if (!rows?.length) return { data: [], error: null };
  const serializedRows = await Promise.all(
    rows.map((row) => serializeJsonbRow(table, row))
  );
  const keys = Object.keys(serializedRows[0]);
  const cols = keys.join(", ");
  const values = [];
  const tuples = serializedRows.map((row, ri) => {
    const ph = keys.map((_, ci) => `$${ri * keys.length + ci + 1}`).join(", ");
    keys.forEach((k) => values.push(row[k]));
    return `(${ph})`;
  });
  const sql = `INSERT INTO ${table} (${cols}) VALUES ${tuples.join(", ")} RETURNING ${returning}`;
  return query(sql, values);
}

/** Remap `$1`, `$2`, … in a WHERE clause so they follow SET/INSERT placeholders. */
function offsetPlaceholders(whereClause, offset) {
  return String(whereClause).replace(/\$(\d+)/g, (_, n) => `$${offset + Number(n)}`);
}

async function update(table, row, whereClause, params = [], returning = "*") {
  const serializedRow = await serializeJsonbRow(table, row);
  const keys = Object.keys(serializedRow);
  if (keys.length === 0) {
    return { data: null, error: new Error("update() requires at least one column") };
  }
  const set = keys.map((k, i) => `${k} = $${i + 1}`).join(", ");
  const where = offsetPlaceholders(whereClause, keys.length);
  const sql = `UPDATE ${table} SET ${set} WHERE ${where} RETURNING ${returning}`;
  const { data, error } = await query(sql, [...Object.values(serializedRow), ...params]);
  if (error) return { data: null, error };
  return { data, error: null };
}

async function updateOne(table, row, whereClause, params, returning = "*") {
  const res = await update(table, row, whereClause, params, returning);
  if (res.error) return res;
  return { data: Array.isArray(res.data) ? res.data[0] ?? null : res.data, error: null };
}

async function remove(table, whereClause, params, returning = "*") {
  const sql = `DELETE FROM ${table} WHERE ${whereClause} RETURNING ${returning}`;
  return query(sql, params);
}

async function upsert(table, row, conflictColumns, returning = "*") {
  const serializedRow = await serializeJsonbRow(table, row);
  const keys = Object.keys(serializedRow);
  const cols = keys.join(", ");
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(", ");
  const updates = keys
    .filter((k) => !conflictColumns.includes(k))
    .map((k) => `${k} = EXCLUDED.${k}`)
    .join(", ");
  const conflict = conflictColumns.join(", ");
  const sql = `INSERT INTO ${table} (${cols}) VALUES (${placeholders})
    ON CONFLICT (${conflict}) DO UPDATE SET ${updates}
    RETURNING ${returning}`;
  const { data, error } = await query(sql, Object.values(serializedRow));
  if (error) return { data: null, error };
  return { data: data?.[0] ?? null, error: null };
}

async function rpc(fn, args = {}) {
  const keys = Object.keys(args);
  if (keys.length === 0) {
    return query(`SELECT * FROM ${fn}()`);
  }
  // Named-arg call so parameter order matches the Postgres function signature
  const named = keys.map((k, i) => `${k} := $${i + 1}`).join(", ");
  return query(`SELECT * FROM ${fn}(${named})`, Object.values(args));
}

async function rpcOne(fn, args = {}) {
  const { data, error } = await rpc(fn, args);
  if (error) return { data: null, error };
  const row = data?.[0];
  if (!row) return { data: null, error: null };
  const vals = Object.values(row);
  return { data: vals.length === 1 ? vals[0] : row, error: null };
}

module.exports = {
  pool,
  query,
  queryOne,
  queryMaybeOne,
  insert,
  insertMany,
  update,
  updateOne,
  remove,
  upsert,
  rpc,
  rpcOne,
  isTransientPgError,
  resetJsonbColumnCache,
  serializeJsonbRow,
};
