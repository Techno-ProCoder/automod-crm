/**
 * Summaries for internal-order bill / receipt (PDF and API consumers).
 */

function buildOrderChangesSummary(order) {
  if (!order?.internal_order_items?.length) return "—";
  const lines = [];
  for (const item of order.internal_order_items) {
    const req = Number(item.requested_qty ?? 0);
    const appr = item.approved_qty != null && item.approved_qty !== "" ? Number(item.approved_qty) : null;
    const pack = item.packed_qty != null && item.packed_qty !== "" ? Number(item.packed_qty) : null;
    const ship = item.shipped_qty != null && item.shipped_qty !== "" ? Number(item.shipped_qty) : null;
    const recv = item.received_qty != null && item.received_qty !== "" ? Number(item.received_qty) : null;
    const code = item.skus?.code || "SKU";
    const parts = [];
    if (appr != null && appr !== req) {
      parts.push(`requested ${req} → approved ${appr}`);
    }
    if (pack != null) {
      const ref = appr != null ? appr : req;
      if (pack !== ref) {
        parts.push(`${appr != null ? "approved" : "requested"} ${ref} → packed ${pack}`);
      }
    }
    if (ship != null) {
      if (appr != null && ship !== appr) {
        parts.push(`approved ${appr} → shipped ${ship}`);
      } else if (appr == null && ship !== req) {
        parts.push(`requested ${req} → shipped ${ship}`);
      }
    }
    if (recv != null && ship != null && recv !== ship) {
      parts.push(`shipped ${ship} → received ${recv}`);
    } else if (recv != null && ship == null && appr != null && recv !== appr) {
      parts.push(`approved ${appr} → received ${recv}`);
    }
    if (parts.length) lines.push(`${code}: ${parts.join("; ")}`);
  }
  return lines.length ? lines.join("\n") : "No quantity adjustments";
}

function formatInternalOrderType(order) {
  if (!order) return "—";
  const priority = order.priority ? String(order.priority).replace(/_/g, " ") : "";
  const priLabel = priority ? priority.charAt(0).toUpperCase() + priority.slice(1) : "";
  const bits = ["Branch warehouse stock order"];
  if (priLabel) bits.push(`${priLabel} priority`);
  if (order.notes && String(order.notes).includes("[No delivery charges requested]")) {
    bits.push("No delivery charges requested");
  }
  return bits.join(" · ");
}

/**
 * Tax for receipt PDF/modal. Prefers persisted receipt.tax_amount / line taxes;
 * falls back to SKU tax rates on order lines (legacy receipts).
 */
function getBillTaxAmountForPdf(receipt, order) {
  if (receipt?.tax_amount != null && receipt.tax_amount !== "" && Number(receipt.tax_amount) > 0) {
    return Math.round(Number(receipt.tax_amount) * 100) / 100;
  }
  const summary = Array.isArray(receipt?.items_summary) ? receipt.items_summary : [];
  let fromSummary = 0;
  let hasLineTax = false;
  for (const row of summary) {
    if (row?.tax_amount != null && row.tax_amount !== "") {
      hasLineTax = true;
      fromSummary += Number(row.tax_amount) || 0;
    }
  }
  if (hasLineTax) return Math.round(fromSummary * 100) / 100;

  const { calcLinePricingWithDiscount, resolveLineDiscount } = require("./lineDiscountPricing");
  const lines = order?.internal_order_items || [];
  let totalTax = 0;
  for (const item of lines) {
    const qty = Number(
      item.shipped_qty != null && item.shipped_qty !== ""
        ? item.shipped_qty
        : item.approved_qty != null && item.approved_qty !== ""
          ? item.approved_qty
          : item.requested_qty || 0
    );
    const { type, value } = resolveLineDiscount(item, {
      [item.sku_id]: item.skus?.discount_percent,
    });
    const pricing = calcLinePricingWithDiscount({
      qty,
      unitCost: Number(item.unit_cost || 0),
      discountType: type,
      discountValue: value,
      taxRatePct: Number(item.skus?.tax_rate || 0),
    });
    totalTax += pricing.taxAmt;
  }
  return Math.round(totalTax * 100) / 100;
}

/** Combined shipping + other + priority for receipt PDF (mirrors frontend getBillDeliveryChargesDisplay). */
function getBillDeliveryChargesForPdf(receipt, order) {
  const shipping = Number(receipt?.shipping_charges || 0);
  const other = Number(receipt?.other_charges || 0);
  const rp = Number(receipt?.priority_charge || 0);
  const op = Number(order?.priority_charge || 0);
  const priority = Math.max(rp, op);
  const baseTotal = Math.round((shipping + other + priority) * 100) / 100;
  const subAfter =
    receipt?.subtotal != null
      ? Math.round((Number(receipt.subtotal) - Number(receipt.discount_amount || 0)) * 100) / 100
      : null;
  const taxAmt = getBillTaxAmountForPdf(receipt, order);
  const grand =
    order != null && order.total_amount != null && order.total_amount !== ""
      ? Number(order.total_amount)
      : Number(receipt?.total_amount || 0);
  let impliedExtra = 0;
  if (subAfter != null && Number.isFinite(grand)) {
    // Exclude tax so it is not mis-attributed as delivery charges
    const diff = Math.round((grand - subAfter - baseTotal - taxAmt) * 100) / 100;
    if (diff > 0.02) impliedExtra = diff;
  }
  const total = Math.round((baseTotal + impliedExtra) * 100) / 100;
  return { shipping, other, priority, impliedExtra, total };
}

module.exports = {
  buildOrderChangesSummary,
  formatInternalOrderType,
  getBillTaxAmountForPdf,
  getBillDeliveryChargesForPdf,
};
