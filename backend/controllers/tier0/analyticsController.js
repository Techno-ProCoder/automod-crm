const { query, queryOne } = require("../../utils/pg");

async function tableCount(table, whereClause = "", params = []) {
  const { data } = await queryOne(
    `SELECT COUNT(*)::int AS count FROM ${table}${whereClause ? ` WHERE ${whereClause}` : ""}`,
    params
  );
  return data?.count || 0;
}

function pctChange(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev === 0) return cur > 0 ? 100 : 0;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function toDateKey(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function resolveDateRange(queryParams = {}) {
  const now = new Date();
  let end = queryParams.end_date ? endOfDay(queryParams.end_date) : endOfDay(now);
  let start;

  if (queryParams.start_date) {
    start = startOfDay(queryParams.start_date);
  } else {
    const range = String(queryParams.range || "30d").toLowerCase();
    const days =
      range === "7d" ? 7 : range === "90d" ? 90 : range === "1y" || range === "365d" ? 365 : 30;
    start = startOfDay(addDays(end, -(days - 1)));
  }

  const durationMs = end.getTime() - start.getTime();
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  const bucket = durationMs > 1000 * 60 * 60 * 24 * 60 ? "week" : "day";

  return {
    start,
    end,
    prevStart: startOfDay(prevStart),
    prevEnd: endOfDay(prevEnd),
    bucket,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    prevStartIso: startOfDay(prevStart).toISOString(),
    prevEndIso: endOfDay(prevEnd).toISOString(),
  };
}

function fillTimeline(rows, start, end, bucket) {
  const map = new Map(
    (rows || []).map((row) => [
      toDateKey(row.bucket_start),
      {
        revenue: Number(row.revenue) || 0,
        invoices: Number(row.invoices) || 0,
        jobs: Number(row.jobs) || 0,
      },
    ])
  );

  const points = [];
  let cursor = startOfDay(start);
  const last = startOfDay(end);
  const step = bucket === "week" ? 7 : 1;

  while (cursor <= last) {
    const key = toDateKey(cursor);
    const values = map.get(key) || { revenue: 0, invoices: 0, jobs: 0 };
    points.push({
      date: key,
      label:
        bucket === "week"
          ? `Week of ${cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
          : cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      revenue: values.revenue,
      invoices: values.invoices,
      jobs: values.jobs,
    });
    cursor = addDays(cursor, step);
  }

  return points;
}

async function sumPaidRevenue(startIso, endIso, companyId = null) {
  const params = [startIso, endIso];
  let companyFilter = "";
  if (companyId) {
    params.push(companyId);
    companyFilter = ` AND company_id = $${params.length}`;
  }

  const { data } = await queryOne(
    `SELECT COALESCE(SUM(total), 0)::float AS revenue,
            COUNT(*)::int AS invoice_count
     FROM invoices
     WHERE status = 'paid'
       AND COALESCE(paid_date::timestamptz, created_at) >= $1::timestamptz
       AND COALESCE(paid_date::timestamptz, created_at) <= $2::timestamptz
       ${companyFilter}`,
    params
  );

  return {
    revenue: Number(data?.revenue) || 0,
    invoice_count: Number(data?.invoice_count) || 0,
  };
}

async function countJobsInRange(startIso, endIso, companyId = null) {
  const params = [startIso, endIso];
  let companyFilter = "";
  if (companyId) {
    params.push(companyId);
    companyFilter = ` AND company_id = $${params.length}`;
  }
  return tableCount(
    "jobs",
    `created_at >= $1::timestamptz AND created_at <= $2::timestamptz${companyFilter}`,
    params
  );
}

// @desc    Get system-wide dashboard statistics
// @route   GET /tier0/analytics/dashboard
// @access  Tier 0 only
exports.getDashboardStats = async (req, res) => {
  try {
    const range = resolveDateRange(req.query);
    const companyId = req.query.company_id || null;
    const companyWhere = companyId ? "company_id = $1" : "";
    const companyParams = companyId ? [companyId] : [];

    const [
      companiesCount,
      locationsCount,
      usersCount,
      activeUsersCount,
      staffCount,
      jobsCount,
      customersCount,
      activeJobsCount,
      currentRevenue,
      previousRevenue,
      currentJobs,
      previousJobs,
    ] = await Promise.all([
      companyId
        ? tableCount("companies", "id = $1", [companyId])
        : tableCount("companies"),
      tableCount("locations", companyWhere, companyParams),
      tableCount("users", companyWhere, companyParams),
      companyId
        ? tableCount("users", "status = $1 AND company_id = $2", ["active", companyId])
        : tableCount("users", "status = $1", ["active"]),
      tableCount("staff", companyWhere, companyParams),
      tableCount("jobs", companyWhere, companyParams),
      tableCount("customers", companyWhere, companyParams),
      companyId
        ? tableCount("jobs", "status = ANY($1) AND company_id = $2", [
            ["pending", "in_progress"],
            companyId,
          ])
        : tableCount("jobs", "status = ANY($1)", [["pending", "in_progress"]]),
      sumPaidRevenue(range.startIso, range.endIso, companyId),
      sumPaidRevenue(range.prevStartIso, range.prevEndIso, companyId),
      countJobsInRange(range.startIso, range.endIso, companyId),
      countJobsInRange(range.prevStartIso, range.prevEndIso, companyId),
    ]);

    const { data: activeCompanies } = await query(
      companyId
        ? "SELECT id FROM companies WHERE is_active = true AND id = $1"
        : "SELECT id FROM companies WHERE is_active = true",
      companyId ? [companyId] : []
    );

    const { data: jobStatusRows, error: jobsError } = await query(
      companyId
        ? `SELECT status, COUNT(*)::int AS count FROM jobs WHERE company_id = $1 GROUP BY status`
        : `SELECT status, COUNT(*)::int AS count FROM jobs GROUP BY status`,
      companyId ? [companyId] : []
    );
    if (jobsError) throw jobsError;

    const jobStatusCounts = {
      pending: 0,
      in_progress: 0,
      completed: 0,
      cancelled: 0,
      delayed: 0,
    };
    jobStatusRows?.forEach((row) => {
      if (Object.prototype.hasOwnProperty.call(jobStatusCounts, row.status)) {
        jobStatusCounts[row.status] = row.count;
      }
    });

    const avgJobValue =
      currentRevenue.invoice_count > 0
        ? currentRevenue.revenue / currentRevenue.invoice_count
        : 0;
    const prevAvg =
      previousRevenue.invoice_count > 0
        ? previousRevenue.revenue / previousRevenue.invoice_count
        : 0;

    res.json({
      success: true,
      data: {
        companies: {
          total: companiesCount,
          active: activeCompanies?.length || 0,
        },
        locations: locationsCount,
        users: usersCount,
        active_users: activeUsersCount,
        staff: staffCount,
        jobs: {
          total: jobsCount,
          active: activeJobsCount,
          in_range: currentJobs,
          by_status: jobStatusCounts,
        },
        customers: customersCount,
        revenue: {
          total: currentRevenue.revenue,
          previous: previousRevenue.revenue,
          growth: pctChange(currentRevenue.revenue, previousRevenue.revenue),
          invoice_count: currentRevenue.invoice_count,
          avg_job_value: avgJobValue,
          avg_job_value_growth: pctChange(avgJobValue, prevAvg),
        },
        jobs_growth: pctChange(currentJobs, previousJobs),
        users_growth: 0,
        company_id: companyId,
        range: {
          start: range.startIso,
          end: range.endIso,
          previous_start: range.prevStartIso,
          previous_end: range.prevEndIso,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch dashboard statistics",
      error: error.message,
    });
  }
};

// @desc    Get revenue analytics (system-wide)
// @route   GET /tier0/analytics/revenue
// @access  Tier 0 only
exports.getRevenueAnalytics = async (req, res) => {
  try {
    const { company_id } = req.query;
    const range = resolveDateRange(req.query);
    const params = [range.startIso, range.endIso];
    let companyFilter = "";
    if (company_id) {
      params.push(company_id);
      companyFilter = ` AND company_id = $${params.length}`;
    }

    const trunc = range.bucket === "week" ? "week" : "day";

    const [{ data: invoices, error }, { data: timelineRows, error: timelineError }, currentPaid, previousPaid] =
      await Promise.all([
        query(
          `SELECT id, total, paid_date, company_id, status, created_at
           FROM invoices
           WHERE created_at >= $1::timestamptz
             AND created_at <= $2::timestamptz
             ${companyFilter}`,
          params
        ),
        query(
          `SELECT date_trunc('${trunc}', COALESCE(paid_date::timestamptz, created_at)) AS bucket_start,
                  COALESCE(SUM(total), 0)::float AS revenue,
                  COUNT(*)::int AS invoices
           FROM invoices
           WHERE status = 'paid'
             AND COALESCE(paid_date::timestamptz, created_at) >= $1::timestamptz
             AND COALESCE(paid_date::timestamptz, created_at) <= $2::timestamptz
             ${companyFilter}
           GROUP BY 1
           ORDER BY 1`,
          params
        ),
        sumPaidRevenue(range.startIso, range.endIso, company_id || null),
        sumPaidRevenue(range.prevStartIso, range.prevEndIso, company_id || null),
      ]);

    if (error) throw error;
    if (timelineError) throw timelineError;

    const { data: jobsTimeline } = await query(
      `SELECT date_trunc('${trunc}', created_at) AS bucket_start,
              COUNT(*)::int AS jobs
       FROM jobs
       WHERE created_at >= $1::timestamptz
         AND created_at <= $2::timestamptz
         ${companyFilter}
       GROUP BY 1
       ORDER BY 1`,
      params
    );

    const jobsMap = new Map(
      (jobsTimeline || []).map((row) => [toDateKey(row.bucket_start), Number(row.jobs) || 0])
    );
    const mergedTimelineRows = (timelineRows || []).map((row) => ({
      ...row,
      jobs: jobsMap.get(toDateKey(row.bucket_start)) || 0,
    }));
    for (const [key, jobs] of jobsMap.entries()) {
      if (!mergedTimelineRows.find((row) => toDateKey(row.bucket_start) === key)) {
        mergedTimelineRows.push({
          bucket_start: key,
          revenue: 0,
          invoices: 0,
          jobs,
        });
      }
    }

    const metrics = {
      total_revenue: 0,
      paid_revenue: 0,
      pending_revenue: 0,
      partial_revenue: 0,
      refunded_revenue: 0,
      invoice_count: invoices?.length || 0,
      by_status: {},
    };

    invoices?.forEach((invoice) => {
      const total = parseFloat(invoice.total) || 0;
      metrics.total_revenue += total;
      metrics.by_status[invoice.status] = (metrics.by_status[invoice.status] || 0) + total;

      if (invoice.status === "paid") metrics.paid_revenue += total;
      else if (invoice.status === "partial") metrics.partial_revenue += total;
      else if (invoice.status === "refunded") metrics.refunded_revenue += total;
      else metrics.pending_revenue += total;
    });

    const timeline =
      range.bucket === "day"
        ? fillTimeline(mergedTimelineRows, range.start, range.end, range.bucket)
        : (mergedTimelineRows || [])
            .sort((a, b) => new Date(a.bucket_start) - new Date(b.bucket_start))
            .map((row) => {
              const d = new Date(row.bucket_start);
              return {
                date: toDateKey(d),
                label: `Week of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
                revenue: Number(row.revenue) || 0,
                invoices: Number(row.invoices) || 0,
                jobs: Number(row.jobs) || 0,
              };
            });

    const daySpan = Math.max(
      1,
      Math.ceil((range.end.getTime() - range.start.getTime()) / (1000 * 60 * 60 * 24)) + 1
    );
    const dailyAverage = currentPaid.revenue / daySpan;

    res.json({
      success: true,
      data: {
        ...metrics,
        paid_revenue: currentPaid.revenue,
        growth: pctChange(currentPaid.revenue, previousPaid.revenue),
        previous_paid_revenue: previousPaid.revenue,
        daily_average: dailyAverage,
        timeline,
        range: {
          start: range.startIso,
          end: range.endIso,
          bucket: range.bucket,
        },
      },
    });
  } catch (error) {
    console.error("Error fetching revenue analytics:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch revenue analytics",
      error: error.message,
    });
  }
};

// @desc    Get company performance comparison
// @route   GET /tier0/analytics/company-performance
// @access  Tier 0 only
exports.getCompanyPerformance = async (req, res) => {
  try {
    const range = resolveDateRange(req.query);
    const companyId = req.query.company_id || null;
    const { data: companies, error: companiesError } = await query(
      companyId
        ? "SELECT id, name, is_active FROM companies WHERE id = $1"
        : "SELECT id, name, is_active FROM companies",
      companyId ? [companyId] : []
    );
    if (companiesError) throw companiesError;

    if (!companies || companies.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const performanceData = await Promise.all(
      companies.map(async (company) => {
        const [
          locationsCount,
          usersCount,
          jobsCount,
          jobsInRange,
          currentPaid,
          previousPaid,
        ] = await Promise.all([
          tableCount("locations", "company_id = $1", [company.id]),
          tableCount("users", "company_id = $1", [company.id]),
          tableCount("jobs", "company_id = $1", [company.id]),
          countJobsInRange(range.startIso, range.endIso, company.id),
          sumPaidRevenue(range.startIso, range.endIso, company.id),
          sumPaidRevenue(range.prevStartIso, range.prevEndIso, company.id),
        ]);

        return {
          company_id: company.id,
          company_name: company.name,
          is_active: company.is_active,
          locations: locationsCount,
          users: usersCount,
          jobs: jobsCount,
          jobs_in_range: jobsInRange,
          total_revenue: currentPaid.revenue,
          paid_revenue: currentPaid.revenue,
          previous_revenue: previousPaid.revenue,
          growth: pctChange(currentPaid.revenue, previousPaid.revenue),
        };
      })
    );

    performanceData.sort((a, b) => b.total_revenue - a.total_revenue);

    res.json({
      success: true,
      data: performanceData,
      range: {
        start: range.startIso,
        end: range.endIso,
      },
    });
  } catch (error) {
    console.error("Error fetching company performance:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch company performance",
      error: error.message,
    });
  }
};

// @desc    Get location rankings
// @route   GET /tier0/analytics/location-rankings
// @access  Tier 0 only
exports.getLocationRankings = async (req, res) => {
  try {
    const { company_id, metric = "revenue" } = req.query;
    const range = resolveDateRange(req.query);

    const conditions = [];
    const params = [];
    if (company_id) {
      conditions.push("l.company_id = $1");
      params.push(company_id);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const { data: locations, error } = await query(
      `SELECT l.id, l.name, l.company_id, l.is_active,
              json_build_object('id', c.id, 'name', c.name) AS company
       FROM locations l
       LEFT JOIN companies c ON c.id = l.company_id
       ${where}`,
      params
    );

    if (error) throw error;

    if (!locations || locations.length === 0) {
      return res.json({ success: true, data: [], metric });
    }

    const rankingsData = await Promise.all(
      locations.map(async (location) => {
        const [jobsCount, staffCount, { data: revenueRow }] = await Promise.all([
          tableCount(
            "jobs",
            "location_id = $1 AND created_at >= $2::timestamptz AND created_at <= $3::timestamptz",
            [location.id, range.startIso, range.endIso]
          ),
          tableCount("staff", "location_id = $1", [location.id]),
          queryOne(
            `SELECT COALESCE(SUM(total), 0)::float AS revenue
             FROM invoices
             WHERE location_id = $1
               AND status = 'paid'
               AND COALESCE(paid_date::timestamptz, created_at) >= $2::timestamptz
               AND COALESCE(paid_date::timestamptz, created_at) <= $3::timestamptz`,
            [location.id, range.startIso, range.endIso]
          ),
        ]);

        return {
          location_id: location.id,
          location_name: location.name,
          company_id: location.company_id,
          company_name: location.company?.name,
          is_active: location.is_active,
          jobs: jobsCount,
          staff: staffCount,
          revenue: Number(revenueRow?.revenue) || 0,
        };
      })
    );

    switch (metric) {
      case "staff":
        rankingsData.sort((a, b) => b.staff - a.staff);
        break;
      case "jobs":
        rankingsData.sort((a, b) => b.jobs - a.jobs);
        break;
      case "revenue":
      default:
        rankingsData.sort((a, b) => b.revenue - a.revenue);
        break;
    }

    res.json({
      success: true,
      data: rankingsData,
      metric,
      range: {
        start: range.startIso,
        end: range.endIso,
      },
    });
  } catch (error) {
    console.error("Error fetching location rankings:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch location rankings",
      error: error.message,
    });
  }
};

const TIER_LABELS = {
  0: "Tier 0 - Super Admin",
  1: "Tier 1 - Admin",
  2: "Tier 2 - Area Mgr",
  3: "Tier 3 - Store Mgr",
  4: "Tier 4 - Sales Rep",
  5: "Tier 5",
};

// @desc    Get user activity metrics
// @route   GET /tier0/analytics/user-activity
// @access  Tier 0 only
exports.getUserActivityMetrics = async (req, res) => {
  try {
    const { company_id, tier_level } = req.query;
    const range = resolveDateRange(req.query);

    const conditions = [
      "created_at >= $1::timestamptz",
      "created_at <= $2::timestamptz",
    ];
    const params = [range.startIso, range.endIso];
    let paramIdx = 3;

    if (company_id) {
      conditions.push(`company_id = $${paramIdx++}`);
      params.push(company_id);
    }
    if (tier_level !== undefined && tier_level !== "") {
      conditions.push(`tier_level = $${paramIdx++}`);
      params.push(tier_level);
    }

    const where = `WHERE ${conditions.join(" AND ")}`;
    const { data, error } = await query(
      `SELECT id, activity_type, module, tier_level, created_at, company_id
       FROM user_activity_log ${where}`,
      params
    );
    if (error) throw error;

    const tierParams = [range.startIso, range.endIso];
    let tierWhere = "";
    if (company_id) {
      tierParams.push(company_id);
      tierWhere = ` WHERE company_id = $${tierParams.length}`;
    }

    const { data: tierUsers, error: tierError } = await query(
      `SELECT tier_level,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'active')::int AS active,
              COUNT(*) FILTER (
                WHERE last_login >= $1::timestamptz AND last_login <= $2::timestamptz
              )::int AS recently_active
       FROM users
       ${tierWhere}
       GROUP BY tier_level
       ORDER BY tier_level`,
      tierParams
    );
    if (tierError) throw tierError;

    const metrics = {
      total_activities: data?.length || 0,
      by_type: {},
      by_module: {},
      by_tier: {
        0: 0,
        1: 0,
        2: 0,
        3: 0,
        4: 0,
        5: 0,
      },
      by_tier_users: [],
    };

    data?.forEach((activity) => {
      const type = String(activity.activity_type || "UNKNOWN").toUpperCase();
      metrics.by_type[type] = (metrics.by_type[type] || 0) + 1;
      if (activity.module) {
        metrics.by_module[activity.module] = (metrics.by_module[activity.module] || 0) + 1;
      }
      if (
        activity.tier_level !== null &&
        Object.prototype.hasOwnProperty.call(metrics.by_tier, activity.tier_level)
      ) {
        metrics.by_tier[activity.tier_level]++;
      } else if (activity.tier_level !== null && activity.tier_level !== undefined) {
        metrics.by_tier[activity.tier_level] = (metrics.by_tier[activity.tier_level] || 0) + 1;
      }
    });

    metrics.by_tier_users = (tierUsers || []).map((row) => ({
      tier_level: row.tier_level,
      label: TIER_LABELS[row.tier_level] || `Tier ${row.tier_level}`,
      total: row.total,
      active: row.active,
      recently_active: row.recently_active,
    }));

    res.json({
      success: true,
      data: metrics,
      range: {
        start: range.startIso,
        end: range.endIso,
      },
    });
  } catch (error) {
    console.error("Error fetching user activity metrics:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch user activity metrics",
      error: error.message,
    });
  }
};
