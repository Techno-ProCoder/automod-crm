/**
 * Recompute invoice.subtotal, invoice.tax, and invoice.total from invoice_items rows.
 * Matches how job billing stores lines (services, Tax:, Tip:, discounts, charges, etc.).
 */
const { query, updateOne } = require("./pg");

function classifyInvoiceLine(description) {
  const d = String(description || "").toLowerCase().trim();
  if (d.startsWith("tax:")) return "tax";
  if (d.startsWith("tip:")) return "tip";
  if (d.startsWith("offer applied:") || d.startsWith("offer rewarded:")) return "offer";
  return "subtotal";
}

function recalculateTotalsFromItems(items) {
  let subtotal = 0;
  let tax = 0;
  let tip = 0;

  for (const item of items || []) {
    const amount = parseFloat(item.line_total ?? item.unit_price) || 0;
    const kind = classifyInvoiceLine(item.description);
    if (kind === "tax") tax += amount;
    else if (kind === "tip") tip += amount;
    else if (kind === "offer") continue;
    else subtotal += amount;
  }

  subtotal = Number(subtotal.toFixed(2));
  tax = Number(tax.toFixed(2));
  tip = Number(tip.toFixed(2));
  const total = Number((subtotal + tax + tip).toFixed(2));

  return { subtotal, tax, tip, total };
}

async function recalculateInvoiceTotals(companyId, invoiceId) {
  const { data: items, error: itemsError } = await query(
    `SELECT * FROM invoice_items
     WHERE invoice_id = $1 AND company_id = $2
     ORDER BY id ASC`,
    [invoiceId, companyId]
  );

  if (itemsError) throw itemsError;

  const { subtotal, tax, total } = recalculateTotalsFromItems(items || []);

  const { data: invoice, error: updateError } = await updateOne(
    "invoices",
    {
      subtotal,
      tax,
      total,
      updated_at: new Date().toISOString(),
      last_modified_by: null,
    },
    "id = $1 AND company_id = $2",
    [invoiceId, companyId]
  );

  if (updateError) throw updateError;

  return { invoice, items: items || [] };
}

module.exports = {
  classifyInvoiceLine,
  recalculateTotalsFromItems,
  recalculateInvoiceTotals,
};
