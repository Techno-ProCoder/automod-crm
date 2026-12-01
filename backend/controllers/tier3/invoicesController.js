const { query, queryOne, queryMaybeOne, insert, update, updateOne, remove, upsert } = require("../../utils/pg");
const notificationHelper = require("../../utils/notificationHelper");

function tier3LocationId(user) {
  return user?.locationId ?? user?.location_id ?? null;
}

/** Tier 3: invoices at this branch OR tied to jobs at this branch. */
function appendTier3InvoiceLocationScope(parts, params, user) {
  const locationId = tier3LocationId(user);
  if (!locationId) return false;
  params.push(locationId);
  const n = params.length;
  parts.push(`(i.location_id = $${n} OR j.location_id = $${n})`);
  return true;
}

function appendTier3RefundLocationScope(parts, params, user) {
  const locationId = tier3LocationId(user);
  if (!locationId) return;
  params.push(locationId);
  parts.push(`r.location_id = $${params.length}`);
}

// 📌 Get all invoices (Tier 3 - location restricted)
exports.getAllInvoices = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { status, start_date, end_date, customer_id } = req.query;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Location ID not found. Please contact admin to assign you to a location.",
      });
    }

    const parts = ["i.company_id = $1"];
    const params = [companyId];
    appendTier3InvoiceLocationScope(parts, params, req.user);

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
    appendTier3InvoiceLocationScope(invParts, invParams, req.user);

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

    const locationId = tier3LocationId(req.user);
    if (locationId) {
      invoiceData.location_id = locationId;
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

// 📌 Update invoice (with notification to Tier 1/1A)
exports.updateInvoice = async (req, res) => {
  try {
    const { companyId, id: userId, tier_level: tierLevel, first_name, last_name } = req.user;
    const { id } = req.params;
    const updates = req.body;

    // Get the original invoice for comparison
    const { data: originalInvoice, error: fetchError } = await queryOne(
      `SELECT i.*,
        json_build_object('id', j.id, 'job_code', j.job_code, 'customer_name', j.customer_name) AS jobs
       FROM invoices i
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE i.id = $1 AND i.company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!originalInvoice) {
      return res.status(404).json({ 
        success: false, 
        message: "Invoice not found" 
      });
    }

    const { data, error } = await updateOne(
      "invoices",
      { ...updates, updated_at: new Date().toISOString(), last_modified_by: userId },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    // 🔔 Create notification for Tier 1 and Tier 1A about the invoice edit
    const userName = `${first_name || ''} ${last_name || ''}`.trim() || 'Tier 2 User';
    const jobCode = originalInvoice.jobs?.job_code || `Invoice #${id}`;
    const customerName = originalInvoice.jobs?.customer_name || 'Unknown Customer';
    
    const invNotif = await notificationHelper.createNotification({
      companyId,
      locationId: null,
      targetTierLevels: [1, 11],
      type: 'invoice_edited',
      message: `Invoice for ${jobCode} (${customerName}) was edited by ${userName} (Tier 2)`,
      severity: notificationHelper.SEVERITY.MEDIUM,
      actionLink: '/tier1/billing',
      jobId: originalInvoice.job_id
    });
    if (!invNotif?.success) {
      console.warn('Invoice edit notification failed:', invNotif?.error);
    }

    res.json({
      success: true,
      message: "Invoice updated successfully",
      invoice: data
    });
  } catch (err) {
    console.error("Error in updateInvoice:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to update invoice",
      error: err.message 
    });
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

    const invParts = ["i.company_id = $1"];
    const invParams = [companyId];
    appendTier3InvoiceLocationScope(invParts, invParams, req.user);

    const { data: invoices, error: invoicesError } = await query(
      `SELECT i.id, i.status, i.total FROM invoices i
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE ${invParts.join(" AND ")}`,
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
exports.checkPendingPayments = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id } = req.query;

    const ppParts = ["i.company_id = $1", "i.status IN ('pending', 'partial')", "j.status IN ('completed', 'done', 'ready')"];
    const ppParams = [companyId];
    appendTier3InvoiceLocationScope(ppParts, ppParams, req.user);

    const { data, error } = await query(
      `SELECT i.*,
        json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'customer_name', j.customer_name, 'vehicle', j.vehicle) AS jobs,
        json_build_object('id', c.id, 'name', c.name, 'phone', c.phone) AS customers
       FROM invoices i
       INNER JOIN jobs j ON j.id = i.job_id
       LEFT JOIN customers c ON c.id = i.customer_id
       WHERE ${ppParts.join(" AND ")}
       ORDER BY i.created_at DESC`,
      ppParams
    );

    if (error) throw error;

    // Get payments for each invoice
    const invoiceIds = (data || []).map(inv => inv.id);
    
    let payments = [];
    if (invoiceIds.length > 0) {
      const { data: paymentsData } = await query(
        `SELECT invoice_id, amount FROM payments WHERE invoice_id = ANY($1::int[])`,
        [invoiceIds]
      );
      payments = paymentsData || [];
    }

    // Calculate balance for each invoice
    const pendingPayments = (data || []).map(invoice => {
      const invoicePayments = payments.filter(p => p.invoice_id === invoice.id);
      const totalPaid = invoicePayments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      const balanceDue = Math.max(0, (parseFloat(invoice.total) || 0) - totalPaid);

      return {
        ...invoice,
        totalPaid,
        balanceDue
      };
    }).filter(inv => inv.balanceDue > 0);

    res.json({
      success: true,
      count: pendingPayments.length,
      pendingPayments
    });

  } catch (err) {
    console.error("Error in checkPendingPayments:", err);
    res.status(500).json({
      success: false,
      message: "Failed to check pending payments",
      error: err.message
    });
  }
};

// 📌 Complete payment for a job (remaining balance)
exports.completeJobPayment = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { job_id } = req.params;
    const { payment_method, amount, notes, payment_status = 'paid', due_date = null } = req.body;

    // Validate due date if payment status is 'due'
    if (payment_status === 'due' && !due_date) {
      return res.status(400).json({
        success: false,
        message: "Due date is required when marking payment as due"
      });
    }

    // For 'paid' status, validate amount
    if (payment_status === 'paid' && (!amount || amount <= 0)) {
      return res.status(400).json({
        success: false,
        message: "Payment amount is required"
      });
    }

    // Get existing invoice for this job
    const { data: invoice, error: invoiceError } = await queryMaybeOne(
      `SELECT * FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (invoiceError) throw invoiceError;

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: "No billing found for this job"
      });
    }

    // Get existing payments
    const { data: existingPayments } = await query(
      `SELECT amount FROM payments WHERE invoice_id = $1 AND company_id = $2`,
      [invoice.id, companyId]
    );

    const totalPaid = (existingPayments || []).reduce(
      (sum, p) => sum + (parseFloat(p.amount) || 0), 
      0
    );

    const balanceDue = Math.max(0, (parseFloat(invoice.total) || 0) - totalPaid);

    // Handle payment status
    let paymentRecord = null;
    let newTotalPaid = totalPaid;
    let newBalance = balanceDue;
    let newStatus = invoice.status;

    if (payment_status === 'due') {
      // Mark as due: record partial payment if amount > 0, then set due_date for remainder
      const amountNum = parseFloat(amount) || 0;
      if (amountNum > balanceDue) {
        return res.status(400).json({
          success: false,
          message: `Amount paid at this time exceeds balance due (${balanceDue.toFixed(2)})`
        });
      }
      newStatus = 'pending';
      if (amountNum > 0 && amountNum <= balanceDue) {
        const { data: payment, error: paymentError } = await insert("payments", {
          company_id: companyId,
          invoice_id: invoice.id,
          provider: "manual",
          method: payment_method || "cash",
          amount: amountNum,
          fees: 0,
          txn_ref: `PAY-${Date.now()}`,
          captured_at: new Date().toISOString(),
          meta: {
            created_by: userId,
            job_id: job_id,
            stage: "job_completion",
            notes: (notes || "") + " (partial at time of marking due)",
          },
        });
        if (!paymentError) {
          paymentRecord = payment;
          newTotalPaid = totalPaid + amountNum;
          newBalance = (parseFloat(invoice.total) || 0) - newTotalPaid;
        }
      }
      const { error: updateError } = await update(
        "invoices",
        {
          status: "pending",
          due_date: due_date,
          updated_at: new Date().toISOString(),
          last_modified_by: userId,
        },
        "id = $1 AND company_id = $2",
        [invoice.id, companyId]
      );

      if (updateError) throw updateError;
    } else {
      // Paid status - create payment record
      if (amount > balanceDue) {
        return res.status(400).json({
          success: false,
          message: `Payment amount exceeds balance due (${balanceDue.toFixed(2)})`
        });
      }

      // Create payment record
      const { data: payment, error: paymentError } = await insert("payments", {
        company_id: companyId,
        invoice_id: invoice.id,
        provider: "manual",
        method: payment_method || "cash",
        amount: amount,
        fees: 0,
        txn_ref: `PAY-${Date.now()}`,
        captured_at: new Date().toISOString(),
        meta: {
          created_by: userId,
          job_id: job_id,
          stage: "job_completion",
          notes: notes || "",
        },
      });

      if (paymentError) throw paymentError;
      paymentRecord = payment;

      // Update invoice status
      newTotalPaid = totalPaid + amount;
      newBalance = (parseFloat(invoice.total) || 0) - newTotalPaid;
      newStatus = newBalance <= 0 ? 'paid' : 'partial';

      const { error: updateError } = await update(
        "invoices",
        {
          status: newStatus,
          paid_date: newStatus === "paid" ? new Date().toISOString().split("T")[0] : null,
          due_date: null,
          updated_at: new Date().toISOString(),
          last_modified_by: userId,
        },
        "id = $1 AND company_id = $2",
        [invoice.id, companyId]
      );

      if (updateError) {
        console.error('Error updating invoice:', updateError);
      }
    }

    if (paymentRecord && parseFloat(paymentRecord.amount) > 0) {
      try {
        const { data: jobRow } = await queryMaybeOne(
          `SELECT customer_name, location_id FROM jobs WHERE id = $1 AND company_id = $2`,
          [job_id, companyId]
        );
        await notificationHelper.notifyPaymentReceived(
          companyId,
          jobRow?.location_id || invoice.location_id,
          parseFloat(paymentRecord.amount),
          jobRow?.customer_name || 'Customer',
          invoice.id
        );
      } catch (payNotifErr) {
        console.error('Payment received notification failed:', payNotifErr);
      }
    }

    res.json({
      success: true,
      message: payment_status === 'due' 
        ? "Payment marked as due" 
        : (newStatus === 'paid' ? "Payment completed - fully paid" : "Payment recorded"),
      payment: paymentRecord,
      invoiceStatus: newStatus,
      totalPaid: newTotalPaid,
      balanceDue: Math.max(0, newBalance)
    });

  } catch (err) {
    console.error("Error in completeJobPayment:", err);
    res.status(500).json({
      success: false,
      message: "Failed to complete payment",
      error: err.message
    });
  }
};

// 📌 Process refund for a job (with notification to Tier 1/1A)
exports.processRefund = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { job_id } = req.params;
    const { refund_amount, refund_reason, refund_method } = req.body;

    if (!job_id) {
      return res.status(400).json({
        success: false,
        message: "Job ID is required"
      });
    }

    const parsedRefundAmount = parseFloat(refund_amount);
    if (
      refund_amount === undefined ||
      refund_amount === null ||
      refund_amount === '' ||
      Number.isNaN(parsedRefundAmount) ||
      parsedRefundAmount < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Refund amount must be 0 or greater"
      });
    }

    const trimmedRefundReason = typeof refund_reason === 'string' ? refund_reason.trim() : '';
    if (!trimmedRefundReason) {
      return res.status(400).json({
        success: false,
        message: "Refund reason is required"
      });
    }

    // Get the job details
    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code, customer_name, company_id, location_id, is_refunded FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    if (job.is_refunded) {
      return res.status(400).json({
        success: false,
        message: "This job has already been refunded or cancelled"
      });
    }

    // Get the invoice for this job
    const { data: invoice, error: invoiceError } = await queryMaybeOne(
      `SELECT id, total, status FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (invoiceError) throw invoiceError;

    // Get total payments made for this invoice
    let totalPaid = 0;
    if (invoice) {
      const { data: payments } = await query(
        `SELECT amount FROM payments WHERE invoice_id = $1 AND company_id = $2`,
        [invoice.id, companyId]
      );

      totalPaid = (payments || []).reduce(
        (sum, p) => sum + (parseFloat(p.amount) || 0),
        0
      );
    }

    const { data: existingRefunds } = await query(
      `SELECT refund_amount FROM refunds WHERE job_id = $1 AND company_id = $2 AND status = 'completed'`,
      [job_id, companyId]
    );

    const totalRefunded = (existingRefunds || []).reduce(
      (sum, r) => sum + (parseFloat(r.refund_amount) || 0),
      0
    );
    const refundableAmount = Math.max(0, totalPaid - totalRefunded);

    if (parsedRefundAmount === 0 && totalPaid > 0) {
      return res.status(400).json({
        success: false,
        message: "Refund amount must be greater than 0 when payments have been made"
      });
    }

    if (parsedRefundAmount > refundableAmount) {
      return res.status(400).json({
        success: false,
        message: `Refund amount (${parsedRefundAmount}) exceeds refundable amount (${refundableAmount.toFixed(2)})`
      });
    }

    const newJobStatus = totalPaid > 0 ? 'Refunded' : 'Cancelled';

    // Create refund record
    const { data: refund, error: refundError } = await insert("refunds", {
      company_id: companyId,
      location_id: job.location_id,
      job_id: parseInt(job_id),
      invoice_id: invoice?.id || null,
      refund_amount: parsedRefundAmount,
      original_amount: totalPaid,
      refund_reason: trimmedRefundReason,
      refund_method: refund_method || "cash",
      status: "completed",
      refunded_by: userId,
      refund_date: new Date().toISOString(),
    });

    if (refundError) {
      console.error('Error creating refund record:', refundError);
      throw refundError;
    }

    // Update job with refund info and terminal status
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
      [job_id, companyId]
    );

    if (invoice) {
      await update(
        "invoices",
        { status: "refunded", updated_at: new Date().toISOString() },
        "id = $1 AND company_id = $2",
        [invoice.id, companyId]
      );
    }

    await notificationHelper.notifyJobRefundProcessed({
      companyId,
      locationId: job.location_id,
      jobId: parseInt(job_id, 10),
      jobCode: job.job_code,
      customerName: job.customer_name,
      refundAmount: parsedRefundAmount,
      refundReason: trimmedRefundReason,
      refundedByUserId: userId,
    });

    void insert("user_activity_log", {
      user_id: userId,
      company_id: companyId,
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

    res.status(201).json({
      success: true,
      message: "Refund processed successfully",
      refund: refund
    });

  } catch (err) {
    console.error("Error in processRefund:", err);
    res.status(500).json({
      success: false,
      message: "Failed to process refund",
      error: err.message
    });
  }
};

// 📌 Get all refunded jobs
exports.getRefundedJobs = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id, start_date, end_date, limit = 50, offset = 0 } = req.query;

    const rParts = ["r.company_id = $1"];
    const rParams = [companyId];
    appendTier3RefundLocationScope(rParts, rParams, req.user);
    if (start_date) {
      rParams.push(start_date);
      rParts.push(`r.refund_date >= $${rParams.length}`);
    }
    if (end_date) {
      rParams.push(end_date);
      rParts.push(`r.refund_date <= $${rParams.length}`);
    }

    const limitNum = parseInt(limit);
    const offsetNum = parseInt(offset);
    rParams.push(limitNum, offsetNum);

    const { data: countRow } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM refunds r WHERE ${rParts.join(" AND ")}`,
      rParams.slice(0, -2)
    );

    const { data, error } = await query(
      `SELECT r.*,
        json_build_object('id', j.id, 'job_code', j.job_code, 'customer_name', j.customer_name, 'vehicle', j.vehicle, 'status', j.status, 'created_at', j.created_at) AS jobs,
        json_build_object('id', i.id, 'total', i.total, 'status', i.status) AS invoices
       FROM refunds r
       LEFT JOIN jobs j ON j.id = r.job_id
       LEFT JOIN invoices i ON i.id = r.invoice_id
       WHERE ${rParts.join(" AND ")}
       ORDER BY r.refund_date DESC
       LIMIT $${rParams.length - 1} OFFSET $${rParams.length}`,
      rParams
    );

    if (error) throw error;

    res.json({
      success: true,
      refunds: data || [],
      total: countRow?.count || 0,
      limit: limitNum,
      offset: offsetNum,
    });

  } catch (err) {
    console.error("Error in getRefundedJobs:", err);
    res.status(500).json({
      success: false,
      message: "Failed to get refunded jobs",
      error: err.message
    });
  }
};

// 📌 Get refund statistics
exports.getRefundStats = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id, start_date, end_date } = req.query;

    const rsParts = ["company_id = $1", "status = 'completed'"];
    const rsParams = [companyId];
    const locId = tier3LocationId(req.user);
    if (locId) {
      rsParams.push(locId);
      rsParts.push(`location_id = $${rsParams.length}`);
    }
    if (start_date) {
      rsParams.push(start_date);
      rsParts.push(`refund_date >= $${rsParams.length}`);
    }
    if (end_date) {
      rsParams.push(end_date);
      rsParts.push(`refund_date <= $${rsParams.length}`);
    }

    const { data: refunds, error } = await query(
      `SELECT id, refund_amount, refund_date, status FROM refunds WHERE ${rsParts.join(" AND ")}`,
      rsParams
    );

    if (error) throw error;

    const totalRefunds = refunds?.length || 0;
    const totalRefundAmount = (refunds || []).reduce(
      (sum, r) => sum + (parseFloat(r.refund_amount) || 0),
      0
    );

    const invParts = ["company_id = $1", "status IN ('paid', 'partial')"];
    const invParams = [companyId];
    appendTier3InvoiceLocationScope(invParts, invParams, req.user);

    const { data: invoices } = await query(
      `SELECT total FROM invoices WHERE ${invParts.join(" AND ")}`,
      invParams
    );

    const totalRevenue = (invoices || []).reduce(
      (sum, inv) => sum + (parseFloat(inv.total) || 0),
      0
    );

    const refundRate = totalRevenue > 0 
      ? ((totalRefundAmount / totalRevenue) * 100).toFixed(2) 
      : 0;

    res.json({
      success: true,
      stats: {
        total_refunds: totalRefunds,
        total_refund_amount: totalRefundAmount,
        total_revenue: totalRevenue,
        refund_rate: parseFloat(refundRate)
      }
    });

  } catch (err) {
    console.error("Error in getRefundStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to get refund stats",
      error: err.message
    });
  }
};

// 📌 Get job billing info for refund
exports.getJobBillingForRefund = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { job_id } = req.params;

    // Get job details
    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code, customer_name, vehicle, is_refunded, refund_amount FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    // Get invoice for this job
    const { data: invoice, error: invoiceError } = await queryMaybeOne(
      `SELECT i.id, i.total, i.subtotal, i.tax, i.status,
        COALESCE((SELECT json_agg(ii.*) FROM invoice_items ii WHERE ii.invoice_id = i.id), '[]'::json) AS invoice_items
       FROM invoices i WHERE i.job_id = $1 AND i.company_id = $2`,
      [job_id, companyId]
    );

    if (invoiceError) throw invoiceError;

    // Get payments made for this invoice
    let totalPaid = 0;
    let payments = [];
    if (invoice) {
      const { data: paymentsData } = await query(
        `SELECT * FROM payments WHERE invoice_id = $1 AND company_id = $2 ORDER BY captured_at ASC`,
        [invoice.id, companyId]
      );

      payments = paymentsData || [];
      totalPaid = payments.reduce(
        (sum, p) => sum + (parseFloat(p.amount) || 0),
        0
      );
    }

    // Get existing refunds for this job
    const { data: existingRefunds } = await query(
      `SELECT * FROM refunds WHERE job_id = $1 AND company_id = $2 AND status = 'completed'`,
      [job_id, companyId]
    );

    const totalRefunded = (existingRefunds || []).reduce(
      (sum, r) => sum + (parseFloat(r.refund_amount) || 0),
      0
    );

    const refundableAmount = Math.max(0, totalPaid - totalRefunded);

    res.json({
      success: true,
      job: {
        id: job.id,
        job_code: job.job_code,
        customer_name: job.customer_name,
        vehicle: job.vehicle,
        is_refunded: job.is_refunded
      },
      billing: {
        invoice: invoice || null,
        total_amount: invoice?.total || 0,
        total_paid: totalPaid,
        total_refunded: totalRefunded,
        refundable_amount: refundableAmount,
        payments: payments
      },
      existing_refunds: existingRefunds || []
    });

  } catch (err) {
    console.error("Error in getJobBillingForRefund:", err);
    res.status(500).json({
      success: false,
      message: "Failed to get billing info for refund",
      error: err.message
    });
  }
};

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
