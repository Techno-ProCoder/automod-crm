const { query, queryOne, insert } = require("../../utils/pg");

const AUDIT_LOG_SELECT = `
  SELECT ual.*,
         json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS user,
         json_build_object('id', c.id, 'name', c.name) AS company
  FROM user_activity_log ual
  LEFT JOIN users u ON u.id = ual.user_id
  LEFT JOIN companies c ON c.id = ual.company_id`;

function buildAuditFilters(filters) {
  const conditions = [];
  const params = [];
  let idx = 1;

  if (filters.user_id) {
    conditions.push(`ual.user_id = $${idx++}`);
    params.push(filters.user_id);
  }
  if (filters.company_id) {
    conditions.push(`ual.company_id = $${idx++}`);
    params.push(filters.company_id);
  }
  if (filters.location_id) {
    conditions.push(`ual.location_id = $${idx++}`);
    params.push(filters.location_id);
  }
  if (filters.activity_type) {
    conditions.push(`UPPER(ual.activity_type) = UPPER($${idx++})`);
    params.push(filters.activity_type);
  }
  if (filters.module) {
    conditions.push(`LOWER(ual.module) = LOWER($${idx++})`);
    params.push(filters.module);
  }
  if (filters.tier_level !== undefined && filters.tier_level !== "") {
    conditions.push(`ual.tier_level = $${idx++}`);
    params.push(filters.tier_level);
  }
  if (filters.start_date) {
    conditions.push(`ual.created_at >= $${idx++}`);
    params.push(filters.start_date);
  }
  if (filters.end_date) {
    conditions.push(`ual.created_at <= $${idx++}`);
    params.push(filters.end_date);
  }

  const scope = String(filters.scope || "all").toLowerCase();
  if (scope === "business") {
    conditions.push(
      `UPPER(COALESCE(ual.activity_type, '')) NOT IN ('LOGIN', 'LOGOUT')`
    );
    conditions.push(`LOWER(COALESCE(ual.module, '')) <> 'authentication'`);
  } else if (scope === "auth") {
    conditions.push(
      `(UPPER(COALESCE(ual.activity_type, '')) IN ('LOGIN', 'LOGOUT')
        OR LOWER(COALESCE(ual.module, '')) = 'authentication')`
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return { where, params };
}

// @desc    Get all audit logs with filters
// @route   GET /tier0/audit-logs
// @access  Tier 0 only
exports.getAuditLogs = async (req, res) => {
  try {
    const {
      user_id,
      company_id,
      location_id,
      activity_type,
      module,
      tier_level,
      start_date,
      end_date,
      scope = "all",
      page = 1,
      limit = 50,
    } = req.query;

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const { where, params } = buildAuditFilters({
      user_id,
      company_id,
      location_id,
      activity_type,
      module,
      tier_level,
      start_date,
      end_date,
      scope,
    });

    const countParams = [...params];
    const { data: countRow, error: countError } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM user_activity_log ual ${where}`,
      countParams
    );
    if (countError) throw countError;

    const dataParams = [...params, parseInt(limit, 10), offset];
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    const { data, error } = await query(
      `${AUDIT_LOG_SELECT} ${where}
       ORDER BY ual.created_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      dataParams
    );

    if (error) throw error;

    const count = countRow?.count || 0;

    res.json({
      success: true,
      data: data || [],
      pagination: {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total: count,
        pages: Math.ceil(count / parseInt(limit, 10)),
      },
    });
  } catch (error) {
    console.error("Error fetching audit logs:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch audit logs",
      error: error.message,
    });
  }
};

// @desc    Get single audit log entry
// @route   GET /tier0/audit-logs/:id
// @access  Tier 0 only
exports.getAuditLogById = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ual.*,
              json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'tier_level', u.tier_level) AS user,
              json_build_object('id', c.id, 'name', c.name) AS company,
              json_build_object('id', l.id, 'name', l.name) AS location
       FROM user_activity_log ual
       LEFT JOIN users u ON u.id = ual.user_id
       LEFT JOIN companies c ON c.id = ual.company_id
       LEFT JOIN locations l ON l.id = ual.location_id
       WHERE ual.id = $1`,
      [id]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Audit log entry not found",
      });
    }

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Error fetching audit log:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch audit log",
      error: error.message,
    });
  }
};

// @desc    Get audit log statistics
// @route   GET /tier0/audit-logs/stats
// @access  Tier 0 only
exports.getAuditLogStats = async (req, res) => {
  try {
    const { start_date, end_date, company_id } = req.query;

    const conditions = [];
    const params = [];
    let idx = 1;

    if (start_date) {
      conditions.push(`created_at >= $${idx++}`);
      params.push(start_date);
    }
    if (end_date) {
      conditions.push(`created_at <= $${idx++}`);
      params.push(end_date);
    }
    if (company_id) {
      conditions.push(`company_id = $${idx++}`);
      params.push(company_id);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { data, error } = await query(
      `SELECT activity_type, module, tier_level, created_at, company_id FROM user_activity_log ${where}`,
      params
    );

    if (error) throw error;

    const stats = {
      total: data?.length || 0,
      by_activity_type: {},
      by_module: {},
      by_tier: {},
      by_date: {},
    };

    data?.forEach((log) => {
      const type = String(log.activity_type || "UNKNOWN").toUpperCase();
      stats.by_activity_type[type] = (stats.by_activity_type[type] || 0) + 1;

      if (log.module) {
        stats.by_module[log.module] = (stats.by_module[log.module] || 0) + 1;
      }

      if (log.tier_level !== null && log.tier_level !== undefined) {
        const tierKey = String(log.tier_level);
        stats.by_tier[tierKey] = (stats.by_tier[tierKey] || 0) + 1;
      }

      if (log.created_at) {
        const date = new Date(log.created_at).toISOString().split("T")[0];
        stats.by_date[date] = (stats.by_date[date] || 0) + 1;
      }
    });

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error("Error fetching audit log stats:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch audit log statistics",
      error: error.message,
    });
  }
};

// @desc    Get recent activities
// @route   GET /tier0/audit-logs/recent
// @access  Tier 0 only
exports.getRecentActivities = async (req, res) => {
  try {
    const { limit = 50, company_id, scope = "all" } = req.query;
    const take = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);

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

    if (company_id) {
      conditions.push(`ual.company_id = $${idx++}`);
      params.push(company_id);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    params.push(take);

    const { data, error } = await query(
      `SELECT ual.id, ual.activity_type, ual.module, ual.action, ual.tier_level,
              ual.created_at, ual.user_id, ual.ip_address, ual.record_id,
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

    if (error) throw error;

    res.json({
      success: true,
      data: data || [],
      meta: { scope: scopeNorm, returned: (data || []).length },
    });
  } catch (error) {
    console.error("Error fetching recent activities:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch recent activities",
      error: error.message,
    });
  }
};

// @desc    Export audit logs
// @route   GET /tier0/audit-logs/export
// @access  Tier 0 only
exports.exportAuditLogs = async (req, res) => {
  try {
    const {
      user_id,
      company_id,
      activity_type,
      module,
      start_date,
      end_date,
      format = "json",
    } = req.query;

    const { where, params } = buildAuditFilters({
      user_id,
      company_id,
      activity_type,
      module,
      start_date,
      end_date,
    });

    const { data, error } = await query(
      `${AUDIT_LOG_SELECT} ${where} ORDER BY ual.created_at DESC`,
      params
    );

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "EXPORT",
      module: "audit_logs",
      action: "export",
      tier_level: 0,
    });

    if (format === "csv") {
      const headers = [
        "ID",
        "User",
        "Company",
        "Activity Type",
        "Module",
        "Action",
        "Tier Level",
        "IP Address",
        "Created At",
      ];
      const csvRows = [headers.join(",")];

      data?.forEach((log) => {
        const row = [
          log.id,
          log.user?.name || "N/A",
          log.company?.name || "N/A",
          log.activity_type,
          log.module || "N/A",
          log.action || "N/A",
          log.tier_level !== null ? log.tier_level : "N/A",
          log.ip_address || "N/A",
          log.created_at,
        ];
        csvRows.push(row.join(","));
      });

      const csv = csvRows.join("\n");

      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", "attachment; filename=audit_logs.csv");
      res.send(csv);
    } else {
      res.json({
        success: true,
        data: data || [],
        count: data?.length || 0,
        exported_at: new Date().toISOString(),
      });
    }
  } catch (error) {
    console.error("Error exporting audit logs:", error);
    res.status(500).json({
      success: false,
      message: "Failed to export audit logs",
      error: error.message,
    });
  }
};
