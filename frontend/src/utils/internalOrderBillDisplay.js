/**
 * Display helpers for internal-order bill / receipt modals (tiers 1, 2, 3, 6).
 */

import {
  calcLinePricingWithDiscount,
  resolveLineDiscountFromSources,
} from "./lineDiscountPricing";

export function formatLocationAddressForBill(loc) {
  if (!loc) return "";
  const j = typeof loc.address_json === "object" && loc.address_json ? loc.address_json : {};
  const a = loc.street_address || j.street || j.street_address || "";
  const c = [loc.city || j.city, loc.state || j.state, loc.zip_code || loc.pincode || j.pincode || j.zip_code]
    .filter(Boolean)
    .join(", ");
  return [a, c].filter(Boolean).join(", ");
}

export function billFlowFromInternalOrder(order) {
  if (!order) return null;
  const from = order.fulfilling_location;
  const to = order.requesting_location;
  return {
    from: from ? { name: from.name, address: formatLocationAddressForBill(from) } : null,
    to: to ? { name: to.name, address: formatLocationAddressForBill(to) } : null,
  };
}

/**
 * Tax for warehouse bill/receipt. Prefers persisted receipt.tax_amount / line taxes;
 * falls back to SKU tax rates on order lines (legacy receipts created before tax was stored).
 */
export function getBillTaxAmountDisplay(billData, internalOrder) {
  if (billData?.tax_amount != null && billData.tax_amount !== "" && Number(billData.tax_amount) > 0) {
    return Math.round(Number(billData.tax_amount) * 100) / 100;
  }
  const summary = Array.isArray(billData?.items_summary) ? billData.items_summary : [];
  let fromSummary = 0;
  let hasLineTax = false;
  for (const row of summary) {
    if (row?.tax_amount != null && row.tax_amount !== "") {
      hasLineTax = true;
      fromSummary += Number(row.tax_amount) || 0;
    }
  }
  if (hasLineTax) return Math.round(fromSummary * 100) / 100;

  const lines = internalOrder?.internal_order_items || [];
  let totalTax = 0;
  for (const item of lines) {
    const qty = Number(
      item.shipped_qty != null && item.shipped_qty !== ""
        ? item.shipped_qty
        : item.approved_qty != null && item.approved_qty !== ""
          ? item.approved_qty
          : item.requested_qty || 0
    );
    totalTax += calcInternalOrderLinePricing(item, qty).taxAmt;
  }
  return Math.round(totalTax * 100) / 100;
}

/**
 * Shipping + special/other + priority surcharge for warehouse receipts, shown as one "Delivery charges" row.
 * Prefers internal_order.priority_charge when receipt.priority_charge is missing or zero (legacy sends).
 * If grand total still exceeds subtotal-after-discounts + tax + components, the remainder is included so PDF/modal match.
 */
export function getBillDeliveryChargesDisplay(billData, internalOrder) {
  const shipping = Number(billData?.shipping_charges || 0);
  const other = Number(billData?.other_charges || 0);
  const rp = Number(billData?.priority_charge || 0);
  const op = Number(internalOrder?.priority_charge || 0);
  const priority = Math.max(rp, op);
  let baseTotal = Math.round((shipping + other + priority) * 100) / 100;

  const subAfter =
    billData?.subtotal != null
      ? Math.round((Number(billData.subtotal) - Number(billData.discount_amount || 0)) * 100) / 100
      : null;
  const taxAmt = getBillTaxAmountDisplay(billData, internalOrder);
  const grand =
    internalOrder != null && internalOrder.total_amount != null && internalOrder.total_amount !== ""
      ? Number(internalOrder.total_amount)
      : Number(billData?.total_amount || 0);

  let impliedExtra = 0;
  if (subAfter != null && Number.isFinite(grand)) {
    // Exclude tax so it is not mis-attributed as delivery charges
    const diff = Math.round((grand - subAfter - baseTotal - taxAmt) * 100) / 100;
    if (diff > 0.02) impliedExtra = diff;
  }

  const total = Math.round((baseTotal + impliedExtra) * 100) / 100;
  return { shipping, other, priority, impliedExtra, total };
}

export function buildOrderChangesSummary(order) {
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

/**
 * Tracking ID entered at ship time; surface empty state copy for read-only modals.
 */
export function describeInternalOrderTrackingId(order) {
  const raw = order?.tracking_number;
  if (raw != null && String(raw).trim() !== "") {
    return { text: String(raw).trim(), isSet: true };
  }
  const st = String(order?.status || "").toLowerCase();
  const shippedLike = ["shipped", "delivered", "received", "completed"].includes(st);
  return {
    text: shippedLike
      ? "Not provided"
      : "Added when the warehouse ships the order",
    isSet: false,
  };
}

/**
 * Chronological lifecycle events for internal order detail modals (timestamps on internal_orders).
 */
export function buildInternalOrderActivityTimeline(order) {
  if (!order) return [];
  const entries = [];
  const add = (iso, label, detail) => {
    if (!iso) return;
    const t = new Date(iso);
    if (Number.isNaN(t.getTime())) return;
    entries.push({ t, label, detail: detail || null });
  };
  add(order.created_at, "Order created");
  add(order.submitted_at, "Submitted");
  add(order.tier2_approved_at, "Approved (Tier 2 / manager)");
  add(order.tier1_approved_at, "Approved (Tier 1)");
  add(order.tier1a_approved_at, "Approved (Tier 1A)");
  add(order.rejected_at, "Rejected", order.rejection_reason);
  add(order.packed_at, "Packed at warehouse");
  add(order.shipped_at, "Shipped", order.tracking_number ? `Tracking: ${order.tracking_number}` : null);
  add(order.received_at, "Received at branch");
  add(order.receipt_sent_at, "Receipt sent", order.receipt_email || null);
  entries.sort((a, b) => a.t - b.t);
  return entries.map((e) => ({
    when: e.t.toLocaleString(),
    label: e.label,
    detail: e.detail,
  }));
}

export function formatInternalOrderTypeForBill(order) {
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

export function findRequestedApprovedForReceiptRow(row, internalOrder) {
  const items = internalOrder?.internal_order_items || [];
  const match = items.find((i) => (i.skus?.code || "") === (row.sku_code || ""));
  if (!match) return { requested: "—", approved: "—" };
  return {
    requested: match.requested_qty ?? "—",
    approved: match.approved_qty != null && match.approved_qty !== "" ? match.approved_qty : "—",
  };
}

/** True when order should show the activity + line-changes sidebar (Tier 6 / 1 / 3 layout). */
export function warehouseOrderHasSidebarContent(order) {
  if (!order) return false;
  if (buildInternalOrderActivityTimeline(order).length > 0) return true;
  if (Array.isArray(order.internal_order_items) && order.internal_order_items.length > 0) {
    return true;
  }
  return false;
}

/** Per-line pricing for branch/warehouse internal orders (discount on line item, tax after discount). */
export function resolveInternalOrderLineDiscount(item) {
  return resolveLineDiscountFromSources({
    discountType: item?.discount_type,
    discountValue: item?.discount_value,
    discountPercent: item?.discount_percent,
    skuDiscountPercent: item?.skus?.discount_percent,
  });
}

export function resolveInternalOrderLineDiscountPct(item) {
  const { type, value } = resolveInternalOrderLineDiscount(item);
  return type === "percent" ? value : 0;
}

export function calcInternalOrderLinePricing(item, qtyOverride) {
  const unitCost = Number(item?.unit_cost || 0);
  const qty =
    qtyOverride != null
      ? Number(qtyOverride)
      : Number(item?.requested_qty ?? item?.approved_qty ?? 0);
  const { type, value } = resolveInternalOrderLineDiscount(item);
  const pricing = calcLinePricingWithDiscount({
    qty,
    unitCost,
    discountType: type,
    discountValue: value,
    taxRatePct: Number(item?.skus?.tax_rate || 0),
  });
  return {
    qty,
    unitCost,
    lineBefore: pricing.lineBefore,
    discountAmt: pricing.discountAmt,
    lineAfterDiscount: pricing.lineAfterDiscount,
    taxRate: Number(item?.skus?.tax_rate || 0),
    taxAmt: pricing.taxAmt,
    lineTotal: pricing.lineTotal,
    discountType: type,
    discountValue: value,
  };
}

export function summarizeInternalOrderPricing(order, items) {
  const rows = items || order?.internal_order_items || [];
  let subtotalBefore = 0;
  let totalDiscount = 0;
  let totalTax = 0;
  rows.forEach((item) => {
    const p = calcInternalOrderLinePricing(item);
    subtotalBefore += p.lineBefore;
    totalDiscount += p.discountAmt;
    totalTax += p.taxAmt;
  });
  const subtotalAfter = subtotalBefore - totalDiscount;
  const shipping = Number(order?.shipping_charges || 0);
  const other = Number(order?.special_order_charges || 0);
  const priorityCharge = Number(order?.priority_charge || 0);
  const grandTotal = subtotalAfter + totalTax + shipping + other + priorityCharge;
  return {
    subtotalBefore,
    totalDiscount,
    totalTax,
    subtotalAfter,
    shipping,
    other,
    priorityCharge,
    grandTotal,
  };
}

export function billModalStatusStyle(status) {
  const s = String(status || "").toLowerCase();
  const base = {
    display: "inline-block",
    padding: "4px 10px",
    borderRadius: 999,
    fontSize: "0.7rem",
    fontWeight: 700,
    textTransform: "uppercase",
  };
  if (["received", "completed", "approved"].includes(s)) {
    return { ...base, background: "#DBEAFE", color: "#1E40AF" };
  }
  if (["shipped", "packed", "processing"].includes(s)) {
    return { ...base, background: "#FEF3C7", color: "#92400E" };
  }
  if (["rejected", "cancelled"].includes(s)) {
    return { ...base, background: "#FEE2E2", color: "#991B1B" };
  }
  return { ...base, background: "#E5E7EB", color: "#374151" };
}
