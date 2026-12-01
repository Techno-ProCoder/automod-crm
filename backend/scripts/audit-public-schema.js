const pool = require('../db');

async function main() {
  const tables = await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  console.log(`Public tables (${tables.rowCount}): ${tables.rows.map((row) => row.table_name).join(', ')}`);

  const columns = await pool.query(`
    SELECT table_name, column_name, data_type, is_nullable, column_default
    FROM information_schema.columns WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `);
  for (const row of columns.rows) {
    console.log(`${row.table_name}|${row.column_name}|${row.data_type}|${row.is_nullable}|${row.column_default || ''}`);
  }

  const constraints = await pool.query(`
    SELECT conrelid::regclass::text AS table_name, conname, contype,
           pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    ORDER BY 1, 2
  `);
  console.log(`Constraints (${constraints.rowCount}):`);
  for (const row of constraints.rows) {
    console.log(`${row.table_name}|${row.conname}|${row.contype}|${row.definition}`);
  }
}

main().catch((error) => {
  console.error(`Schema audit failed: ${error.message}`);
  process.exitCode = 1;
}).finally(() => pool.end());
