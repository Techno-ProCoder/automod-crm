const path = require("path");
const { Pool } = require("pg");

require("dotenv").config({ path: path.join(__dirname, ".env") });

const DB_STRATEGY = (process.env.DB_STRATEGY || "local").toLowerCase();

function resolveConnectionString() {
  if (DB_STRATEGY === "supabase") {
    const url = process.env.SUPABASE_DB_URL;
    if (!url) {
      console.error(
        "❌ DB_STRATEGY=supabase but SUPABASE_DB_URL is missing in car_crm_backend/.env"
      );
      process.exit(1);
    }
    return url;
  }

  if (DB_STRATEGY !== "local") {
    console.error(
      `❌ Invalid DB_STRATEGY="${process.env.DB_STRATEGY}". Use "local" or "supabase".`
    );
    process.exit(1);
  }

  const url = process.env.LOCAL_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error(
      "❌ DB_STRATEGY=local but LOCAL_DATABASE_URL (or DATABASE_URL) is missing in car_crm_backend/.env"
    );
    process.exit(1);
  }
  return url;
}

function stripSslModeFromUrl(connectionString) {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete("sslmode");
    const cleaned = url.toString();
    return cleaned.endsWith("?") ? cleaned.slice(0, -1) : cleaned;
  } catch {
    return connectionString.replace(/([?&])sslmode=[^&]*&?/i, "$1").replace(/[?&]$/, "");
  }
}

function resolvePoolConfig(connectionString) {
  const needsSsl =
    DB_STRATEGY === "supabase" ||
    /sslmode=require/i.test(connectionString) ||
    /sslmode=verify-full/i.test(connectionString);

  const config = {
    connectionString: needsSsl
      ? stripSslModeFromUrl(connectionString)
      : connectionString,
  };

  if (needsSsl) {
    config.ssl = { rejectUnauthorized: false };
  }

  return config;
}

const connectionString = resolveConnectionString();
const pool = new Pool(resolvePoolConfig(connectionString));

console.log(`Using DB strategy: ${DB_STRATEGY}`);

pool
  .query("SELECT current_database() AS db, current_user AS user")
  .then(({ rows }) => {
    const row = rows[0] || {};
    console.log(
      `✅ Connected to Postgres (${row.db || "unknown"} as ${row.user || "unknown"})`
    );
    return pool.query("SELECT tier_level FROM tiers LIMIT 1");
  })
  .then(() => {
    console.log("✅ Database query test passed");
  })
  .catch((err) => {
    console.error("❌ Postgres connection error:", err.message || err);
  });

module.exports = pool;
module.exports.pool = pool;
module.exports.DB_STRATEGY = DB_STRATEGY;
