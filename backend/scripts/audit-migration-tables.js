const fs = require('fs');
const path = require('path');
const pool = require('../db');

const migrationDirectory = path.join(__dirname, '..', 'migrations');
const files = fs.readdirSync(migrationDirectory).filter((name) => name.endsWith('.sql'));

async function main() {
  const { rows } = await pool.query(`
    SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
  `);
  const present = new Set(rows.map((row) => row.table_name));
  const missing = new Map();
  const pattern = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["`]?([a-z_][a-z\d_]*)/gi;

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationDirectory, file), 'utf8');
    for (const match of sql.matchAll(pattern)) {
      const name = match[1].toLowerCase();
      if (!present.has(name)) {
        if (!missing.has(name)) missing.set(name, new Set());
        missing.get(name).add(file);
      }
    }
  }

  console.log('Tables referenced by existing migrations but absent from public schema:');
  for (const [name, sources] of [...missing].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${name}: ${[...sources].join(', ')}`);
  }
}

main().catch((error) => {
  console.error(`Migration table audit failed: ${error.message}`);
  process.exitCode = 1;
}).finally(() => pool.end());
