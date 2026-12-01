const { query, queryOne, updateOne } = require("../../utils/pg");
const { resolveServiceNamesForJobs } = require("../../utils/resolveServiceNamesForJobs");
const { resolveVehicleDetailsForJobs } = require("../../utils/resolveVehicleDetailsForJobs");

const ACTIVE_NORMALIZED = new Set(["pending", "not_started", "waiting", "in_progress", "delayed"]);

const ACTIVE_STATUS_DB_VALUES = [
  "pending", "Pending", "not_started", "Not Started", "waiting", "Waiting",
  "in_progress", "In Progress", "delayed", "Delayed",
];

const JOB_EMBED_SELECT = `
  j.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS customers,
  json_build_object('id', b.id, 'name', b.name, 'bay_number', b.bay_number) AS bays,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const JOB_EMBED_FROM = `
  FROM jobs j
  LEFT JOIN customers c ON c.id = j.customer_id
  LEFT JOIN bays b ON b.id = j.bay_id
  LEFT JOIN locations l ON l.id = j.location_id`;

function normalizeStatus(status) {
  return String(status || "").toLowerCase().replace(/\s+/g, "_");
}

function isActiveBoardJob(job) {
  return ACTIVE_NORMALIZED.has(normalizeStatus(job?.status)) || job?.delayed === true;
}

const PRICE_FIELDS = new Set([
  "refund_amount", "has_billing", "billing_fully_paid", "invoice_id", "total", "subtotal",
  "tax_amount", "discount_amount", "price", "unit_price", "line_total", "amount",
  "paid_amount", "balance_due",
]);

function formatJobForDisplay(job) {
  if (!job || typeof job !== "object") return job;
  return {
    ...job,
    job_id: job.job_code || job.human_code || `Job #${job.id}`,
    customer_name: job.customer_name || job.customers?.name || null,
    customer_phone: job.customer_phone ?? job.customers?.phone ?? null,
    customer_email: job.customer_email ?? job.customers?.email ?? null,
  };
}

function sanitizeJobForDisplay(job) {
  if (!job || typeof job !== "object") return job;
  const out = { ...job };
  for (const key of PRICE_FIELDS) delete out[key];
  delete out.job_items;
  if (Array.isArray(out.services)) {
    out.services = out.services.map((svc) => {
      if (!svc || typeof svc !== "object") return svc;
      const { price, unit_price, total, amount, ...rest } = svc;
      if (Array.isArray(rest.steps)) {
        rest.steps = rest.steps.map((step) => {
          if (!step || typeof step !== "object") return step;
          const { price: _p, unit_price: _u, total: _t, amount: _a, ...stepRest } = step;
          return stepRest;
        });
      }
      return rest;
    });
  }
  return out;
}

function getLocationId(req) {
  return req.user.locationId || req.user.location_id;
}

function getCompanyId(req) {
  return req.user.companyId || req.user.company_id;
}

exports.getAllJobs = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const locationId = getLocationId(req);
    const { status, priority, customer_id, bay_id, start_date, end_date, active } = req.query;

    if (!companyId || !locationId) {
      return res.status(403).json({
        success: false,
        message: "Command Station requires company and branch location assignment",
      });
    }

    let sql = `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM}
      WHERE j.company_id = $1 AND j.location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;

    if (active === "1" || active === "true") {
      sql += ` AND j.status = ANY($${idx++}::text[])`;
      params.push(ACTIVE_STATUS_DB_VALUES);
    } else if (status) {
      sql += ` AND j.status = $${idx++}`;
      params.push(status);
    }
    if (priority) { sql += ` AND j.priority = $${idx++}`; params.push(priority); }
    if (customer_id) { sql += ` AND j.customer_id = $${idx++}`; params.push(customer_id); }
    if (bay_id) { sql += ` AND j.bay_id = $${idx++}`; params.push(bay_id); }
    if (start_date) { sql += ` AND j.created_at >= $${idx++}`; params.push(start_date); }
    if (end_date) { sql += ` AND j.created_at <= $${idx++}`; params.push(end_date); }
    sql += ` ORDER BY j.created_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    let rows = data || [];
    if (active === "1" || active === "true") {
      rows = rows.filter(isActiveBoardJob);
    }

    const jobs = (
      await resolveVehicleDetailsForJobs(
        await resolveServiceNamesForJobs(rows.map(sanitizeJobForDisplay), companyId),
        companyId
      )
    ).map(formatJobForDisplay);

    res.json({ success: true, count: jobs.length, jobs });
  } catch (err) {
    console.error("tier7 getAllJobs:", err);
    res.status(500).json({ success: false, message: "Failed to fetch jobs", error: err.message });
  }
};

exports.getJobById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const locationId = getLocationId(req);
    const { id } = req.params;

    if (!companyId || !locationId) {
      return res.status(403).json({
        success: false,
        message: "Command Station requires company and branch location assignment",
      });
    }

    const { data, error } = await queryOne(
      `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM}
       WHERE j.id = $1 AND j.company_id = $2 AND j.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }

    const [job] = (
      await resolveVehicleDetailsForJobs(
        await resolveServiceNamesForJobs([sanitizeJobForDisplay(data)], companyId),
        companyId
      )
    ).map(formatJobForDisplay);

    res.json({ success: true, job });
  } catch (err) {
    console.error("tier7 getJobById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch job", error: err.message });
  }
};
