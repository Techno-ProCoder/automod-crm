const { query, queryOne, queryMaybeOne, insert, update, updateOne, remove, upsert } = require("../../utils/pg");
const notificationHelper = require("../../utils/notificationHelper");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");

/** Resolve effective location: use user's locationId, or first company location when null. */
async function resolveEffectiveLocation(companyId, locationId) {
  if (locationId) return locationId;
  const { data } = await query(
    `SELECT id FROM locations WHERE company_id = $1 ORDER BY name ASC LIMIT 1`,
    [companyId]
  );
  return data?.[0]?.id ?? null;
}

// 📌 Get all invoices (Tier 1 - company-wide)
exports.getAllInvoices = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status, start_date, end_date, customer_id } = req.query;

    const parts = ["i.company_id = $1"];
    const params = [companyId];
    appendSqlLocationScope(parts, params, req.user, "location_id", "i");

    if (status) {
      params.push(status);
      parts.push(`i.status = $${params.length}`);
    }
    if (customer_id) {
      params.push(customer_id);
      parts.push(`i.customer_id = $${params.length}`);
    }
    if (start_date) {
      params.push(start_date);
      parts.push(`i.created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      parts.push(`i.created_at <= $${params.length}`);
    }

    const { data, error } = await query(
      `SELECT i.*,
        json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS customers,
        json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'is_refunded', j.is_refunded, 'refund_amount', j.refund_amount, 'vehicle', j.vehicle, 'customer_name', j.customer_name) AS jobs
       FROM invoices i
       INNER JOIN customers c ON c.id = i.customer_id
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE ${parts.join(" AND ")}
       ORDER BY i.created_at DESC`,
      params
    );

    if (error) throw error;

    const invoiceIds = (data || []).map((inv) => inv.id);
    const jobIds = (data || []).filter((inv) => inv.job_id).map((inv) => inv.job_id);
    let paymentsMap = {};
    let refundsMap = {};

    if (invoiceIds.length > 0) {
      const { data: payments } = await query(
        `SELECT invoice_id, amount FROM payments WHERE invoice_id = ANY($1::int[]) AND company_id = $2`,
        [invoiceIds, companyId]
      );
      
      // Group payments by invoice_id
      (payments || []).forEach(payment => {
        if (!paymentsMap[payment.invoice_id]) {
          paymentsMap[payment.invoice_id] = [];
        }
        paymentsMap[payment.invoice_id].push(payment);
      });
    }

    // Fetch refunds for all jobs
    if (jobIds.length > 0) {
      const { data: refunds } = await query(
        `SELECT job_id, refund_amount, status FROM refunds WHERE job_id = ANY($1::int[]) AND company_id = $2 AND status = 'completed'`,
        [jobIds, companyId]
      );
      
      // Group refunds by job_id
      (refunds || []).forEach(refund => {
        if (!refundsMap[refund.job_id]) {
          refundsMap[refund.job_id] = [];
        }
        refundsMap[refund.job_id].push(refund);
      });
    }

    // Add payment and refund info to each invoice
    const invoicesWithPayments = data.map(invoice => {
      const invoicePayments = paymentsMap[invoice.id] || [];
      const totalPaid = invoicePayments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      const balanceDue = Math.max(0, (parseFloat(invoice.total) || 0) - totalPaid);
      
      // Get refund info for this job
      const jobRefunds = invoice.job_id ? (refundsMap[invoice.job_id] || []) : [];
      const totalRefunded = jobRefunds.reduce((sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0);
      const isRefunded = invoice.jobs?.is_refunded || totalRefunded > 0;
      
      // Update status to refunded if refunded
      let finalStatus = invoice.status;
      if (isRefunded && invoice.status !== 'refunded') {
        finalStatus = 'refunded';
      }
      
      return {
        ...invoice,
        payments: invoicePayments,
        totalPaid,
        balanceDue,
        totalRefunded,
        isRefunded,
        status: finalStatus,
        jobs: invoice.jobs ? {
          ...invoice.jobs,
          is_refunded: isRefunded,
          refund_amount: totalRefunded
        } : invoice.jobs
      };
    });

    res.json({
      success: true,
      count: invoicesWithPayments.length,
      invoices: invoicesWithPayments
    });
  } catch (err) {
    console.error("Error in getAllInvoices:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch invoices",
      error: err.message 
    });
  }
};

// 📌 Get invoice by ID
exports.getInvoiceById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const invParts = ["i.id = $1", "i.company_id = $2"];
    const invParams = [id, companyId];
    appendSqlLocationScope(invParts, invParams, req.user, "location_id", "i");

    const { data, error } = await queryOne(
      `SELECT i.*,
        json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'address', c.address) AS customers,
        json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'vehicle', j.vehicle, 'customer_name', j.customer_name) AS jobs,
        COALESCE(
          (SELECT json_agg(ii.*) FROM invoice_items ii WHERE ii.invoice_id = i.id),
          '[]'::json
        ) AS invoice_items
       FROM invoices i
       LEFT JOIN customers c ON c.id = i.customer_id
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE ${invParts.join(" AND ")}`,
      invParams
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "Invoice not found" 
      });
    }

    // Get payments for this invoice
    const { data: payments } = await query(
      `SELECT * FROM payments WHERE invoice_id = $1 AND company_id = $2`,
      [id, companyId]
    );

    const totalPaid = (payments || []).reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const balanceDue = Math.max(0, (parseFloat(data.total) || 0) - totalPaid);

    res.json({
      success: true,
      invoice: {
        ...data,
        payments: payments || [],
        totalPaid,
        balanceDue
      }
    });
  } catch (err) {
    console.error("Error in getInvoiceById:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch invoice",
      error: err.message 
    });
  }
};

// 📌 Create new invoice
exports.createInvoice = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const invoiceData = req.body;

    // Generate invoice number if not provided
    if (!invoiceData.invoice_number) {
      const { data: lastInvoice } = await queryOne(
        `SELECT invoice_number FROM invoices WHERE company_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [companyId]
      );

      const lastNumber = lastInvoice ? parseInt(lastInvoice.invoice_number.split('-')[1]) : 0;
      invoiceData.invoice_number = `INV-${String(lastNumber + 1).padStart(6, '0')}`;
    }

    // Franchise scoping: force franchise location
    if (isFranchiseScoped(req.user)) {
      invoiceData.location_id = req.user.locationId;
    }

    const { data, error } = await insert("invoices", {
      ...invoiceData,
      company_id: companyId,
      created_by: userId,
      status: invoiceData.status || "draft",
    });

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Invoice created successfully",
      invoice: data
    });
  } catch (err) {
    console.error("Error in createInvoice:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to create invoice",
      error: err.message 
    });
  }
};

// 📌 Update invoice
exports.updateInvoice = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    let where = "id = $1 AND company_id = $2";
    const params = [id, companyId];
    if (isFranchiseScoped(req.user)) {
      where += " AND location_id = $3";
      params.push(req.user.locationId);
    }

    const { data, error } = await updateOne(
      "invoices",
      { ...updates, updated_at: new Date().toISOString() },
      where,
      params
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Invoice not found" });
    }

    res.json({ success: true, message: "Invoice updated successfully", invoice: data });
  } catch (err) {
    console.error("Error in updateInvoice:", err);
    res.status(500).json({ success: false, message: "Failed to update invoice", error: err.message });
  }
};

// 📌 Delete invoice
exports.deleteInvoice = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("invoices", "id = $1 AND company_id = $2", [id, companyId]);

    if (error) throw error;

    res.json({
      success: true,
      message: "Invoice deleted successfully"
    });
  } catch (err) {
    console.error("Error in deleteInvoice:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to delete invoice",
      error: err.message 
    });
  }
};

// 📌 Get invoice statistics
exports.getInvoiceStats = async (req, res) => {
  try {
    const { companyId } = req.user;

    const invParts = ["company_id = $1"];
    const invParams = [companyId];
    appendSqlLocationScope(invParts, invParams, req.user);

    const { data: invoices, error: invoicesError } = await query(
      `SELECT id, status, total FROM invoices WHERE ${invParts.join(" AND ")}`,
      invParams
    );

    if (invoicesError) throw invoicesError;

    const { data: payments, error: paymentsError } = await query(
      `SELECT invoice_id, amount FROM payments WHERE company_id = $1`,
      [companyId]
    );

    if (paymentsError) throw paymentsError;

    // Calculate paid amount per invoice
    const invoicePayments = {};
    (payments || []).forEach(payment => {
      if (!invoicePayments[payment.invoice_id]) {
        invoicePayments[payment.invoice_id] = 0;
      }
      invoicePayments[payment.invoice_id] += parseFloat(payment.amount || 0);
    });

    const stats = {
      total: invoices.length,
      draft: invoices.filter(inv => inv.status === 'draft').length,
      pending: invoices.filter(inv => inv.status === 'pending' || inv.status === 'partial').length,
      paid: invoices.filter(inv => inv.status === 'paid').length,
      overdue: invoices.filter(inv => inv.status === 'overdue').length,
      total_revenue: invoices.reduce((sum, inv) => sum + (parseFloat(inv.total) || 0), 0),
      total_paid: invoices.reduce((sum, inv) => sum + (invoicePayments[inv.id] || 0), 0),
      total_pending: invoices.reduce((sum, inv) => sum + ((parseFloat(inv.total) || 0) - (invoicePayments[inv.id] || 0)), 0)
    };

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getInvoiceStats:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch invoice statistics",
      error: err.message 
    });
  }
};

// 📌 Check for pending payments on completed jobs (same as Tier 1)
// 📌 Get total cash from invoices for a specific date
exports.getDailyCashTotal = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { date } = req.params;
    const { location_id } = req.query; // Get location_id from query params

    if (!date) {
      return res.status(400).json({
        success: false,
        message: "Date parameter is required"
      });
    }

    if (!location_id) {
      return res.status(400).json({
        success: false,
        message: "Location is required"
      });
    }

    // Parse date and set time range for the day
    const startDate = new Date(date);
    if (isNaN(startDate.getTime())) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format. Please use YYYY-MM-DD format"
      });
    }
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    // Get all payments made with cash method on this date
    const { data: payments, error: paymentsError } = await query(
      `SELECT p.id, p.amount, p.method, p.captured_at, p.invoice_id,
        json_build_object('company_id', i.company_id, 'location_id', i.location_id) AS invoices
       FROM payments p
       INNER JOIN invoices i ON i.id = p.invoice_id
       WHERE p.company_id = $1 AND p.method = 'cash'
         AND p.captured_at >= $2 AND p.captured_at <= $3 AND i.location_id = $4`,
      [companyId, startDate.toISOString(), endDate.toISOString(), location_id]
    );

    if (paymentsError) throw paymentsError;

    // Filter by selected location
    const filteredPayments = payments || [];

    // Calculate total cash
    const totalCash = filteredPayments.reduce((sum, payment) => {
      return sum + (parseFloat(payment.amount) || 0);
    }, 0);

    res.json({
      success: true,
      date: date,
      totalCash: totalCash,
      paymentCount: filteredPayments.length,
      payments: filteredPayments.map(p => ({
        id: p.id,
        amount: p.amount,
        invoice_id: p.invoice_id,
        captured_at: p.captured_at
      }))
    });
  } catch (err) {
    console.error("Error in getDailyCashTotal:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch daily cash total",
      error: err.message
    });
  }
};

// 📌 Submit daily cash reconciliation
exports.submitCashReconciliation = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { date, location_id, cash_collected, notes } = req.body;

    if (!date || cash_collected === undefined || cash_collected === null) {
      return res.status(400).json({
        success: false,
        message: "Date and cash_collected are required"
      });
    }

    if (!location_id) {
      return res.status(400).json({
        success: false,
        message: "Location is required"
      });
    }

    // Parse date and set time range for the day
    const startDate = new Date(date);
    if (isNaN(startDate.getTime())) {
      return res.status(400).json({
        success: false,
        message: "Invalid date format. Please use YYYY-MM-DD format"
      });
    }
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    // Get total cash from invoices (cash payments) for this date
    const { data: payments, error: paymentsError } = await query(
      `SELECT p.id, p.amount, p.method, p.captured_at, p.invoice_id,
        json_build_object('company_id', i.company_id, 'location_id', i.location_id) AS invoices
       FROM payments p
       INNER JOIN invoices i ON i.id = p.invoice_id
       WHERE p.company_id = $1 AND p.method = 'cash'
         AND p.captured_at >= $2 AND p.captured_at <= $3 AND i.location_id = $4`,
      [companyId, startDate.toISOString(), endDate.toISOString(), location_id]
    );

    if (paymentsError) throw paymentsError;

    // Filter by selected location
    const filteredPayments = payments || [];

    // Calculate total cash from invoices
    const cashFromInvoices = filteredPayments.reduce((sum, payment) => {
      return sum + (parseFloat(payment.amount) || 0);
    }, 0);

    // Calculate discrepancy
    const cashCollected = parseFloat(cash_collected) || 0;
    const discrepancy = cashCollected - cashFromInvoices;

    // Save to daily_cash_reports table
    const { data: cashReport, error: cashReportError } = await upsert(
      "daily_cash_reports",
      {
        company_id: companyId,
        location_id: location_id,
        report_date: date,
        cash_in_hand: cashCollected,
        cash_punched: cashFromInvoices,
        discrepancy: discrepancy,
        notes: notes || null,
        created_by: userId,
        updated_at: new Date().toISOString(),
      },
      ["company_id", "location_id", "report_date"]
    );

    if (cashReportError) throw cashReportError;

    // Trigger notification if discrepancy is more than 10
    if (Math.abs(discrepancy) > 10) {
      await notificationHelper.notifyCashDiscrepancy(
        companyId,
        location_id,
        cashCollected,
        cashFromInvoices,
        discrepancy
      );
    }

    res.json({
      success: true,
      message: "Cash reconciliation submitted successfully",
      reconciliation: {
        date: date,
        cash_collected: cashCollected,
        cash_from_invoices: cashFromInvoices,
        discrepancy: discrepancy,
        has_discrepancy: Math.abs(discrepancy) > 10
      },
      cashReport: cashReport
    });
  } catch (err) {
    console.error("Error in submitCashReconciliation:", err);
    res.status(500).json({
      success: false,
      message: "Failed to submit cash reconciliation",
      error: err.message
    });
  }
};

// 📌 Get cash reconciliation logs/history
exports.getCashReconciliationLogs = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { start_date, end_date, limit = 100 } = req.query;

    const logParts = ["dcr.company_id = $1"];
    const logParams = [companyId];
    let idx = 2;

    if (locationId) {
      logParams.push(locationId);
      logParts.push(`dcr.location_id = $${idx++}`);
    }
    if (start_date) {
      logParams.push(start_date);
      logParts.push(`dcr.report_date >= $${idx++}`);
    }
    if (end_date) {
      logParams.push(end_date);
      logParts.push(`dcr.report_date <= $${idx++}`);
    }
    logParams.push(parseInt(limit));

    const { data, error } = await query(
      `SELECT dcr.*,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS created_by_user
       FROM daily_cash_reports dcr
       LEFT JOIN users u ON u.id = dcr.created_by
       WHERE ${logParts.join(" AND ")}
       ORDER BY dcr.report_date DESC, dcr.created_at DESC
       LIMIT $${logParams.length}`,
      logParams
    );

    if (error) throw error;

    res.json({
      success: true,
      logs: data || [],
      count: (data || []).length
    });
  } catch (err) {
    console.error("Error in getCashReconciliationLogs:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch cash reconciliation logs",
      error: err.message
    });
  }
};

// 📌 Submit cash collection (skim) entry
exports.submitCashCollection = async (req, res) => {
  try {
    const { companyId, id: userId, name: userName } = req.user;
    const { date, location_id, cash_amount, skimmed_amount, notes } = req.body;

    if (!date || !location_id || cash_amount === undefined || skimmed_amount === undefined) {
      return res.status(400).json({
        success: false,
        message: "Date, location_id, cash_amount, and skimmed_amount are required"
      });
    }

    // Validate amounts
    const cashAmt = parseFloat(cash_amount);
    const skimmedAmt = parseFloat(skimmed_amount);

    if (isNaN(cashAmt) || cashAmt < 0 || isNaN(skimmedAmt) || skimmedAmt < 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid amounts. Both cash_amount and skimmed_amount must be positive numbers"
      });
    }

    // Check if cash amount exceeds threshold
    if (cashAmt < 10000) {
      return res.status(400).json({
        success: false,
        message: "Cash collection entry is only required when cash amount exceeds $10,000"
      });
    }

    // Insert cash collection entry
    const { data: collectionEntry, error: insertError } = await insert("cash_collection_skim", {
      company_id: companyId,
      location_id: location_id,
      collection_date: date,
      cash_amount: cashAmt,
      skimmed_amount: skimmedAmt,
      collected_by: userId,
      collected_by_name: userName || "Unknown",
      notes: notes || null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (insertError) throw insertError;

    res.json({
      success: true,
      message: "Cash collection entry submitted successfully",
      collection: collectionEntry
    });
  } catch (err) {
    console.error("Error in submitCashCollection:", err);
    res.status(500).json({
      success: false,
      message: "Failed to submit cash collection entry",
      error: err.message
    });
  }
};

// 📌 Get cash collection entries
exports.getCashCollectionEntries = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { start_date, end_date, location_id, limit = 100 } = req.query;

    const ccParts = ["ccs.company_id = $1"];
    const ccParams = [companyId];
    let ccIdx = 2;

    const effectiveLocationId = location_id || locationId;
    if (effectiveLocationId) {
      ccParams.push(effectiveLocationId);
      ccParts.push(`ccs.location_id = $${ccIdx++}`);
    }
    if (start_date) {
      ccParams.push(start_date);
      ccParts.push(`ccs.collection_date >= $${ccIdx++}`);
    }
    if (end_date) {
      ccParams.push(end_date);
      ccParts.push(`ccs.collection_date <= $${ccIdx++}`);
    }
    ccParams.push(parseInt(limit));

    const { data, error } = await query(
      `SELECT ccs.*,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS collected_by_user,
        json_build_object('id', l.id, 'name', l.name) AS locations
       FROM cash_collection_skim ccs
       LEFT JOIN users u ON u.id = ccs.collected_by
       INNER JOIN locations l ON l.id = ccs.location_id
       WHERE ${ccParts.join(" AND ")}
       ORDER BY ccs.collection_date DESC, ccs.created_at DESC
       LIMIT $${ccParams.length}`,
      ccParams
    );

    if (error) throw error;

    res.json({
      success: true,
      entries: data || [],
      count: (data || []).length
    });
  } catch (err) {
    console.error("Error in getCashCollectionEntries:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch cash collection entries",
      error: err.message
    });
  }
};

// 📌 Get cash collection entry for a specific date
exports.getCashCollectionByDate = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { date } = req.params;
    const { location_id } = req.query;

    if (!date) {
      return res.status(400).json({
        success: false,
        message: "Date parameter is required"
      });
    }

    const effectiveLocationId = location_id || locationId;
    if (!effectiveLocationId) {
      return res.status(400).json({
        success: false,
        message: "Location is required"
      });
    }

    const { data, error } = await queryMaybeOne(
      `SELECT ccs.*,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS collected_by_user,
        json_build_object('id', l.id, 'name', l.name) AS locations
       FROM cash_collection_skim ccs
       LEFT JOIN users u ON u.id = ccs.collected_by
       INNER JOIN locations l ON l.id = ccs.location_id
       WHERE ccs.company_id = $1 AND ccs.location_id = $2 AND ccs.collection_date = $3
       ORDER BY ccs.created_at DESC
       LIMIT 1`,
      [companyId, effectiveLocationId, date]
    );

    if (error) throw error;

    res.json({
      success: true,
      entry: data || null,
      exists: !!data
    });
  } catch (err) {
    console.error("Error in getCashCollectionByDate:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch cash collection entry",
      error: err.message
    });
  }
};
