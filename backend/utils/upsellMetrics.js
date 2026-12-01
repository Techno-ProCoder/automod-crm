const { isFranchiseScoped } = require("./franchiseScope");
const { query } = require("./pg");

function buildInvoiceFilterSql(companyId, { locationFilter, startDate, endDate, createdByUserId }, paramStart = 1) {
  const params = [companyId];
  let idx = paramStart;
  const clauses = [`company_id = $${idx++}`];
  params[0] = companyId;

  if (locationFilter) {
    clauses.push(`location_id = $${idx++}`);
    params.push(locationFilter);
  }
  if (createdByUserId) {
    clauses.push(`created_by = $${idx++}`);
    params.push(createdByUserId);
  }
  if (startDate) {
    const d = typeof startDate === "string" ? startDate.split("T")[0] : startDate;
    clauses.push(`issue_date >= $${idx++}`);
    params.push(d);
  }
  if (endDate) {
    const d = typeof endDate === "string" ? endDate.split("T")[0] : endDate;
    clauses.push(`issue_date <= $${idx++}`);
    params.push(d);
  }

  return { where: clauses.join(" AND "), params, nextIdx: idx };
}

/**
 * Aggregates upsell invoice line items by user who created the invoice (billing author).
 * @param {string|null} [options.locationId] - When set (or franchise user), filter invoices by location.
 */
async function fetchUpsellMetrics(_db, req, { startDate, endDate, locationId } = {}) {
  const { companyId } = req.user;
  let locationFilter = locationId != null ? locationId : null;
  if (locationFilter == null && isFranchiseScoped(req.user)) {
    locationFilter = req.user.locationId;
  }

  const { where, params } = buildInvoiceFilterSql(companyId, { locationFilter, startDate, endDate });
  const { data: invoices, error: invErr } = await query(
    `SELECT id, created_by, location_id FROM invoices WHERE ${where}`,
    params
  );

  if (invErr) throw invErr;
  if (!invoices?.length) {
    return {
      upsell_total_lines: 0,
      upsell_total_revenue: 0,
      upsell_by_staff: [],
    };
  }

  const invMap = Object.fromEntries(invoices.map((i) => [String(i.id), i]));
  const ids = invoices.map((i) => i.id);
  const ph = ids.map((_, i) => `$${i + 2}`).join(", ");

  const { data: items, error: itemsErr } = await query(
    `SELECT invoice_id, line_total, is_upsell FROM invoice_items
     WHERE company_id = $1 AND invoice_id IN (${ph}) AND is_upsell = true`,
    [companyId, ...ids]
  );

  if (itemsErr) throw itemsErr;
  if (!items?.length) {
    return {
      upsell_total_lines: 0,
      upsell_total_revenue: 0,
      upsell_by_staff: [],
    };
  }

  const byUser = {};
  for (const row of items) {
    const inv = invMap[String(row.invoice_id)];
    if (!inv || inv.created_by == null) continue;
    const uid = inv.created_by;
    if (!byUser[uid]) {
      byUser[uid] = { user_id: uid, upsell_count: 0, upsell_revenue: 0 };
    }
    byUser[uid].upsell_count += 1;
    byUser[uid].upsell_revenue += parseFloat(row.line_total) || 0;
  }

  const userIds = Object.keys(byUser);
  const names = {};
  if (userIds.length) {
    const uph = userIds.map((_, i) => `$${i + 1}`).join(", ");
    const { data: users } = await query(
      `SELECT id, name, email FROM users WHERE id IN (${uph})`,
      userIds
    );
    (users || []).forEach((u) => {
      names[u.id] = u.name || u.email || `User ${u.id}`;
    });
  }

  const upsell_by_staff = Object.values(byUser)
    .map((u) => ({
      ...u,
      name: names[u.user_id] || "Unknown",
    }))
    .sort((a, b) => b.upsell_revenue - a.upsell_revenue);

  return {
    upsell_total_lines: items.length,
    upsell_total_revenue: items.reduce((s, r) => s + (parseFloat(r.line_total) || 0), 0),
    upsell_by_staff,
  };
}

/**
 * Line-level upsell rows for detail tables (e.g. Leads → Performance tab).
 * When startDate/endDate are omitted, uses the most recent invoices (newest first) up to invoiceLimit.
 */
async function fetchUpsellLineDetails(
  _db,
  req,
  { startDate, endDate, locationId, createdByUserId, lineLimit = 500, invoiceLimit = 400 } = {}
) {
  const { companyId } = req.user;
  let locationFilter = locationId != null ? locationId : null;
  if (locationFilter == null && isFranchiseScoped(req.user)) {
    locationFilter = req.user.locationId;
  }

  const { where, params } = buildInvoiceFilterSql(companyId, {
    locationFilter,
    startDate,
    endDate,
    createdByUserId,
  });
  const hasDateFilter = !!(startDate || endDate);
  const orderLimit = hasDateFilter ? "" : ` ORDER BY issue_date DESC LIMIT ${Number(invoiceLimit) || 400}`;

  const { data: invoices, error: invErr } = await query(
    `SELECT id, created_by, location_id, issue_date FROM invoices WHERE ${where}${orderLimit}`,
    params
  );

  if (invErr) throw invErr;
  if (!invoices?.length) {
    return [];
  }

  const invMap = Object.fromEntries(invoices.map((i) => [String(i.id), i]));
  const ids = invoices.map((i) => i.id);
  const ph = ids.map((_, i) => `$${i + 2}`).join(", ");

  const { data: items, error: itemsErr } = await query(
    `SELECT id, invoice_id, description, qty, unit_price, line_total FROM invoice_items
     WHERE company_id = $1 AND invoice_id IN (${ph}) AND is_upsell = true`,
    [companyId, ...ids]
  );

  if (itemsErr) throw itemsErr;
  if (!items?.length) {
    return [];
  }

  const userIds = new Set();
  const locIds = new Set();
  for (const row of items) {
    const inv = invMap[String(row.invoice_id)];
    if (!inv) continue;
    if (inv.created_by != null) userIds.add(inv.created_by);
    if (inv.location_id != null) locIds.add(inv.location_id);
  }

  const names = {};
  if (userIds.size) {
    const uidArr = Array.from(userIds);
    const uph = uidArr.map((_, i) => `$${i + 1}`).join(", ");
    const { data: users } = await query(
      `SELECT id, name, email FROM users WHERE id IN (${uph})`,
      uidArr
    );
    (users || []).forEach((u) => {
      names[u.id] = u.name || u.email || `User ${u.id}`;
    });
  }

  const locNames = {};
  if (locIds.size) {
    const lidArr = Array.from(locIds);
    const lph = lidArr.map((_, i) => `$${i + 2}`).join(", ");
    const { data: locs } = await query(
      `SELECT id, name, branch_code FROM locations WHERE company_id = $1 AND id IN (${lph})`,
      [companyId, ...lidArr]
    );
    (locs || []).forEach((l) => {
      locNames[l.id] = l.branch_code ? `${l.name} (${l.branch_code})` : l.name;
    });
  }

  const rows = [];
  for (const row of items) {
    const inv = invMap[String(row.invoice_id)];
    if (!inv) continue;
    rows.push({
      line_id: row.id,
      invoice_id: row.invoice_id,
      issue_date: inv.issue_date,
      description: row.description,
      qty: row.qty,
      unit_price: row.unit_price,
      line_total: row.line_total,
      billed_by_user_id: inv.created_by,
      billed_by_name: inv.created_by != null ? names[inv.created_by] || "—" : "—",
      location_id: inv.location_id,
      location_name: inv.location_id != null ? locNames[inv.location_id] || "—" : "—",
    });
  }

  rows.sort((a, b) => {
    const da = a.issue_date ? String(a.issue_date) : "";
    const db = b.issue_date ? String(b.issue_date) : "";
    if (da !== db) return db.localeCompare(da);
    return (b.line_id || 0) - (a.line_id || 0);
  });

  return rows.slice(0, lineLimit);
}

/**
 * KPI-style upsell aggregates: distinct jobs invoiced in scope vs jobs with ≥1 upsell line, plus revenue.
 * Uses the same invoice filters as fetchUpsellLineDetails but loads all matching invoices (paginated), no arbitrary cap.
 */
async function fetchUpsellPerformanceStats(
  _db,
  req,
  { startDate, endDate, locationId, createdByUserId } = {}
) {
  const { companyId } = req.user;
  let locationFilter = locationId != null ? locationId : null;
  if (locationFilter == null && isFranchiseScoped(req.user)) {
    locationFilter = req.user.locationId;
  }

  const pageSize = 1000;
  const allInvoices = [];

  for (let from = 0; ; from += pageSize) {
    const { where, params } = buildInvoiceFilterSql(companyId, {
      locationFilter,
      startDate,
      endDate,
      createdByUserId,
    });
    const { data, error } = await query(
      `SELECT id, job_id FROM invoices WHERE ${where} OFFSET $${params.length + 1} LIMIT $${params.length + 2}`,
      [...params, from, pageSize]
    );
    if (error) throw error;
    if (!data?.length) break;
    allInvoices.push(...data);
    if (data.length < pageSize) break;
  }

  const jobKey = (jobId) => String(jobId);
  const jobIdsInvoiced = new Set();
  for (const inv of allInvoices) {
    if (inv.job_id != null && inv.job_id !== "") {
      jobIdsInvoiced.add(jobKey(inv.job_id));
    }
  }
  const totalInvoicedJobs = jobIdsInvoiced.size;

  const invById = Object.fromEntries(allInvoices.map((i) => [String(i.id), i]));
  let upsellRevenue = 0;
  const jobIdsWithUpsell = new Set();

  const ids = allInvoices.map((i) => i.id);
  const chunkSize = 500;
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunkIds = ids.slice(i, i + chunkSize);
    const ph = chunkIds.map((_, j) => `$${j + 2}`).join(", ");
    const { data: items, error: itemsErr } = await query(
      `SELECT invoice_id, line_total FROM invoice_items
       WHERE company_id = $1 AND invoice_id IN (${ph}) AND is_upsell = true`,
      [companyId, ...chunkIds]
    );

    if (itemsErr) throw itemsErr;
    for (const row of items || []) {
      upsellRevenue += parseFloat(row.line_total) || 0;
      const inv = invById[String(row.invoice_id)];
      if (inv?.job_id != null && inv.job_id !== "") {
        jobIdsWithUpsell.add(jobKey(inv.job_id));
      }
    }
  }

  const jobsWithUpsellCount = jobIdsWithUpsell.size;
  const upsellRatePct =
    totalInvoicedJobs > 0 ? ((jobsWithUpsellCount / totalInvoicedJobs) * 100).toFixed(2) : "0.00";

  return {
    jobs_with_upsell: jobsWithUpsellCount,
    upsell_revenue: upsellRevenue,
    total_invoiced_jobs: totalInvoicedJobs,
    upsell_conversion_rate_pct: upsellRatePct,
  };
}

module.exports = { fetchUpsellMetrics, fetchUpsellLineDetails, fetchUpsellPerformanceStats };
