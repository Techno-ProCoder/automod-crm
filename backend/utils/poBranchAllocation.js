const { query, queryOne, queryMaybeOne, updateOne } = require("./pg");

const PO_LINKABLE_STATUSES = new Set(["draft", "submitted", "pending_tier1a", "pending_tier1", "approved", "finalized"]);

function remainingPoQty(poItem) {
  const total = parseFloat(poItem.qty) || 0;
  const allocated = parseFloat(poItem.qty_branch_allocated) || 0;
  return Math.max(0, total - allocated);
}

async function fetchPoItemsMap(companyId, purchaseOrderId) {
  const { data: po, error: poErr } = await queryOne(
    `SELECT id, status, company_id FROM purchase_orders WHERE id = $1 AND company_id = $2`,
    [purchaseOrderId, companyId]
  );

  if (poErr || !po) {
    const err = new Error("Purchase order not found");
    err.statusCode = 404;
    throw err;
  }

  if (!PO_LINKABLE_STATUSES.has(String(po.status))) {
    const err = new Error("Branch orders can only be linked to purchase orders that are not yet received or cancelled");
    err.statusCode = 400;
    throw err;
  }

  const { data: poItems, error: itemsErr } = await query(
    `SELECT id, sku_id, qty, qty_branch_allocated FROM po_items
     WHERE po_id = $1 AND company_id = $2`,
    [purchaseOrderId, companyId]
  );

  if (itemsErr) throw itemsErr;

  const byId = {};
  const bySku = {};
  (poItems || []).forEach((row) => {
    byId[row.id] = row;
    if (!bySku[row.sku_id]) bySku[row.sku_id] = [];
    bySku[row.sku_id].push(row);
  });

  return { po, poItems: poItems || [], byId, bySku };
}

/**
 * Validate branch-order line qty against remaining PO qty.
 * Each item should include po_item_id (preferred) or sku_id + requested_qty.
 */
async function validatePoBranchOrderItems(companyId, purchaseOrderId, items) {
  const { byId, bySku } = await fetchPoItemsMap(companyId, purchaseOrderId);
  const errors = [];

  for (const item of items) {
    const reqQty = parseFloat(item.requested_qty) || 0;
    if (reqQty <= 0) {
      errors.push("Each branch order line must have a quantity greater than zero");
      continue;
    }

    let poItem = item.po_item_id ? byId[item.po_item_id] : null;
    if (!poItem && item.sku_id) {
      const candidates = (bySku[item.sku_id] || []).filter((r) => remainingPoQty(r) > 0);
      if (candidates.length === 1) poItem = candidates[0];
    }

    if (!poItem) {
      errors.push(`PO line not found for SKU allocation (sku_id: ${item.sku_id || "unknown"})`);
      continue;
    }

    if (String(poItem.sku_id) !== String(item.sku_id)) {
      errors.push("SKU does not match the linked purchase order line");
      continue;
    }

    const remaining = remainingPoQty(poItem);
    if (reqQty > remaining + 1e-9) {
      errors.push(
        `Requested quantity (${reqQty}) exceeds remaining PO quantity (${remaining}) for this line`
      );
    }
  }

  if (errors.length) {
    const err = new Error(errors[0]);
    err.statusCode = 400;
    err.details = errors;
    throw err;
  }

  return { byId };
}

async function applyPoBranchAllocations(companyId, purchaseOrderId, orderItems) {
  for (const row of orderItems) {
    const poItemId = row.po_item_id;
    const addQty = parseFloat(row.requested_qty) || 0;
    if (!poItemId || addQty <= 0) continue;

    const { data: poItem, error: fetchErr } = await queryOne(
      `SELECT id, qty, qty_branch_allocated FROM po_items
       WHERE id = $1 AND company_id = $2 AND po_id = $3`,
      [poItemId, companyId, purchaseOrderId]
    );

    if (fetchErr || !poItem) {
      const err = new Error("Failed to update PO allocation for a line item");
      err.statusCode = 500;
      throw err;
    }

    const remaining = remainingPoQty(poItem);
    if (addQty > remaining + 1e-9) {
      const err = new Error(
        `Cannot allocate ${addQty} units — only ${remaining} remaining on the purchase order line`
      );
      err.statusCode = 400;
      throw err;
    }

    const newAllocated = (parseFloat(poItem.qty_branch_allocated) || 0) + addQty;
    const { error: updErr } = await updateOne(
      "po_items",
      { qty_branch_allocated: newAllocated },
      "id = $1 AND company_id = $2",
      [poItemId, companyId]
    );

    if (updErr) throw updErr;
  }
}

async function releasePoBranchAllocationsForOrder(companyId, internalOrderId) {
  const { data: order } = await queryMaybeOne(
    `SELECT id, purchase_order_id, status FROM internal_orders
     WHERE id = $1 AND company_id = $2`,
    [internalOrderId, companyId]
  );

  if (!order?.purchase_order_id) return;

  const { data: lines } = await query(
    `SELECT id, po_item_id, requested_qty, approved_qty FROM internal_order_items
     WHERE internal_order_id = $1`,
    [internalOrderId]
  );

  for (const line of lines || []) {
    if (!line.po_item_id) continue;
    const qty = parseFloat(line.approved_qty ?? line.requested_qty) || 0;
    if (qty <= 0) continue;

    const { data: poItem } = await queryMaybeOne(
      `SELECT id, qty_branch_allocated FROM po_items WHERE id = $1 AND company_id = $2`,
      [line.po_item_id, companyId]
    );

    if (!poItem) continue;

    const newAllocated = Math.max(0, (parseFloat(poItem.qty_branch_allocated) || 0) - qty);
    await updateOne(
      "po_items",
      { qty_branch_allocated: newAllocated },
      "id = $1 AND company_id = $2",
      [line.po_item_id, companyId]
    );
  }
}

async function poHasBranchAllocations(companyId, poId) {
  const { data } = await query(
    `SELECT id FROM po_items
     WHERE po_id = $1 AND company_id = $2 AND qty_branch_allocated > 0
     LIMIT 1`,
    [poId, companyId]
  );
  return (data || []).length > 0;
}

module.exports = {
  remainingPoQty,
  fetchPoItemsMap,
  validatePoBranchOrderItems,
  applyPoBranchAllocations,
  releasePoBranchAllocationsForOrder,
  poHasBranchAllocations,
  PO_LINKABLE_STATUSES,
};
