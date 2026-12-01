const { query, queryOne, insert, update } = require("../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../utils/franchiseScope");
const notificationHelper = require("../utils/notificationHelper");

exports.processRefund = async (req, res) => {
  console.log("=== processRefund called ===");
  try {
    const { companyId, id: userId, company_id } = req.user;
    const effectiveCompanyId = companyId || company_id;
    const { job_id } = req.params;
    const { refund_amount, refund_reason, refund_method } = req.body;

    if (!job_id) {
      return res.status(400).json({ success: false, message: "Job ID is required" });
    }

    const parsedRefundAmount = parseFloat(refund_amount);
    if (
      refund_amount === undefined || refund_amount === null || refund_amount === "" ||
      Number.isNaN(parsedRefundAmount) || parsedRefundAmount < 0
    ) {
      return res.status(400).json({ success: false, message: "Refund amount must be 0 or greater" });
    }

    const trimmedRefundReason = typeof refund_reason === "string" ? refund_reason.trim() : "";
    if (!trimmedRefundReason) {
      return res.status(400).json({ success: false, message: "Refund reason is required" });
    }

    const jobParts = ["id = $1", "company_id = $2"];
    const jobParams = [job_id, effectiveCompanyId];
    appendSqlLocationScope(jobParts, jobParams, req.user);

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code, customer_name, company_id, location_id, is_refunded
       FROM jobs WHERE ${jobParts.join(" AND ")}`,
      jobParams
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }
    if (job.is_refunded) {
      return res.status(400).json({ success: false, message: "This job has already been refunded or cancelled" });
    }

    const { data: invoice } = await queryOne(
      "SELECT id, total, status FROM invoices WHERE job_id = $1 AND company_id = $2",
      [job_id, effectiveCompanyId]
    );

    let totalPaid = 0;
    if (invoice) {
      const { data: payments } = await query(
        "SELECT amount FROM payments WHERE invoice_id = $1 AND company_id = $2",
        [invoice.id, effectiveCompanyId]
      );
      totalPaid = (payments || []).reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    }

    const { data: existingRefunds } = await query(
      `SELECT refund_amount FROM refunds
       WHERE job_id = $1 AND company_id = $2 AND status = 'completed'`,
      [job_id, effectiveCompanyId]
    );

    const totalRefunded = (existingRefunds || []).reduce(
      (sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0
    );
    const refundableAmount = Math.max(0, totalPaid - totalRefunded);

    if (parsedRefundAmount === 0 && totalPaid > 0) {
      return res.status(400).json({
        success: false,
        message: "Refund amount must be greater than 0 when payments have been made",
      });
    }
    if (parsedRefundAmount > refundableAmount) {
      return res.status(400).json({
        success: false,
        message: `Refund amount (${parsedRefundAmount}) exceeds refundable amount (${refundableAmount.toFixed(2)})`,
      });
    }

    const newJobStatus = totalPaid > 0 ? "Refunded" : "Cancelled";

    const { data: refund, error: refundError } = await insert("refunds", {
      company_id: effectiveCompanyId,
      location_id: job.location_id,
      job_id: parseInt(job_id, 10),
      invoice_id: invoice?.id || null,
      refund_amount: parsedRefundAmount,
      original_amount: totalPaid,
      refund_reason: trimmedRefundReason,
      refund_method: refund_method || "cash",
      status: "completed",
      refunded_by: userId,
      refund_date: new Date().toISOString(),
    });

    if (refundError) throw refundError;

    await update(
      "jobs",
      {
        is_refunded: true,
        status: newJobStatus,
        refund_amount: parsedRefundAmount,
        refund_date: new Date().toISOString(),
        refund_reason: trimmedRefundReason,
        refunded_by: userId,
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [job_id, effectiveCompanyId]
    );

    if (invoice) {
      await update(
        "invoices",
        { status: "refunded", updated_at: new Date().toISOString() },
        "id = $1 AND company_id = $2",
        [invoice.id, effectiveCompanyId]
      );
    }

    await notificationHelper.notifyJobRefundProcessed({
      companyId: effectiveCompanyId,
      locationId: job.location_id,
      jobId: parseInt(job_id, 10),
      jobCode: job.job_code,
      customerName: job.customer_name,
      refundAmount: parsedRefundAmount,
      refundReason: trimmedRefundReason,
      refundedByUserId: userId,
    });

    insert("user_activity_log", {
      user_id: userId,
      company_id: effectiveCompanyId,
      location_id: job.location_id || null,
      activity_type: "CREATE",
      module: "refunds",
      action: "job_refund_processed",
      record_id: String(refund.id),
      new_values: {
        job_id: parseInt(job_id, 10),
        refund_id: refund.id,
        refund_amount: parsedRefundAmount,
        refund_reason: trimmedRefundReason,
        refund_method: refund_method || "cash",
        refunded_by: userId,
      },
      tier_level: req.user?.tierLevel ?? req.user?.tier_level ?? null,
      ip_address: req.ip || req.connection?.remoteAddress,
      user_agent: typeof req.get === "function" ? req.get("User-Agent") : null,
    }).then(({ error: logErr }) => {
      if (logErr) console.error("user_activity_log (refund):", logErr.message || logErr);
    });

    res.status(201).json({ success: true, message: "Refund processed successfully", refund });
  } catch (err) {
    console.error("=== Error in processRefund ===", err.message);
    res.status(500).json({ success: false, message: "Failed to process refund", error: err.message });
  }
};

exports.getJobRefund = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const effectiveCompanyId = companyId || company_id;
    const { job_id } = req.params;

    const parts = ["r.job_id = $1", "r.company_id = $2"];
    const params = [job_id, effectiveCompanyId];
    appendSqlLocationScope(parts, params, req.user, "location_id", "r");

    const { data: refunds, error } = await query(
      `SELECT r.*,
              json_build_object('id', j.id, 'job_code', j.job_code, 'customer_name', j.customer_name, 'vehicle', j.vehicle) AS jobs,
              json_build_object('id', u.id, 'first_name', u.name, 'last_name', '') AS users
       FROM refunds r
       LEFT JOIN jobs j ON j.id = r.job_id
       LEFT JOIN users u ON u.id = r.refunded_by
       WHERE ${parts.join(" AND ")}
       ORDER BY r.created_at DESC`,
      params
    );

    if (error) throw error;
    res.json({ success: true, refunds: refunds || [] });
  } catch (err) {
    console.error("Error in getJobRefund:", err);
    res.status(500).json({ success: false, message: "Failed to get refund details", error: err.message });
  }
};

exports.getRefundedJobs = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const effectiveCompanyId = companyId || company_id;
    const { location_id, start_date, end_date, limit = 50, offset = 0 } = req.query;

    const parts = ["r.company_id = $1"];
    const params = [effectiveCompanyId];

    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      parts.push(`r.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      parts.push(`r.location_id = $${params.length}`);
    }
    if (start_date) {
      params.push(start_date);
      parts.push(`r.refund_date >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      parts.push(`r.refund_date <= $${params.length}`);
    }

    const where = parts.join(" AND ");
    const lim = parseInt(limit, 10);
    const off = parseInt(offset, 10);

    const { data, error } = await query(
      `SELECT r.*,
              json_build_object('id', j.id, 'job_code', j.job_code, 'customer_name', j.customer_name, 'vehicle', j.vehicle, 'status', j.status, 'created_at', j.created_at) AS jobs,
              json_build_object('id', i.id, 'total', i.total, 'status', i.status) AS invoices
       FROM refunds r
       LEFT JOIN jobs j ON j.id = r.job_id
       LEFT JOIN invoices i ON i.id = r.invoice_id
       WHERE ${where}
       ORDER BY r.refund_date DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, lim, off]
    );

    const { data: countRow } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM refunds r WHERE ${where}`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      refunds: data || [],
      total: countRow?.count ?? 0,
      limit: lim,
      offset: off,
    });
  } catch (err) {
    console.error("Error in getRefundedJobs:", err);
    res.status(500).json({ success: false, message: "Failed to get refunded jobs", error: err.message });
  }
};

exports.getRefundStats = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const effectiveCompanyId = companyId || company_id;
    const { location_id, start_date, end_date } = req.query;

    const parts = ["company_id = $1", "status = 'completed'"];
    const params = [effectiveCompanyId];

    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      parts.push(`location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      parts.push(`location_id = $${params.length}`);
    }
    if (start_date) {
      params.push(start_date);
      parts.push(`refund_date >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      parts.push(`refund_date <= $${params.length}`);
    }

    const { data: refunds, error } = await query(
      `SELECT id, refund_amount, refund_date, status FROM refunds WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const totalRefunds = refunds?.length || 0;
    const totalRefundAmount = (refunds || []).reduce(
      (sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0
    );

    const refundsByMonth = {};
    (refunds || []).forEach((refund) => {
      if (refund.refund_date) {
        const month = new Date(refund.refund_date).toISOString().slice(0, 7);
        if (!refundsByMonth[month]) refundsByMonth[month] = { count: 0, amount: 0 };
        refundsByMonth[month].count++;
        refundsByMonth[month].amount += parseFloat(refund.refund_amount) || 0;
      }
    });

    const invParts = ["company_id = $1", "status = ANY($2::text[])"];
    const invParams = [effectiveCompanyId, ["paid", "partial"]];
    appendSqlLocationScope(invParts, invParams, req.user);

    const { data: invoices } = await query(
      `SELECT total FROM invoices WHERE ${invParts.join(" AND ")}`,
      invParams
    );

    const totalRevenue = (invoices || []).reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0);
    const refundRate = totalRevenue > 0 ? ((totalRefundAmount / totalRevenue) * 100).toFixed(2) : 0;

    res.json({
      success: true,
      stats: {
        total_refunds: totalRefunds,
        total_refund_amount: totalRefundAmount,
        total_revenue: totalRevenue,
        refund_rate: parseFloat(refundRate),
        refunds_by_month: refundsByMonth,
      },
    });
  } catch (err) {
    console.error("Error in getRefundStats:", err);
    res.status(500).json({ success: false, message: "Failed to get refund stats", error: err.message });
  }
};

exports.getJobBillingForRefund = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const effectiveCompanyId = companyId || company_id;
    const { job_id } = req.params;

    const jobParts = ["id = $1", "company_id = $2"];
    const jobParams = [job_id, effectiveCompanyId];
    appendSqlLocationScope(jobParts, jobParams, req.user);

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code, customer_name, vehicle, is_refunded, refund_amount
       FROM jobs WHERE ${jobParts.join(" AND ")}`,
      jobParams
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }

    const { data: invoice } = await queryOne(
      `SELECT id, total, subtotal, tax, status FROM invoices
       WHERE job_id = $1 AND company_id = $2`,
      [job_id, effectiveCompanyId]
    );

    let totalPaid = 0;
    let payments = [];
    if (invoice) {
      const { data: paymentsData } = await query(
        `SELECT * FROM payments WHERE invoice_id = $1 AND company_id = $2 ORDER BY captured_at ASC`,
        [invoice.id, effectiveCompanyId]
      );
      payments = paymentsData || [];
      totalPaid = payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);

      const { data: items } = await query(
        "SELECT * FROM invoice_items WHERE invoice_id = $1",
        [invoice.id]
      );
      invoice.invoice_items = items || [];
    }

    const { data: existingRefunds } = await query(
      `SELECT * FROM refunds WHERE job_id = $1 AND company_id = $2 AND status = 'completed'`,
      [job_id, effectiveCompanyId]
    );

    const totalRefunded = (existingRefunds || []).reduce(
      (sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0
    );

    res.json({
      success: true,
      job: {
        id: job.id,
        job_code: job.job_code,
        customer_name: job.customer_name,
        vehicle: job.vehicle,
        is_refunded: job.is_refunded,
      },
      billing: {
        invoice: invoice || null,
        total_amount: invoice?.total || 0,
        total_paid: totalPaid,
        total_refunded: totalRefunded,
        refundable_amount: Math.max(0, totalPaid - totalRefunded),
        payments,
      },
      existing_refunds: existingRefunds || [],
    });
  } catch (err) {
    console.error("Error in getJobBillingForRefund:", err);
    res.status(500).json({ success: false, message: "Failed to get billing info for refund", error: err.message });
  }
};
