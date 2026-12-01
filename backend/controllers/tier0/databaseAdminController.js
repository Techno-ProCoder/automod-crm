const pool = require("../../db");
const { query, queryOne, insert } = require("../../utils/pg");

const METRIC_TABLES = [
  "users",
  "companies",
  "locations",
  "staff",
  "jobs",
  "customers",
  "invoices",
  "user_activity_log",
  "bays",
  "tier_permissions",
  "tiers",
  "settings",
];

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

function pctChange(current, previous) {
  if (!previous) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function localDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function fillDailySeries(rows, days, valueKeys) {
  const map = new Map(
    (rows || []).map((r) => [String(r.day).slice(0, 10), r])
  );
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = localDayKey(d);
    const row = map.get(key) || {};
    const point = { date: key };
    for (const k of valueKeys) point[k] = Number(row[k]) || 0;
    out.push(point);
  }
  return out;
}

async function safeCount(table) {
  try {
    const { data, error } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM ${table}`
    );
    if (error) return 0;
    return data?.count ?? 0;
  } catch {
    return 0;
  }
}

async function safeDailyCounts(table, days = 14) {
  try {
    const { data, error } = await query(
      `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
              COUNT(*)::int AS count
       FROM ${table}
       WHERE created_at >= NOW() - ($1::int * INTERVAL '1 day')
       GROUP BY 1
       ORDER BY 1`,
      [days]
    );
    if (error) return [];
    return data || [];
  } catch {
    return [];
  }
}

exports.getDatabaseMetrics = async (req, res) => {
  try {
    const started = Date.now();
    await pool.query("SELECT 1");
    const dbLatencyMs = Date.now() - started;

    const [
      sizeRow,
      connRow,
      maxConnRow,
      tableCountRow,
      indexSizeRow,
      dbStatsRow,
      versionRow,
      connStates,
      topTables,
      entityCounts,
      activityDaily,
      jobsDaily,
      customersDaily,
      usersDaily,
      invoicesDaily,
      activityByModule,
      activityByType,
      activityByTypeBusiness,
    ] = await Promise.all([
      queryOne(
        `SELECT pg_database_size(current_database())::bigint AS bytes,
                pg_size_pretty(pg_database_size(current_database())) AS pretty,
                current_database() AS name`
      ),
      queryOne(
        `SELECT COUNT(*)::int AS active
         FROM pg_stat_activity
         WHERE datname = current_database()`
      ),
      queryOne(`SELECT setting::int AS max FROM pg_settings WHERE name = 'max_connections'`),
      queryOne(
        `SELECT COUNT(*)::int AS count
         FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
      ),
      queryOne(
        `SELECT COALESCE(SUM(pg_indexes_size(c.oid)), 0)::bigint AS bytes
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r'`
      ),
      queryOne(
        `SELECT
           blks_hit,
           blks_read,
           xact_commit,
           xact_rollback,
           deadlocks,
           conflicts,
           temp_files,
           temp_bytes,
           tup_returned,
           tup_fetched,
           tup_inserted,
           tup_updated,
           tup_deleted,
           numbackends
         FROM pg_stat_database
         WHERE datname = current_database()`
      ),
      queryOne(`SELECT version() AS version`),
      query(
        `SELECT COALESCE(state, 'unknown') AS state, COUNT(*)::int AS count
         FROM pg_stat_activity
         WHERE datname = current_database()
         GROUP BY 1
         ORDER BY count DESC`
      ),
      query(
        `SELECT c.relname AS name,
                COALESCE(s.n_live_tup, 0)::bigint AS records,
                pg_total_relation_size(c.oid)::bigint AS size_bytes,
                pg_size_pretty(pg_total_relation_size(c.oid)) AS size,
                COALESCE(s.n_dead_tup, 0)::bigint AS dead_tuples
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
         WHERE n.nspname = 'public' AND c.relkind = 'r'
         ORDER BY pg_total_relation_size(c.oid) DESC
         LIMIT 12`
      ),
      Promise.all(METRIC_TABLES.map(async (table) => [table, await safeCount(table)])),
      safeDailyCounts("user_activity_log", 14),
      safeDailyCounts("jobs", 14),
      safeDailyCounts("customers", 14),
      safeDailyCounts("users", 14),
      safeDailyCounts("invoices", 14),
      query(
        `SELECT COALESCE(NULLIF(TRIM(module), ''), 'unknown') AS module,
                COUNT(*)::int AS count
         FROM user_activity_log
         WHERE created_at >= NOW() - INTERVAL '14 days'
         GROUP BY 1
         ORDER BY count DESC
         LIMIT 8`
      ),
      query(
        `SELECT COALESCE(NULLIF(TRIM(UPPER(activity_type)), ''), 'UNKNOWN') AS activity_type,
                COUNT(*)::int AS count
         FROM user_activity_log
         WHERE created_at >= NOW() - INTERVAL '14 days'
         GROUP BY 1
         ORDER BY count DESC`
      ),
      query(
        `SELECT COALESCE(NULLIF(TRIM(UPPER(activity_type)), ''), 'UNKNOWN') AS activity_type,
                COUNT(*)::int AS count
         FROM user_activity_log
         WHERE created_at >= NOW() - INTERVAL '14 days'
           AND UPPER(COALESCE(activity_type, '')) NOT IN ('LOGIN', 'LOGOUT')
           AND LOWER(COALESCE(module, '')) <> 'authentication'
         GROUP BY 1
         ORDER BY count DESC`
      ),
    ]);

    const entities = Object.fromEntries(entityCounts);
    const totalRecords = Object.values(entities).reduce((sum, n) => sum + n, 0);

    const stats = dbStatsRow.data || {};
    const hits = Number(stats.blks_hit) || 0;
    const reads = Number(stats.blks_read) || 0;
    const cacheHitRatio =
      hits + reads > 0 ? Math.round((hits / (hits + reads)) * 1000) / 10 : 100;

    const activitySeries = fillDailySeries(activityDaily, 14, ["count"]);
    const jobsSeries = fillDailySeries(jobsDaily, 14, ["count"]);
    const customersSeries = fillDailySeries(customersDaily, 14, ["count"]);
    const usersSeries = fillDailySeries(usersDaily, 14, ["count"]);
    const invoicesSeries = fillDailySeries(invoicesDaily, 14, ["count"]);

    const growthDaily = jobsSeries.map((row, i) => ({
      date: row.date,
      jobs: row.count,
      customers: customersSeries[i]?.count || 0,
      users: usersSeries[i]?.count || 0,
      invoices: invoicesSeries[i]?.count || 0,
      activity: activitySeries[i]?.count || 0,
    }));

    const sumLast = (series, n) =>
      series.slice(-n).reduce((s, r) => s + (Number(r.count) || 0), 0);

    const jobs7d = sumLast(jobsSeries, 7);
    const jobsPrev7d = sumLast(jobsSeries.slice(0, 7), 7);
    const customers7d = sumLast(customersSeries, 7);
    const customersPrev7d = sumLast(customersSeries.slice(0, 7), 7);
    const activity7d = sumLast(activitySeries, 7);
    const activityPrev7d = sumLast(activitySeries.slice(0, 7), 7);
    const invoices7d = sumLast(invoicesSeries, 7);
    const invoicesPrev7d = sumLast(invoicesSeries.slice(0, 7), 7);

    const deadTuples = (topTables.data || []).reduce(
      (sum, t) => sum + (Number(t.dead_tuples) || 0),
      0
    );

    res.json({
      success: true,
      data: {
        database_name: sizeRow.data?.name || null,
        pg_version: (versionRow.data?.version || "").split(",")[0] || null,
        db_strategy: pool.DB_STRATEGY || process.env.DB_STRATEGY || "local",
        total_tables: tableCountRow.data?.count ?? 0,
        total_records: totalRecords,
        database_size: sizeRow.data?.pretty || formatBytes(sizeRow.data?.bytes),
        database_size_bytes: Number(sizeRow.data?.bytes) || 0,
        index_size: formatBytes(indexSizeRow.data?.bytes),
        index_size_bytes: Number(indexSizeRow.data?.bytes) || 0,
        active_connections: connRow.data?.active ?? 0,
        max_connections: maxConnRow.data?.max ?? null,
        cache_hit_ratio: cacheHitRatio,
        db_latency_ms: dbLatencyMs,
        dead_tuples: deadTuples,
        transactions: {
          commits: Number(stats.xact_commit) || 0,
          rollbacks: Number(stats.xact_rollback) || 0,
          deadlocks: Number(stats.deadlocks) || 0,
          conflicts: Number(stats.conflicts) || 0,
        },
        tuples: {
          returned: Number(stats.tup_returned) || 0,
          fetched: Number(stats.tup_fetched) || 0,
          inserted: Number(stats.tup_inserted) || 0,
          updated: Number(stats.tup_updated) || 0,
          deleted: Number(stats.tup_deleted) || 0,
        },
        temp: {
          files: Number(stats.temp_files) || 0,
          bytes: Number(stats.temp_bytes) || 0,
          size: formatBytes(stats.temp_bytes),
        },
        entities,
        kpis: {
          jobs_7d: jobs7d,
          jobs_7d_change: pctChange(jobs7d, jobsPrev7d),
          customers_7d: customers7d,
          customers_7d_change: pctChange(customers7d, customersPrev7d),
          invoices_7d: invoices7d,
          invoices_7d_change: pctChange(invoices7d, invoicesPrev7d),
          activity_7d: activity7d,
          activity_7d_change: pctChange(activity7d, activityPrev7d),
          connection_utilization:
            maxConnRow.data?.max > 0
              ? Math.round(((connRow.data?.active || 0) / maxConnRow.data.max) * 1000) / 10
              : 0,
        },
        charts: {
          activity_daily: activitySeries,
          growth_daily: growthDaily,
          table_sizes: (topTables.data || []).map((t) => ({
            name: t.name,
            records: Number(t.records) || 0,
            size: t.size,
            size_bytes: Number(t.size_bytes) || 0,
            dead_tuples: Number(t.dead_tuples) || 0,
          })),
          connections_by_state: (connStates.data || []).map((r) => ({
            state: r.state,
            count: Number(r.count) || 0,
          })),
          activity_by_module: (activityByModule.data || []).map((r) => ({
            module: r.module,
            count: Number(r.count) || 0,
          })),
          activity_by_type: (activityByType.data || []).map((r) => ({
            type: r.activity_type,
            count: Number(r.count) || 0,
          })),
          activity_by_type_business: (activityByTypeBusiness.data || []).map((r) => ({
            type: r.activity_type,
            count: Number(r.count) || 0,
          })),
          entity_records: METRIC_TABLES.filter((t) =>
            ["users", "staff", "jobs", "customers", "invoices", "user_activity_log", "locations", "companies"].includes(t)
          ).map((table) => ({
            name: table === "user_activity_log" ? "activity" : table,
            records: entities[table] || 0,
          })),
          tuple_ops: [
            { name: "Inserted", value: Number(stats.tup_inserted) || 0 },
            { name: "Updated", value: Number(stats.tup_updated) || 0 },
            { name: "Deleted", value: Number(stats.tup_deleted) || 0 },
          ],
        },
        tables: METRIC_TABLES.map((table) => ({
          table,
          count: entities[table] || 0,
        })),
        generated_at: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("Error fetching database metrics:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch database metrics",
      error: error.message,
    });
  }
};

exports.getTableDetails = async (req, res) => {
  try {
    const { data: rows, error } = await query(
      `SELECT c.relname AS name,
              COALESCE(s.n_live_tup, 0)::bigint AS records,
              pg_total_relation_size(c.oid)::bigint AS size_bytes,
              pg_size_pretty(pg_total_relation_size(c.oid)) AS size,
              pg_size_pretty(pg_indexes_size(c.oid)) AS index_size,
              COALESCE(s.n_dead_tup, 0)::bigint AS dead_tuples,
              GREATEST(
                s.last_vacuum,
                s.last_autovacuum,
                s.last_analyze,
                s.last_autoanalyze
              ) AS updated
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
       WHERE n.nspname = 'public' AND c.relkind = 'r'
       ORDER BY pg_total_relation_size(c.oid) DESC`
    );

    if (error) throw new Error(error.message);

    const exactCounts = await Promise.all(
      METRIC_TABLES.map(async (table) => [table, await safeCount(table)])
    );
    const exactMap = Object.fromEntries(exactCounts);

    const tableDetails = (rows || []).map((row) => ({
      name: row.name,
      records: exactMap[row.name] != null ? exactMap[row.name] : Number(row.records) || 0,
      size: row.size,
      size_bytes: Number(row.size_bytes) || 0,
      index_size: row.index_size,
      dead_tuples: Number(row.dead_tuples) || 0,
      updated: row.updated || null,
    }));

    res.json({ success: true, data: tableDetails });
  } catch (error) {
    console.error("Error fetching table details:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch table details",
      error: error.message,
    });
  }
};

exports.getRecentBackups = async (req, res) => {
  try {
    // No backup catalog is wired yet — return empty live list (no mock rows).
    res.json({
      success: true,
      data: [],
      meta: { configured: false, message: "Backup history is not configured for this environment." },
    });
  } catch (error) {
    console.error("Error fetching recent backups:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch recent backups",
      error: error.message,
    });
  }
};

exports.getRecentQueries = async (req, res) => {
  try {
    const {
      limit = 100,
      scope = "all", // all | business | auth
      activity_type,
      module,
    } = req.query;

    const take = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
    const conditions = [];
    const params = [];
    let idx = 1;

    const scopeNorm = String(scope || "all").toLowerCase();
    if (scopeNorm === "business") {
      conditions.push(
        `UPPER(COALESCE(ual.activity_type, '')) NOT IN ('LOGIN', 'LOGOUT')`
      );
      conditions.push(`LOWER(COALESCE(ual.module, '')) <> 'authentication'`);
    } else if (scopeNorm === "auth") {
      conditions.push(
        `(UPPER(COALESCE(ual.activity_type, '')) IN ('LOGIN', 'LOGOUT')
          OR LOWER(COALESCE(ual.module, '')) = 'authentication')`
      );
    }

    if (activity_type && activity_type !== "all") {
      conditions.push(`UPPER(ual.activity_type) = UPPER($${idx++})`);
      params.push(activity_type);
    }
    if (module && module !== "all") {
      conditions.push(`LOWER(ual.module) = LOWER($${idx++})`);
      params.push(module);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    params.push(take);

    const { data: activities, error } = await query(
      `SELECT ual.id, ual.activity_type, ual.module, ual.action, ual.tier_level,
              ual.created_at, ual.user_id, ual.company_id, ual.ip_address, ual.record_id,
              json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS user,
              json_build_object('id', c.id, 'name', c.name) AS company
       FROM user_activity_log ual
       LEFT JOIN users u ON u.id = ual.user_id
       LEFT JOIN companies c ON c.id = ual.company_id
       ${where}
       ORDER BY ual.created_at DESC
       LIMIT $${idx}`,
      params
    );

    if (error) throw new Error(error.message);

    const [{ data: typeRows }, { data: moduleRows }, { data: countRow }] =
      await Promise.all([
        query(
          `SELECT DISTINCT UPPER(TRIM(activity_type)) AS activity_type
           FROM user_activity_log
           WHERE activity_type IS NOT NULL AND TRIM(activity_type) <> ''
           ORDER BY 1`
        ),
        query(
          `SELECT DISTINCT LOWER(TRIM(module)) AS module
           FROM user_activity_log
           WHERE module IS NOT NULL AND TRIM(module) <> ''
           ORDER BY 1`
        ),
        queryOne(
          `SELECT COUNT(*)::int AS total FROM user_activity_log ual ${where}`,
          params.slice(0, -1)
        ),
      ]);

    const queries = (activities || []).map((activity) => {
      const type = (activity.activity_type || "UNKNOWN").toUpperCase();
      const mod = activity.module || "general";
      const act = activity.action || type.toLowerCase();
      const userLabel =
        activity.user?.name || activity.user?.email || activity.user_id || "System";
      return {
        id: activity.id,
        query: `${mod} · ${act}`,
        summary: `${userLabel} · ${type} · ${mod}${act ? ` · ${act}` : ""}`,
        activity_type: type,
        module: mod,
        action: act,
        tier_level: activity.tier_level,
        user_id: activity.user_id,
        user: activity.user,
        company: activity.company,
        ip_address: activity.ip_address,
        record_id: activity.record_id,
        execution_time: null,
        timestamp: activity.created_at,
      };
    });

    res.json({
      success: true,
      data: queries,
      meta: {
        total: countRow?.total || 0,
        returned: queries.length,
        scope: scopeNorm,
        activity_types: (typeRows || []).map((r) => r.activity_type).filter(Boolean),
        modules: (moduleRows || []).map((r) => r.module).filter(Boolean),
      },
    });
  } catch (error) {
    console.error("Error fetching recent queries:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch recent queries",
      error: error.message,
    });
  }
};

exports.exportDatabase = async (req, res) => {
  try {
    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "EXPORT",
      module: "database",
      action: "export_database",
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "Database export initiated. This feature is in development.",
      data: { status: "pending", estimated_time: "5-10 minutes" },
    });
  } catch (error) {
    console.error("Error exporting database:", error);
    res.status(500).json({
      success: false,
      message: "Failed to export database",
      error: error.message,
    });
  }
};

exports.importDatabase = async (req, res) => {
  try {
    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "IMPORT",
      module: "database",
      action: "import_database",
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "Database import feature is in development.",
      data: { status: "not_implemented" },
    });
  } catch (error) {
    console.error("Error importing database:", error);
    res.status(500).json({
      success: false,
      message: "Failed to import database",
      error: error.message,
    });
  }
};
