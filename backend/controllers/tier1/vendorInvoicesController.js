const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");

const VENDOR_INVOICE_EMBED = `
  vi.*,
  json_build_object('id', v.id, 'name', v.name, 'email', v.email) AS vendors,
  json_build_object('id', po.id, 'status', po.status, 'total', po.total) AS purchase_orders,
  json_build_object('id', l.id, 'name', l.name) AS locations`;

const generateInvoiceNumber = async (companyId) => {
  const date = new Date();
  const yearMonth = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`;

  const { data: lastInvoice } = await queryOne(
    `SELECT invoice_number FROM vendor_invoices
     WHERE company_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [companyId]
  );

  let seq = 1;
  if (lastInvoice?.invoice_number) {
    const parts = lastInvoice.invoice_number.split("-");
    const lastSeq = parseInt(parts[parts.length - 1], 10) || 0;
    seq = lastSeq + 1;
  }

  return `VI-${yearMonth}-${String(seq).padStart(5, "0")}`;
};

exports.getAllVendorInvoices = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { status, vendor_id, po_id, overdue_only } = req.query;

    let sql = `SELECT ${VENDOR_INVOICE_EMBED}
      FROM vendor_invoices vi
      LEFT JOIN vendors v ON v.id = vi.vendor_id
      LEFT JOIN purchase_orders po ON po.id = vi.po_id
      LEFT JOIN locations l ON l.id = vi.location_id
      WHERE vi.company_id = $1`;
    const params = [companyId];
    const parts = [];
    appendSqlLocationScope(parts, params, req.user, "location_id", "vi");

    if (!isFranchiseScoped(req.user) && tierLevel === 6) {
      params.push(locationId);
      parts.push(`vi.location_id = $${params.length}`);
    }
    if (status) {
      params.push(status);
      parts.push(`vi.payment_status = $${params.length}`);
    }
    if (vendor_id) {
      params.push(vendor_id);
      parts.push(`vi.vendor_id = $${params.length}`);
    }
    if (po_id) {
      params.push(po_id);
      parts.push(`vi.po_id = $${params.length}`);
    }
    if (overdue_only === "true") {
      params.push(new Date().toISOString().split("T")[0]);
      parts.push(`vi.payment_status = 'pending' AND vi.due_date < $${params.length}`);
    }
    if (parts.length) sql += ` AND ${parts.join(" AND ")}`;
    sql += ` ORDER BY vi.created_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: (data || []).length, invoices: data || [] });
  } catch (err) {
    console.error("Error in getAllVendorInvoices:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vendor invoices", error: err.message });
  }
};

exports.getVendorInvoiceById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT vi.*,
              json_build_object(
                'id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone,
                'address_json', v.address_json, 'payment_terms', v.payment_terms
              ) AS vendors,
              json_build_object(
                'id', po.id, 'status', po.status, 'total', po.total, 'subtotal', po.subtotal,
                'tax', po.tax, 'expected_date', po.expected_date,
                'po_items', COALESCE(
                  (SELECT json_agg(json_build_object(
                    'id', pi.id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
                    'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name)
                  ))
                  FROM po_items pi
                  LEFT JOIN skus sk ON sk.id = pi.sku_id
                  WHERE pi.po_id = po.id),
                  '[]'::json
                )
              ) AS purchase_orders,
              COALESCE(
                (SELECT json_agg(json_build_object('id', gr.id, 'received_at', gr.received_at, 'meta', gr.meta))
                 FROM goods_receipts gr WHERE gr.po_id = po.id),
                '[]'::json
              ) AS goods_receipts,
              json_build_object('id', l.id, 'name', l.name, 'address_json', l.address_json) AS locations
       FROM vendor_invoices vi
       LEFT JOIN vendors v ON v.id = vi.vendor_id
       LEFT JOIN purchase_orders po ON po.id = vi.po_id
       LEFT JOIN locations l ON l.id = vi.location_id
       WHERE vi.id = $1 AND vi.company_id = $2`,
      [id, companyId]
    );
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Vendor invoice not found" });
    }

    res.json({ success: true, invoice: data });
  } catch (err) {
    console.error("Error in getVendorInvoiceById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vendor invoice", error: err.message });
  }
};

exports.createVendorInvoice = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const {
      po_id, goods_receipt_id, vendor_id, invoice_number, invoice_date, due_date,
      subtotal, tax_amount, shipping_charges, other_charges, discount_amount,
      payment_terms, notes, file_path, original_file_name,
    } = req.body;

    if (!po_id || !vendor_id) {
      return res.status(400).json({ success: false, message: "PO ID and Vendor ID are required" });
    }

    const { data: po } = await queryOne(
      `SELECT location_id, total, subtotal, tax, vendor_id FROM purchase_orders
       WHERE id = $1 AND company_id = $2`,
      [po_id, companyId]
    );
    if (!po) {
      return res.status(404).json({ success: false, message: "Purchase order not found" });
    }

    const calcSubtotal = subtotal || po.subtotal || 0;
    const calcTax = tax_amount || po.tax || 0;
    const calcShipping = shipping_charges || 0;
    const calcOther = other_charges || 0;
    const calcDiscount = discount_amount || 0;
    const totalAmount = calcSubtotal + calcTax + calcShipping + calcOther - calcDiscount;
    const invNumber = invoice_number || (await generateInvoiceNumber(companyId));

    const { data, error } = await insert("vendor_invoices", {
      company_id: companyId,
      location_id: po.location_id || locationId,
      po_id,
      goods_receipt_id: goods_receipt_id || null,
      vendor_id: vendor_id || po.vendor_id,
      invoice_number: invNumber,
      invoice_date: invoice_date || new Date().toISOString().split("T")[0],
      due_date: due_date || null,
      subtotal: calcSubtotal,
      tax_amount: calcTax,
      shipping_charges: calcShipping,
      other_charges: calcOther,
      discount_amount: calcDiscount,
      total_amount: totalAmount,
      amount_paid: 0,
      payment_status: "pending",
      payment_terms: payment_terms || null,
      notes,
      file_path,
      original_file_name,
      created_by: userId,
    });
    if (error) throw error;

    res.status(201).json({ success: true, message: "Vendor invoice created successfully", invoice: data });
  } catch (err) {
    console.error("Error in createVendorInvoice:", err);
    res.status(500).json({ success: false, message: "Failed to create vendor invoice", error: err.message });
  }
};

exports.updateVendorInvoice = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = { ...req.body };

    const { data: existing } = await queryOne(
      `SELECT verified, payment_status, subtotal, tax_amount, shipping_charges, other_charges, discount_amount
       FROM vendor_invoices WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!existing) {
      return res.status(404).json({ success: false, message: "Vendor invoice not found" });
    }
    if (existing.verified && (updates.subtotal || updates.tax_amount || updates.total_amount)) {
      return res.status(400).json({ success: false, message: "Cannot modify amounts on a verified invoice" });
    }

    if (updates.subtotal || updates.tax_amount || updates.shipping_charges || updates.other_charges || updates.discount_amount) {
      const calcSubtotal = updates.subtotal !== undefined ? updates.subtotal : existing.subtotal;
      const calcTax = updates.tax_amount !== undefined ? updates.tax_amount : existing.tax_amount;
      const calcShipping = updates.shipping_charges !== undefined ? updates.shipping_charges : existing.shipping_charges;
      const calcOther = updates.other_charges !== undefined ? updates.other_charges : existing.other_charges;
      const calcDiscount = updates.discount_amount !== undefined ? updates.discount_amount : existing.discount_amount;
      updates.total_amount = calcSubtotal + calcTax + calcShipping + calcOther - calcDiscount;
    }
    updates.updated_at = new Date().toISOString();

    const { data, error } = await updateOne("vendor_invoices", updates, "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Vendor invoice updated successfully", invoice: data });
  } catch (err) {
    console.error("Error in updateVendorInvoice:", err);
    res.status(500).json({ success: false, message: "Failed to update vendor invoice", error: err.message });
  }
};

exports.verifyVendorInvoice = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;

    if (![1, 11].includes(tierLevel)) {
      return res.status(403).json({ success: false, message: "Only Tier 1 or Tier 1A can verify invoices" });
    }

    const { data, error } = await updateOne(
      "vendor_invoices",
      {
        verified: true,
        verified_by: userId,
        verified_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    res.json({ success: true, message: "Invoice verified successfully", invoice: data });
  } catch (err) {
    console.error("Error in verifyVendorInvoice:", err);
    res.status(500).json({ success: false, message: "Failed to verify invoice", error: err.message });
  }
};

exports.recordPayment = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { amount, payment_date, payment_reference, notes } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ success: false, message: "Valid payment amount is required" });
    }

    const { data: invoice } = await queryOne(
      `SELECT total_amount, amount_paid FROM vendor_invoices WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!invoice) {
      return res.status(404).json({ success: false, message: "Invoice not found" });
    }

    const newAmountPaid = (invoice.amount_paid || 0) + amount;
    const newStatus = newAmountPaid >= invoice.total_amount ? "paid" : "partial";

    const { data, error } = await updateOne(
      "vendor_invoices",
      {
        amount_paid: newAmountPaid,
        payment_status: newStatus,
        internal_notes: notes
          ? `Payment of ${amount} recorded on ${payment_date || new Date().toISOString().split("T")[0]}. Ref: ${payment_reference || "N/A"}`
          : null,
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    res.json({ success: true, message: `Payment of ${amount} recorded successfully`, invoice: data });
  } catch (err) {
    console.error("Error in recordPayment:", err);
    res.status(500).json({ success: false, message: "Failed to record payment", error: err.message });
  }
};

exports.getInvoiceStats = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: invoices } = await query(
      `SELECT payment_status, total_amount, amount_paid, due_date FROM vendor_invoices WHERE company_id = $1`,
      [companyId]
    );

    const today = new Date().toISOString().split("T")[0];
    const stats = {
      total_invoices: (invoices || []).length,
      pending: 0,
      partial: 0,
      paid: 0,
      overdue: 0,
      total_outstanding: 0,
      total_paid: 0,
    };

    (invoices || []).forEach((inv) => {
      if (inv.payment_status === "pending") {
        stats.pending++;
        if (inv.due_date && inv.due_date < today) stats.overdue++;
      } else if (inv.payment_status === "partial") {
        stats.partial++;
      } else if (inv.payment_status === "paid") {
        stats.paid++;
      }
      stats.total_outstanding += (inv.total_amount || 0) - (inv.amount_paid || 0);
      stats.total_paid += inv.amount_paid || 0;
    });

    res.json({ success: true, stats });
  } catch (err) {
    console.error("Error in getInvoiceStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch invoice statistics", error: err.message });
  }
};
