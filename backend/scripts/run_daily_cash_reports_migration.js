/**
 * Creates the daily_cash_reports table (fixes PGRST205 "table not found").
 * Run: node scripts/run_daily_cash_reports_migration.js
 * Requires DATABASE_URL in .env (direct Postgres connection).
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../db');

async function runMigration() {
  try {
    console.log('Creating daily_cash_reports table...');
    const migrationPath = path.join(__dirname, '..', 'migrations', 'create_daily_cash_reports.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    await pool.query(sql);
    console.log('daily_cash_reports table created (or already exists).');
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
