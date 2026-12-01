const { query, queryOne, queryMaybeOne, insert } = require("../utils/pg");
const PDFDocument = require('pdfkit');
const {
  getInvoiceStyleCompanyDisplayName,
  getInvoiceStylePdfAuthorName,
  loadCompanyLogoForPdf,
} = require('../utils/companyBrandingForPdf');
const { formatCurrency: fmtCurrencyUtil, getCurrencySymbol } = require('../utils/countryConfig');
const { loadInvoiceItemsForInvoice, buildProformaLinesFromJob } = require('../utils/invoiceItemsDisplay');

const PAYMENT_METHOD_LABELS = {
  cash: 'Cash',
  card: 'Card',
  online: 'Online transfer',
  cheque: 'Cheque',
  manual: 'Manual',
};

function formatPaymentMethodLabel(m) {
  if (m == null || m === '') return '—';
  const k = String(m).toLowerCase().trim();
  return PAYMENT_METHOD_LABELS[k] || String(m);
}

function parseOfferLinesFromInvoiceItems(items) {
  const applied = [];
  const rewarded = [];
  for (const item of items || []) {
    const d = (item.description || '').trim();
    if (/^offer applied:/i.test(d)) applied.push(d.replace(/^offer applied:\s*/i, ''));
    else if (/^offer rewarded:/i.test(d)) rewarded.push(d.replace(/^offer rewarded:\s*/i, ''));
  }
  return { applied, rewarded };
}

const META_DETAIL_KEYS = new Set([
  'job_creation_time',
  'job_start_time',
  'job_creation_to_start_minutes',
  'job_end_time',
  'ended_at',
  'started_at',
  'total_duration_minutes',
  'buffer_time_minutes',
  'completed_at',
]);

function parseJobDetailsForPdf(raw) {
  if (raw == null || raw === '') return { timing: [], notes: '' };
  let obj = raw;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return { timing: [], notes: '' };
    try {
      obj = JSON.parse(s);
    } catch {
      return { timing: [], notes: s };
    }
  }
  if (typeof obj !== 'object' || obj === null) {
    return { timing: [], notes: String(raw) };
  }

  const timing = [];
  const fmtDt = (v) => {
    try {
      return new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return String(v);
    }
  };

  if (obj.job_creation_time) {
    timing.push({ label: 'Job created', value: fmtDt(obj.job_creation_time) });
  }
  if (obj.job_start_time) {
    timing.push({ label: 'Job started', value: fmtDt(obj.job_start_time) });
  }
  if (obj.job_creation_to_start_minutes != null && obj.job_creation_to_start_minutes !== '') {
    const waitM = Number(obj.job_creation_to_start_minutes);
    if (!Number.isNaN(waitM) && waitM >= 0) {
      const wh = Math.floor(waitM / 60);
      const wm = Math.round(waitM % 60);
      timing.push({
        label: 'Creation to start',
        value: wh > 0 ? `${wh}h ${wm}m` : `${wm} min`,
      });
    }
  }
  const endVal = obj.job_end_time || obj.ended_at;
  if (endVal) {
    timing.push({ label: 'Job ended', value: fmtDt(endVal) });
  }
  if (obj.started_at && !obj.job_start_time) {
    timing.push({ label: 'Started', value: fmtDt(obj.started_at) });
  }
  if (obj.total_duration_minutes != null && obj.total_duration_minutes !== '') {
    const m = Number(obj.total_duration_minutes);
    if (!Number.isNaN(m) && m >= 0) {
      const h = Math.floor(m / 60);
      const mm = Math.round(m % 60);
      timing.push({
        label: 'Job duration (excl. buffer)',
        value: h > 0 ? `${h}h ${mm}m` : `${mm} min`,
      });
    }
  }
  const bufVal = Number(obj.buffer_time_minutes);
  if (Number.isFinite(bufVal) && bufVal > 0) {
    const bh = Math.floor(bufVal / 60);
    const bm = Math.round(bufVal % 60);
    timing.push({
      label: 'Buffer (idle between steps)',
      value: bh > 0 ? `${bh}h ${bm}m` : `${bm} min`,
    });
  }

  const noteParts = [];
  for (const [k, v] of Object.entries(obj)) {
    if (META_DETAIL_KEYS.has(k)) continue;
    if (v == null || v === '') continue;
    if (typeof v === 'object') {
      noteParts.push(`${k}: ${JSON.stringify(v)}`);
    } else {
      noteParts.push(`${k}: ${v}`);
    }
  }
  return { timing, notes: noteParts.join('\n') };
}

/** Parse `Tax: Name (12%)` from invoice line description */
function parseTaxLineDescription(desc) {
  const stripped = (desc || '').replace(/^Tax:\s*/i, '').trim();
  const m = stripped.match(/^(.+?)\s*\((\d+(?:\.\d+)?)%\)\s*$/);
  if (m) return { name: m[1].trim(), pct: m[2] };
  return { name: stripped || 'Tax', pct: null };
}

function collectInvoiceBifurcation(items) {
  const taxes = [];
  const charges = [];
  for (const item of items || []) {
    const d = (item.description || '').trim();
    if (/^tax:/i.test(d)) {
      const { name, pct } = parseTaxLineDescription(d);
      taxes.push({
        name,
        pct,
        amount: parseFloat(item.line_total) || 0,
      });
    } else if (/^charge:/i.test(d)) {
      charges.push({
        name: d.replace(/^charge:\s*/i, '').trim() || 'Charge',
        amount: parseFloat(item.line_total) || 0,
      });
    }
  }
  return { taxes, charges };
}

/**
 * Generate Invoice PDF
 * Creates a professional invoice PDF with company branding
 */
exports.generateInvoicePdf = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { job_id } = req.params;

    console.log(`📄 Generating invoice PDF for job_id: ${job_id}, companyId: ${companyId}`);

    if (!job_id) {
      return res.status(400).json({
        success: false,
        message: "Job ID is required"
      });
    }

    const { data: job, error: jobError } = await queryMaybeOne(
      `SELECT id, job_code, customer_name, customer_id, vehicle, status, location_id,
        created_at, services, details, is_refunded, refund_amount
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const { data: invoice, error: invoiceError } = await queryMaybeOne(
      `SELECT * FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (invoiceError) {
      console.error('📄 Invoice query error:', invoiceError.message);
    }

    let invoiceForPdf;
    let invoiceItems = [];
    let isProforma = false;

    if (invoice && invoice.id != null) {
      invoiceForPdf = invoice;
      invoiceItems = await loadInvoiceItemsForInvoice(null, companyId, invoice);
    } else {
      isProforma = true;
      const built = await buildProformaLinesFromJob(null, companyId, job);
      invoiceForPdf = {
        id: null,
        subtotal: built.subtotal,
        tax: built.tax,
        total: built.total,
        status: 'proforma',
        payment_method: null,
        issue_date: new Date().toISOString().split('T')[0],
        paid_date: null,
        due_date: null,
        discount_percent: null,
        customer_id: job.customer_id,
        location_id: job.location_id,
        invoice_number: null,
        job_id: job.id,
      };
      invoiceItems = built.lines;
    }

    const customerId = invoiceForPdf.customer_id || job.customer_id;

    const { data: customer } = customerId
      ? await queryMaybeOne(
          `SELECT id, name, phone, email, address FROM customers WHERE id = $1`,
          [customerId]
        )
      : { data: null };

    const { data: company } = await queryOne(
      `SELECT id, name, logo_url, logo_file_name, logo_file_path, country_code, currency
       FROM companies WHERE id = $1`,
      [companyId]
    );

    const locationIdToUse = invoiceForPdf.location_id || job.location_id || locationId;
    let location = null;
    if (locationIdToUse) {
      const { data: locationData } = await queryMaybeOne(
        `SELECT id, name, street_address, city, state, zip_code, address_json
         FROM locations WHERE id = $1`,
        [locationIdToUse]
      );
      location = locationData;
      if (location) {
        location.address = location.street_address;
        location.pincode = location.zip_code;
      }
    }

    let payments = [];
    if (invoiceForPdf.id != null) {
      const { data: payRows } = await query(
        `SELECT amount, method, captured_at, id FROM payments
         WHERE invoice_id = $1 AND company_id = $2 ORDER BY captured_at ASC`,
        [invoiceForPdf.id, companyId]
      );
      payments = payRows || [];
    }

    const totalPaid = payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const balanceDue = Math.max(0, (parseFloat(invoiceForPdf.total) || 0) - totalPaid);

    const offerFromLines = parseOfferLinesFromInvoiceItems(invoiceItems);
    let customerOffersRewarded = [];
    const { data: coRows } = await query(
      `SELECT quantity, remaining, earned_at, offer_id FROM customer_offers
       WHERE company_id = $1 AND earned_from_job_id = $2`,
      [companyId, job.id]
    );

    const coList = coRows || [];
    const offerIds = [...new Set(coList.map((c) => c.offer_id).filter(Boolean))];
    let offersById = new Map();
    if (offerIds.length > 0) {
      const offerPh = offerIds.map((_, i) => `$${i + 2}`).join(', ');
      const { data: offRows } = await query(
        `SELECT id, name, offer_type FROM offers
         WHERE id IN (${offerPh}) AND company_id = $1`,
        [companyId, ...offerIds]
      );
      (offRows || []).forEach((o) => offersById.set(o.id, o));
    }
    customerOffersRewarded = coList.map((row) => ({
      ...row,
      offer: offersById.get(row.offer_id),
    }));

    const { data: refunds } = await query(
      `SELECT refund_amount, refund_reason, refund_date FROM refunds
       WHERE job_id = $1 AND company_id = $2 AND status = 'completed'`,
      [job_id, companyId]
    );

    const totalRefunded = (refunds || []).reduce((sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0);

    // Currency formatter based on company settings
    const companyCurrency = company?.currency || 'USD';
    const currSym = getCurrencySymbol(companyCurrency);
    const fmtAmt = (n) => {
      const val = parseFloat(n) || 0;
      return fmtCurrencyUtil(val, companyCurrency);
    };
    const fmtAmtShort = (n) => {
      const val = parseFloat(n) || 0;
      return `${currSym}${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };

    const invoiceNumber = isProforma
      ? `PF-${String(job.job_code || job.id).replace(/[^\w-]+/g, '-')}`
      : (invoiceForPdf.invoice_number || `INV-${String(invoiceForPdf.id).padStart(6, '0')}`);

    const docTitle = isProforma ? `Proforma ${invoiceNumber}` : `Invoice ${invoiceNumber}`;

    const logoForPdf = await loadCompanyLogoForPdf(company, companyId);
    const invoiceCompanyTitle = getInvoiceStyleCompanyDisplayName(company);

    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: {
        Title: docTitle,
        Author: getInvoiceStylePdfAuthorName(company),
        Subject: `${isProforma ? 'Proforma invoice' : 'Invoice'} for ${job.job_code || job.id}`
      }
    });

    // Set response headers for PDF download
    const safeFilename = String(invoiceNumber).replace(/[^\w.-]+/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);

    // Pipe the PDF to the response
    doc.pipe(res);

    // Colors
    const primaryColor = '#FF7A00';
    const darkColor = '#1A1A1A';
    const grayColor = '#6B7280';
    const lightGrayColor = '#F9FAFB';
    const whiteColor = '#FFFFFF';

    // Page dimensions
    const pageWidth = 595;
    const pageHeight = 842;
    const margin = 40;

    // === HEADER COLOR BAR ===
    doc.rect(0, 0, pageWidth, 100)
       .fillColor(primaryColor)
       .fill();

    // Company Logo (left side on color bar) — same resolution as warehouse bill PDF
    let logoX = margin;
    let logoY = 20;
    if (logoForPdf.path || logoForPdf.buffer) {
      try {
        doc.image(logoForPdf.path || logoForPdf.buffer, logoX, logoY, {
          width: 80,
          height: 60,
          fit: [80, 60]
        });
      } catch (err) {
        console.error('Error loading logo:', err);
      }
    }

    // Company Name on color bar (right side)
    doc.fontSize(22)
       .fillColor(whiteColor)
       .font('Helvetica-Bold')
       .text(invoiceCompanyTitle, margin, 25, { 
         align: 'right', 
         width: pageWidth - margin * 2 
       });

    // Location/Branch name under company name
    if (location?.name) {
      doc.fontSize(12)
         .fillColor(whiteColor)
         .font('Helvetica')
         .text(location.name, margin, 52, { 
           align: 'right', 
           width: pageWidth - margin * 2 
         });
    }

    // Address on color bar
    const locationAddress = location?.address || company?.address || '';
    const cityStatePin = [location?.city, location?.state, location?.pincode].filter(Boolean).join(', ');
    const fullAddress = [locationAddress, cityStatePin].filter(Boolean).join(', ');
    
    if (fullAddress) {
      doc.fontSize(9)
         .fillColor('rgba(255,255,255,0.9)')
         .text(fullAddress, margin, 70, { 
           align: 'right', 
           width: pageWidth - margin * 2 
         });
    }

    // === INVOICE TITLE SECTION ===
    let currentY = 120;

    const detailsBoxX = 300;
    const detailsBoxWidth = pageWidth - margin - detailsBoxX;
    const detailsBoxTop = currentY - 5;

    doc.fontSize(isProforma ? 22 : 32)
       .fillColor(primaryColor)
       .font('Helvetica-Bold')
       .text(isProforma ? 'PROFORMA INVOICE' : 'INVOICE', margin, currentY);

    if (isProforma) {
      doc.fontSize(8)
         .fillColor(grayColor)
         .font('Helvetica')
         .text('Billing not saved yet — list prices only. Final totals apply once payment details are added.', margin, currentY + 28, { width: detailsBoxX - margin - 10 });
    }

    const invoiceDateStr = invoiceForPdf.issue_date
      ? new Date(invoiceForPdf.issue_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

    let dueDateStr = 'Due on receipt';
    if (invoiceForPdf.due_date) {
      dueDateStr = new Date(invoiceForPdf.due_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } else if (isProforma) {
      dueDateStr = '—';
    }

    const statusColors = {
      paid: '#10B981',
      partial: '#F59E0B',
      pending: '#EF4444',
      refunded: '#991B1B',
      proforma: '#2563EB',
    };
    const invStatus = (invoiceForPdf.status || 'pending').toLowerCase();
    const primaryMethod = formatPaymentMethodLabel(invoiceForPdf.payment_method);
    const extraPayRow = !isProforma && payments.length > 0 ? 1 : 0;
    const discRow = !isProforma && parseFloat(invoiceForPdf.discount_percent) > 0 ? 1 : 0;
    const detailsLineCount = 7 + extraPayRow + discRow;
    const detailsBoxHeight = detailsLineCount * 14 + 12;

    doc.rect(detailsBoxX, detailsBoxTop, detailsBoxWidth, detailsBoxHeight)
       .fillColor(lightGrayColor)
       .fill();

    let detailY = currentY + 5;
    const detailRow = (label, value, valueOpts = {}) => {
      doc.fontSize(8)
         .fillColor(grayColor)
         .font('Helvetica')
         .text(label, detailsBoxX + 8, detailY, { width: 90 });
      doc.fillColor(valueOpts.color || darkColor)
         .font(valueOpts.bold ? 'Helvetica-Bold' : 'Helvetica')
         .text(String(value), detailsBoxX + 98, detailY, { width: detailsBoxWidth - 106 });
      detailY += 14;
    };

    detailRow('Document #:', invoiceNumber, { bold: true });
    detailRow('Invoice date:', invoiceDateStr);
    detailRow('Due date:', dueDateStr);
    detailRow('Job code:', job.job_code || 'N/A', { bold: true });
    detailRow('Job status:', (job.status || '—').replace(/_/g, ' ').toUpperCase());
    detailRow('Payment status:', (invoiceForPdf.status || 'pending').toUpperCase(), { color: statusColors[invStatus] || darkColor, bold: true });
    detailRow('Primary pay mode:', isProforma ? '—' : primaryMethod);
    if (!isProforma && parseFloat(invoiceForPdf.discount_percent) > 0) {
      detailRow('Invoice discount:', `${parseFloat(invoiceForPdf.discount_percent)}% (see line prices)`);
    }
    if (!isProforma && payments.length > 0) {
      const methods = [...new Set(payments.map((p) => formatPaymentMethodLabel(p.method)))].join(', ');
      detailRow('Payments by:', methods);
    }

    // === BILL TO & VEHICLE SECTION ===
    currentY = Math.max(isProforma ? 168 : 128, detailsBoxTop + detailsBoxHeight + 14);

    // Bill To section
    doc.fontSize(10)
       .fillColor(grayColor)
       .font('Helvetica-Bold')
       .text('BILL TO:', margin, currentY);
    
    currentY += 16;

    doc.fontSize(13)
       .fillColor(darkColor)
       .font('Helvetica-Bold')
       .text(customer?.name || job.customer_name || 'Customer', margin, currentY);
    
    currentY += 18;

    if (customer?.phone) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica')
         .text(`Phone: ${customer.phone}`, margin, currentY);
      currentY += 14;
    }

    if (customer?.email) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .text(`Email: ${customer.email}`, margin, currentY);
      currentY += 14;
    }

    if (customer?.address) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .text(customer.address, margin, currentY, { width: 250 });
      currentY += 25;
    }

    // Vehicle info
    if (job.vehicle) {
      currentY += 5;
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica-Bold')
         .text('VEHICLE:', margin, currentY);
      currentY += 14;
      doc.fontSize(11)
         .fillColor(darkColor)
         .font('Helvetica')
         .text(job.vehicle, margin, currentY);
      currentY += 18;
    } else {
      currentY += 6;
    }

    const hasOffersBlock =
      offerFromLines.applied.length > 0 ||
      offerFromLines.rewarded.length > 0 ||
      customerOffersRewarded.length > 0;

    if (hasOffersBlock) {
      currentY += 4;
      doc.fontSize(10)
         .fillColor(primaryColor)
         .font('Helvetica-Bold')
         .text('OFFERS', margin, currentY);
      currentY += 13;
      doc.fontSize(8).font('Helvetica');
      if (offerFromLines.applied.length > 0) {
        doc.fillColor(grayColor).font('Helvetica-Bold').text('Offers used on this job:', margin, currentY);
        currentY += 10;
        offerFromLines.applied.forEach((name) => {
          doc.fillColor(darkColor).font('Helvetica').text(`  • ${name}`, margin + 4, currentY, { width: pageWidth - margin * 2 - 8 });
          currentY += 10;
        });
      }
      if (offerFromLines.rewarded.length > 0) {
        doc.fillColor(grayColor).font('Helvetica-Bold').text('Offers rewarded (invoice line):', margin, currentY);
        currentY += 10;
        offerFromLines.rewarded.forEach((name) => {
          doc.fillColor(darkColor).font('Helvetica').text(`  • ${name}`, margin + 4, currentY, { width: pageWidth - margin * 2 - 8 });
          currentY += 10;
        });
      }
      if (customerOffersRewarded.length > 0) {
        doc.fillColor(grayColor).font('Helvetica-Bold').text('Offers credited to customer from this job:', margin, currentY);
        currentY += 10;
        customerOffersRewarded.forEach((row) => {
          const oname = row.offer?.name || 'Offer';
          doc.fillColor(darkColor).font('Helvetica').text(
            `  • ${oname} — granted ${row.quantity}, remaining ${row.remaining} on customer account`,
            margin + 4,
            currentY,
            { width: pageWidth - margin * 2 - 8 }
          );
          currentY += 10;
        });
      }
      currentY += 6;
    }

    currentY += 8;

    const numColor = '#1F2937';
    const moneyColor = '#111827';

    const lineKind = (item) => {
      const d = (item.description || '').toLowerCase();
      if (d.startsWith('tax:')) return 'Tax';
      if (d.startsWith('offer applied:')) return 'Used';
      if (d.startsWith('offer rewarded:')) return 'Reward';
      if (d.startsWith('charge:')) return 'Fee';
      if (d.startsWith('item:') || item.sku_id) return 'Item';
      return 'Svc';
    };

    const formatDescriptionForPdf = (item, kind) => {
      const raw = (item.description || '').trim();
      if (kind === 'Item') {
        const m = raw.match(/^Item:\s*(.+?)\s*\(([^)]*)\)\s*$/i);
        if (m) {
          const sku = (m[2] || '').trim();
          const name = m[1].trim();
          return sku ? `${name} (SKU ${sku})` : name;
        }
      }
      if (kind === 'Tax') {
        return parseTaxLineDescription(item.description).name;
      }
      if (kind === 'Fee') {
        let t = raw.replace(/^charge:\s*/i, '').trim() || '—';
        if (item.is_upsell) t += ' [Upsell]';
        return t;
      }
      let t = raw || '—';
      if (kind === 'Svc' && item.is_upsell) t += ' [Upsell]';
      return t;
    };

    const taxCellForLine = (item, kind) => {
      if (kind === 'Tax') {
        const { name, pct } = parseTaxLineDescription(item.description);
        const p = pct != null ? pct : (parseFloat(item.tax_rate) > 0 ? String(item.tax_rate) : '');
        const amt = fmtAmtShort(item.line_total);
        return p ? `${name} @ ${p}%\n${amt}` : `${name}\n${amt}`;
      }
      const tr = parseFloat(item.tax_rate) || 0;
      if (tr > 0) return `${tr}%`;
      return '—';
    };

    // === ITEMS TABLE === (Type, Description, Qty, Price, Tax, Discount, Total)
    const tableX = margin;
    const tableWidth = pageWidth - margin * 2;
    const pad = 8;
    const avail = tableWidth - pad * 2;
    const colWidths = { type: 32, qty: 26, price: 56, tax: 86, disc: 40, total: 58 };
    const fixed =
      colWidths.type +
      colWidths.qty +
      colWidths.price +
      colWidths.tax +
      colWidths.disc +
      colWidths.total;
    colWidths.desc = Math.max(100, avail - fixed);

    doc.rect(tableX, currentY, tableWidth, 30)
       .fillColor(primaryColor)
       .fill();

    doc.fontSize(7)
       .fillColor(whiteColor)
       .font('Helvetica-Bold');

    let colX = tableX + pad;
    doc.text('Type', colX, currentY + 10, { width: colWidths.type });
    colX += colWidths.type;
    doc.text('Description', colX, currentY + 10, { width: colWidths.desc });
    colX += colWidths.desc;
    doc.text('Qty', colX, currentY + 10, { width: colWidths.qty, align: 'center' });
    colX += colWidths.qty;
    doc.text('Price', colX, currentY + 10, { width: colWidths.price, align: 'right' });
    colX += colWidths.price;
    doc.text('Tax', colX, currentY + 10, { width: colWidths.tax, align: 'right' });
    colX += colWidths.tax;
    doc.text('Disc.', colX, currentY + 10, { width: colWidths.disc, align: 'right' });
    colX += colWidths.disc;
    doc.text('Total', colX, currentY + 10, { width: colWidths.total, align: 'right' });

    currentY += 30;

    const items = invoiceItems || [];
    let isAlternate = false;
    let tableEndY = currentY;
    const rowHeight = 34;

    for (const item of items) {
      if (isAlternate) {
        doc.rect(tableX, currentY, tableWidth, rowHeight)
           .fillColor(lightGrayColor)
           .fill();
      }

      const kind = lineKind(item);
      const descText = formatDescriptionForPdf(item, kind);
      const taxCell = taxCellForLine(item, kind);
      const discCell = '—';
      const qtyStr = String(item.qty ?? 1);
      const priceStr = fmtAmtShort(item.unit_price);
      const totalStr = fmtAmtShort(item.line_total);

      colX = tableX + pad;
      doc.fontSize(8)
         .fillColor(darkColor)
         .font('Helvetica-Bold')
         .text(kind, colX, currentY + 6, { width: colWidths.type });
      colX += colWidths.type;
      doc.font('Helvetica')
         .fillColor(darkColor)
         .text(descText, colX, currentY + 6, { width: colWidths.desc - 4, lineGap: 1 });
      colX += colWidths.desc;
      doc.fillColor(numColor)
         .font('Helvetica-Bold')
         .text(qtyStr, colX, currentY + 10, { width: colWidths.qty, align: 'center' });
      colX += colWidths.qty;
      doc.fillColor(moneyColor)
         .font('Helvetica-Bold')
         .text(priceStr, colX, currentY + 10, { width: colWidths.price, align: 'right' });
      colX += colWidths.price;
      doc.fillColor(darkColor)
         .font('Helvetica')
         .fontSize(7)
         .text(taxCell, colX, currentY + 5, { width: colWidths.tax - 2, align: 'right', lineGap: 0 });
      colX += colWidths.tax;
      doc.fontSize(8)
         .fillColor(numColor)
         .font('Helvetica')
         .text(discCell, colX, currentY + 10, { width: colWidths.disc, align: 'right' });
      colX += colWidths.disc;
      doc.fillColor(moneyColor)
         .font('Helvetica-Bold')
         .text(totalStr, colX, currentY + 10, { width: colWidths.total, align: 'right' });

      currentY += rowHeight;
      tableEndY = currentY;
      isAlternate = !isAlternate;
    }

    if (items.length === 0) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica')
         .text('No line items', tableX + pad, currentY + 8);
      currentY += 28;
      tableEndY = currentY;
    }

    doc.strokeColor('#E5E7EB')
       .lineWidth(1)
       .moveTo(tableX, tableEndY)
       .lineTo(tableX + tableWidth, tableEndY)
       .stroke();

    const { taxes: bifTaxes, charges: bifCharges } = collectInvoiceBifurcation(items);
    if (bifTaxes.length > 0 || bifCharges.length > 0 || parseFloat(invoiceForPdf.discount_percent) > 0) {
      currentY = tableEndY + 10;
      doc.fontSize(9)
         .fillColor(primaryColor)
         .font('Helvetica-Bold')
         .text('AMOUNT BREAKDOWN', margin, currentY);
      currentY += 12;
      doc.fontSize(8).font('Helvetica');
      if (parseFloat(invoiceForPdf.discount_percent) > 0) {
        doc.fillColor(grayColor).text('Invoice-level discount:', margin, currentY, { width: 200 });
        doc.fillColor('#B45309')
           .font('Helvetica-Bold')
           .text(`${parseFloat(invoiceForPdf.discount_percent)}% (applied in line prices where applicable)`, margin + 118, currentY, { width: tableWidth - 126 });
        currentY += 12;
      }
      if (bifTaxes.length > 0) {
        doc.fillColor(grayColor).font('Helvetica-Bold').text('Taxes (from lines):', margin, currentY);
        currentY += 10;
        bifTaxes.forEach((t) => {
          const pct = t.pct != null ? ` @ ${t.pct}%` : '';
          doc.fillColor(moneyColor).font('Helvetica-Bold').text(
            `  • ${t.name}${pct}: ${fmtAmtShort(t.amount)}`,
            margin + 4,
            currentY
          );
          currentY += 10;
        });
      }
      if (bifCharges.length > 0) {
        doc.fillColor(grayColor).font('Helvetica-Bold').text('Additional charges:', margin, currentY);
        currentY += 10;
        bifCharges.forEach((c) => {
          doc.fillColor(moneyColor).font('Helvetica-Bold').text(
            `  • ${c.name}: ${fmtAmtShort(c.amount)}`,
            margin + 4,
            currentY
          );
          currentY += 10;
        });
      }
      tableEndY = currentY + 4;
    }

    if (items.some((r) => r._reconstructed)) {
      currentY = tableEndY + 8;
      doc.fontSize(7)
         .fillColor(grayColor)
         .font('Helvetica-Oblique')
         .text(
           '* Some lines were rebuilt from job services because stored line items were missing; amounts match invoice subtotal.',
           tableX + pad,
           currentY,
           { width: tableWidth - pad * 2 }
         );
      tableEndY = currentY + 22;
    }
    if (items.some((r) => r._proforma)) {
      currentY = tableEndY + 8;
      doc.fontSize(7)
         .fillColor(grayColor)
         .font('Helvetica-Oblique')
         .text(
           '* Proforma: amounts use service list prices from the catalog, not final billed prices.',
           tableX + pad,
           currentY,
           { width: tableWidth - pad * 2 }
         );
      tableEndY = currentY + 22;
    }

    // === TOTALS SECTION (Right aligned) ===
    currentY = tableEndY + 20;
    const totalsX = 340;
    const totalsWidth = pageWidth - margin - totalsX;
    const labelWidth = 100;
    const valueWidth = totalsWidth - labelWidth - 10;

    // Subtotal
    doc.fontSize(10)
       .fillColor(grayColor)
       .font('Helvetica')
       .text('Subtotal:', totalsX, currentY, { width: labelWidth, align: 'right' });
    doc.fillColor(moneyColor)
       .font('Helvetica-Bold')
       .text(fmtAmtShort(invoiceForPdf.subtotal), totalsX + labelWidth + 10, currentY, { width: valueWidth, align: 'right' });
    
    currentY += 20;

    if (parseFloat(invoiceForPdf.tax) > 0) {
      doc.fillColor(grayColor)
         .font('Helvetica')
         .text('Total tax (invoice):', totalsX, currentY, { width: labelWidth, align: 'right' });
      doc.fillColor(moneyColor)
         .font('Helvetica-Bold')
         .text(fmtAmtShort(invoiceForPdf.tax), totalsX + labelWidth + 10, currentY, { width: valueWidth, align: 'right' });
      currentY += 20;
    }

    // Total with color background
    doc.rect(totalsX - 10, currentY - 5, totalsWidth + 20, 30)
       .fillColor(primaryColor)
       .fill();

    doc.fontSize(12)
       .fillColor(whiteColor)
       .font('Helvetica-Bold')
       .text('TOTAL:', totalsX, currentY + 3, { width: labelWidth, align: 'right' });
    doc.text(fmtAmtShort(invoiceForPdf.total), totalsX + labelWidth + 10, currentY + 3, { width: valueWidth, align: 'right' });
    
    currentY += 40;

    if (totalPaid > 0) {
      doc.fontSize(10)
         .fillColor('#10B981')
         .font('Helvetica-Bold')
         .text('Amount paid (total):', totalsX, currentY, { width: labelWidth, align: 'right' });
      doc.fillColor(moneyColor)
         .font('Helvetica-Bold')
         .text(fmtAmtShort(totalPaid), totalsX + labelWidth + 10, currentY, { width: valueWidth, align: 'right' });
      currentY += 16;
      if (payments.length > 0) {
        doc.fontSize(8)
           .fillColor(grayColor)
           .font('Helvetica-Bold')
           .text('Payment breakdown:', totalsX - 10, currentY, { width: totalsWidth + 20 });
        currentY += 10;
        payments.forEach((p, idx) => {
          const when = p.captured_at
            ? new Date(p.captured_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })
            : '—';
          doc.fontSize(8)
             .fillColor(numColor)
             .font('Helvetica-Bold')
             .text(
               `${idx + 1}. ${formatPaymentMethodLabel(p.method)}  ${fmtAmtShort(p.amount)}  (${when})`,
               totalsX,
               currentY,
               { width: totalsWidth + 10, align: 'right' }
             );
          currentY += 10;
        });
        currentY += 6;
      }
    }

    // Refunded amount
    if (totalRefunded > 0) {
      doc.fontSize(10)
         .fillColor('#EF4444')
         .font('Helvetica')
         .text('Refunded:', totalsX, currentY, { width: labelWidth, align: 'right' });
      doc.text(`-${fmtAmtShort(totalRefunded)}`, totalsX + labelWidth + 10, currentY, { width: valueWidth, align: 'right' });
      currentY += 20;
    }

    if (isProforma) {
      doc.rect(totalsX - 10, currentY - 5, totalsWidth + 20, 28)
         .fillColor('#EEF2FF')
         .fill();
      doc.fontSize(9)
         .fillColor('#4338CA')
         .font('Helvetica-Bold')
         .text('Final totals & payments apply after billing is saved on this job.', totalsX + 4, currentY + 4, { width: totalsWidth - 8, align: 'center' });
      currentY += 35;
    } else if (balanceDue > 0) {
      doc.rect(totalsX - 10, currentY - 5, totalsWidth + 20, 28)
         .fillColor('#FEE2E2')
         .fill();

      doc.fontSize(11)
         .fillColor('#DC2626')
         .font('Helvetica-Bold')
         .text('Balance Due:', totalsX, currentY + 2, { width: labelWidth, align: 'right' });
      doc.fillColor(moneyColor)
         .font('Helvetica-Bold')
         .text(fmtAmtShort(balanceDue), totalsX + labelWidth + 10, currentY + 2, { width: valueWidth, align: 'right' });
      currentY += 35;
    } else {
      doc.rect(totalsX - 10, currentY - 5, totalsWidth + 20, 28)
         .fillColor('#D1FAE5')
         .fill();

      doc.fontSize(11)
         .fillColor('#059669')
         .font('Helvetica-Bold')
         .text('PAID IN FULL', totalsX, currentY + 2, { width: totalsWidth, align: 'center' });
      currentY += 35;
    }

    const { timing: timingLines, notes: notesOnly } = parseJobDetailsForPdf(job.details);
    if (timingLines.length > 0 || (notesOnly && notesOnly.trim())) {
      currentY += 12;
      const notesWidth = pageWidth - margin * 2;
      const maxNotesY = pageHeight - 120;
      const footerBarTop = pageHeight - 50;

      if (timingLines.length > 0) {
        doc.fontSize(10)
           .fillColor(primaryColor)
           .font('Helvetica-Bold')
           .text('JOB TIMING', margin, currentY);
        currentY += 14;
        timingLines.forEach(({ label, value }) => {
          if (currentY > maxNotesY) return;
          doc.fontSize(9)
             .fillColor(grayColor)
             .font('Helvetica-Bold')
             .text(`${label}:`, margin, currentY, { width: 120 });
          doc.fillColor(numColor)
             .font('Helvetica-Bold')
             .text(value, margin + 122, currentY, { width: notesWidth - 122 });
          currentY += 12;
        });
        currentY += 4;
      }

      if (notesOnly && notesOnly.trim() && currentY <= maxNotesY) {
        doc.fontSize(10)
           .fillColor(grayColor)
           .font('Helvetica-Bold')
           .text('NOTES', margin, currentY);
        currentY += 12;
        doc.fontSize(9)
           .fillColor(darkColor)
           .font('Helvetica')
           .text(notesOnly.trim(), margin, currentY, {
             width: notesWidth,
             lineGap: 2,
             height: Math.max(40, footerBarTop - currentY - 8),
           });
      }
    }

    // === FOOTER COLOR BAR ===
    const footerHeight = 50;
    const footerY = pageHeight - footerHeight;
    
    doc.rect(0, footerY, pageWidth, footerHeight)
       .fillColor(primaryColor)
       .fill();

    doc.fontSize(10)
       .fillColor(whiteColor)
       .font('Helvetica-Bold')
       .text('Thank you for your business!', margin, footerY + 12, { align: 'center', width: pageWidth - margin * 2 });

    doc.fontSize(8)
       .font('Helvetica')
       .text(`Generated on ${new Date().toLocaleString('en-IN')}`, margin, footerY + 28, { align: 'center', width: pageWidth - margin * 2 });

    // Finalize PDF
    doc.end();

  } catch (err) {
    console.error("Error generating invoice PDF:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate invoice PDF",
      error: err.message
    });
  }
};

/**
 * Generate Refund Receipt PDF
 * Creates a PDF receipt for refunded jobs
 */
exports.generateRefundPdf = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { job_id } = req.params;

    if (!job_id) {
      return res.status(400).json({
        success: false,
        message: "Job ID is required"
      });
    }

    // Fetch job details
    const { data: job, error: jobError } = await queryOne(
      `SELECT id, job_code, customer_name, vehicle, status, location_id, is_refunded, refund_amount
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const { data: refunds, error: refundError } = await query(
      `SELECT * FROM refunds
       WHERE job_id = $1 AND company_id = $2 AND status = 'completed'
       ORDER BY refund_date DESC`,
      [job_id, companyId]
    );

    if (refundError || !refunds || refunds.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No refund found for this job"
      });
    }

    const latestRefund = refunds[0];
    const totalRefunded = refunds.reduce((sum, r) => sum + (parseFloat(r.refund_amount) || 0), 0);

    const { data: invoice } = await queryMaybeOne(
      `SELECT * FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    const { data: customer } = await queryOne(
      `SELECT id, name, phone, email, address FROM customers WHERE id = $1`,
      [invoice?.customer_id || latestRefund.customer_id]
    );

    const { data: company } = await queryOne(
      `SELECT id, name, logo_url, logo_file_name, logo_file_path, currency FROM companies WHERE id = $1`,
      [companyId]
    );

    const companyCurrency = company?.currency || 'USD';
    const currSym = getCurrencySymbol(companyCurrency);
    const fmtAmtShort = (n) => {
      const val = parseFloat(n) || 0;
      return `${currSym}${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };

    // Fetch location
    const locationIdToUse = invoice?.location_id || job.location_id || locationId;
    let location = null;
    if (locationIdToUse) {
      const { data: locationData } = await queryOne(
        `SELECT id, name, street_address, city, state, zip_code, address_json FROM locations WHERE id = $1`,
        [locationIdToUse]
      );
      location = locationData;
      // Map to expected field names for backwards compatibility
      if (location) {
        location.address = location.street_address;
        location.pincode = location.zip_code;
      }
    }

    const invoiceNumber = invoice?.invoice_number || `INV-${String(invoice?.id || job_id).padStart(6, '0')}`;
    const refundNumber = `REF-${String(latestRefund.id).padStart(6, '0')}`;

    const refundLogoForPdf = await loadCompanyLogoForPdf(company, companyId);
    const refundCompanyTitle = getInvoiceStyleCompanyDisplayName(company);

    // Create PDF document
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: {
        Title: `Refund Receipt ${refundNumber}`,
        Author: getInvoiceStylePdfAuthorName(company),
        Subject: `Refund for ${job.job_code}`
      }
    });

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${refundNumber}.pdf"`);

    doc.pipe(res);

    // Colors
    const primaryColor = '#DC2626'; // Red for refund
    const darkColor = '#1A1A1A';
    const grayColor = '#6B7280';
    const lightGrayColor = '#FEF2F2';
    const whiteColor = '#FFFFFF';

    // Page dimensions
    const pageWidth = 595;
    const pageHeight = 842;
    const margin = 40;

    // === HEADER COLOR BAR ===
    doc.rect(0, 0, pageWidth, 100)
       .fillColor(primaryColor)
       .fill();

    // Company Logo (left side on color bar)
    if (refundLogoForPdf.path || refundLogoForPdf.buffer) {
      try {
        doc.image(refundLogoForPdf.path || refundLogoForPdf.buffer, margin, 20, {
          width: 80,
          height: 60,
          fit: [80, 60]
        });
      } catch (err) {
        console.error('Error loading logo:', err);
      }
    }

    // Company Name on color bar (right side)
    doc.fontSize(22)
       .fillColor(whiteColor)
       .font('Helvetica-Bold')
       .text(refundCompanyTitle, margin, 25, { 
         align: 'right', 
         width: pageWidth - margin * 2 
       });

    // Location name
    if (location?.name) {
      doc.fontSize(12)
         .fillColor(whiteColor)
         .font('Helvetica')
         .text(location.name, margin, 52, { 
           align: 'right', 
           width: pageWidth - margin * 2 
         });
    }

    // Address
    const locationAddress = location?.address || company?.address || '';
    const cityStatePin = [location?.city, location?.state, location?.pincode].filter(Boolean).join(', ');
    const fullAddress = [locationAddress, cityStatePin].filter(Boolean).join(', ');
    
    if (fullAddress) {
      doc.fontSize(9)
         .fillColor('rgba(255,255,255,0.9)')
         .text(fullAddress, margin, 70, { 
           align: 'right', 
           width: pageWidth - margin * 2 
         });
    }

    // === REFUND RECEIPT TITLE ===
    let currentY = 120;
    
    doc.fontSize(32)
       .fillColor(primaryColor)
       .font('Helvetica-Bold')
       .text('REFUND RECEIPT', margin, currentY);

    // Refund details box (right side)
    const detailsBoxX = 340;
    const detailsBoxWidth = 215;
    
    doc.rect(detailsBoxX, currentY - 5, detailsBoxWidth, 70)
       .fillColor(lightGrayColor)
       .fill();

    // Refund Number
    let detailY = currentY + 5;
    doc.fontSize(9)
       .fillColor(grayColor)
       .font('Helvetica')
       .text('Refund Number:', detailsBoxX + 10, detailY);
    doc.fillColor(darkColor)
       .font('Helvetica-Bold')
       .text(refundNumber, detailsBoxX + 100, detailY);
    
    detailY += 16;
    
    // Original Invoice
    doc.fillColor(grayColor)
       .font('Helvetica')
       .text('Original Invoice:', detailsBoxX + 10, detailY);
    doc.fillColor(darkColor)
       .font('Helvetica')
       .text(invoiceNumber, detailsBoxX + 100, detailY);

    detailY += 16;

    // Refund Date
    const refundDate = latestRefund.refund_date 
      ? new Date(latestRefund.refund_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : 'N/A';
    doc.fillColor(grayColor)
       .font('Helvetica')
       .text('Refund Date:', detailsBoxX + 10, detailY);
    doc.fillColor(darkColor)
       .font('Helvetica')
       .text(refundDate, detailsBoxX + 100, detailY);

    detailY += 16;

    // Job Code
    doc.fillColor(grayColor)
       .font('Helvetica')
       .text('Job Code:', detailsBoxX + 10, detailY);
    doc.fillColor(darkColor)
       .font('Helvetica-Bold')
       .text(job.job_code || 'N/A', detailsBoxX + 100, detailY);

    // === CUSTOMER & VEHICLE SECTION ===
    currentY = 210;

    // Customer section
    doc.fontSize(10)
       .fillColor(grayColor)
       .font('Helvetica-Bold')
       .text('CUSTOMER:', margin, currentY);
    
    currentY += 16;

    doc.fontSize(13)
       .fillColor(darkColor)
       .font('Helvetica-Bold')
       .text(customer?.name || job.customer_name || 'Customer', margin, currentY);
    
    currentY += 18;

    if (customer?.phone) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica')
         .text(`Phone: ${customer.phone}`, margin, currentY);
      currentY += 14;
    }

    if (customer?.email) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .text(`Email: ${customer.email}`, margin, currentY);
      currentY += 14;
    }

    // Vehicle info
    if (job.vehicle) {
      currentY += 10;
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica-Bold')
         .text('VEHICLE:', margin, currentY);
      currentY += 14;
      doc.fontSize(11)
         .fillColor(darkColor)
         .font('Helvetica')
         .text(job.vehicle, margin, currentY);
    }

    // === REFUND AMOUNT BOX ===
    currentY = 340;

    // Large refund amount display
    doc.rect(margin, currentY, pageWidth - margin * 2, 80)
       .fillColor(lightGrayColor)
       .strokeColor(primaryColor)
       .lineWidth(2)
       .fillAndStroke();

    doc.fontSize(14)
       .fillColor(grayColor)
       .font('Helvetica')
       .text('REFUND AMOUNT', margin, currentY + 15, { align: 'center', width: pageWidth - margin * 2 });

    doc.fontSize(36)
       .fillColor(primaryColor)
       .font('Helvetica-Bold')
       .text(fmtAmtShort(totalRefunded), margin, currentY + 38, { align: 'center', width: pageWidth - margin * 2 });

    currentY += 100;

    // === REFUND DETAILS TABLE ===
    if (invoice) {
      const tableX = margin;
      const tableWidth = pageWidth - margin * 2;

      // Table header
      doc.rect(tableX, currentY, tableWidth, 30)
         .fillColor(primaryColor)
         .fill();

      doc.fontSize(10)
         .fillColor(whiteColor)
         .font('Helvetica-Bold')
         .text('Original Invoice Details', tableX + 12, currentY + 9);

      currentY += 30;

      // Original Amount
      doc.rect(tableX, currentY, tableWidth, 28)
         .fillColor(whiteColor)
         .fill();
      
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica')
         .text('Original Invoice Amount:', tableX + 12, currentY + 8);
      doc.fillColor(darkColor)
         .font('Helvetica')
         .text(fmtAmtShort(invoice.total), tableX + tableWidth - 120, currentY + 8, { width: 100, align: 'right' });

      currentY += 28;

      // Refund Amount
      doc.rect(tableX, currentY, tableWidth, 28)
         .fillColor(lightGrayColor)
         .fill();
      
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica')
         .text('Refund Amount:', tableX + 12, currentY + 8);
      doc.fillColor(primaryColor)
         .font('Helvetica-Bold')
         .text(`-${fmtAmtShort(totalRefunded)}`, tableX + tableWidth - 120, currentY + 8, { width: 100, align: 'right' });

      currentY += 28;

      // Table border
      doc.strokeColor('#E5E7EB')
         .lineWidth(1)
         .moveTo(tableX, currentY)
         .lineTo(tableX + tableWidth, currentY)
         .stroke();
    }

    // === REFUND REASON ===
    currentY += 30;

    if (latestRefund.refund_reason) {
      doc.fontSize(10)
         .fillColor(grayColor)
         .font('Helvetica-Bold')
         .text('REFUND REASON:', margin, currentY);
      currentY += 14;

      doc.rect(margin, currentY, pageWidth - margin * 2, 60)
         .fillColor(whiteColor)
         .strokeColor('#E5E7EB')
         .lineWidth(1)
         .fillAndStroke();

      doc.fontSize(10)
         .fillColor(darkColor)
         .font('Helvetica')
         .text(latestRefund.refund_reason, margin + 10, currentY + 10, { width: pageWidth - margin * 2 - 20 });
    }

    // === FOOTER COLOR BAR ===
    const footerHeight = 50;
    const footerY = pageHeight - footerHeight;
    
    doc.rect(0, footerY, pageWidth, footerHeight)
       .fillColor(primaryColor)
       .fill();

    doc.fontSize(10)
       .fillColor(whiteColor)
       .font('Helvetica-Bold')
       .text('This is a computer-generated refund receipt.', margin, footerY + 12, { align: 'center', width: pageWidth - margin * 2 });

    doc.fontSize(8)
       .font('Helvetica')
       .text(`Generated on ${new Date().toLocaleString('en-IN')}`, margin, footerY + 28, { align: 'center', width: pageWidth - margin * 2 });

    doc.end();

  } catch (err) {
    console.error("Error generating refund PDF:", err);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Failed to generate refund PDF",
        error: err.message
      });
    } else {
      res.end();
    }
  }
};

const { generatePdfBuffer } = require('../utils/invoicePdfBufferHelper');
const { sendEmailViaGoogleScript } = require('../utils/sendMailGoogleScript');
const {
  buildInvoiceEmailHtml,
  buildRefundEmailHtml,
} = require('../utils/invoicePdfEmailTemplates');

/** Same PDF bytes as GET /invoice-pdf/job/:job_id (download button). */
async function generateInvoicePdfBuffer(req) {
  return generatePdfBuffer(req, exports.generateInvoicePdf);
}

/** Same PDF bytes as GET /invoice-pdf/refund/:job_id (download button). */
async function generateRefundPdfBuffer(req) {
  return generatePdfBuffer(req, exports.generateRefundPdf);
}

function assertMailScriptConfigured() {
  if (process.env.MAIL_SCRIPT) return;
  throw Object.assign(
    new Error('Email service not configured. Please set MAIL_SCRIPT environment variable.'),
    { statusCode: 500 }
  );
}

async function resolveJobCustomerEmail(job, customEmail) {
  if (customEmail) return customEmail;
  if (job.customer_id) {
    const { data: cust } = await queryMaybeOne(
      `SELECT email, name FROM customers WHERE id = $1`,
      [job.customer_id]
    );
    if (cust?.email) return cust.email;
  }
  return null;
}

async function logInvoiceEmailSent({
  companyId,
  job,
  recipientEmail,
  emailType,
  subject,
  sentBy,
}) {
  try {
    await insert('email_logs', {
      company_id: companyId,
      location_id: job.location_id,
      job_id: job.id,
      customer_id: job.customer_id,
      recipient_email: recipientEmail,
      email_type: emailType,
      subject,
      sent_at: new Date().toISOString(),
      sent_by: sentBy,
    });
  } catch (logError) {
    console.log('Could not log invoice email (table may not exist):', logError.message);
  }
}

/**
 * Email invoice / proforma PDF to the customer
 */
exports.sendInvoicePdfEmail = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { job_id } = req.params;
    const { customEmail } = req.body || {};

    assertMailScriptConfigured();

    const { data: job, error: jobError } = await queryMaybeOne(
      `SELECT id, job_code, human_code, customer_name, customer_id, location_id
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    const recipientEmail = await resolveJobCustomerEmail(job, customEmail);
    if (!recipientEmail) {
      return res.status(400).json({
        success: false,
        message: 'No email address found for this customer',
      });
    }

    // Step 1: build the same PDF as the download-invoice button (GET /invoice-pdf/job/:job_id)
    const pdfBuffer = await generateInvoicePdfBuffer(req);
    if (!pdfBuffer || pdfBuffer.length === 0) {
      return res.status(500).json({
        success: false,
        message: 'Failed to generate invoice PDF',
      });
    }

    const { data: invoice } = await queryMaybeOne(
      `SELECT id, invoice_number FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    const isProforma = !invoice?.id;
    const invoiceNumber = isProforma
      ? `PF-${String(job.job_code || job.human_code || job.id).replace(/[^\w-]+/g, '-')}`
      : (invoice.invoice_number || `INV-${String(invoice.id).padStart(6, '0')}`);
    const safeFilename = String(invoiceNumber).replace(/[^\w.-]+/g, '_');

    const { data: company } = await queryMaybeOne(
      `SELECT id, name FROM companies WHERE id = $1`,
      [companyId]
    );

    const companyName = getInvoiceStyleCompanyDisplayName(company);
    const jobCode = job.job_code || job.human_code || `JOB-${job.id}`;
    const htmlBody = buildInvoiceEmailHtml({
      companyName,
      customerName: job.customer_name,
      jobCode,
      invoiceNumber,
      isProforma,
    });
    const emailSubject = `${isProforma ? 'Proforma Invoice' : 'Invoice'} ${invoiceNumber} - ${jobCode}`;

    // Step 2: send via MAIL_SCRIPT (same as job-status emails in customer connect)
    await sendEmailViaGoogleScript(recipientEmail, emailSubject, htmlBody, [{
      fileName: `${safeFilename}.pdf`,
      contentType: 'application/pdf',
      contentBase64: pdfBuffer.toString('base64'),
    }]);

    await logInvoiceEmailSent({
      companyId,
      job,
      recipientEmail,
      emailType: isProforma ? 'proforma_pdf' : 'invoice_pdf',
      subject: emailSubject,
      sentBy: req.user.id,
    });

    res.json({
      success: true,
      message: 'Invoice emailed successfully',
      to: recipientEmail,
    });
  } catch (err) {
    console.error('Error sending invoice PDF email:', err);
    const status = err.statusCode || 500;
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to send invoice email',
    });
  }
};

/**
 * Email refund receipt PDF to the customer (refunded jobs only)
 */
exports.sendRefundPdfEmail = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { job_id } = req.params;
    const { customEmail } = req.body || {};

    assertMailScriptConfigured();

    const { data: job, error: jobError } = await queryMaybeOne(
      `SELECT id, job_code, human_code, customer_name, customer_id, location_id, is_refunded, refund_amount, status
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [job_id, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    const status = String(job.status || '').toLowerCase();
    const hasRefund =
      job.is_refunded === true ||
      job.is_refunded === 'true' ||
      job.is_refunded === 1 ||
      (job.refund_amount && parseFloat(job.refund_amount) > 0);

    if (!hasRefund || status === 'cancelled') {
      return res.status(400).json({
        success: false,
        message: 'This job does not have a completed refund receipt to send',
      });
    }

    const { data: refunds } = await query(
      `SELECT id FROM refunds
       WHERE job_id = $1 AND company_id = $2 AND status = 'completed'
       LIMIT 1`,
      [job_id, companyId]
    );

    if (!refunds || refunds.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No refund found for this job',
      });
    }

    const recipientEmail = await resolveJobCustomerEmail(job, customEmail);
    if (!recipientEmail) {
      return res.status(400).json({
        success: false,
        message: 'No email address found for this customer',
      });
    }

    const refundNumber = `REF-${String(refunds[0].id).padStart(6, '0')}`;

    // Same PDF as GET /invoice-pdf/refund/:job_id (download button)
    const pdfBuffer = await generateRefundPdfBuffer(req);
    if (!pdfBuffer || pdfBuffer.length === 0) {
      return res.status(500).json({
        success: false,
        message: 'Failed to generate refund receipt PDF',
      });
    }

    const { data: company } = await queryMaybeOne(
      `SELECT id, name FROM companies WHERE id = $1`,
      [companyId]
    );

    const companyName = getInvoiceStyleCompanyDisplayName(company);
    const jobCode = job.job_code || job.human_code || `JOB-${job.id}`;
    const htmlBody = buildRefundEmailHtml({
      companyName,
      customerName: job.customer_name,
      jobCode,
      refundNumber,
    });
    const emailSubject = `Refund Receipt ${refundNumber} - ${jobCode}`;

    await sendEmailViaGoogleScript(recipientEmail, emailSubject, htmlBody, [{
      fileName: `${refundNumber}.pdf`,
      contentType: 'application/pdf',
      contentBase64: pdfBuffer.toString('base64'),
    }]);

    await logInvoiceEmailSent({
      companyId,
      job,
      recipientEmail,
      emailType: 'refund_pdf',
      subject: emailSubject,
      sentBy: req.user.id,
    });

    res.json({
      success: true,
      message: 'Refund receipt emailed successfully',
      to: recipientEmail,
    });
  } catch (err) {
    console.error('Error sending refund PDF email:', err);
    const status = err.statusCode || 500;
    res.status(status).json({
      success: false,
      message: err.message || 'Failed to send refund receipt email',
    });
  }
};

module.exports = exports;
