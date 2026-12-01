/**
 * Adds staff_schedules.email_sent_at (schedule email tracking column).
 * Run with: node scripts/run_schedule_email_migration.js
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../db');

async function runMigration() {
  try {
    console.log('🔄 Adding email_sent_at to staff_schedules...');

    const migrationPath = path.join(
      __dirname,
      '..',
      'migrations',
      'add_staff_schedules_email_sent_at.sql'
    );
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    await pool.query(migrationSQL);

    console.log('✅ Migration completed successfully!');
    console.log('✅ staff_schedules.email_sent_at is ready');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('Error details:', error);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
