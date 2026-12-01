/**
 * Smoke-test the active DB strategy: connection + read query + JSON aggregation.
 *
 * Usage:
 *   node scripts/smoke-test-db.js
 *   DB_STRATEGY=supabase node scripts/smoke-test-db.js
 */
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

const pool = require("../db");
const { queryOne } = require("../utils/pg");

async function main() {
  const strategy = pool.DB_STRATEGY || process.env.DB_STRATEGY || "local";
  console.log(`\nSmoke test (strategy: ${strategy})\n`);

  const { data: conn, error: connError } = await queryOne(
    "SELECT current_database() AS db, current_user AS user"
  );
  if (connError) {
    throw connError;
  }
  console.log(`Connected: ${conn.db} as ${conn.user}`);

  const { data: tier, error: tierError } = await queryOne(
    `SELECT json_build_object('tier_level', tier_level, 'tier_name', tier_name) AS row
     FROM tiers
     ORDER BY tier_level
     LIMIT 1`
  );
  if (tierError) {
    throw tierError;
  }
  console.log(`Read tiers: ${JSON.stringify(tier?.row ?? null)}`);

  const { data: fnMeta, error: fnError } = await queryOne(
    `SELECT p.proname AS name
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'deduct_stock'`
  );
  if (fnError) {
    throw fnError;
  }
  console.log(`RPC present: ${fnMeta?.name || "deduct_stock"}`);

  await pool.end();
  console.log("\nSmoke test passed.\n");
}

main().catch(async (err) => {
  console.error("Smoke test failed:", err.message || err);
  try {
    await pool.end();
  } catch (_) {
    /* ignore */
  }
  process.exit(1);
});
