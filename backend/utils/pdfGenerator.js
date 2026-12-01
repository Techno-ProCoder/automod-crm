/**
 * PDF Generation Utility
 * Generates PDFs for Purchase Orders, Invoices, and Receipts
 */

const { formatCurrency: fmtCurrencyUtil } = require('./countryConfig');

const formatCurrency = (amount, currencyCode) => {
  const cc = currencyCode || 'INR';
  return fmtCurrencyUtil(amount, cc);
};

const makeFmt = (company) => (amount) => formatCurrency(amount, company?.currency);

const poLineItems = (po) => po.po_items || po.items || [];

const lineSku = (item) => item.skus || item.sku || {};

const htmlEsc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const formatLocLines = (loc) => {
  if (!loc) return { line1: "", line2: "" };
  const line1 = loc.street_address || loc.address_json?.street || "";
  const line2 = [loc.city, loc.state, loc.zip_code].filter(Boolean).join(", ");
  return { line1, line2 };
};

const formatDate = (date) => {
  if (!date) return '-';
  return new Date(date).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

/**
 * Generate Purchase Order PDF HTML (print / save as PDF from browser)
 */
exports.generatePurchaseOrderPDF = (po, company) => {
  const fmt = makeFmt(company);
  const items = poLineItems(po);
  const vendor = po.vendors || po.vendor;

  const itemsHTML = items
    .map((item, index) => {
      const sku = lineSku(item);
      const tr = Number(sku.tax_rate || 0);
      const qty = Number(item.qty || 0);
      const unit = Number(item.unit_cost || 0);
      const lineNet = qty * unit;
      const lineTax = tr > 0 ? Math.round(lineNet * (tr / 100) * 100) / 100 : 0;
      return `
    <tr>
      <td>${index + 1}</td>
      <td>${htmlEsc(sku.code) || "-"}</td>
      <td>${htmlEsc(sku.name) || "-"}</td>
      <td>${htmlEsc(sku.category) || "-"}</td>
      <td>${htmlEsc(sku.brand) || "-"}</td>
      <td style="text-align: center;">${qty}</td>
      <td style="text-align: right;">${fmt(unit)}</td>
      <td style="text-align: right;">${tr > 0 ? `${htmlEsc(tr)}%` : "—"}</td>
      <td style="text-align: right;">${lineTax > 0 ? fmt(lineTax) : "—"}</td>
      <td style="text-align: right;">${fmt(item.total_cost)}</td>
    </tr>`;
    })
    .join("");

  const wh = po.source_warehouse;
  const reqLoc = po.requesting_location;
  const whL = formatLocLines(wh);
  const reqL = formatLocLines(reqLoc);
  const vStreet = vendor?.address_json?.street || "";

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Purchase Order - ${htmlEsc(po.order_number || po.id)}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 20px; color: #333; }
        .header { display: flex; justify-content: space-between; margin-bottom: 24px; align-items: flex-start; }
        .company-info h1 { margin: 0; color: #FF7A00; font-size: 24px; }
        .company-info p { margin: 5px 0; color: #666; font-size: 13px; }
        .po-info { text-align: right; max-width: 48%; }
        .po-info h2 { margin: 0; font-size: 26px; color: #333; letter-spacing: 0.02em; }
        .po-info .po-number { font-size: 13px; color: #666; margin-top: 6px; word-break: break-all; }
        .po-info .status { display: inline-block; padding: 5px 14px; border-radius: 20px; font-size: 11px; font-weight: bold; text-transform: uppercase; margin-top: 10px; }
        .status.draft { background: #e0e0e0; color: #666; }
        .status.pending, .status.submitted { background: #fff3cd; color: #856404; }
        .status.approved, .status.approved_tier1, .status.approved_tier2, .status.finalized { background: #d4edda; color: #155724; }
        .status.received, .status.completed { background: #cce5ff; color: #004085; }
        .meta-bar { background: #f8f9fa; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; font-size: 12px; color: #555; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
        .detail-box { background: #f8f9fa; padding: 14px; border-radius: 8px; border: 1px solid #eee; }
        .detail-box h3 { margin: 0 0 10px 0; font-size: 12px; color: #FF7A00; text-transform: uppercase; letter-spacing: 0.04em; }
        .detail-box p { margin: 4px 0; font-size: 13px; }
        table.lines { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 11px; }
        table.lines th { background: #FF7A00; color: white; padding: 8px 6px; text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.02em; }
        table.lines td { padding: 8px 6px; border-bottom: 1px solid #eee; vertical-align: top; }
        table.lines tr:nth-child(even) { background: #fafafa; }
        .totals-wide { width: 100%; border: 1px solid #E5E7EB; border-radius: 8px; overflow: hidden; margin-top: 16px; }
        .tot-row { display: flex; justify-content: space-between; padding: 10px 16px; border-bottom: 1px solid #E5E7EB; font-size: 14px; }
        .tot-row:last-child { border-bottom: none; }
        .tot-row.grand { background: #FF7A00; color: #fff; font-weight: bold; font-size: 16px; }
        .footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid #eee; font-size: 12px; color: #666; }
        .notes { background: #fff3cd; padding: 14px; border-radius: 8px; margin-top: 20px; }
        .notes h4 { margin: 0 0 8px 0; color: #856404; }
        @media print { body { padding: 12px; } }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="company-info">
          <h1>${htmlEsc(company?.name || "Company Name")}</h1>
          <p>GST / Tax ID: ${htmlEsc(company?.gst_number || "N/A")}</p>
          <p>Currency: ${htmlEsc(company?.currency || "INR")}</p>
        </div>
        <div class="po-info">
          <h2>PURCHASE ORDER</h2>
          <p class="po-number"><strong>PO #:</strong> ${htmlEsc(po.order_number || po.id)}</p>
          <span class="status ${String(po.status || "draft").replace(/[^a-z0-9_-]/gi, "")}">${htmlEsc(po.status)}</span>
        </div>
      </div>

      <div class="meta-bar">
        <div><strong>Created:</strong> ${formatDate(po.created_at)}</div>
        <div><strong>Expected delivery:</strong> ${formatDate(po.expected_date)}</div>
        <div><strong>Order type:</strong> ${htmlEsc(po.order_type || "vendor")}</div>
        <div><strong>Payment terms:</strong> ${htmlEsc(po.payment_terms || "As per agreement")}</div>
      </div>

      <div class="details-grid">
        <div class="detail-box">
          <h3>Vendor</h3>
          <p><strong>${htmlEsc(vendor?.name) || "-"}</strong></p>
          <p>${htmlEsc(vendor?.email)}</p>
          <p>${htmlEsc(vendor?.phone)}</p>
          <p>${htmlEsc(vStreet)}</p>
        </div>
        <div class="detail-box">
          <h3>Ship / request context</h3>
          ${wh ? `<p><strong>Warehouse (source)</strong></p><p>${htmlEsc(wh.name)}</p><p>${htmlEsc(whL.line1)}</p><p>${htmlEsc(whL.line2)}</p>` : "<p><em>No source warehouse on record.</em></p>"}
          ${reqLoc ? `<p style="margin-top:10px;"><strong>Requesting location</strong></p><p>${htmlEsc(reqLoc.name)}</p><p>${htmlEsc(reqL.line1)}</p><p>${htmlEsc(reqL.line2)}</p>` : ""}
        </div>
      </div>

      <table class="lines">
        <thead>
          <tr>
            <th style="width:28px;">#</th>
            <th style="width:72px;">SKU</th>
            <th>Item</th>
            <th style="width:72px;">Category</th>
            <th style="width:72px;">Brand</th>
            <th style="width:40px; text-align:center;">Qty</th>
            <th style="width:72px; text-align:right;">Unit</th>
            <th style="width:52px; text-align:right;">Tax%</th>
            <th style="width:72px; text-align:right;">Est. tax</th>
            <th style="width:80px; text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHTML || `<tr><td colspan="10" style="text-align:center;color:#888;">No line items</td></tr>`}
        </tbody>
      </table>

      <div class="totals-wide">
        <div class="tot-row"><span>Subtotal</span><span>${fmt(po.subtotal)}</span></div>
        <div class="tot-row"><span>Tax</span><span>${fmt(po.tax)}</span></div>
        ${Number(po.shipping_charges) > 0 ? `<div class="tot-row"><span>Shipping</span><span>${fmt(po.shipping_charges)}</span></div>` : ""}
        ${Number(po.special_order_charges) > 0 ? `<div class="tot-row"><span>Special charges</span><span>${fmt(po.special_order_charges)}</span></div>` : ""}
        ${Number(po.other_charges) > 0 ? `<div class="tot-row"><span>Other charges</span><span>${fmt(po.other_charges)}</span></div>` : ""}
        ${Number(po.discount_amount) > 0 ? `<div class="tot-row"><span>Discount</span><span>-${fmt(po.discount_amount)}</span></div>` : ""}
        <div class="tot-row grand"><span>Grand total</span><span>${fmt(po.grand_total || po.total)}</span></div>
      </div>

      ${po.notes ? `<div class="notes"><h4>Notes</h4><p>${htmlEsc(po.notes)}</p></div>` : ""}

      <div class="footer">
        <p>Computer-generated document. Print or use your browser to save as PDF.</p>
        <p>Generated on ${formatDate(new Date())}</p>
      </div>
    </body>
    </html>
  `;
};

/**
 * Generate Vendor Invoice PDF HTML
 */
exports.generateVendorInvoicePDF = (invoice, company) => {
  const fmt = makeFmt(company);
  const po = invoice.purchase_orders;
  const items = po?.po_items || [];

  const itemsHTML = items.map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${item.skus?.code || '-'}</td>
      <td>${item.skus?.name || '-'}</td>
      <td style="text-align: center;">${item.qty}</td>
      <td style="text-align: right;">${fmt(item.unit_cost)}</td>
      <td style="text-align: right;">${fmt(item.total_cost)}</td>
    </tr>
  `).join('');

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Invoice - ${invoice.invoice_number}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 20px; color: #333; }
        .header { display: flex; justify-content: space-between; margin-bottom: 30px; }
        .company-info h1 { margin: 0; color: #FF7A00; font-size: 24px; }
        .company-info p { margin: 5px 0; color: #666; }
        .invoice-info { text-align: right; }
        .invoice-info h2 { margin: 0; font-size: 28px; color: #333; }
        .invoice-info .invoice-number { font-size: 18px; color: #FF7A00; font-weight: bold; }
        .payment-status { display: inline-block; padding: 5px 15px; border-radius: 20px; font-size: 12px; font-weight: bold; text-transform: uppercase; margin-top: 10px; }
        .status-pending { background: #fff3cd; color: #856404; }
        .status-partial { background: #cce5ff; color: #004085; }
        .status-paid { background: #d4edda; color: #155724; }
        .status-overdue { background: #f8d7da; color: #721c24; }
        .details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
        .detail-box { background: #f8f9fa; padding: 15px; border-radius: 8px; }
        .detail-box h3 { margin: 0 0 10px 0; font-size: 14px; color: #666; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        th { background: #FF7A00; color: white; padding: 12px; text-align: left; font-size: 13px; }
        td { padding: 10px 12px; border-bottom: 1px solid #eee; font-size: 13px; }
        .totals { float: right; width: 300px; }
        .totals table { margin-top: 20px; }
        .totals td { border: none; padding: 8px 12px; }
        .totals .total-row { font-weight: bold; font-size: 16px; background: #FF7A00; color: white; }
        .totals .balance-row { font-weight: bold; font-size: 14px; background: #dc3545; color: white; }
        .footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #eee; font-size: 12px; color: #666; }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="company-info">
          <h1>${company?.name || 'Company Name'}</h1>
          <p>${company?.address || ''}</p>
          <p>GST: ${company?.gst_number || 'N/A'}</p>
        </div>
        <div class="invoice-info">
          <h2>VENDOR INVOICE</h2>
          <p class="invoice-number">${invoice.invoice_number}</p>
          <span class="payment-status status-${invoice.payment_status}">${invoice.payment_status}</span>
        </div>
      </div>

      <div class="details-grid">
        <div class="detail-box">
          <h3>From Vendor</h3>
          <p><strong>${invoice.vendors?.name || '-'}</strong></p>
          <p>${invoice.vendors?.email || ''}</p>
          <p>${invoice.vendors?.phone || ''}</p>
        </div>
        <div class="detail-box">
          <h3>Invoice Details</h3>
          <p><strong>Invoice Date:</strong> ${formatDate(invoice.invoice_date)}</p>
          <p><strong>Due Date:</strong> ${formatDate(invoice.due_date)}</p>
          <p><strong>PO Reference:</strong> ${invoice.po_id?.substring(0, 8) || '-'}</p>
          <p><strong>Payment Terms:</strong> ${invoice.payment_terms || 'As per agreement'}</p>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 40px;">#</th>
            <th style="width: 100px;">SKU Code</th>
            <th>Item Description</th>
            <th style="width: 80px; text-align: center;">Qty</th>
            <th style="width: 100px; text-align: right;">Unit Price</th>
            <th style="width: 120px; text-align: right;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHTML}
        </tbody>
      </table>

      <div class="totals">
        <table>
          <tr>
            <td>Subtotal:</td>
            <td style="text-align: right;">${fmt(invoice.subtotal)}</td>
          </tr>
          <tr>
            <td>Tax:</td>
            <td style="text-align: right;">${fmt(invoice.tax_amount)}</td>
          </tr>
          ${invoice.shipping_charges ? `
          <tr>
            <td>Shipping:</td>
            <td style="text-align: right;">${fmt(invoice.shipping_charges)}</td>
          </tr>
          ` : ''}
          ${invoice.discount_amount ? `
          <tr>
            <td>Discount:</td>
            <td style="text-align: right;">-${fmt(invoice.discount_amount)}</td>
          </tr>
          ` : ''}
          <tr class="total-row">
            <td>Total Amount:</td>
            <td style="text-align: right;">${fmt(invoice.total_amount)}</td>
          </tr>
          <tr>
            <td>Amount Paid:</td>
            <td style="text-align: right;">${fmt(invoice.amount_paid)}</td>
          </tr>
          ${invoice.balance_due > 0 ? `
          <tr class="balance-row">
            <td>Balance Due:</td>
            <td style="text-align: right;">${fmt(invoice.balance_due)}</td>
          </tr>
          ` : ''}
        </table>
      </div>

      <div style="clear: both;"></div>

      <div class="footer">
        <p>This is a computer-generated document.</p>
        <p>Generated on ${formatDate(new Date())}</p>
      </div>
    </body>
    </html>
  `;
};

/**
 * Generate Internal Order Receipt PDF HTML
 */
exports.generateInternalOrderReceiptPDF = (order, company) => {
  const fmt = makeFmt(company);
  const items = order.internal_order_items || [];

  const itemsHTML = items.map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${item.skus?.code || '-'}</td>
      <td>${item.skus?.name || '-'}</td>
      <td style="text-align: center;">${item.shipped_qty || item.approved_qty || item.requested_qty}</td>
      <td style="text-align: right;">${fmt(item.unit_cost)}</td>
      <td style="text-align: right;">${fmt((item.shipped_qty || item.approved_qty || item.requested_qty) * (item.unit_cost || 0))}</td>
    </tr>
  `).join('');

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Order Receipt - ${order.order_number}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 20px; color: #333; }
        .header { display: flex; justify-content: space-between; margin-bottom: 30px; border-bottom: 3px solid #FF7A00; padding-bottom: 20px; }
        .company-info h1 { margin: 0; color: #FF7A00; font-size: 24px; }
        .receipt-info { text-align: right; }
        .receipt-info h2 { margin: 0; font-size: 24px; color: #333; }
        .receipt-info .order-number { font-size: 16px; color: #666; margin-top: 5px; }
        .details-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-bottom: 30px; }
        .detail-box { background: #f8f9fa; padding: 15px; border-radius: 8px; border-left: 4px solid #FF7A00; }
        .detail-box h3 { margin: 0 0 10px 0; font-size: 14px; color: #666; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        th { background: #FF7A00; color: white; padding: 12px; text-align: left; font-size: 13px; }
        td { padding: 10px 12px; border-bottom: 1px solid #eee; font-size: 13px; }
        .totals { float: right; width: 300px; margin-top: 20px; }
        .totals table td { border: none; padding: 8px 12px; }
        .totals .total-row { font-weight: bold; font-size: 16px; background: #FF7A00; color: white; }
        .footer { margin-top: 50px; padding-top: 20px; border-top: 1px solid #eee; font-size: 12px; color: #666; text-align: center; }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="company-info">
          <h1>${company?.name || 'Company Name'}</h1>
          <p>Internal Stock Transfer Receipt</p>
        </div>
        <div class="receipt-info">
          <h2>DELIVERY RECEIPT</h2>
          <p class="order-number">Order# ${order.order_number}</p>
          <p>Date: ${formatDate(order.shipped_at || new Date())}</p>
        </div>
      </div>

      <div class="details-grid">
        <div class="detail-box">
          <h3>From (Warehouse)</h3>
          <p><strong>${order.fulfilling_location?.name || '-'}</strong></p>
          <p>${order.fulfilling_location?.address_json?.street || ''}</p>
        </div>
        <div class="detail-box">
          <h3>To (Branch)</h3>
          <p><strong>${order.requesting_location?.name || '-'}</strong></p>
          <p>Attn: ${order.requesting_location?.store_owner_email || ''}</p>
          <p>${order.requesting_location?.address_json?.street || ''}</p>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width: 40px;">#</th>
            <th style="width: 100px;">SKU Code</th>
            <th>Item Name</th>
            <th style="width: 80px; text-align: center;">Qty</th>
            <th style="width: 100px; text-align: right;">Rate</th>
            <th style="width: 120px; text-align: right;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${itemsHTML}
        </tbody>
      </table>

      <div class="totals">
        <table>
          <tr>
            <td>Subtotal:</td>
            <td style="text-align: right;">${fmt(order.subtotal)}</td>
          </tr>
          ${order.shipping_charges ? `
          <tr>
            <td>Shipping:</td>
            <td style="text-align: right;">${fmt(order.shipping_charges)}</td>
          </tr>
          ` : ''}
          ${order.special_order_charges ? `
          <tr>
            <td>Special Charges:</td>
            <td style="text-align: right;">${fmt(order.special_order_charges)}</td>
          </tr>
          ` : ''}
          <tr class="total-row">
            <td>Total:</td>
            <td style="text-align: right;">${fmt(order.total_amount)}</td>
          </tr>
        </table>
      </div>

      <div style="clear: both;"></div>

      <div class="footer">
        <p>Please verify the contents upon receipt and report any discrepancies immediately.</p>
        <p>Receipt generated on ${formatDate(new Date())}</p>
      </div>
    </body>
    </html>
  `;
};

module.exports = exports;
