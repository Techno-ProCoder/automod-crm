/**
 * Script to run the refunds table migration
 * Run this with: node scripts/run_refunds_migration.js
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../db');

async function runMigration() {
  try {
    console.log('🔄 Starting refunds table migration...');

    const migrationPath = path.join(__dirname, '..', 'migrations', 'create_refunds_table.sql');
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    await pool.query(migrationSQL);

    console.log('✅ Migration completed successfully!');
    console.log('✅ Refunds table created');
    console.log('✅ Refund columns added to jobs table');
    console.log('✅ Indexes created');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('Error details:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
