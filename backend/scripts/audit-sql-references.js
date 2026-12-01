const fs = require('fs');
const path = require('path');
const pool = require('../db');

const roots = ['controllers', 'routes', 'utils'];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const filename = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(filename) : filename.endsWith('.js') ? [filename] : [];
  });
}

async function main() {
  const { rows } = await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public'
  `);
  const present = new Set(rows.map((row) => row.table_name));
  const references = new Map();
  const pattern = /\b(?:FROM|JOIN|INTO|UPDATE)\s+["`]?([a-z_][a-z\d_$]*)/gi;

  for (const filename of roots.flatMap(walk)) {
    const source = fs.readFileSync(filename, 'utf8');
    for (const match of source.matchAll(pattern)) {
      const table = match[1].toLowerCase();
      if (!present.has(table)) {
        if (!references.has(table)) references.set(table, new Set());
        references.get(table).add(filename);
      }
    }
  }

  console.log('SQL identifiers referenced in application files but absent from public schema:');
  for (const [table, files] of [...references].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${table}: ${[...files].join(', ')}`);
  }
}

main().catch((error) => {
  console.error(`SQL reference audit failed: ${error.message}`);
  process.exitCode = 1;
}).finally(() => pool.end());
