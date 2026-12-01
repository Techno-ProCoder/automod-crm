/**
 * Load invoice line items from DB. If none exist but the invoice has job_id + job.services,
 * synthesize one line per service so totals stay consistent with invoice.subtotal.
 */
const { query, queryOne } = require("./pg");

async function loadInvoiceItemsForInvoice(_db, companyId, invoice) {
  if (!invoice?.id) return [];

  const { data: rawItems, error } = await query(
    `SELECT * FROM invoice_items
     WHERE invoice_id = $1 AND company_id = $2
     ORDER BY id ASC`,
    [invoice.id, companyId]
  );

  if (error) {
    console.error("loadInvoiceItemsForInvoice query error:", error.message);
  }

  const items = rawItems || [];
  if (items.length > 0) return items;

  if (!invoice.job_id) return [];

  const { data: jobRow } = await queryOne(
    `SELECT services FROM jobs WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [invoice.job_id, companyId]
  );

  const ids = (jobRow?.services || [])
    .map((s) =>
      typeof s === "object" && s != null ? s.id || s.service_id : s
    )
    .filter((id) => id != null && id !== "");

  if (ids.length === 0) return [];

  const ph = ids.map((_, i) => `$${i + 1}`).join(", ");
  const { data: svcRows } = await query(
    `SELECT id, name, base_price FROM services WHERE id IN (${ph}) AND company_id = $${ids.length + 1}`,
    [...ids, companyId]
  );

  const list =
    svcRows && svcRows.length > 0
      ? svcRows
      : [{ id: "unknown", name: "Services (job)" }];

  const sub = parseFloat(invoice.subtotal) || 0;
  const n = list.length;
  let allocated = 0;

  return list.map((s, i) => {
    const isLast = i === n - 1;
    const line = isLast
      ? Number((sub - allocated).toFixed(2))
      : Number((sub / n).toFixed(2));
    allocated += line;
    return {
      id: `reconstructed-${invoice.id}-${s.id}-${i}`,
      invoice_id: invoice.id,
      company_id: companyId,
      description: s.name,
      qty: 1,
      unit_price: line,
      tax_rate: 0,
      line_total: line,
      sku_id: null,
      is_upsell: false,
      _reconstructed: true,
    };
  });
}

/**
 * When no invoice exists yet (e.g. job not completed / billing not saved), build lines from
 * job.services using catalog base_price so a proforma PDF can still be generated.
 */
async function buildProformaLinesFromJob(_db, companyId, job) {
  if (!job) return { lines: [], subtotal: 0, tax: 0, total: 0 };

  const ids = (job.services || [])
    .map((s) =>
      typeof s === "object" && s != null ? s.id || s.service_id : s
    )
    .filter((id) => id != null && id !== "");

  if (ids.length === 0) {
    return { lines: [], subtotal: 0, tax: 0, total: 0 };
  }

  const ph = ids.map((_, i) => `$${i + 1}`).join(", ");
  const { data: svcRows } = await query(
    `SELECT id, name, base_price FROM services WHERE id IN (${ph}) AND company_id = $${ids.length + 1}`,
    [...ids, companyId]
  );

  const byId = new Map((svcRows || []).map((s) => [String(s.id), s]));

  let subtotal = 0;
  const lines = [];
  ids.forEach((rawId, i) => {
    const s = byId.get(String(rawId));
    const name = s?.name || `Service ${rawId}`;
    const p = parseFloat(s?.base_price) || 0;
    subtotal += p;
    lines.push({
      id: `proforma-${i}`,
      description: `${name} (list price — not final)`,
      qty: 1,
      unit_price: p,
      tax_rate: 0,
      line_total: p,
      sku_id: null,
      is_upsell: false,
      _proforma: true,
    });
  });

  const sub = Number(subtotal.toFixed(2));
  return { lines, subtotal: sub, tax: 0, total: sub };
}

module.exports = { loadInvoiceItemsForInvoice, buildProformaLinesFromJob };
