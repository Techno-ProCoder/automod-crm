/**
 * Purchase order PDF (PDFKit) — same visual language as internal order bill PDFs
 * (orange header, Helvetica, ASCII-safe currency via countryConfig).
 */

const PDFDocument = require("pdfkit");
const { formatCurrencyPdfSafe } = require("./countryConfig");
const {
  getInvoiceStyleCompanyDisplayName,
  getInvoiceStylePdfAuthorName,
  loadCompanyLogoForPdf,
} = require("./companyBrandingForPdf");
const {
  resolveLineDiscount,
  calcLinePricingWithDiscount,
} = require("./lineDiscountPricing");

function safeFilenamePart(s) {
  const t = String(s || "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return t || "PO";
}

function pdfLine(s, maxLen = 200) {
  return String(s ?? "")
    .replace(/\r?\n/g, " ")
    .slice(0, maxLen);
}

function lineItems(po) {
  return po.po_items || po.items || [];
}

function lineSku(item) {
  return item.skus || item.sku || {};
}

function resolvePoLineDiscount(item) {
  const sku = lineSku(item);
  return resolveLineDiscount(item, { [item.sku_id || sku.id]: sku.discount_percent });
}

function calcPdfLinePricing(item, isCashPayment) {
  const sku = lineSku(item);
  const { type, value } = resolvePoLineDiscount(item);
  const pricing = calcLinePricingWithDiscount({
    qty: item.qty,
    unitCost: item.unit_cost,
    discountType: type,
    discountValue: value,
    taxRatePct: sku.tax_rate,
    isCashPayment,
  });
  return {
    qty: Number(item.qty || 0),
    unit: Number(item.unit_cost || 0),
    tr: isCashPayment ? 0 : Number(sku.tax_rate || 0),
    discType: type,
    discValue: value,
    lineDisc: pricing.discountAmt,
    lineTax: pricing.taxAmt,
    lineTotal: pricing.lineTotal,
  };
}

/**
 * @param {import('express').Response} res
 * @param {object} po — purchase_orders row + vendors + po_items/skus + optional source_warehouse / requesting_location
 * @param {object|null} company
 * @param {string} companyId
 */
async function streamPurchaseOrderPdf(res, po, company, companyId) {
  const primaryColor = "#FF7A00";
  const darkColor = "#1A1A1A";
  const grayColor = "#6B7280";
  const lightGrayColor = "#F9FAFB";
  const whiteColor = "#FFFFFF";
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 40;
  const tableWidth = pageWidth - margin * 2;
  const footerReserve = 88;

  const currency = (company && company.currency) || "INR";
  const fmt = (n) => formatCurrencyPdfSafe(Number(n || 0), currency);

  const poRef = po.order_number || String(po.id).replace(/-/g, "").slice(0, 12);
  const fname = `PO-${safeFilenamePart(poRef)}.pdf`;

  const companyDisplayName = getInvoiceStyleCompanyDisplayName(company);
  const pdfAuthorName = getInvoiceStylePdfAuthorName(company);
  const logoForPdf = await loadCompanyLogoForPdf(company, companyId);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);

  const doc = new PDFDocument({
    size: "A4",
    margin: 0,
    info: {
      Title: `Purchase Order ${pdfLine(poRef, 80)}`,
      Author: pdfAuthorName,
    },
  });
  doc.pipe(res);

  const drawPageHeader = () => {
    doc.rect(0, 0, pageWidth, 88).fillColor(primaryColor).fill();
    if (logoForPdf.path || logoForPdf.buffer) {
      try {
        doc.image(logoForPdf.path || logoForPdf.buffer, margin, 18, {
          width: 72,
          height: 52,
          fit: [72, 52],
        });
      } catch (e) {
        console.error("PO PDF logo:", e.message);
      }
    }
    doc.fontSize(20).fillColor(whiteColor).font("Helvetica-Bold")
      .text(companyDisplayName, margin, 22, { align: "right", width: pageWidth - margin * 2 });
    doc.fontSize(10).fillColor(whiteColor).font("Helvetica")
      .text("Purchase Order", margin, 52, { align: "right", width: pageWidth - margin * 2 });
  };

  drawPageHeader();

  let y = 108;
  doc.fontSize(22).fillColor(primaryColor).font("Helvetica-Bold").text("PURCHASE ORDER", margin, y);
  y += 34;

  const boxW = (tableWidth - 14) / 2;
  doc.rect(margin, y, boxW, 54).fillColor(lightGrayColor).fill();
  doc.rect(margin + boxW + 14, y, boxW, 54).fillColor(lightGrayColor).fill();

  let ty = y + 8;
  doc.fontSize(8).fillColor(grayColor).font("Helvetica").text("PO #", margin + 8, ty);
  doc.fillColor(darkColor).font("Helvetica-Bold")
    .text(pdfLine(po.order_number || po.id, 36), margin + 52, ty, { width: boxW - 58 });
  ty += 14;
  doc.fillColor(grayColor).font("Helvetica").text("Status", margin + 8, ty);
  doc.fillColor(darkColor).font("Helvetica")
    .text(pdfLine(String(po.status || "").replace(/_/g, " "), 44), margin + 52, ty);
  ty += 14;
  doc.fillColor(grayColor).font("Helvetica").text("Created", margin + 8, ty);
  const createdStr = po.created_at
    ? new Date(po.created_at).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";
  doc.fillColor(darkColor).text(createdStr, margin + 52, ty);

  const tx = margin + boxW + 14;
  ty = y + 8;
  doc.fontSize(8).fillColor(grayColor).font("Helvetica").text("Expected delivery", tx + 8, ty);
  const expStr = po.expected_date
    ? new Date(po.expected_date).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";
  doc.fillColor(darkColor).text(expStr, tx + 108, ty, { width: boxW - 116 });
  ty += 14;
  doc.fillColor(grayColor).font("Helvetica").text("Order type", tx + 8, ty);
  doc.fillColor(darkColor).text(pdfLine(po.order_type || "vendor", 28), tx + 108, ty);
  ty += 14;
  doc.fillColor(grayColor).font("Helvetica").text("Payment terms", tx + 8, ty);
  doc.fillColor(darkColor).font("Helvetica")
    .text(pdfLine(po.payment_terms || "As per agreement", 40), tx + 108, ty, { width: boxW - 116 });

  y += 62;

  const vendor = po.vendors || po.vendor;
  const wh = po.source_warehouse;
  const reqLoc = po.requesting_location;
  const flowH = 76;
  const half = (tableWidth - 12) / 2;

  doc.rect(margin, y, half, flowH).strokeColor("#E5E7EB").lineWidth(1).stroke();
  doc.rect(margin + half + 12, y, half, flowH).stroke();

  doc.fontSize(9).fillColor(primaryColor).font("Helvetica-Bold").text("VENDOR", margin + 8, y + 8);
  doc.fontSize(10).fillColor(darkColor).font("Helvetica-Bold")
    .text(pdfLine(vendor?.name || "—", 42), margin + 8, y + 22, { width: half - 14 });
  const vStreet =
    (vendor?.address_json && (vendor.address_json.street || vendor.address_json.line1)) || "";
  doc.fontSize(8).fillColor(grayColor).font("Helvetica")
    .text(pdfLine(vendor?.email, 48), margin + 8, y + 38, { width: half - 14 });
  doc.text(pdfLine(vendor?.phone, 28), margin + 8, y + 50, { width: half - 14 });
  if (vStreet) {
    doc.fontSize(7).text(pdfLine(vStreet, 90), margin + 8, y + 62, { width: half - 14 });
  }

  const rx = margin + half + 12;
  doc.fontSize(9).fillColor(primaryColor).font("Helvetica-Bold").text("SHIP / REQUEST", rx + 8, y + 8);
  let ry = y + 24;
  if (wh) {
    doc.fontSize(9).fillColor(darkColor).font("Helvetica-Bold")
      .text(`Warehouse: ${pdfLine(wh.name, 36)}`, rx + 8, ry, { width: half - 14 });
    ry += 12;
    const a1 = wh.street_address || "";
    const a2 = [wh.city, wh.state, wh.zip_code].filter(Boolean).join(", ");
    doc.fontSize(7).fillColor(grayColor).font("Helvetica")
      .text(pdfLine([a1, a2].filter(Boolean).join(", "), 120), rx + 8, ry, { width: half - 14 });
    ry += 16;
  }
  if (reqLoc) {
    doc.fontSize(9).fillColor(darkColor).font("Helvetica-Bold")
      .text(`Requesting: ${pdfLine(reqLoc.name, 34)}`, rx + 8, ry, { width: half - 14 });
    ry += 12;
    const r1 = reqLoc.street_address || "";
    const r2 = [reqLoc.city, reqLoc.state, reqLoc.zip_code].filter(Boolean).join(", ");
    doc.fontSize(7).fillColor(grayColor).font("Helvetica")
      .text(pdfLine([r1, r2].filter(Boolean).join(", "), 120), rx + 8, ry, { width: half - 14 });
  }
  if (!wh && !reqLoc) {
    doc.fontSize(8).fillColor(grayColor).font("Helvetica")
      .text("No warehouse / branch context on record.", rx + 8, y + 28, { width: half - 14 });
  }

  y += flowH + 14;

  const items = lineItems(po);
  const isCashPayment = po.is_cash_payment === true;
  const colWidths = {
    idx: 14,
    sku: 38,
    name: 88,
    qty: 20,
    unit: 44,
    disc: 22,
    tr: 22,
    tax: 40,
    amt: 48,
  };
  const headerH = 22;
  const pad = 5;
  const rowH = 24;

  const drawTableHeader = (yy) => {
    doc.rect(margin, yy, tableWidth, headerH).fillColor(primaryColor).fill();
    doc.fontSize(6).fillColor(whiteColor).font("Helvetica-Bold");
    let cx = margin + pad;
    doc.text("#", cx, yy + 8, { width: colWidths.idx, align: "center" });
    cx += colWidths.idx;
    doc.text("SKU", cx, yy + 8, { width: colWidths.sku });
    cx += colWidths.sku;
    doc.text("Item", cx, yy + 8, { width: colWidths.name });
    cx += colWidths.name;
    doc.text("Qty", cx, yy + 8, { width: colWidths.qty, align: "right" });
    cx += colWidths.qty;
    doc.text("Unit", cx, yy + 8, { width: colWidths.unit, align: "right" });
    cx += colWidths.unit;
    doc.text("Disc%", cx, yy + 8, { width: colWidths.disc, align: "right" });
    cx += colWidths.disc;
    doc.text("Tax%", cx, yy + 8, { width: colWidths.tr, align: "right" });
    cx += colWidths.tr;
    doc.text("Est. tax", cx, yy + 8, { width: colWidths.tax, align: "right" });
    cx += colWidths.tax;
    doc.text("Amount", cx, yy + 8, { width: colWidths.amt - pad, align: "right" });
    return yy + headerH;
  };

  y = drawTableHeader(y);

  let alt = false;
  items.forEach((item, index) => {
    if (y + rowH > pageHeight - footerReserve) {
      doc.addPage();
      drawPageHeader();
      y = 108;
      y = drawTableHeader(y);
      alt = false;
    }
    const sku = lineSku(item);
    const {
      qty,
      unit,
      tr,
      discType,
      discValue,
      lineDisc,
      lineTax,
      lineTotal,
    } = calcPdfLinePricing(item, isCashPayment);
    const discLabel =
      lineDisc > 0
        ? (discType === 'flat' ? fmt(discValue) : `${discValue}%`)
        : '—';

    if (alt) {
      doc.rect(margin, y, tableWidth, rowH).fillColor(lightGrayColor).fill();
    }
    doc.fontSize(7).fillColor(darkColor).font("Helvetica");
    let cx = margin + pad;
    doc.text(String(index + 1), cx, y + 7, { width: colWidths.idx, align: "center" });
    cx += colWidths.idx;
    doc.text(pdfLine(sku.code, 14), cx, y + 7, { width: colWidths.sku });
    cx += colWidths.sku;
    doc.text(pdfLine(sku.name, 40), cx, y + 7, { width: colWidths.name });
    cx += colWidths.name;
    doc.text(String(qty), cx, y + 7, { width: colWidths.qty, align: "right" });
    cx += colWidths.qty;
    doc.text(fmt(unit), cx, y + 7, { width: colWidths.unit, align: "right" });
    cx += colWidths.unit;
    doc.text(discLabel, cx, y + 7, { width: colWidths.disc, align: "right" });
    cx += colWidths.disc;
    doc.text(tr > 0 ? `${tr}%` : "—", cx, y + 7, { width: colWidths.tr, align: "right" });
    cx += colWidths.tr;
    doc.text(lineTax > 0 ? fmt(lineTax) : "—", cx, y + 7, { width: colWidths.tax, align: "right" });
    cx += colWidths.tax;
    doc.fillColor(lineDisc > 0 ? "#059669" : darkColor);
    doc.text(fmt(lineTotal), cx, y + 7, { width: colWidths.amt - pad, align: "right" });
    doc.fillColor(darkColor);
    y += rowH;
    alt = !alt;
  });

  if (items.length === 0) {
    doc.fontSize(9).fillColor(grayColor).text("No line items", margin + 10, y + 6);
    y += rowH;
  }

  y += 8;
  if (y + 120 > pageHeight - footerReserve) {
    doc.addPage();
    drawPageHeader();
    y = 108;
  }

  const labelX = margin + 8;
  const valueW = tableWidth - 24;
  const lineGap = 14;

  const addTotalRow = (label, value, opts = {}) => {
    const { boldValue = false, color = darkColor } = opts;
    doc.fontSize(9).fillColor(grayColor).font("Helvetica").text(label, labelX, y, { width: tableWidth - 120 });
    doc.fillColor(color);
    doc.font(boldValue ? "Helvetica-Bold" : "Helvetica")
      .text(fmt(value), labelX, y, { width: valueW, align: "right" });
    y += lineGap;
  };

  addTotalRow("Subtotal", Number(po.subtotal || 0));
  if (Number(po.discount_amount) > 0) {
    addTotalRow("Discount", -Math.abs(Number(po.discount_amount)), { color: "#059669" });
  }
  addTotalRow("Tax", Number(po.tax || 0));
  if (Number(po.shipping_charges) > 0) addTotalRow("Shipping", Number(po.shipping_charges));
  if (Number(po.special_order_charges) > 0) {
    addTotalRow("Special order charges", Number(po.special_order_charges));
  }
  if (Number(po.other_charges) > 0) addTotalRow("Other charges", Number(po.other_charges));
  // discount_amount shown above (after subtotal) when present from per-line discounts

  const grand = Number(po.grand_total != null ? po.grand_total : po.total || 0);
  y += 4;
  doc.rect(margin, y, tableWidth, 28).fillColor(primaryColor).fill();
  doc.fontSize(11).fillColor(whiteColor).font("Helvetica-Bold")
    .text("GRAND TOTAL", labelX, y + 8, { width: 140 });
  doc.text(fmt(grand), labelX, y + 8, { width: valueW, align: "right" });
  y += 40;

  if (po.notes && String(po.notes).trim()) {
    if (y + 60 > pageHeight - footerReserve) {
      doc.addPage();
      drawPageHeader();
      y = 108;
    }
    doc.fontSize(9).fillColor(grayColor).font("Helvetica-Bold").text("Notes", margin, y);
    y += 12;
    const noteBody = String(po.notes).replace(/\r/g, "").slice(0, 8000);
    doc.fontSize(8).fillColor(darkColor).font("Helvetica")
      .text(noteBody, margin, y, { width: tableWidth, lineGap: 3 });
  }

  const footerY = pageHeight - 44;
  doc.rect(0, footerY, pageWidth, 44).fillColor(primaryColor).fill();
  doc.fontSize(8).fillColor(whiteColor).font("Helvetica")
    .text(
      "Computer-generated purchase order. Same layout as printable bills.",
      margin,
      footerY + 10,
      { align: "center", width: pageWidth - margin * 2 }
    );
  doc.text(
    `Generated on ${new Date().toLocaleString("en-IN")}`,
    margin,
    footerY + 26,
    { align: "center", width: pageWidth - margin * 2 }
  );

  doc.end();
}

module.exports = { streamPurchaseOrderPdf };
