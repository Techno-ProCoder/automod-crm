const { query } = require("../../utils/pg");

const normalizeStatus = (status) =>
  (status && String(status).toLowerCase().replace(/\s+/g, "_").trim()) || "";

function buildJobStatusCounts(jobList) {
  return {
    not_started: jobList.filter((j) => {
      const n = normalizeStatus(j.status);
      return n === "not_started" || n === "pending" || !n;
    }).length,
    waiting: jobList.filter((j) => normalizeStatus(j.status) === "waiting").length,
    in_progress: jobList.filter((j) => normalizeStatus(j.status) === "in_progress").length,
    completed: jobList.filter((j) => normalizeStatus(j.status) === "completed").length,
    cancelled: jobList.filter((j) => normalizeStatus(j.status) === "cancelled").length,
    paused: jobList.filter((j) => normalizeStatus(j.status) === "paused").length,
    delayed: jobList.filter((j) => normalizeStatus(j.status) === "delayed").length,
  };
}

async function buildLocationDashboardAnalytics(companyId, locationId, startDate, endDate) {
  const { data: jobs, error: jobsError } = await query(
    `SELECT status, created_at FROM jobs
     WHERE company_id = $1 AND location_id = $2
       AND created_at >= $3 AND created_at <= $4`,
    [companyId, locationId, startDate, endDate]
  );
  if (jobsError) throw jobsError;

  const { data: invoices, error: invoicesError } = await query(
    `SELECT id, status, total, created_at FROM invoices
     WHERE company_id = $1 AND location_id = $2
       AND created_at >= $3 AND created_at <= $4`,
    [companyId, locationId, startDate, endDate]
  );
  if (invoicesError) throw invoicesError;

  const { data: customers, error: customersError } = await query(
    `SELECT DISTINCT c.id
     FROM customers c
     INNER JOIN jobs j ON j.customer_id = c.id AND j.location_id = $2
     WHERE c.company_id = $1`,
    [companyId, locationId]
  );
  if (customersError) throw customersError;

  const { data: staff, error: staffError } = await query(
    `SELECT role, status FROM staff WHERE company_id = $1 AND location_id = $2`,
    [companyId, locationId]
  );
  if (staffError) throw staffError;

  // Real store stock from `stock` table (same source as Inventory → Stock tab)
  const { data: stockRows, error: stockError } = await query(
    `SELECT COALESCE(SUM(on_hand), 0)::float AS total_on_hand,
            COUNT(*) FILTER (WHERE COALESCE(on_hand, 0) > 0)::int AS skus_in_stock
     FROM stock
     WHERE company_id = $1 AND location_id = $2`,
    [companyId, locationId]
  );
  if (stockError) throw stockError;

  const jobList = jobs || [];
  const invoiceList = invoices || [];
  const staffList = staff || [];
  const stockSummary = stockRows?.[0] || { total_on_hand: 0, skus_in_stock: 0 };
  const totalOnHand = Math.round(parseFloat(stockSummary.total_on_hand) || 0);
  const skusInStock = parseInt(stockSummary.skus_in_stock, 10) || 0;

  const byRole = {};
  staffList.forEach((member) => {
    if (!byRole[member.role]) byRole[member.role] = 0;
    byRole[member.role]++;
  });

  return {
    jobs: {
      total: jobList.length,
      by_status: buildJobStatusCounts(jobList),
      completion_rate:
        jobList.length > 0
          ? (
              (jobList.filter((j) => normalizeStatus(j.status) === "completed").length /
                jobList.length) *
              100
            ).toFixed(2)
          : 0,
    },
    revenue: {
      total: invoiceList.reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0),
      invoices_count: invoiceList.length,
    },
    customers: {
      total: (customers || []).length,
    },
    staff: {
      total: staffList.length,
      active: staffList.filter((s) => s.status === "active").length,
      by_role: byRole,
      by_status: {
        active: staffList.filter((s) => s.status === "active").length,
        inactive: staffList.filter((s) => s.status === "inactive").length,
      },
    },
    inventory: {
      // Units on hand at this store (matches Stock tab totals)
      total: totalOnHand,
      skus_in_stock: skusInStock,
    },
    period: { start_date: startDate, end_date: endDate },
    location_id: locationId,
  };
}

exports.getAnalytics = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location is required for store analytics",
      });
    }

    const { start_date, end_date } = req.query;
    const startDate =
      start_date || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const endDate = end_date || new Date().toISOString();

    const analytics = await buildLocationDashboardAnalytics(
      companyId,
      locationId,
      startDate,
      endDate
    );

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in getAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch analytics",
      error: err.message,
    });
  }
};

exports.getDashboardData = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location is required for store dashboard",
      });
    }

    const periodDays = parseInt(req.query.period, 10) || 30;
    const endDate = new Date().toISOString();
    const startDate = new Date(
      Date.now() - periodDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const analytics = await buildLocationDashboardAnalytics(
      companyId,
      locationId,
      startDate,
      endDate
    );

    const { data: recentJobs, error: jobsError } = await query(
      `SELECT j.id, j.job_code, j.status, j.priority, j.created_at,
              json_build_object('id', c.id, 'name', c.name) AS customers,
              json_build_object('id', v.id, 'make', v.model, 'model', v.model, 'license_plate', v.plate) AS vehicles
       FROM jobs j
       LEFT JOIN customers c ON c.id = j.customer_id
       LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE j.company_id = $1 AND j.location_id = $2
       ORDER BY j.created_at DESC
       LIMIT 10`,
      [companyId, locationId]
    );
    if (jobsError) throw jobsError;

    const { data: recentCustomers, error: customersError } = await query(
      `SELECT DISTINCT ON (c.id) c.id, c.name, c.phone, c.email, c.created_at
       FROM customers c
       INNER JOIN jobs j ON j.customer_id = c.id AND j.location_id = $2
       WHERE c.company_id = $1
       ORDER BY c.id, c.created_at DESC
       LIMIT 10`,
      [companyId, locationId]
    );
    if (customersError) throw customersError;

    res.json({
      success: true,
      analytics,
      dashboard: {
        recent_jobs: recentJobs || [],
        recent_customers: recentCustomers || [],
        quick_stats: {
          total_jobs: analytics.jobs.total,
          pending_jobs: analytics.jobs.by_status.not_started,
          completed_jobs: analytics.jobs.by_status.completed,
          total_revenue: analytics.revenue.total,
          inventory_on_hand: analytics.inventory.total,
        },
      },
    });
  } catch (err) {
    console.error("Error in getDashboardData:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch dashboard data",
      error: err.message,
    });
  }
};
