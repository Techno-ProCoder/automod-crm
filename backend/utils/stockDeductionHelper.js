/**
 * Stock Deduction Helper
 * Deducts inventory for absolute-consumption SKU items when a job is completed.
 */

const { query, queryOne, insert, updateOne, rpcOne } = require("./pg");

/**
 * Deduct stock for all absolute-consumption SKU items on the job's invoice.
 * Called when a job status changes to 'completed'.
 */
async function deductStockOnJobCompletion(companyId, jobId) {
  const result = { success: true, deducted: 0, errors: [] };

  try {
    const { data: invoice, error: invError } = await queryOne(
      `SELECT id, location_id FROM invoices WHERE job_id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (invError || !invoice) {
      return result;
    }

    const locationId = invoice.location_id;
    if (!locationId) {
      return result;
    }

    const { data: items, error: itemsError } = await query(
      `SELECT id, sku_id, qty FROM invoice_items
       WHERE invoice_id = $1 AND company_id = $2 AND sku_id IS NOT NULL`,
      [invoice.id, companyId]
    );

    if (itemsError || !items || items.length === 0) {
      return result;
    }

    const skuIds = [...new Set(items.map((i) => i.sku_id).filter(Boolean))];
    let consumptionBySkuId = {};
    if (skuIds.length > 0) {
      const { data: skus } = await query(
        `SELECT id, consumption FROM skus WHERE company_id = $1 AND id = ANY($2)`,
        [companyId, skuIds]
      );
      consumptionBySkuId = Object.fromEntries(
        (skus || []).map((s) => [
          s.id,
          String(s.consumption || "absolute").toLowerCase() === "partial" ? "partial" : "absolute",
        ])
      );
    }

    const absoluteItems = items.filter(
      (i) => (consumptionBySkuId[i.sku_id] || "absolute") === "absolute"
    );
    if (absoluteItems.length === 0) {
      return result;
    }

    for (const item of absoluteItems) {
      const qty = parseFloat(item.qty) || 0;
      if (qty <= 0) continue;

      try {
        let rpcSuccess = false;
        try {
          const { data: newOnHand, error: rpcErr } = await rpcOne("deduct_stock", {
            p_company_id: companyId,
            p_location_id: locationId,
            p_sku_id: item.sku_id,
            p_qty: qty,
          });
          if (!rpcErr && newOnHand !== null && newOnHand !== undefined) {
            rpcSuccess = true;
          }
        } catch {
          /* RPC not available, fall through */
        }

        if (!rpcSuccess) {
          const { data: stockRow } = await queryOne(
            `SELECT id, on_hand FROM stock
             WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
            [companyId, locationId, item.sku_id]
          );

          if (!stockRow) {
            result.errors.push(
              `No stock record for SKU ${item.sku_id} at location ${locationId}`
            );
            continue;
          }

          const currentOnHand = parseFloat(stockRow.on_hand) || 0;
          const newOnHand = Math.max(0, currentOnHand - qty);

          await updateOne(
            "stock",
            {
              on_hand: newOnHand,
              last_counted_at: new Date().toISOString(),
            },
            "id = $1 AND company_id = $2",
            [stockRow.id, companyId]
          );
        }

        await insert("stock_txns", {
          company_id: companyId,
          sku_id: item.sku_id,
          location_id: locationId,
          qty: -qty,
          reason: "job_consumption",
          job_id: jobId,
          meta: { invoice_id: invoice.id },
        });

        result.deducted += 1;
      } catch (err) {
        console.error("Error deducting stock for SKU:", item.sku_id, err);
        result.errors.push(`SKU ${item.sku_id}: ${err.message || "Unknown error"}`);
        result.success = false;
      }
    }

    return result;
  } catch (err) {
    console.error("Error in deductStockOnJobCompletion:", err);
    result.success = false;
    result.errors.push(err.message || "Unknown error");
    return result;
  }
}

module.exports = { deductStockOnJobCompletion };
