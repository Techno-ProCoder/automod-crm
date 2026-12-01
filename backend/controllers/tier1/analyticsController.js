const { query } = require("../../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");

const normalizeStatus = (status) =>
  (status && String(status).toLowerCase().replace(/\s+/g, "_").trim()) || "";

function formatYmdInTimeZone(isoTimestamp, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? timeZone : "UTC";
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(isoTimestamp));
  } catch (_e) {
    return new Date(isoTimestamp).toISOString().split("T")[0];
  }
}

function formatYmInTimeZone(isoTimestamp, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? timeZone : "UTC";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
    }).formatToParts(new Date(isoTimestamp));
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    if (y && m) return `${y}-${m}`;
  } catch (_e) {
    /* fall through */
  }
  const d = new Date(isoTimestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function buildRevenueTimelineGroups(invoices, invoicePayments, group_by, time_zone) {
  const groupedData = {};
  const tz = time_zone && String(time_zone).trim() ? time_zone : null;
  (invoices || []).forEach((invoice) => {
    const date = new Date(invoice.created_at);
    let key;
    if (group_by === "day") {
      key = tz ? formatYmdInTimeZone(invoice.created_at, tz) : date.toISOString().split("T")[0];
    } else if (group_by === "week") {
      const weekStart = new Date(date);
      weekStart.setDate(date.getDate() - date.getDay());
      key = weekStart.toISOString().split("T")[0];
    } else if (group_by === "month") {
      key = tz ? formatYmInTimeZone(invoice.created_at, tz) : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    } else {
      key = date.toISOString().split("T")[0];
    }
    if (!groupedData[key]) {
      groupedData[key] = {
        date: key,
        total_amount: 0,
        paid_amount: 0,
        pending_amount: 0,
        invoice_count: 0,
      };
    }
    const paidAmount = invoicePayments[invoice.id] || 0;
    groupedData[key].total_amount += parseFloat(invoice.total || 0);
    groupedData[key].paid_amount += paidAmount;
    groupedData[key].pending_amount += parseFloat(invoice.total || 0) - paidAmount;
    groupedData[key].invoice_count += 1;
  });
  return groupedData;
}

function appendLocationScope(parts, params, user) {
  if (user.isScopedToLocation && user.locationId) {
    params.push(user.locationId);
    parts.push(`location_id = $${params.length}`);
  } else if (isFranchiseScoped(user)) {
    appendSqlLocationScope(parts, params, user);
  }
}

async function fetchPaymentsForInvoices(companyId, invoiceIds) {
  if (!invoiceIds?.length) return {};
  const { data: payments, error } = await query(
    `SELECT invoice_id, amount FROM payments
     WHERE company_id = $1 AND invoice_id = ANY($2)`,
    [companyId, invoiceIds]
  );
  if (error) throw error;
  const invoicePayments = {};
  (payments || []).forEach((payment) => {
    if (!invoicePayments[payment.invoice_id]) {
      invoicePayments[payment.invoice_id] = 0;
    }
    invoicePayments[payment.invoice_id] += parseFloat(payment.amount || 0);
  });
  return invoicePayments;
}

function collectServiceIdsFromValue(servicesField) {
  if (!servicesField) return [];
  let raw = servicesField;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch (_e) {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const ids = [];
  raw.forEach((item) => {
    if (item == null) return;
    if (typeof item === "object") {
      if (item.id) ids.push(String(item.id));
      return;
    }
    const id = String(item).trim();
    if (id) ids.push(id);
  });
  return ids;
}

exports.getDashboardAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { period = '30' } = req.query;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(period));

    const jobsParams = [companyId, startDate.toISOString()];
    const jobsWhere = ["company_id = $1", "created_at >= $2"];
    appendLocationScope(jobsWhere, jobsParams, req.user);
    const { data: jobs, error: jobsError } = await query(
      `SELECT id, status, created_at, location_id, services, stages FROM jobs WHERE ${jobsWhere.join(" AND ")}`,
      jobsParams
    );
    if (jobsError) throw jobsError;

    const invParams = [companyId, startDate.toISOString()];
    const invWhere = ["company_id = $1", "created_at >= $2"];
    appendLocationScope(invWhere, invParams, req.user);
    const { data: invoices, error: invoicesError } = await query(
      `SELECT id, status, total, created_at FROM invoices WHERE ${invWhere.join(" AND ")}`,
      invParams
    );
    if (invoicesError) throw invoicesError;

    const { data: payments, error: paymentsError } = await query(
      `SELECT invoice_id, amount FROM payments WHERE company_id = $1`,
      [companyId]
    );
    if (paymentsError) throw paymentsError;

    const invoicePayments = {};
    (payments || []).forEach((payment) => {
      if (!invoicePayments[payment.invoice_id]) invoicePayments[payment.invoice_id] = 0;
      invoicePayments[payment.invoice_id] += parseFloat(payment.amount || 0);
    });

    const custParams = [companyId];
    const custWhere = ["company_id = $1"];
    if (isFranchiseScoped(req.user)) {
      custParams.push(req.user.locationId);
      custWhere.push(`location_id = $${custParams.length}`);
    }
    const { data: allCustomers, error: allCustomersError } = await query(
      `SELECT id, created_at FROM customers WHERE ${custWhere.join(" AND ")}`,
      custParams
    );
    if (allCustomersError) throw allCustomersError;

    const newCustParams = [...custParams, startDate.toISOString()];
    const newCustWhere = [...custWhere, `created_at >= $${newCustParams.length}`];
    const { data: newCustomers, error: newCustomersError } = await query(
      `SELECT id, created_at FROM customers WHERE ${newCustWhere.join(" AND ")}`,
      newCustParams
    );
    if (newCustomersError) throw newCustomersError;

    const staffParams = [companyId];
    const staffWhere = ["company_id = $1"];
    if (isFranchiseScoped(req.user)) {
      staffParams.push(req.user.locationId);
      staffWhere.push(`location_id = $${staffParams.length}`);
    }
    const { data: staff, error: staffError } = await query(
      `SELECT id, tier_level, status FROM staff WHERE ${staffWhere.join(" AND ")}`,
      staffParams
    );
    if (staffError) throw staffError;

    const safeJobs = jobs || [];
    const safeInvoices = invoices || [];
    const safeAllCustomers = allCustomers || [];
    const safeNewCustomers = newCustomers || [];
    const safeStaff = staff || [];

    // Top services: count from jobs + bookings in the same period (real, live data)
    const bookingParams = [companyId, startDate.toISOString()];
    const bookingWhere = ["company_id = $1", "created_at >= $2"];
    appendLocationScope(bookingWhere, bookingParams, req.user);
    const { data: periodBookings, error: bookingsError } = await query(
      `SELECT services FROM bookings WHERE ${bookingWhere.join(" AND ")}`,
      bookingParams
    );
    if (bookingsError) throw bookingsError;

    const { data: serviceRows, error: servicesError } = await query(
      `SELECT id, name FROM services WHERE company_id = $1`,
      [companyId]
    );
    if (servicesError) throw servicesError;

    const serviceMap = {};
    (serviceRows || []).forEach((s) => {
      serviceMap[String(s.id)] = s.name;
    });

    const serviceCounts = {};

    safeJobs.forEach((job) => {
      const names = new Set();
      const ids = collectServiceIdsFromValue(job.services);
      ids.forEach((id) => {
        const name = serviceMap[String(id)];
        if (name) names.add(name);
      });
      if (!names.size && Array.isArray(job.stages)) {
        job.stages.forEach((stage) => {
          if (stage?.service_name) names.add(stage.service_name);
          else if (stage?.service_id && serviceMap[String(stage.service_id)]) {
            names.add(serviceMap[String(stage.service_id)]);
          }
        });
      }
      names.forEach((name) => {
        serviceCounts[name] = (serviceCounts[name] || 0) + 1;
      });
    });

    (periodBookings || []).forEach((booking) => {
      const names = new Set();
      collectServiceIdsFromValue(booking.services).forEach((id) => {
        const name = serviceMap[String(id)];
        if (name) names.add(name);
      });
      names.forEach((name) => {
        serviceCounts[name] = (serviceCounts[name] || 0) + 1;
      });
    });

    const topServices = Object.entries(serviceCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const analytics = {
      jobs: {
        total: safeJobs.length,
        by_status: {
          not_started: safeJobs.filter(j => {
            const n = normalizeStatus(j.status);
            return n === 'not_started' || n === 'pending' || !n;
          }).length,
          waiting: safeJobs.filter(j => normalizeStatus(j.status) === 'waiting').length,
          in_progress: safeJobs.filter(j => normalizeStatus(j.status) === 'in_progress').length,
          completed: safeJobs.filter(j => normalizeStatus(j.status) === 'completed').length,
          cancelled: safeJobs.filter(j => normalizeStatus(j.status) === 'cancelled').length,
          paused: safeJobs.filter(j => normalizeStatus(j.status) === 'paused').length,
          delayed: safeJobs.filter(j => normalizeStatus(j.status) === 'delayed').length
        },
        completion_rate: safeJobs.length > 0
          ? ((safeJobs.filter(j => normalizeStatus(j.status) === 'completed').length / safeJobs.length) * 100).toFixed(2)
          : 0
      },
      revenue: {
        total: safeInvoices.reduce((sum, inv) => sum + parseFloat(inv.total || 0), 0),
        paid: safeInvoices.reduce((sum, inv) => sum + (invoicePayments[inv.id] || 0), 0),
        pending: safeInvoices.reduce((sum, inv) =>
          sum + (parseFloat(inv.total || 0) - (invoicePayments[inv.id] || 0)), 0
        ),
        invoices_count: safeInvoices.length
      },
      customers: {
        total: safeAllCustomers.length,
        new_this_period: safeNewCustomers.length
      },
      staff: {
        total: safeStaff.length,
        active: safeStaff.filter(s => s.status === 'active').length,
        by_tier: {
          tier1: safeStaff.filter(s => s.tier_level === 1).length,
          tier2: safeStaff.filter(s => s.tier_level === 2).length,
          tier3: safeStaff.filter(s => s.tier_level === 3).length,
          tier4: safeStaff.filter(s => s.tier_level === 4).length,
          tier5: safeStaff.filter(s => s.tier_level === 5).length
        }
      },
      top_services: topServices,
      period: `Last ${period} days`
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in getDashboardAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch dashboard analytics",
      error: err.message
    });
  }
};

exports.getRevenueAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date, location_id, group_by = 'day', time_zone } = req.query;

    const params = [companyId];
    const where = ["company_id = $1"];
    if (start_date) {
      params.push(start_date);
      where.push(`created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      where.push(`created_at <= $${params.length}`);
    }
    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      where.push(`location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      where.push(`location_id = $${params.length}`);
    }

    const { data: invoices, error } = await query(
      `SELECT * FROM invoices WHERE ${where.join(" AND ")}`,
      params
    );
    if (error) throw error;

    const invoiceIds = (invoices || []).map((inv) => inv.id);
    const invoicePayments = await fetchPaymentsForInvoices(companyId, invoiceIds);
    const groupedData = buildRevenueTimelineGroups(invoices, invoicePayments, group_by, time_zone);

    const analytics = {
      summary: {
        total_revenue: invoices.reduce((sum, inv) => sum + parseFloat(inv.total || 0), 0),
        total_paid: invoices.reduce((sum, inv) => sum + (invoicePayments[inv.id] || 0), 0),
        total_pending: invoices.reduce((sum, inv) =>
          sum + (parseFloat(inv.total || 0) - (invoicePayments[inv.id] || 0)), 0
        ),
        total_invoices: invoices.length
      },
      timeline: Object.values(groupedData).sort((a, b) => a.date.localeCompare(b.date))
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in getRevenueAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch revenue analytics",
      error: err.message
    });
  }
};

exports.getJobsAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date, location_id } = req.query;

    const params = [companyId];
    const where = ["j.company_id = $1"];
    if (start_date) {
      params.push(start_date);
      where.push(`j.created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      where.push(`j.created_at <= $${params.length}`);
    }
    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      where.push(`j.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      where.push(`j.location_id = $${params.length}`);
    }

    const { data: jobs, error } = await query(
      `SELECT j.*, json_build_object('name', l.name) AS locations
       FROM jobs j
       LEFT JOIN locations l ON l.id = j.location_id
       WHERE ${where.join(" AND ")}`,
      params
    );
    if (error) throw error;

    const locationStats = {};
    (jobs || []).forEach((job) => {
      const locName = job.locations?.name || 'Unknown';
      if (!locationStats[locName]) {
        locationStats[locName] = {
          total: 0, completed: 0, in_progress: 0, waiting: 0, cancelled: 0
        };
      }
      locationStats[locName].total += 1;
      locationStats[locName][job.status] = (locationStats[locName][job.status] || 0) + 1;
    });

    const analytics = {
      summary: {
        total_jobs: jobs.length,
        by_status: {
          not_started: jobs.filter(j => {
            const n = normalizeStatus(j.status);
            return n === 'not_started' || n === 'pending' || !n;
          }).length,
          waiting: jobs.filter(j => normalizeStatus(j.status) === 'waiting').length,
          in_progress: jobs.filter(j => normalizeStatus(j.status) === 'in_progress').length,
          completed: jobs.filter(j => normalizeStatus(j.status) === 'completed').length,
          cancelled: jobs.filter(j => normalizeStatus(j.status) === 'cancelled').length,
          paused: jobs.filter(j => normalizeStatus(j.status) === 'paused').length,
          delayed: jobs.filter(j => normalizeStatus(j.status) === 'delayed').length
        },
        completion_rate: jobs.length > 0
          ? ((jobs.filter(j => normalizeStatus(j.status) === 'completed').length / jobs.length) * 100).toFixed(2)
          : 0
      },
      by_location: locationStats
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in getJobsAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch jobs analytics",
      error: err.message
    });
  }
};

exports.getCustomerAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { period = '30' } = req.query;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(period));

    const custParams = [companyId];
    const custWhere = ["company_id = $1"];
    if (isFranchiseScoped(req.user)) {
      custParams.push(req.user.locationId);
      custWhere.push(`location_id = $${custParams.length}`);
    }

    const { data: allCustomers, error: allError } = await query(
      `SELECT id, created_at FROM customers WHERE ${custWhere.join(" AND ")}`,
      custParams
    );
    if (allError) throw allError;

    const newCustParams = [...custParams, startDate.toISOString()];
    const newCustWhere = [...custWhere, `created_at >= $${newCustParams.length}`];
    const { data: newCustomers, error: newError } = await query(
      `SELECT id, created_at FROM customers WHERE ${newCustWhere.join(" AND ")}`,
      newCustParams
    );
    if (newError) throw newError;

    const jobsParams = [companyId, startDate.toISOString()];
    const jobsWhere = ["company_id = $1", "created_at >= $2"];
    if (isFranchiseScoped(req.user)) {
      jobsParams.push(req.user.locationId);
      jobsWhere.push(`location_id = $${jobsParams.length}`);
    }
    const { data: jobs, error: jobsError } = await query(
      `SELECT customer_id, created_at FROM jobs WHERE ${jobsWhere.join(" AND ")}`,
      jobsParams
    );
    if (jobsError) throw jobsError;

    const customerJobCount = {};
    (jobs || []).forEach((job) => {
      customerJobCount[job.customer_id] = (customerJobCount[job.customer_id] || 0) + 1;
    });
    const repeatCustomers = Object.values(customerJobCount).filter((count) => count > 1).length;

    const analytics = {
      total_customers: allCustomers.length,
      new_customers: newCustomers.length,
      repeat_customers: repeatCustomers,
      customer_retention_rate: allCustomers.length > 0
        ? ((repeatCustomers / allCustomers.length) * 100).toFixed(2)
        : 0,
      average_jobs_per_customer: allCustomers.length > 0
        ? (jobs.length / allCustomers.length).toFixed(2)
        : 0,
      period: `Last ${period} days`
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in getCustomerAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch customer analytics",
      error: err.message
    });
  }
};

exports.getDashboardAnalyticsTier2 = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { period = '30' } = req.query;

    if (tierLevel !== 2) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. This endpoint is for Tier 2 users only.'
      });
    }

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(period));

    const jobsParams = [companyId, startDate.toISOString()];
    const jobsWhere = ["company_id = $1", "created_at >= $2"];
    if (isFranchiseScoped(req.user)) {
      jobsParams.push(req.user.locationId);
      jobsWhere.push(`location_id = $${jobsParams.length}`);
    }
    const { data: jobs, error: jobsError } = await query(
      `SELECT id, status, created_at, location_id FROM jobs WHERE ${jobsWhere.join(" AND ")}`,
      jobsParams
    );
    if (jobsError) throw jobsError;

    const custParams = [companyId];
    const custWhere = ["company_id = $1"];
    if (isFranchiseScoped(req.user)) {
      custParams.push(req.user.locationId);
      custWhere.push(`location_id = $${custParams.length}`);
    }
    const { data: allCustomers, error: allCustomersError } = await query(
      `SELECT id, created_at FROM customers WHERE ${custWhere.join(" AND ")}`,
      custParams
    );
    if (allCustomersError) throw allCustomersError;

    const newCustParams = [...custParams, startDate.toISOString()];
    const newCustWhere = [...custWhere, `created_at >= $${newCustParams.length}`];
    const { data: newCustomers, error: newCustomersError } = await query(
      `SELECT id, created_at FROM customers WHERE ${newCustWhere.join(" AND ")}`,
      newCustParams
    );
    if (newCustomersError) throw newCustomersError;

    const staffParams = [companyId];
    const staffWhere = ["company_id = $1"];
    if (isFranchiseScoped(req.user)) {
      staffParams.push(req.user.locationId);
      staffWhere.push(`location_id = $${staffParams.length}`);
    }
    const { data: staff, error: staffError } = await query(
      `SELECT id, tier_level, status FROM staff WHERE ${staffWhere.join(" AND ")}`,
      staffParams
    );
    if (staffError) throw staffError;

    const invParams = [companyId];
    const invWhere = ["company_id = $1"];
    if (isFranchiseScoped(req.user)) {
      invParams.push(req.user.locationId);
      invWhere.push(`location_id = $${invParams.length}`);
    }
    const { data: inventory } = await query(
      `SELECT id, stock FROM inventory_items WHERE ${invWhere.join(" AND ")}`,
      invParams
    );

    const invoiceParams = [companyId, startDate.toISOString()];
    const invoiceWhere = ["company_id = $1", "created_at >= $2"];
    if (isFranchiseScoped(req.user)) {
      invoiceParams.push(req.user.locationId);
      invoiceWhere.push(`location_id = $${invoiceParams.length}`);
    }
    const { data: invoices } = await query(
      `SELECT id, status, total, created_at FROM invoices WHERE ${invoiceWhere.join(" AND ")}`,
      invoiceParams
    );

    const { data: payments } = await query(
      `SELECT invoice_id, amount FROM payments WHERE company_id = $1`,
      [companyId]
    );

    const invoicePayments = {};
    (payments || []).forEach((payment) => {
      if (!invoicePayments[payment.invoice_id]) invoicePayments[payment.invoice_id] = 0;
      invoicePayments[payment.invoice_id] += parseFloat(payment.amount || 0);
    });

    const safeJobs = jobs || [];
    const safeInvoices = invoices || [];
    const safeAllCustomers = allCustomers || [];
    const safeNewCustomers = newCustomers || [];
    const safeStaff = staff || [];
    const safeInventory = inventory || [];

    const analytics = {
      jobs: {
        total: safeJobs.length,
        by_status: {
          not_started: safeJobs.filter(j => {
            const n = normalizeStatus(j.status);
            return n === 'not_started' || n === 'pending' || !n;
          }).length,
          waiting: safeJobs.filter(j => normalizeStatus(j.status) === 'waiting').length,
          in_progress: safeJobs.filter(j => normalizeStatus(j.status) === 'in_progress').length,
          completed: safeJobs.filter(j => normalizeStatus(j.status) === 'completed').length,
          cancelled: safeJobs.filter(j => normalizeStatus(j.status) === 'cancelled').length,
          paused: safeJobs.filter(j => normalizeStatus(j.status) === 'paused').length,
          delayed: safeJobs.filter(j => normalizeStatus(j.status) === 'delayed').length
        },
        completion_rate: safeJobs.length > 0
          ? ((safeJobs.filter(j => normalizeStatus(j.status) === 'completed').length / safeJobs.length) * 100).toFixed(2)
          : 0
      },
      revenue: {
        total: safeInvoices.reduce((sum, inv) => sum + parseFloat(inv.total || 0), 0),
        paid: safeInvoices.reduce((sum, inv) => sum + (invoicePayments[inv.id] || 0), 0),
        pending: safeInvoices.reduce((sum, inv) =>
          sum + (parseFloat(inv.total || 0) - (invoicePayments[inv.id] || 0)), 0
        ),
        invoices_count: safeInvoices.length
      },
      customers: {
        total: safeAllCustomers.length,
        new_this_period: safeNewCustomers.length
      },
      staff: {
        total: safeStaff.length,
        active: safeStaff.filter(s => s.status === 'active').length,
        by_tier: {
          tier1: safeStaff.filter(s => s.tier_level === 1).length,
          tier2: safeStaff.filter(s => s.tier_level === 2).length,
          tier3: safeStaff.filter(s => s.tier_level === 3).length,
          tier4: safeStaff.filter(s => s.tier_level === 4).length,
          tier5: safeStaff.filter(s => s.tier_level === 5).length
        }
      },
      inventory: {
        total: safeInventory.length,
        total_quantity: safeInventory.reduce((sum, item) => sum + (parseInt(item.stock) || 0), 0)
      },
      period: `Last ${period} days`
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in Tier 2 getDashboardAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch dashboard analytics",
      error: err.message
    });
  }
};

exports.getRevenueAnalyticsTier2 = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { start_date, end_date, location_id, group_by = 'day', time_zone } = req.query;

    if (tierLevel !== 2) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. This endpoint is for Tier 2 users only.'
      });
    }

    const params = [companyId];
    const where = ["company_id = $1"];
    if (start_date) {
      params.push(start_date);
      where.push(`created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      where.push(`created_at <= $${params.length}`);
    }
    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      where.push(`location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      where.push(`location_id = $${params.length}`);
    }

    const { data: invoices, error } = await query(
      `SELECT * FROM invoices WHERE ${where.join(" AND ")}`,
      params
    );
    if (error) throw error;

    const invoiceIds = (invoices || []).map((inv) => inv.id);
    const invoicePayments = await fetchPaymentsForInvoices(companyId, invoiceIds);
    const groupedData = buildRevenueTimelineGroups(invoices, invoicePayments, group_by, time_zone);

    const analytics = {
      summary: {
        total_revenue: invoices.reduce((sum, inv) => sum + parseFloat(inv.total || 0), 0),
        total_paid: invoices.reduce((sum, inv) => sum + (invoicePayments[inv.id] || 0), 0),
        total_pending: invoices.reduce((sum, inv) =>
          sum + (parseFloat(inv.total || 0) - (invoicePayments[inv.id] || 0)), 0
        ),
        total_invoices: invoices.length,
        read_only: true
      },
      timeline: Object.values(groupedData).sort((a, b) => a.date.localeCompare(b.date))
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in Tier 2 getRevenueAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch revenue analytics",
      error: err.message
    });
  }
};

exports.getJobsAnalyticsTier2 = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { start_date, end_date, location_id } = req.query;

    if (tierLevel !== 2) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. This endpoint is for Tier 2 users only.'
      });
    }

    const params = [companyId];
    const where = ["j.company_id = $1"];
    if (start_date) {
      params.push(start_date);
      where.push(`j.created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      where.push(`j.created_at <= $${params.length}`);
    }
    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      where.push(`j.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      where.push(`j.location_id = $${params.length}`);
    }

    const { data: jobs, error } = await query(
      `SELECT j.*, json_build_object('name', l.name) AS locations
       FROM jobs j
       LEFT JOIN locations l ON l.id = j.location_id
       WHERE ${where.join(" AND ")}`,
      params
    );
    if (error) throw error;

    const locationStats = {};
    (jobs || []).forEach((job) => {
      const locName = job.locations?.name || 'Unknown';
      if (!locationStats[locName]) {
        locationStats[locName] = {
          total: 0, completed: 0, in_progress: 0, waiting: 0, cancelled: 0
        };
      }
      locationStats[locName].total += 1;
      locationStats[locName][job.status] = (locationStats[locName][job.status] || 0) + 1;
    });

    const analytics = {
      summary: {
        total_jobs: jobs.length,
        by_status: {
          not_started: jobs.filter(j => {
            const n = normalizeStatus(j.status);
            return n === 'not_started' || n === 'pending' || !n;
          }).length,
          waiting: jobs.filter(j => normalizeStatus(j.status) === 'waiting').length,
          in_progress: jobs.filter(j => normalizeStatus(j.status) === 'in_progress').length,
          completed: jobs.filter(j => normalizeStatus(j.status) === 'completed').length,
          cancelled: jobs.filter(j => normalizeStatus(j.status) === 'cancelled').length,
          paused: jobs.filter(j => normalizeStatus(j.status) === 'paused').length,
          delayed: jobs.filter(j => normalizeStatus(j.status) === 'delayed').length
        },
        completion_rate: jobs.length > 0
          ? ((jobs.filter(j => normalizeStatus(j.status) === 'completed').length / jobs.length) * 100).toFixed(2)
          : 0
      },
      by_location: locationStats
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in Tier 2 getJobsAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch jobs analytics",
      error: err.message
    });
  }
};

exports.getStaffPerformanceAnalytics = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date, location_id } = req.query;

    const params = [companyId];
    const where = ["a.company_id = $1"];
    if (start_date) {
      params.push(start_date);
      where.push(`a.in_time >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      where.push(`a.in_time <= $${params.length}`);
    }
    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      where.push(`a.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      where.push(`a.location_id = $${params.length}`);
    }

    const { data: attendance, error } = await query(
      `SELECT a.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name,
          'last_name', s.last_name, 'tier_level', s.tier_level
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE ${where.join(" AND ")}`,
      params
    );
    if (error) throw error;

    const staffStats = {};
    (attendance || []).forEach((record) => {
      const staffId = record.employee_id;
      if (!staffStats[staffId]) {
        staffStats[staffId] = {
          staff_name: record.staff ? `${record.staff.first_name} ${record.staff.last_name}` : 'Unknown',
          tier_level: record.staff?.tier_level,
          total_days: 0,
          present: 0,
          absent: 0,
          late: 0,
          on_leave: 0
        };
      }
      staffStats[staffId].total_days += 1;
      staffStats[staffId][record.status] = (staffStats[staffId][record.status] || 0) + 1;
    });

    Object.values(staffStats).forEach((staff) => {
      staff.attendance_rate = staff.total_days > 0
        ? ((staff.present / staff.total_days) * 100).toFixed(2)
        : 0;
    });

    const analytics = {
      total_staff_tracked: Object.keys(staffStats).length,
      total_attendance_records: attendance.length,
      overall_attendance_rate: attendance.length > 0
        ? ((attendance.filter(a => a.status === 'present').length / attendance.length) * 100).toFixed(2)
        : 0,
      staff_details: Object.values(staffStats)
    };

    res.json({ success: true, analytics });
  } catch (err) {
    console.error("Error in getStaffPerformanceAnalytics:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch staff performance analytics",
      error: err.message
    });
  }
};
