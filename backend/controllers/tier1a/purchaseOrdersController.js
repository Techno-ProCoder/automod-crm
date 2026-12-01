const { query, queryOne, updateOne } = require("../../utils/pg");
const {
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require("../../utils/notificationHelper");

exports.getAllPurchaseOrders = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status } = req.query;

    const pendingStatuses = status
      ? status.split(",").map((s) => s.trim())
      : ["pending_tier1a", "approved_tier1"];

    const { data, error } = await query(
      `SELECT po.*,
              json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone) AS vendors,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty,
                  'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
                  'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category)
                ))
                FROM po_items pi
                LEFT JOIN skus sk ON sk.id = pi.sku_id
                WHERE pi.po_id = po.id),
                '[]'::json
              ) AS po_items
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.company_id = $1 AND po.status::text = ANY($2::text[])
       ORDER BY po.updated_at DESC`,
      [companyId, pendingStatuses]
    );

    if (error) {
      if (error.code === "22P02" || error.code === "42883" || String(error.message || "").includes("enum")) {
        const { data: allData } = await query(
          `SELECT po.*,
                  json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone) AS vendors,
                  COALESCE(
                    (SELECT json_agg(json_build_object(
                      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty,
                      'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
                      'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category)
                    ))
                    FROM po_items pi
                    LEFT JOIN skus sk ON sk.id = pi.sku_id
                    WHERE pi.po_id = po.id),
                    '[]'::json
                  ) AS po_items
           FROM purchase_orders po
           LEFT JOIN vendors v ON v.id = po.vendor_id
           WHERE po.company_id = $1
           ORDER BY po.updated_at DESC`,
          [companyId]
        );
        const filtered = (allData || []).filter((po) => pendingStatuses.includes(String(po.status)));
        return res.json({ success: true, purchase_orders: filtered });
      }
      throw error;
    }

    res.json({ success: true, purchase_orders: data || [] });
  } catch (err) {
    console.error("Tier1A getAllPurchaseOrders error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch purchase orders", error: err.message });
  }
};

exports.finalizePurchaseOrder = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id } = req.params;
    const { location_id } = req.body;

    if (tierLevel !== 11) {
      return res.status(403).json({ success: false, message: "Only Tier 1A can finalize purchase orders" });
    }

    const { data: existingPO, error: fetchError } = await queryOne(
      `SELECT po.*,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'unit_cost', pi.unit_cost,
                  'skus', json_build_object('code', sk.code, 'name', sk.name)
                ))
                FROM po_items pi
                LEFT JOIN skus sk ON sk.id = pi.sku_id
                WHERE pi.po_id = po.id),
                '[]'::json
              ) AS po_items
       FROM purchase_orders po WHERE po.id = $1 AND po.company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;
    const finalizableStatuses = ["pending_tier1a", "approved_tier1"];
    if (!existingPO || !finalizableStatuses.includes(String(existingPO.status))) {
      return res.status(404).json({ success: false, message: "PO not found or not pending Tier 1A approval" });
    }

    let targetLocationId = existingPO.source_warehouse_id || location_id || locationId;
    if (!targetLocationId) {
      const { data: warehouseData } = await query(
        `SELECT id FROM locations
         WHERE company_id = $1 AND is_warehouse = true AND is_active = true LIMIT 1`,
        [companyId]
      );

      if (warehouseData?.length) {
        targetLocationId = warehouseData[0].id;
      } else {
        const { data: anyLoc } = await query(
          "SELECT id FROM locations WHERE company_id = $1 LIMIT 1",
          [companyId]
        );
        if (!anyLoc?.length) {
          return res.status(400).json({ success: false, message: "No locations found for this company." });
        }
        targetLocationId = anyLoc[0].id;
      }
    }

    const { data, error } = await updateOne(
      "purchase_orders",
      { status: "approved", updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "PO not found or not eligible" });

    try {
      let whNotif = await notifyTierAudience({
        companyId,
        locationId: targetLocationId,
        targetTierLevels: [6],
        type: NOTIFICATION_TYPES.PO_APPROVED,
        message: `PO #${id.substring(0, 8)} has been approved and finalized by Tier 1A`,
        severity: SEVERITY.MEDIUM,
        actionLink: `/tier6/purchase-orders`,
        locationScopedOnly: true,
      });
      if (!whNotif.success || whNotif.count === 0) {
        whNotif = await notifyTierAudience({
          companyId,
          targetTierLevels: [6],
          type: NOTIFICATION_TYPES.PO_APPROVED,
          message: `PO #${id.substring(0, 8)} has been approved and finalized by Tier 1A`,
          severity: SEVERITY.MEDIUM,
          actionLink: `/tier6/purchase-orders`,
        });
      }
      if (!whNotif.success) console.warn("Failed to notify Tier 6:", whNotif.error);
    } catch (notifErr) {
      console.warn("Failed to notify Tier 6:", notifErr?.message || notifErr);
    }

    res.json({
      success: true,
      message: "Purchase order approved. Warehouse can now receive the order to update inventory.",
      purchase_order: data,
    });
  } catch (err) {
    console.error("Tier1A finalizePurchaseOrder error:", err);
    res.status(500).json({ success: false, message: "Failed to finalize purchase order", error: err.message });
  }
};
