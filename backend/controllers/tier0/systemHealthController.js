const os = require("os");
const fs = require("fs").promises;
const pool = require("../../db");
const { queryOne } = require("../../utils/pg");

async function tableCount(table) {
  const { data, error } = await queryOne(
    `SELECT COUNT(*)::int AS count FROM ${table}`
  );
  if (error) return 0;
  return data?.count ?? 0;
}

function sampleCpuTimes() {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    for (const value of Object.values(cpu.times)) total += value;
    idle += cpu.times.idle;
  }
  return { idle, total };
}

async function getCpuUsagePercent() {
  const start = sampleCpuTimes();
  await new Promise((resolve) => setTimeout(resolve, 250));
  const end = sampleCpuTimes();
  const idleDelta = end.idle - start.idle;
  const totalDelta = end.total - start.total;
  if (totalDelta <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(100 - (100 * idleDelta) / totalDelta)));
}

function getMemoryUsage() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  return {
    usage_percent: total > 0 ? Math.round((used / total) * 100) : 0,
    used_bytes: used,
    total_bytes: total,
  };
}

async function getDiskUsage() {
  try {
    const stats = await fs.statfs(process.cwd());
    const total = Number(stats.blocks) * Number(stats.bsize);
    const free = Number(stats.bfree) * Number(stats.bsize);
    const used = Math.max(0, total - free);
    return {
      status: "operational",
      usage_percent: total > 0 ? Math.round((used / total) * 100) : 0,
      used_bytes: used,
      total_bytes: total,
      usage_label: `${formatBytes(used)} / ${formatBytes(total)}`,
    };
  } catch (error) {
    return {
      status: "unknown",
      usage_percent: null,
      used_bytes: null,
      total_bytes: null,
      usage_label: null,
      error: error.message,
    };
  }
}

async function checkDatabase() {
  const started = Date.now();
  try {
    await pool.query("SELECT 1");
    return {
      status: "operational",
      response_time_ms: Date.now() - started,
    };
  } catch (error) {
    return {
      status: "down",
      response_time_ms: Date.now() - started,
      error: error.message,
    };
  }
}

function formatBytes(bytes) {
  if (bytes == null || Number.isNaN(bytes)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatUptime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function buildAlerts({ cpu, memory, disk, database }) {
  const alerts = [];
  const now = new Date().toISOString();

  if (database.status === "down") {
    alerts.push({
      id: "db-down",
      type: "error",
      message: `Database is unreachable${database.error ? `: ${database.error}` : ""}`,
      timestamp: now,
      severity: "high",
    });
  } else if (database.response_time_ms > 500) {
    alerts.push({
      id: "db-slow",
      type: "warning",
      message: `Database response time is elevated (${database.response_time_ms}ms)`,
      timestamp: now,
      severity: "medium",
    });
  }

  if (cpu >= 85) {
    alerts.push({
      id: "cpu-high",
      type: "warning",
      message: `CPU usage is high (${cpu}%)`,
      timestamp: now,
      severity: cpu >= 95 ? "high" : "medium",
    });
  }

  if (memory.usage_percent >= 85) {
    alerts.push({
      id: "memory-high",
      type: "warning",
      message: `Memory usage is high (${memory.usage_percent}%)`,
      timestamp: now,
      severity: memory.usage_percent >= 95 ? "high" : "medium",
    });
  }

  if (disk.status === "operational" && disk.usage_percent >= 85) {
    alerts.push({
      id: "disk-high",
      type: "warning",
      message: `Disk usage is high (${disk.usage_percent}%)`,
      timestamp: now,
      severity: disk.usage_percent >= 95 ? "high" : "medium",
    });
  }

  return alerts;
}

function scoreOverall({ cpu, memory, disk, database, alerts }) {
  if (database.status === "down") return 0;

  let score = 100;
  if (cpu >= 95) score -= 25;
  else if (cpu >= 85) score -= 15;
  else if (cpu >= 70) score -= 5;

  if (memory.usage_percent >= 95) score -= 25;
  else if (memory.usage_percent >= 85) score -= 15;
  else if (memory.usage_percent >= 70) score -= 5;

  if (disk.status === "operational") {
    if (disk.usage_percent >= 95) score -= 25;
    else if (disk.usage_percent >= 85) score -= 15;
    else if (disk.usage_percent >= 70) score -= 5;
  }

  if (database.response_time_ms > 500) score -= 10;
  else if (database.response_time_ms > 200) score -= 5;

  if (alerts.some((a) => a.severity === "high")) score -= 10;

  return Math.max(0, Math.min(100, score));
}

async function collectLiveHealth() {
  const [cpu, memory, disk, database, companiesCount, usersCount, locationsCount, jobsCount, logsCount] =
    await Promise.all([
      getCpuUsagePercent(),
      Promise.resolve(getMemoryUsage()),
      getDiskUsage(),
      checkDatabase(),
      tableCount("companies"),
      tableCount("users"),
      tableCount("locations"),
      tableCount("jobs"),
      tableCount("user_activity_log"),
    ]);

  const processMem = process.memoryUsage();
  const uptimeSeconds = process.uptime();
  const alerts = buildAlerts({ cpu, memory, disk, database });
  const overallScore = scoreOverall({ cpu, memory, disk, database, alerts });
  const overall =
    database.status === "down"
      ? "down"
      : alerts.some((a) => a.severity === "high")
        ? "degraded"
        : alerts.length
          ? "degraded"
          : "operational";

  const services = [
    {
      name: "Database",
      status: database.status,
      response_time_ms: database.response_time_ms,
      connections: {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
      },
      last_check: new Date().toISOString(),
    },
    {
      name: "API Server",
      status: "operational",
      uptime_seconds: Math.floor(uptimeSeconds),
      uptime: formatUptime(uptimeSeconds),
      heap_used: formatBytes(processMem.heapUsed),
      last_check: new Date().toISOString(),
    },
    {
      name: "Disk",
      status: disk.status === "operational" ? "operational" : "unknown",
      usage: disk.usage_label,
      usage_percent: disk.usage_percent,
      last_check: new Date().toISOString(),
    },
  ];

  return {
    cpu_usage: cpu,
    memory_usage: memory.usage_percent,
    disk_usage: disk.usage_percent,
    database_latency_ms: database.response_time_ms,
    database_connections: pool.totalCount,
    overall_score: overallScore,
    overall_status: overall,
    last_check: new Date().toISOString(),
    process_uptime_seconds: Math.floor(uptimeSeconds),
    process_uptime: formatUptime(uptimeSeconds),
    services,
    alerts,
    database_stats: {
      total_companies: companiesCount,
      total_users: usersCount,
      total_locations: locationsCount,
      total_jobs: jobsCount,
      total_logs: logsCount,
    },
    memory_detail: {
      used: formatBytes(memory.used_bytes),
      total: formatBytes(memory.total_bytes),
    },
    disk_detail: {
      used: disk.usage_label,
      status: disk.status,
    },
  };
}

// @desc    Get system health metrics
// @route   GET /tier0/system-health/metrics
// @access  Tier 0 only
exports.getSystemHealthMetrics = async (req, res) => {
  try {
    const health = await collectLiveHealth();
    res.json({
      success: true,
      data: {
        cpu_usage: health.cpu_usage,
        memory_usage: health.memory_usage,
        disk_usage: health.disk_usage,
        network_latency: health.database_latency_ms,
        database_latency_ms: health.database_latency_ms,
        database_connections: health.database_connections,
        overall_score: health.overall_score,
        overall_status: health.overall_status,
        uptime_percentage: health.overall_score,
        process_uptime: health.process_uptime,
        process_uptime_seconds: health.process_uptime_seconds,
        last_check: health.last_check,
        services: {
          database: {
            status: health.services[0].status,
            response_time: `${health.services[0].response_time_ms}ms`,
            connections: health.services[0].connections,
          },
          api_server: {
            status: health.services[1].status,
            uptime: health.services[1].uptime,
            heap_used: health.services[1].heap_used,
          },
          storage: {
            status: health.services[2].status,
            usage: health.services[2].usage,
            usage_percent: health.services[2].usage_percent,
          },
        },
        database_stats: health.database_stats,
        memory_detail: health.memory_detail,
        disk_detail: health.disk_detail,
        alerts: health.alerts,
      },
    });
  } catch (error) {
    console.error("Error fetching system health metrics:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch system health metrics",
      error: error.message,
    });
  }
};

// @desc    Get recent system alerts (threshold-based from live metrics)
// @route   GET /tier0/system-health/alerts
// @access  Tier 0 only
exports.getSystemAlerts = async (req, res) => {
  try {
    const { limit = 20 } = req.query;
    const health = await collectLiveHealth();
    res.json({
      success: true,
      data: health.alerts.slice(0, parseInt(limit, 10)),
    });
  } catch (error) {
    console.error("Error fetching system alerts:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch system alerts",
      error: error.message,
    });
  }
};

// @desc    Get system status
// @route   GET /tier0/system-health/status
// @access  Tier 0 only
exports.getSystemStatus = async (req, res) => {
  try {
    const health = await collectLiveHealth();
    res.json({
      success: true,
      data: {
        overall: health.overall_status,
        overall_score: health.overall_score,
        services: health.services.map((service) => ({
          name: service.name,
          status: service.status,
          uptime: service.uptime || null,
          response_time_ms: service.response_time_ms ?? null,
          usage: service.usage || null,
          usage_percent: service.usage_percent ?? null,
          last_check: service.last_check,
        })),
      },
    });
  } catch (error) {
    console.error("Error fetching system status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch system status",
      error: error.message,
    });
  }
};
