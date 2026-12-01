const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove } = require("../utils/pg");
const { isFranchiseScoped, scopeQuery } = require("../utils/franchiseScope");
const { applyLeadConversionAfterBilling } = require("../utils/leadConversionFromJob");
const { formatCurrency: fmtCurrency, getCurrencySymbol } = require("../utils/countryConfig");
const { loadInvoiceItemsForInvoice } = require("../utils/invoiceItemsDisplay");
const { recalculateInvoiceTotals } = require("../utils/recalculateInvoiceTotals");
const { promisifyController } = require("../utils/promisifyController");
const { rollbackJobCreation } = require("../utils/rollbackJobCreation");
const jobsController = require("./jobsController");
const offersController = require("./tier1/offersController");

const ADD_SERVICE_CHARGE_ALLOWED_TIERS = new Set([1, 2, 3, 11]);

function isJobStatusBlockedForServiceCharge(status) {
  const s = String(status || "").toLowerCase().trim();
  return ["completed", "done", "cancelled", "refunded"].includes(s);
}

function isServiceLineItem(description) {
  const d = String(description || "").toLowerCase().trim();
  return (
    !d.startsWith("tax:") &&
    !d.startsWith("tip:") &&
    !d.startsWith("charge:") &&
    !d.startsWith("discount:") &&
    !d.startsWith("offer applied:") &&
    !d.startsWith("offer rewarded:") &&
    !d.startsWith("item:")
  );
}

function normalizePaymentsInput(payments, paymentMethod, amountPaid) {
  if (Array.isArray(payments) && payments.length > 0) {
    return payments
      .map((p) => ({
        method: p.method || paymentMethod || 'cash',
        amount: Math.max(0, parseFloat(p.amount) || 0)
      }))
      .filter((p) => p.amount > 0);
  }
  const singleAmount = Math.max(0, parseFloat(amountPaid) || 0);
  if (singleAmount <= 0) return [];
  return [{ method: paymentMethod || 'cash', amount: singleAmount }];
}

function deriveInvoicePaymentMethod(payments) {
  if (!payments || payments.length === 0) return 'cash';
  const methods = [...new Set(payments.map((p) => p.method).filter(Boolean))];
  if (methods.length === 0) return 'cash';
  if (methods.length === 1) return methods[0];
  return 'mixed';
}

async function insertPaymentRecords({ companyId, invoiceId, payments, userId, jobId, stage, notes = '' }) {
  const inserted = [];
  for (let i = 0; i < payments.length; i += 1) {
    const p = payments[i];
    const { data: payment, error } = await insert('payments', {
        company_id: companyId,
        invoice_id: invoiceId,
        provider: 'manual',
        method: p.method || 'cash',
        amount: p.amount,
        fees: 0,
        txn_ref: `PAY-${Date.now()}-${i}`,
        captured_at: new Date().toISOString(),
        meta: {
          created_by: userId,
          job_id: jobId,
          stage,
          notes: notes || ''
        }
      });
    if (error) throw error;
    inserted.push(payment);
  }
  return inserted;
}

/**
 * Job Billing Controller
 * Handles billing during job creation and completion
 */

// 📌 Create billing for a job
exports.createJobBilling = async (req, res) => {
  try {
    const { companyId, id: userId, tier_level: userTier } = req.user;
    
    const { job_id, location_id, customer_id, billing_data } = req.body;

    if (!job_id || !billing_data) {
      return res.status(400).json({
        success: false,
        message: "Job ID and billing data are required"
      });
    }

    const {
      servicePrices = [],
      expenses = [],
      taxes = [],
      sku_items = [],
      subtotal,
      taxAmount,
      total,
      paymentMethod,
      amountPaid,
      payments: paymentsInput = null,
      balanceDue,
      priceWarnings = [],
      status,
      paymentStatus = 'paid', // 'paid' or 'due'
      dueDate = null,
      appliedOffers = [],
      offerToGrant = null,
      tip: tipRaw = 0,
      belowBasePriceReason = '',
      overallDiscount = null,
      subtotalBeforeOverallDiscount: subtotalBeforeOverallFromClient = null
    } = billing_data;

    const tipAmountNum = Math.max(0, parseFloat(tipRaw) || 0);
    const belowBaseReasonTrim = String(belowBasePriceReason ?? '').trim();
    const payments = normalizePaymentsInput(paymentsInput, paymentMethod, amountPaid);
    const invoicePaymentMethod = deriveInvoicePaymentMethod(payments) || paymentMethod || 'cash';
    const totalPaidNow = payments.reduce((sum, p) => sum + p.amount, 0);

    // Any below-base service (including $0/free) requires a reason and notifies Tier 1 & 2
    const actionablePriceWarnings = (Array.isArray(priceWarnings) ? priceWarnings : []).filter(
      (w) => {
        const entered = parseFloat(w?.enteredPrice);
        const base = parseFloat(w?.basePrice) || 0;
        return Number.isFinite(entered) && base > 0 && entered < base;
      }
    );

    // Reason is optional (user confirms via dialog). Still notify Tier 1 & 2.
    if (actionablePriceWarnings.length > 0) {
      await createPriceWarningNotifications(
        companyId,
        location_id,
        job_id,
        actionablePriceWarnings,
        userId,
        userTier,
        belowBaseReasonTrim
      );
    }

    // Generate invoice number
    const { data: lastInvoice } = await queryOne(
      `SELECT id FROM invoices WHERE company_id = $1 ORDER BY id DESC LIMIT 1`,
      [companyId]
    );

    const invoiceNumber = `INV-${String((lastInvoice?.id || 0) + 1).padStart(6, '0')}`;

    // Determine invoice status based on payment status
    // Zero-total jobs marked Paid Now are fully paid even with $0 cash split
    const totalNum = Math.max(0, parseFloat(total) || 0);
    let invoiceStatus = 'pending';
    if (paymentStatus === 'paid') {
      if (status === 'paid' || totalNum <= 0.009) {
        invoiceStatus = 'paid';
      } else {
        invoiceStatus = totalPaidNow > 0 ? 'partial' : 'pending';
      }
    } else if (paymentStatus === 'due') {
      invoiceStatus = 'pending';
    }

    // Create the invoice
    const { data: invoice, error: invoiceError } = await insert('invoices', {
        company_id: companyId,
        location_id: location_id || null,
        customer_id: customer_id,
        job_id: job_id,
        subtotal: subtotal,
        tax: taxAmount,
        total: total,
        status: invoiceStatus,
        payment_method: invoicePaymentMethod,
        issue_date: new Date().toISOString().split('T')[0],
        due_date: paymentStatus === 'due' && dueDate ? dueDate : null,
        created_by: userId,
        last_modified_by: userId
      });

    if (invoiceError) throw invoiceError;

    // Create invoice items for services
    const invoiceItems = [];
    
    // Add service items
    for (const service of servicePrices) {
      invoiceItems.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: service.serviceName,
        qty: 1,
        unit_price: service.price,
        tax_rate: 0,
        line_total: service.price,
        sku_id: null,
        is_upsell: !!service.isUpsell
      });
    }

    // Add SKU/items used (invoice items only; stock deduction happens on job completion)
    for (const item of sku_items) {
      if (!item.sku_id || !item.sku_name) continue;
      const qty = parseFloat(item.qty) || 1;
      const unitPrice = parseFloat(item.cost) || 0;
      const taxRate = parseFloat(item.tax_rate) || 0;
      const lineTotal = qty * unitPrice;
      invoiceItems.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: `Item: ${item.sku_name} (${item.sku_code || ''})`,
        qty,
        unit_price: unitPrice,
        tax_rate: taxRate,
        line_total: lineTotal,
        sku_id: item.sku_id,
        is_upsell: false
      });
    }

    // Add expense items (Charge: prefix so invoices/PDF can label fees vs services)
    for (const expense of expenses) {
      if (expense.name && expense.amount > 0) {
        invoiceItems.push({
          company_id: companyId,
          invoice_id: invoice.id,
          description: `Charge: ${expense.name}`,
          qty: 1,
          unit_price: expense.amount,
          tax_rate: 0,
          line_total: expense.amount,
          sku_id: null,
          is_upsell: !!expense.isUpsell
        });
      }
    }

    // Bill-wide pre-tax discount (separate from per-service discounts)
    const overallDiscountAmount = Math.max(0, parseFloat(overallDiscount?.amount) || 0);
    if (overallDiscountAmount > 0) {
      const discType = overallDiscount?.type === 'flat' ? 'flat' : 'percent';
      const discValue = parseFloat(overallDiscount?.value) || 0;
      const discLabel = discType === 'percent'
        ? `Discount: Overall (${discValue}%)`
        : 'Discount: Overall (flat)';
      invoiceItems.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: discLabel,
        qty: 1,
        unit_price: -overallDiscountAmount,
        tax_rate: 0,
        line_total: -overallDiscountAmount,
        sku_id: null,
        is_upsell: false
      });
    }

    // Add tax items
    for (const tax of taxes) {
      if (tax.name && tax.amount > 0) {
        invoiceItems.push({
          company_id: companyId,
          invoice_id: invoice.id,
          description: `Tax: ${tax.name} (${tax.percentage}%)`,
          qty: 1,
          unit_price: tax.amount,
          tax_rate: tax.percentage,
          line_total: tax.amount,
          sku_id: null,
          is_upsell: false
        });
      }
    }

    // Add offer-applied lines (offers used on this job from previous rewards)
    for (const applied of appliedOffers || []) {
      const name = typeof applied === 'object' && applied?.name ? applied.name : String(applied);
      invoiceItems.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: `Offer applied: ${name}`,
        qty: 1,
        unit_price: 0,
        tax_rate: 0,
        line_total: 0,
        sku_id: null,
        is_upsell: false
      });
    }

    // Gratuity / tip (non-tax line item; totals from client already include tip)
    if (tipAmountNum > 0) {
      invoiceItems.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: 'Tip: Gratuity',
        qty: 1,
        unit_price: tipAmountNum,
        tax_rate: 0,
        line_total: tipAmountNum,
        sku_id: null,
        is_upsell: false
      });
    }

    // Add offer-rewarded line (offer given as reward on this job)
    if (offerToGrant && (offerToGrant.offer_id || offerToGrant.offer_name)) {
      const offerName = offerToGrant.offer_name || 'Offer';
      const rewardQty = Math.max(1, parseInt(offerToGrant.quantity, 10) || 1);
      invoiceItems.push({
        company_id: companyId,
        invoice_id: invoice.id,
        description: `Offer rewarded: ${offerName} (${rewardQty} rewarded)`,
        qty: 1,
        unit_price: 0,
        tax_rate: 0,
        line_total: 0,
        sku_id: null,
        is_upsell: false
      });
    }

    if (invoiceItems.length > 0) {
      const { error: itemsError } = await insertMany('invoice_items', invoiceItems);

      if (itemsError) {
        console.error('Error creating invoice items:', itemsError);
        await remove('invoices', 'id = $1 AND company_id = $2', [invoice.id, companyId]);
        throw new Error(
          itemsError.message || 'Failed to save invoice line items — billing was not created'
        );
      }
    }

    // Create payment record(s) when customer pays now (full/partial, paid or due status)
    if (payments.length > 0) {
      try {
        await insertPaymentRecords({
          companyId,
          invoiceId: invoice.id,
          payments,
          userId,
          jobId: job_id,
          stage: 'job_creation',
          notes: paymentStatus === 'due' ? '(partial at time of marking due)' : ''
        });
      } catch (paymentError) {
        console.error('Error creating payment(s):', paymentError);
      }
    }

    // Update job with billing info (persist below-base-price explanation when applicable)
    const jobPatch = {
      updated_at: new Date().toISOString(),
      ...(actionablePriceWarnings.length > 0 && belowBaseReasonTrim
        ? { below_base_price_reason: belowBaseReasonTrim }
        : {})
    };
    const { error: jobUpdateError } = await updateOne(
      'jobs',
      jobPatch,
      'id = $1 AND company_id = $2',
      [job_id, companyId]
    );

    if (jobUpdateError) {
      console.error('Error updating job:', jobUpdateError);
    }

    try {
      let phoneForMatch = null;
      if (customer_id) {
        const { data: cust } = await queryMaybeOne(
          `SELECT phone FROM customers WHERE id = $1 AND company_id = $2`,
          [customer_id, companyId]
        );
        phoneForMatch = cust?.phone || null;
      }
      if (phoneForMatch) {
        await applyLeadConversionAfterBilling({
          companyId,
          actorUserId: userId,
          jobId: job_id,
          invoiceId: invoice.id,
          invoiceTotal: invoice.total,
          customerPhone: phoneForMatch,
        });
      }
    } catch (convErr) {
      console.error("Lead auto-conversion (non-fatal):", convErr);
    }

    res.status(201).json({
      success: true,
      message: "Job billing created successfully",
      invoice: invoice,
      priceWarningsNotified: actionablePriceWarnings.length > 0
    });

  } catch (err) {
    console.error("=== Error in createJobBilling ===");
    console.error("Error:", err.message);
    console.error("Stack:", err.stack);
    res.status(500).json({
      success: false,
      message: "Failed to create job billing",
      error: err.message
    });
  }
};

/**
 * Atomically create a job and its billing. Rolls back the job if any step fails.
 */
exports.createJobWithBilling = async (req, res) => {
  const companyId = req.user.company_id || req.user.companyId;
  let jobId = null;
  const usedCustomerOffers = [];
  const grantedCustomerOfferIds = [];

  try {
    const { job_data, location_id, customer_id, billing_data } = req.body;

    if (!job_data || !billing_data) {
      return res.status(400).json({
        success: false,
        message: 'Job data and billing data are required',
      });
    }

    const jobResult = await promisifyController(jobsController.createJob, req, job_data);
    const job = jobResult.job;
    if (!job?.id) {
      throw new Error('Job was not created');
    }
    jobId = job.id;

    const pendingOffers = billing_data.appliedOffers || [];
    for (const applied of pendingOffers) {
      const offerRowId = applied?.id;
      if (offerRowId == null) continue;

      const { data: offerRow, error: offerFetchErr } = await queryOne(
        `SELECT id, remaining FROM customer_offers WHERE id = $1 AND company_id = $2`,
        [offerRowId, companyId]
      );

      if (offerFetchErr || !offerRow) {
        throw new Error('Applied offer not found');
      }
      if (offerRow.remaining < 1) {
        throw new Error('No remaining uses for an applied offer');
      }

      await promisifyController(
        offersController.useCustomerOffer,
        req,
        { job_id: jobId },
        { customerOfferId: String(offerRowId) }
      );
      usedCustomerOffers.push({
        customerOfferId: offerRowId,
        previousRemaining: offerRow.remaining,
      });
    }

    const billingResult = await promisifyController(exports.createJobBilling, req, {
      job_id: jobId,
      location_id: location_id || job_data.location_id || null,
      customer_id: customer_id || job_data.customer_id || null,
      billing_data,
    });

    const offerToGrant = billing_data?.offerToGrant;
    const resolvedCustomerId = customer_id || job_data.customer_id || null;
    if (offerToGrant?.offer_id && resolvedCustomerId) {
      const grantResult = await promisifyController(offersController.grantOfferToCustomer, req, {
        customer_id: resolvedCustomerId,
        offer_id: offerToGrant.offer_id,
        quantity: offerToGrant.quantity || 1,
        earned_from_job_id: jobId,
        reward_note: offerToGrant.reward_note || null,
      });
      if (grantResult?.customer_offer?.id) {
        grantedCustomerOfferIds.push(grantResult.customer_offer.id);
      }
    }

    return res.status(201).json({
      success: true,
      message: 'Job created with billing successfully',
      job,
      invoice: billingResult.invoice,
      priceWarningsNotified: billingResult.priceWarningsNotified,
    });
  } catch (err) {
    console.error('=== Error in createJobWithBilling ===');
    console.error('Error:', err.message);
    if (jobId) {
      try {
        await rollbackJobCreation({
          companyId,
          jobId,
          usedCustomerOffers,
          grantedCustomerOfferIds,
        });
      } catch (rollbackErr) {
        console.error('Rollback after createJobWithBilling failed:', rollbackErr);
      }
    }

    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.payload?.message || err.message || 'Failed to create job with billing',
      error: err.payload?.error || err.message,
    });
  }
};

// 📌 Get billing for a job
exports.getJobBilling = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { job_id } = req.params;

    const { data: invoice, error } = await queryOne(
      `SELECT i.*,
        json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'address', c.address) AS customers,
        json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'vehicle', j.vehicle, 'customer_name', j.customer_name) AS jobs
       FROM invoices i
       LEFT JOIN customers c ON c.id = i.customer_id
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE i.job_id = $1 AND i.company_id = $2`,
      [job_id, companyId]
    );

    if (error) throw error;

    if (!invoice) {
      return res.json({
        success: true,
        hasBilling: false,
        invoice: null
      });
    }

    const invoice_items = await loadInvoiceItemsForInvoice(null, companyId, invoice);

    // Get payments for this invoice
    const { data: payments, error: paymentsError } = await query(
      `SELECT * FROM payments WHERE invoice_id = $1 AND company_id = $2 ORDER BY captured_at ASC`,
      [invoice.id, companyId]
    );

    if (paymentsError) {
      console.error('Error fetching payments:', paymentsError);
    }

    const totalPaid = (payments || []).reduce(
      (sum, p) => sum + (parseFloat(p.amount) || 0), 
      0
    );

    res.json({
      success: true,
      hasBilling: true,
      invoice: {
        ...invoice,
        invoice_items,
        payments: payments || [],
        totalPaid,
        balanceDue: Math.max(0, (parseFloat(invoice.total) || 0) - totalPaid)
      }
    });

  } catch (err) {
    console.error("Error in getJobBilling:", err);
    res.status(500).json({
      success: false,
      message: "Failed to get job billing",
      error: err.message
    });
  }
};

// 📌 Complete payment for a job (remaining balance)
exports.completeJobPayment = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { job_id } = req.params;
    const { payment_method, amount, payments: paymentsInput, notes, payment_status, due_date } = req.body;
    const amountNum = parseFloat(amount) || 0;
    const payments = normalizePaymentsInput(paymentsInput, payment_method, amountNum);
    const totalNewPayment = payments.reduce((sum, p) => sum + p.amount, 0);

    // Get existing invoice for this job
    const { data: invoice, error: invoiceError } = await queryOne(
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

    // When marking as due, amount is optional (can be partial payment at this time)
    if (payment_status !== 'due' && totalNewPayment <= 0) {
      return res.status(400).json({
        success: false,
        message: "Payment amount is required"
      });
    }

    // Get existing payments
    const { data: existingPayments } = await query(
      `SELECT amount, method FROM payments WHERE invoice_id = $1 AND company_id = $2`,
      [invoice.id, companyId]
    );

    const totalPaid = (existingPayments || []).reduce(
      (sum, p) => sum + (parseFloat(p.amount) || 0), 
      0
    );

    const balanceDue = Math.max(0, (parseFloat(invoice.total) || 0) - totalPaid);

    // Handle payment status
    let paymentRecords = [];
    let newTotalPaid = totalPaid;
    let newBalance = balanceDue;
    let newStatus = invoice.status;

    if (payment_status === 'due') {
      // Mark as due: record partial payment if amount > 0, then set due_date for remainder
      if (totalNewPayment > balanceDue) {
        return res.status(400).json({
          success: false,
          message: `Amount paid at this time exceeds balance due (${balanceDue.toFixed(2)})`
        });
      }
      newStatus = 'pending';
      if (totalNewPayment > 0 && totalNewPayment <= balanceDue) {
        try {
          paymentRecords = await insertPaymentRecords({
            companyId,
            invoiceId: invoice.id,
            payments,
            userId,
            jobId: job_id,
            stage: 'job_completion',
            notes: (notes || '') + ' (partial at time of marking due)'
          });
          newTotalPaid = totalPaid + totalNewPayment;
          newBalance = (parseFloat(invoice.total) || 0) - newTotalPaid;
        } catch (paymentError) {
          throw paymentError;
        }
      }
      const { error: updateError } = await updateOne(
        'invoices',
        {
          status: 'pending',
          due_date: due_date || null,
          updated_at: new Date().toISOString(),
          last_modified_by: userId
        },
        'id = $1 AND company_id = $2',
        [invoice.id, companyId]
      );

      if (updateError) {
        console.error('Error updating invoice:', updateError);
      }
    } else {
      // Paid status - create payment record(s)
      if (totalNewPayment > balanceDue) {
        return res.status(400).json({
          success: false,
          message: `Payment amount exceeds balance due (${balanceDue.toFixed(2)})`
        });
      }

      paymentRecords = await insertPaymentRecords({
        companyId,
        invoiceId: invoice.id,
        payments,
        userId,
        jobId: job_id,
        stage: 'job_completion',
        notes: notes || ''
      });

      // Update invoice status
      newTotalPaid = totalPaid + totalNewPayment;
      newBalance = (parseFloat(invoice.total) || 0) - newTotalPaid;
      newStatus = newBalance <= 0 ? 'paid' : 'partial';

      const invoicePaymentMethod = deriveInvoicePaymentMethod([
        ...(existingPayments || []).map((p) => ({ method: p.method, amount: p.amount })),
        ...payments
      ]);

      const { error: updateError } = await updateOne(
        'invoices',
        {
          status: newStatus,
          payment_method: invoicePaymentMethod,
          paid_date: newStatus === 'paid' ? new Date().toISOString().split('T')[0] : null,
          due_date: null,
          updated_at: new Date().toISOString(),
          last_modified_by: userId
        },
        'id = $1 AND company_id = $2',
        [invoice.id, companyId]
      );

      if (updateError) {
        console.error('Error updating invoice:', updateError);
      }
    }

    res.json({
      success: true,
      message: payment_status === 'due' 
        ? "Payment marked as due" 
        : (newStatus === 'paid' ? "Payment completed - fully paid" : "Payment recorded"),
      payment: paymentRecords[0] || null,
      payments: paymentRecords,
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

// 📌 Get services with prices for billing
exports.getServicesForBilling = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { service_ids } = req.query;

    let sql = `SELECT id, name, base_price, category, description
      FROM services WHERE company_id = $1 AND is_active = true`;
    const params = [companyId];

    if (service_ids) {
      const ids = service_ids.split(',').filter(Boolean);
      if (ids.length > 0) {
        const ph = ids.map((_, i) => `$${i + 2}`).join(', ');
        sql += ` AND id IN (${ph})`;
        params.push(...ids);
      }
    }

    const { data, error } = await query(sql, params);

    if (error) throw error;

    res.json({
      success: true,
      services: data || []
    });

  } catch (err) {
    console.error("Error in getServicesForBilling:", err);
    res.status(500).json({
      success: false,
      message: "Failed to get services",
      error: err.message
    });
  }
};

// 📌 Get SKUs by service IDs (for items used in job billing - from sku_services)
exports.getSKUsByServiceIds = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { service_ids } = req.query;

    if (!service_ids) {
      return res.json({
        success: true,
        skus: []
      });
    }

    const serviceIds = service_ids.split(',').filter(Boolean);
    if (serviceIds.length === 0) {
      return res.json({
        success: true,
        skus: []
      });
    }

    // Get SKU IDs linked to these services via sku_services
    const svcPh = serviceIds.map((_, i) => `$${i + 2}`).join(', ');
    const { data: skuServiceLinks, error: linkError } = await query(
      `SELECT sku_id FROM sku_services WHERE company_id = $1 AND service_id IN (${svcPh})`,
      [companyId, ...serviceIds]
    );

    if (linkError) throw linkError;

    const uniqueSkuIds = [...new Set((skuServiceLinks || []).map(l => l.sku_id))];
    if (uniqueSkuIds.length === 0) {
      return res.json({
        success: true,
        skus: []
      });
    }

    const skuPh = uniqueSkuIds.map((_, i) => `$${i + 2}`).join(', ');
    const { data: skus, error: skuError } = await query(
      `SELECT id, code, name, cost, category, brand, consumption, tax_rate, tax_type_id
       FROM skus WHERE company_id = $1 AND id IN (${skuPh}) ORDER BY code ASC`,
      [companyId, ...uniqueSkuIds]
    );

    if (skuError) throw skuError;

    res.json({
      success: true,
      skus: skus || []
    });

  } catch (err) {
    console.error("Error in getSKUsByServiceIds:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch SKUs for services",
      error: err.message
    });
  }
};

// 📌 Helper function to create price warning notifications
async function createPriceWarningNotifications(
  companyId,
  locationId,
  jobId,
  priceWarnings,
  createdByUserId,
  createdByTier,
  belowBasePriceReason = ''
) {
  try {
    // Get the job details for the notification message
    const { data: job } = await queryOne(
      `SELECT job_code, customer_name, vehicle FROM jobs WHERE id = $1 LIMIT 1`,
      [jobId]
    );

    const notificationHelper = require('../utils/notificationHelper');
    const jobIdentifier = notificationHelper.formatJobVehicleLabel(
      job?.job_code,
      job?.vehicle,
      jobId
    );
    const customerName = job?.customer_name || 'Unknown Customer';

    // Build notification message
    const warningsList = priceWarnings.map(w => 
      `${w.serviceName}: ${w.enteredPrice} (Base: ${w.basePrice})`
    ).join(', ');

    const reasonTrim = String(belowBasePriceReason || '').trim();
    let message = `Price below base rate on ${jobIdentifier} for ${customerName}: ${warningsList}`;
    if (reasonTrim) {
      message += `. Reason: ${reasonTrim}`;
    }

    const { notifyTierAudience, NOTIFICATION_TYPES, SEVERITY } = notificationHelper;
    const result = await notifyTierAudience({
      companyId,
      locationId: locationId || null,
      targetTierLevels: [1, 2, 11],
      type: NOTIFICATION_TYPES.SYSTEM_ALERT,
      message,
      severity: SEVERITY.HIGH,
      actionLink: `/jobs?jobId=${jobId}`,
      jobId,
    });
    if (!result.success) {
      console.error('Error creating price warning notifications:', result.error);
    }

  } catch (err) {
    console.error('Error in createPriceWarningNotifications:', err);
  }
}

// 📌 Add item to existing invoice
exports.addInvoiceItem = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { invoice_id } = req.params;
    const { description, qty, unit_price, tax_rate, line_total } = req.body;

    if (!description || !unit_price) {
      return res.status(400).json({
        success: false,
        message: "Description and unit_price are required"
      });
    }

    // Verify invoice belongs to company
    const { data: invoice, error: invoiceError } = await queryOne(
      `SELECT id, subtotal, tax, total FROM invoices WHERE id = $1 AND company_id = $2`,
      [invoice_id, companyId]
    );

    if (invoiceError || !invoice) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found"
      });
    }

    // Create invoice item
    const itemLineTotal = line_total || (parseFloat(qty || 1) * parseFloat(unit_price));
    
    const { data: item, error: itemError } = await insert('invoice_items', {
        company_id: companyId,
        invoice_id: parseInt(invoice_id),
        description: description,
        qty: parseFloat(qty || 1),
        unit_price: parseFloat(unit_price),
        tax_rate: parseFloat(tax_rate || 0),
        line_total: itemLineTotal,
        sku_id: null,
        is_upsell: false
      });

    if (itemError) throw itemError;

    const { invoice: updatedInvoice } = await recalculateInvoiceTotals(
      companyId,
      parseInt(invoice_id, 10)
    );

    res.status(201).json({
      success: true,
      message: "Invoice item added successfully",
      item: item,
      newSubtotal: updatedInvoice?.subtotal,
      newTotal: updatedInvoice?.total
    });

  } catch (err) {
    console.error("=== Error in addInvoiceItem ===");
    console.error("Error:", err.message);
    res.status(500).json({
      success: false,
      message: "Failed to add invoice item",
      error: err.message
    });
  }
};

// 📌 Add mid-job service charge (upsell) and recalculate invoice totals
exports.addServiceChargeToJob = async (req, res) => {
  try {
    const { companyId, id: userId, tier_level: userTier } = req.user;
    const { job_id } = req.params;
    const {
      service_id,
      price,
      tax_rate = 0,
      is_upsell = true,
      below_base_price_reason = "",
    } = req.body;

    if (!ADD_SERVICE_CHARGE_ALLOWED_TIERS.has(Number(userTier))) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to add service charges on jobs",
      });
    }

    if (!service_id || price == null || price === "") {
      return res.status(400).json({
        success: false,
        message: "service_id and price are required",
      });
    }

    const priceNum = Math.max(0, parseFloat(price) || 0);
    if (priceNum <= 0) {
      return res.status(400).json({
        success: false,
        message: "Price must be greater than zero",
      });
    }

    const taxRateNum = Math.max(0, parseFloat(tax_rate) || 0);

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, status, location_id, customer_id, customer_name, vehicle, services
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: "Job not found",
      });
    }

    if (isJobStatusBlockedForServiceCharge(job.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot add service charges to a completed or closed job",
      });
    }

    const { data: service, error: serviceError } = await queryOne(
      `SELECT id, name, base_price FROM services WHERE id = $1 AND company_id = $2`,
      [service_id, companyId]
    );

    if (serviceError || !service) {
      return res.status(404).json({
        success: false,
        message: "Service not found",
      });
    }

    const basePrice = parseFloat(service.base_price) || 0;
    const belowBaseReasonTrim = String(below_base_price_reason || "").trim();
    if (priceNum < basePrice && !belowBaseReasonTrim) {
      return res.status(400).json({
        success: false,
        message:
          "A reason is required when the service price is below the base rate",
      });
    }

    let invoice = null;
    const { data: existingInvoice, error: invoiceLookupError } = await queryMaybeOne(
      `SELECT * FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (invoiceLookupError) {
      throw invoiceLookupError;
    }

    if (existingInvoice) {
      invoice = existingInvoice;
    } else {
      const { data: lastInvoice } = await queryOne(
        `SELECT id FROM invoices WHERE company_id = $1 ORDER BY id DESC LIMIT 1`,
        [companyId]
      );

      const { data: createdInvoice, error: createInvoiceError } = await insert('invoices', {
          company_id: companyId,
          location_id: job.location_id || null,
          customer_id: job.customer_id || null,
          job_id: parseInt(job_id, 10),
          subtotal: 0,
          tax: 0,
          total: 0,
          status: "pending",
          payment_method: "cash",
          issue_date: new Date().toISOString().split("T")[0],
          created_by: userId,
          last_modified_by: userId,
        });

      if (createInvoiceError) throw createInvoiceError;
      invoice = createdInvoice;
    }

    const existingItems = await loadInvoiceItemsForInvoice(
      null,
      companyId,
      invoice
    );

    const realItems = (existingItems || []).filter((i) => !i._reconstructed);
    const alreadyOnInvoice = realItems.some(
      (item) =>
        isServiceLineItem(item.description) &&
        String(item.description).trim() === String(service.name).trim()
    );

    if (alreadyOnInvoice) {
      return res.status(400).json({
        success: false,
        message: "This service is already on the invoice",
      });
    }

    const itemsToInsert = [
      {
        company_id: companyId,
        invoice_id: invoice.id,
        description: service.name,
        qty: 1,
        unit_price: priceNum,
        tax_rate: taxRateNum,
        line_total: priceNum,
        sku_id: null,
        is_upsell: !!is_upsell,
      },
    ];

    if (taxRateNum > 0) {
      const taxLineAmount = Number(((priceNum * taxRateNum) / 100).toFixed(2));
      if (taxLineAmount > 0) {
        itemsToInsert.push({
          company_id: companyId,
          invoice_id: invoice.id,
          description: `Tax: ${service.name} (${taxRateNum}%)`,
          qty: 1,
          unit_price: taxLineAmount,
          tax_rate: taxRateNum,
          line_total: taxLineAmount,
          sku_id: null,
          is_upsell: false,
        });
      }
    }

    const { error: insertError } = await insertMany('invoice_items', itemsToInsert);

    if (insertError) throw insertError;

    if (priceNum < basePrice) {
      await createPriceWarningNotifications(
        companyId,
        job.location_id,
        job.id,
        [
          {
            serviceName: service.name,
            enteredPrice: priceNum,
            basePrice,
          },
        ],
        userId,
        userTier,
        belowBaseReasonTrim
      );
    }

    const { invoice: updatedInvoice, items: invoiceItems } =
      await recalculateInvoiceTotals(companyId, invoice.id);

    await updateOne(
      'invoices',
      {
        last_modified_by: userId,
        updated_at: new Date().toISOString(),
      },
      'id = $1 AND company_id = $2',
      [invoice.id, companyId]
    );

    const { data: payments, error: paymentsError } = await query(
      `SELECT * FROM payments WHERE invoice_id = $1 AND company_id = $2 ORDER BY captured_at ASC`,
      [invoice.id, companyId]
    );

    if (paymentsError) {
      console.error("Error fetching payments after add service charge:", paymentsError);
    }

    const totalPaid = (payments || []).reduce(
      (sum, p) => sum + (parseFloat(p.amount) || 0),
      0
    );
    const balanceDue = Math.max(
      0,
      (parseFloat(updatedInvoice.total) || 0) - totalPaid
    );

    res.status(201).json({
      success: true,
      message: "Service charge added to invoice",
      invoice: {
        ...updatedInvoice,
        invoice_items: invoiceItems,
        payments: payments || [],
        totalPaid,
        balanceDue,
      },
    });
  } catch (err) {
    console.error("=== Error in addServiceChargeToJob ===");
    console.error("Error:", err.message);
    res.status(500).json({
      success: false,
      message: "Failed to add service charge",
      error: err.message,
    });
  }
};

// 📌 Check for pending payments on completed jobs
exports.checkPendingPayments = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id } = req.query;

    const ppParts = [
      "i.company_id = $1",
      "i.status IN ('pending', 'partial')",
      "j.status IN ('completed', 'done', 'ready')",
    ];
    const ppParams = [companyId];

    if (isFranchiseScoped(req.user)) {
      ppParams.push(req.user.locationId);
      ppParts.push(`i.location_id = $${ppParams.length}`);
    } else if (location_id) {
      ppParams.push(location_id);
      ppParts.push(`i.location_id = $${ppParams.length}`);
    }

    const { data, error } = await query(
      `SELECT i.*,
        json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'customer_name', j.customer_name, 'vehicle', j.vehicle) AS jobs,
        json_build_object('id', c.id, 'name', c.name, 'phone', c.phone) AS customers
       FROM invoices i
       INNER JOIN jobs j ON j.id = i.job_id
       LEFT JOIN customers c ON c.id = i.customer_id
       WHERE ${ppParts.join(' AND ')}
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

