/**
 * Verify the active DB (DB_STRATEGY) has schema + RPC parity required by the backend.
 *
 * Usage:
 *   node scripts/verify-db-parity.js
 *   DB_STRATEGY=supabase node scripts/verify-db-parity.js
 *
 * To sync schema between Supabase and local VM:
 *   1. Export from source: db-backup/vm-setup/export-public-from-supabase.ps1
 *   2. Restore on target:  db-backup/vm-setup/02-restore-on-vm.sh
 *   3. Re-run this script on each target
 */
const path = require("path");

require("dotenv").config({ path: path.join(__dirname, "../.env") });

const pool = require("../db");
const { query, queryOne } = require("../utils/pg");

const REQUIRED_TABLES = [
  "companies",
  "users",
  "staff",
  "customers",
  "jobs",
  "tiers",
  "tier_permissions",
  "stock",
  "skus",
];

const REQUIRED_FUNCTIONS = [
  "create_default_tier_permissions",
  "deduct_stock",
];

async function tableExists(name) {
  const { data, error } = await queryOne(
    `SELECT 1 AS ok
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = $1`,
    [name]
  );
  return !error && Boolean(data);
}

async function functionExists(name) {
  const { data, error } = await queryOne(
    `SELECT 1 AS ok
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = $1`,
    [name]
  );
  return !error && Boolean(data);
}

async function main() {
  console.log(`\nDB parity check (strategy: ${pool.DB_STRATEGY || process.env.DB_STRATEGY || "local"})\n`);

  let failed = false;

  for (const table of REQUIRED_TABLES) {
    const ok = await tableExists(table);
    console.log(`${ok ? "OK" : "MISSING"}  table public.${table}`);
    if (!ok) failed = true;
  }

  for (const fn of REQUIRED_FUNCTIONS) {
    const ok = await functionExists(fn);
    console.log(`${ok ? "OK" : "MISSING"}  function public.${fn}()`);
    if (!ok) failed = true;
  }

  const { data: jsonRows, error: jsonError } = await query(
    `SELECT json_build_object('tier_level', tier_level, 'tier_name', tier_name) AS row
     FROM tiers
     ORDER BY tier_level
     LIMIT 1`
  );
  if (jsonError) {
    console.log(`FAIL  json_build_object query: ${jsonError.message}`);
    failed = true;
  } else {
    console.log(`OK    json_build_object sample: ${JSON.stringify(jsonRows?.[0]?.row ?? null)}`);
  }

  const { error: rpcMetaError } = await queryOne(
    `SELECT pg_get_function_identity_arguments(p.oid) AS args
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'deduct_stock'`
  );
  if (rpcMetaError) {
    console.log(`FAIL  deduct_stock metadata: ${rpcMetaError.message}`);
    failed = true;
  } else {
    console.log("OK    deduct_stock callable via pg (metadata present)");
  }

  await pool.end();

  if (failed) {
    console.error("\nParity check failed. Sync with db-backup/vm-setup export + restore scripts.\n");
    process.exit(1);
  }

  console.log("\nParity check passed.\n");
}

main().catch(async (err) => {
  console.error("Parity check error:", err.message || err);
  try {
    await pool.end();
  } catch (_) {
    /* ignore */
  }
  process.exit(1);
});
