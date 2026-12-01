const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

require('dotenv').config({ path: path.join(__dirname, '.env') });
const pool = require('./db');

const MIGRATION_DIR = path.join(__dirname, 'migrations', 'managed');
const EXPECTED_DATABASE = process.env.MIGRATION_EXPECTED_DATABASE || 'automod_crm_dev';
const LOCK_KEY = 20261130;

function connectionConfig() {
  const strategy = (process.env.DB_STRATEGY || 'local').toLowerCase();
  if (strategy !== 'local') throw new Error('Managed migrations are restricted to the local database strategy.');
  const connectionString = process.env.LOCAL_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('LOCAL_DATABASE_URL or DATABASE_URL is required.');
  const url = new URL(connectionString);
  return {
    host: url.hostname,
    port: url.port || '5432',
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
  };
}

function findPgDump() {
  const candidates = [
    process.env.PG_DUMP_PATH,
    'C:/Program Files/PostgreSQL/19/bin/pg_dump.exe',
    'C:/Program Files/PostgreSQL/18/bin/pg_dump.exe',
    'pg_dump',
  ].filter(Boolean);
  return candidates.find((candidate) => candidate === 'pg_dump' || fs.existsSync(candidate));
}

function createBackup(config) {
  const executable = findPgDump();
  if (!executable) throw new Error('pg_dump was not found; install PostgreSQL client tools or set PG_DUMP_PATH.');
  const backupDirectory = path.join(require('os').tmpdir(), 'automod-crm-backups');
  fs.mkdirSync(backupDirectory, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destination = path.join(backupDirectory, `${config.database}-before-migration-${timestamp}.dump`);
  const result = spawnSync(executable, [
    '-Fc', '-h', config.host, '-p', config.port, '-U', config.user,
    '-d', config.database, '-f', destination,
  ], {
    encoding: 'utf8',
    env: { ...process.env, PGPASSWORD: config.password },
    windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    try { fs.rmSync(destination, { force: true }); } catch (_) { /* best effort cleanup */ }
    throw new Error(`Database backup failed: ${result.error?.message || result.stderr || 'pg_dump returned a nonzero exit code'}`);
  }
  if (!fs.statSync(destination).size) throw new Error('Database backup completed with an empty output file.');
  return destination;
}

function loadMigrations() {
  if (!fs.existsSync(MIGRATION_DIR)) return [];
  return fs.readdirSync(MIGRATION_DIR)
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort()
    .map((name) => {
      const sql = fs.readFileSync(path.join(MIGRATION_DIR, name), 'utf8');
      if (/\b(?:DROP\s+(?:TABLE|SCHEMA)|TRUNCATE)\b/i.test(sql)) {
        throw new Error(`Unsafe destructive statement found in managed migration ${name}.`);
      }
      return { name, sql, checksum: crypto.createHash('sha256').update(sql).digest('hex') };
    });
}

async function main() {
  const config = connectionConfig();
  const { rows: identity } = await pool.query('SELECT current_database() AS database');
  if (identity[0]?.database !== EXPECTED_DATABASE || config.database !== EXPECTED_DATABASE) {
    throw new Error(`Refusing to migrate unexpected database; expected ${EXPECTED_DATABASE}.`);
  }

  const migrations = loadMigrations();
  if (!migrations.length) {
    console.log('No managed SQL migrations found.');
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1, $2)', [41872, LOCK_KEY]);
    const ledgerExists = await client.query("SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists");
    const applied = ledgerExists.rows[0].exists
      ? await client.query('SELECT name, checksum FROM public.schema_migrations')
      : { rows: [] };
    const appliedByName = new Map(applied.rows.map((row) => [row.name, row.checksum]));
    const pending = migrations.filter((migration) => {
      const oldChecksum = appliedByName.get(migration.name);
      if (oldChecksum && oldChecksum !== migration.checksum) {
        throw new Error(`Applied migration ${migration.name} has changed; add a new forward migration instead.`);
      }
      return !oldChecksum;
    });

    if (!pending.length) {
      console.log('Managed database schema is up to date.');
      return;
    }

    const backupPath = createBackup(config);
    console.log(`Pre-migration backup created at ${backupPath}`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name TEXT PRIMARY KEY,
        checksum TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    for (const migration of pending) {
      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO public.schema_migrations (name, checksum) VALUES ($1, $2)',
          [migration.name, migration.checksum],
        );
        await client.query('COMMIT');
        console.log(`Applied ${migration.name}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${migration.name} failed: ${error.message}`);
      }
    }
  } finally {
    try { await client.query('SELECT pg_advisory_unlock($1, $2)', [41872, LOCK_KEY]); } catch (_) { /* connection cleanup */ }
    client.release();
  }
}

main()
  .catch((error) => {
    console.error(`Migration runner failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
