/**
 * Adds tax_amount to order_receipts (warehouse bill/receipt tax).
 * Run: node scripts/run_order_receipts_tax_amount_migration.js
 * Requires DATABASE_URL in .env (direct Postgres connection).
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../db');

async function runMigration() {
  try {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is not set in .env');
    }
    console.log('Adding order_receipts.tax_amount...');
    const migrationPath = path.join(
      __dirname,
      '..',
      'migrations',
      'add_order_receipts_tax_amount.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');
    await pool.query(sql);

    const { rows } = await pool.query(
      `SELECT column_name, data_type, column_default
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'order_receipts'
         AND column_name = 'tax_amount'`
    );
    if (!rows.length) {
      throw new Error('tax_amount column not found after migration');
    }
    console.log('Migration OK:', rows[0]);
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
