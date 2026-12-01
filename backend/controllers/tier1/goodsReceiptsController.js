const { query, queryOne, insert, updateOne } = require("../../utils/pg");
const { isFranchiseScoped } = require("../../utils/franchiseScope");
const { resolvePerUnitConversion, buildPerUnitConversionFields } = require("../../utils/skuUomHelper");

const PO_ITEMS_EMBED = `
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty,
      'unit_cost', pi.unit_cost,
      'skus', json_build_object('code', sk.code, 'name', sk.name)
    ))
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS po_items`;

exports.receiveGoods = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { po_id, received_items, notes } = req.body;
    const location_id = isFranchiseScoped(req.user) ? req.user.locationId : req.body.location_id;

    if (tierLevel !== 1) {
      return res.status(403).json({ success: false, message: "Only Tier 1 can receive goods from purchase orders" });
    }
    if (!po_id || !location_id || !received_items || !Array.isArray(received_items)) {
      return res.status(400).json({ success: false, message: "PO ID, location ID, and received items are required" });
    }

    const { data: po, error: poError } = await queryOne(
      `SELECT po.*, ${PO_ITEMS_EMBED}
       FROM purchase_orders po
       WHERE po.id = $1 AND po.company_id = $2`,
      [po_id, companyId]
    );
    if (poError) throw poError;
    if (!po) {
      return res.status(404).json({ success: false, message: "Purchase order not found" });
    }
    if (po.status !== "approved") {
      return res.status(400).json({ success: false, message: "Purchase order must be approved before receiving goods" });
    }

    const { data: receipt, error: receiptError } = await insert("goods_receipts", {
      company_id: companyId,
      po_id,
      location_id,
      received_at: new Date().toISOString(),
      meta: { received_by: userId, notes, received_items },
    });
    if (receiptError) throw receiptError;

    const skuIdsForReceive = [...new Set(received_items.map((it) => it.sku_id).filter(Boolean))];
    const { data: skuRowsForReceive } = skuIdsForReceive.length
      ? await query(
          `SELECT id, code, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
           FROM skus WHERE company_id = $1 AND id = ANY($2::uuid[])`,
          [companyId, skuIdsForReceive]
        )
      : { data: [] };
    const skuReceiveMap = {};
    (skuRowsForReceive || []).forEach((s) => { skuReceiveMap[s.id] = s; });

    const stockUpdates = [];
    const errors = [];

    for (const item of received_items) {
      const { sku_id, qty_received, po_item_id } = item;
      const skuRow = skuReceiveMap[sku_id];
      const perUnitResolved = skuRow ? resolvePerUnitConversion(skuRow, item) : null;

      if (po_item_id && perUnitResolved) {
        await updateOne(
          "po_items",
          buildPerUnitConversionFields(perUnitResolved),
          "id = $1 AND company_id = $2",
          [po_item_id, companyId]
        );
      }

      try {
        const { data: existingStock } = await queryOne(
          `SELECT * FROM stock WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
          [companyId, location_id, sku_id]
        );

        if (existingStock) {
          const newOnHand = existingStock.on_hand + qty_received;
          const { data: updatedStock, error: updateError } = await updateOne(
            "stock",
            { on_hand: newOnHand, last_counted_at: new Date().toISOString() },
            "id = $1",
            [existingStock.id]
          );
          if (updateError) throw updateError;
          stockUpdates.push(updatedStock);
        } else {
          const { data: newStock, error: createError } = await insert("stock", {
            company_id: companyId,
            location_id,
            sku_id,
            on_hand: qty_received,
            reserved: 0,
            last_counted_at: new Date().toISOString(),
          });
          if (createError) throw createError;
          stockUpdates.push(newStock);
        }

        await insert("stock_txns", {
          company_id: companyId,
          sku_id,
          location_id,
          qty: qty_received,
          reason: "po_receipt",
          po_id,
          ref_id: receipt.id,
          meta: { received_by: userId, po_id, receipt_id: receipt.id },
        });
      } catch (err) {
        console.error(`Error updating stock for SKU ${sku_id}:`, err);
        errors.push({ sku_id, error: err.message });
      }
    }

    await updateOne(
      "purchase_orders",
      { status: "received", updated_at: new Date().toISOString() },
      "id = $1",
      [po_id]
    );

    res.json({
      success: errors.length === 0,
      message: errors.length === 0
        ? "Goods received and stock updated successfully"
        : `Goods received with ${errors.length} errors`,
      receipt,
      stock_updates: stockUpdates.length,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    console.error("Error in receiveGoods:", err);
    res.status(500).json({ success: false, message: "Failed to receive goods", error: err.message });
  }
};

const RECEIPT_LIST_EMBED = `
  gr.*,
  json_build_object(
    'id', po.id, 'status', po.status, 'total', po.total,
    'vendors', json_build_object('name', v.name)
  ) AS purchase_orders,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

exports.getAllGoodsReceipts = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id, po_id, start_date, end_date } = req.query;

    let sql = `SELECT ${RECEIPT_LIST_EMBED}
      FROM goods_receipts gr
      LEFT JOIN purchase_orders po ON po.id = gr.po_id
      LEFT JOIN vendors v ON v.id = po.vendor_id
      LEFT JOIN locations l ON l.id = gr.location_id
      WHERE gr.company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (location_id) {
      sql += ` AND gr.location_id = $${idx++}`;
      params.push(location_id);
    }
    if (po_id) {
      sql += ` AND gr.po_id = $${idx++}`;
      params.push(po_id);
    }
    if (start_date) {
      sql += ` AND gr.received_at >= $${idx++}`;
      params.push(start_date);
    }
    if (end_date) {
      sql += ` AND gr.received_at <= $${idx++}`;
      params.push(end_date);
    }
    sql += ` ORDER BY gr.received_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: data.length, receipts: data });
  } catch (err) {
    console.error("Error in getAllGoodsReceipts:", err);
    res.status(500).json({ success: false, message: "Failed to fetch goods receipts", error: err.message });
  }
};

const RECEIPT_DETAIL_PO_ITEMS = `
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
      'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category)
    ))
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  )`;

exports.getGoodsReceiptById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT gr.*,
              json_build_object(
                'id', po.id, 'status', po.status, 'total', po.total, 'expected_date', po.expected_date,
                'vendors', json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone),
                'po_items', ${RECEIPT_DETAIL_PO_ITEMS}
              ) AS purchase_orders,
              json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations
       FROM goods_receipts gr
       LEFT JOIN purchase_orders po ON po.id = gr.po_id
       LEFT JOIN vendors v ON v.id = po.vendor_id
       LEFT JOIN locations l ON l.id = gr.location_id
       WHERE gr.id = $1 AND gr.company_id = $2`,
      [id, companyId]
    );
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Goods receipt not found" });
    }

    res.json({ success: true, receipt: data });
  } catch (err) {
    console.error("Error in getGoodsReceiptById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch goods receipt", error: err.message });
  }
};
