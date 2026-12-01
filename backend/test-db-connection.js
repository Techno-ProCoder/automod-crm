
require("dotenv").config();
const { Pool } = require("pg");

const connectionString = process.env.LOCAL_DATABASE_URL;

if (!connectionString) {
  console.error("LOCAL_DATABASE_URL is missing from .env");
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
});

async function testConnection() {
  try {
    const result = await pool.query(`
      SELECT
        current_database() AS database,
        current_user AS username,
        version() AS postgres_version
    `);

    console.log("DATABASE CONNECTION SUCCESSFUL!");
    console.log(result.rows[0]);
  } catch (error) {
    console.error("DATABASE CONNECTION FAILED:");
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

testConnection();
