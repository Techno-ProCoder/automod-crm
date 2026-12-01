const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");
const { isFranchiseScoped } = require("../../utils/franchiseScope");
const {
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require("../../utils/notificationHelper");

const STOCK_TRANSFER_SELECT = `
  st.*,
  json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category) AS skus,
  json_build_object('id', fl.id, 'name', fl.name, 'branch_code', fl.branch_code) AS from_location,
  json_build_object('id', tl.id, 'name', tl.name, 'branch_code', tl.branch_code) AS to_location`;

const STOCK_TRANSFER_DETAIL_SELECT = `
  st.*,
  json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category, 'brand', sk.brand) AS skus,
  json_build_object('id', fl.id, 'name', fl.name, 'branch_code', fl.branch_code) AS from_location,
  json_build_object('id', tl.id, 'name', tl.name, 'branch_code', tl.branch_code) AS to_location`;

function buildTransferListSql(req) {
  const { companyId, tierLevel, locationId } = req.user;
  const { status, from_location_id, to_location_id, sku_id } = req.query;

  const parts = ["st.company_id = $1"];
  const params = [companyId];

  if (tierLevel === 3 || tierLevel === 4) {
    if (locationId) {
      params.push(locationId);
      parts.push(`(st.from_location_id = $${params.length} OR st.to_location_id = $${params.length})`);
    }
  } else if (isFranchiseScoped(req.user)) {
    params.push(req.user.locationId);
    parts.push(`(st.from_location_id = $${params.length} OR st.to_location_id = $${params.length})`);
  }

  if (status) {
    params.push(status);
    parts.push(`st.status = $${params.length}`);
  }
  if (from_location_id && !isFranchiseScoped(req.user) && tierLevel !== 3 && tierLevel !== 4) {
    params.push(from_location_id);
    parts.push(`st.from_location_id = $${params.length}`);
  }
  if (to_location_id && !isFranchiseScoped(req.user) && tierLevel !== 3 && tierLevel !== 4) {
    params.push(to_location_id);
    parts.push(`st.to_location_id = $${params.length}`);
  }
  if (sku_id) {
    params.push(sku_id);
    parts.push(`st.sku_id = $${params.length}`);
  }

  const sql = `
    SELECT ${STOCK_TRANSFER_SELECT}
    FROM stock_transfers st
    LEFT JOIN skus sk ON sk.id = st.sku_id
    LEFT JOIN locations fl ON fl.id = st.from_location_id
    LEFT JOIN locations tl ON tl.id = st.to_location_id
    WHERE ${parts.join(" AND ")}
    ORDER BY st.created_at DESC`;

  return { sql, params };
}

// 📌 Get all stock transfers
exports.getAllStockTransfers = async (req, res) => {
  try {
    const { sql, params } = buildTransferListSql(req);
    const { data, error } = await query(sql, params);

    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      transfers: data || [],
    });
  } catch (err) {
    console.error("Error in getAllStockTransfers:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stock transfers",
      error: err.message,
    });
  }
};

// 📌 Get stock transfer by ID
exports.getStockTransferById = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${STOCK_TRANSFER_DETAIL_SELECT}
       FROM stock_transfers st
       LEFT JOIN skus sk ON sk.id = st.sku_id
       LEFT JOIN locations fl ON fl.id = st.from_location_id
       LEFT JOIN locations tl ON tl.id = st.to_location_id
       WHERE st.id = $1 AND st.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found",
      });
    }

    if (tierLevel === 3 || tierLevel === 4) {
      if (locationId && data.from_location_id !== locationId && data.to_location_id !== locationId) {
        return res.status(403).json({
          success: false,
          message: "You can only view transfers for your location",
        });
      }
    }

    res.json({
      success: true,
      transfer: data,
    });
  } catch (err) {
    console.error("Error in getStockTransferById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stock transfer",
      error: err.message,
    });
  }
};

// 📌 Create stock transfer request (Tier 1, 2, or 3)
exports.createStockTransfer = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel, locationId } = req.user;
    const { from_location_id, to_location_id, sku_id, qty, notes } = req.body;

    if (!from_location_id || !to_location_id || !sku_id || !qty) {
      return res.status(400).json({
        success: false,
        message: "From location, to location, SKU, and quantity are required",
      });
    }

    if (tierLevel === 3 || tierLevel === 4) {
      if (locationId && String(from_location_id) !== String(locationId)) {
        return res.status(403).json({
          success: false,
          message: "You can only create stock transfers from your assigned location",
        });
      }
    }

    if (String(from_location_id) === String(to_location_id)) {
      return res.status(400).json({
        success: false,
        message: "From and to locations must be different",
      });
    }

    if (qty <= 0) {
      return res.status(400).json({
        success: false,
        message: "Quantity must be greater than 0",
      });
    }

    if (tierLevel === 3 || tierLevel === 4) {
      const { data: toLoc } = await queryMaybeOne(
        `SELECT id, is_warehouse FROM locations WHERE id = $1 AND company_id = $2 AND is_active = true`,
        [to_location_id, companyId]
      );
      if (!toLoc) {
        return res.status(400).json({
          success: false,
          message: "Destination location not found",
        });
      }
      if (toLoc.is_warehouse) {
        return res.status(400).json({
          success: false,
          message: "Branch transfers cannot be sent to a warehouse. Use warehouse orders instead.",
        });
      }
    }

    const { data: fromStock } = await queryOne(
      `SELECT on_hand, reserved FROM stock
       WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
      [companyId, from_location_id, sku_id]
    );

    if (!fromStock || fromStock.on_hand - fromStock.reserved < qty) {
      return res.status(400).json({
        success: false,
        message: "Insufficient available stock at source location",
      });
    }

    const { data, error } = await insert("stock_transfers", {
      company_id: companyId,
      from_location_id,
      to_location_id,
      sku_id,
      qty,
      status: "requested",
      requested_by: userId,
      notes,
    });

    if (error) throw error;

    try {
      const notificationHelper = require("../../utils/notificationHelper");
      const [{ data: skuRow }, { data: fromLoc }, { data: toLoc }] = await Promise.all([
        queryMaybeOne(`SELECT name FROM skus WHERE id = $1`, [sku_id]),
        queryMaybeOne(`SELECT name FROM locations WHERE id = $1`, [from_location_id]),
        queryMaybeOne(`SELECT name FROM locations WHERE id = $1`, [to_location_id]),
      ]);
      await notificationHelper.notifyStockTransferRequest(
        companyId,
        fromLoc?.name || "Source",
        toLoc?.name || "Destination",
        skuRow?.name || "SKU",
        qty
      );
    } catch (notifErr) {
      console.warn("Stock transfer request notification failed:", notifErr?.message || notifErr);
    }

    res.status(201).json({
      success: true,
      message: "Stock transfer request created successfully",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in createStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create stock transfer",
      error: err.message,
    });
  }
};

// 📌 Approve stock transfer (Tier 1 only)
exports.approveStockTransfer = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;

    if (tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 can approve stock transfers",
      });
    }

    const { data: transfer, error: fetchError } = await queryOne(
      `SELECT * FROM stock_transfers WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!transfer) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found",
      });
    }

    if (transfer.status !== "requested") {
      return res.status(400).json({
        success: false,
        message: "Only requested transfers can be approved",
      });
    }

    const { data: fromStock } = await queryOne(
      `SELECT on_hand, reserved FROM stock
       WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
      [companyId, transfer.from_location_id, transfer.sku_id]
    );

    if (!fromStock || fromStock.on_hand - fromStock.reserved < transfer.qty) {
      return res.status(400).json({
        success: false,
        message: "Insufficient available stock at source location",
      });
    }

    const { data, error } = await updateOne(
      "stock_transfers",
      {
        status: "approved_tier1",
        approved_by: userId,
        shipped_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    const t1aNotif = await notifyTierAudience({
      companyId,
      targetTierLevels: [11],
      type: NOTIFICATION_TYPES.STOCK_TRANSFER_REQUEST,
      message: `Transfer #${id} approved by Tier 1 and awaiting Tier 1A finalization`,
      severity: SEVERITY.MEDIUM,
      actionLink: `/tier1a/inventory?tab=approvals`,
    });
    if (!t1aNotif.success) {
      console.warn("Failed to create Tier1A notification for transfer:", t1aNotif.error);
    }

    res.json({
      success: true,
      message: "Stock transfer approved by Tier 1 and sent to Tier 1A",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in approveStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to approve stock transfer",
      error: err.message,
    });
  }
};

// 📌 Accept/Receive stock transfer
exports.acceptStockTransfer = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel, locationId } = req.user;
    const { id } = req.params;
    const { received_qty } = req.body;

    const { data: transfer, error: fetchError } = await queryOne(
      `SELECT * FROM stock_transfers WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!transfer) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found",
      });
    }

    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;
    if (effectiveTier !== 1 && effectiveTier !== 2) {
      if (transfer.to_location_id !== locationId) {
        return res.status(403).json({
          success: false,
          message: "You can only accept transfers destined to your location",
        });
      }
    }

    if (!["approved", "shipped"].includes(transfer.status)) {
      return res.status(400).json({
        success: false,
        message: "Only approved/shipped transfers can be received",
      });
    }

    const qtyToReceive = received_qty || transfer.qty;

    if (qtyToReceive > transfer.qty) {
      return res.status(400).json({
        success: false,
        message: "Received quantity cannot exceed transferred quantity",
      });
    }

    const { data: fromStock } = await queryOne(
      `SELECT * FROM stock
       WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
      [companyId, transfer.from_location_id, transfer.sku_id]
    );

    if (!fromStock || fromStock.on_hand < qtyToReceive) {
      return res.status(400).json({
        success: false,
        message: "Insufficient stock at source location",
      });
    }

    await updateOne(
      "stock",
      {
        on_hand: fromStock.on_hand - qtyToReceive,
        last_counted_at: new Date().toISOString(),
      },
      "id = $1",
      [fromStock.id]
    );

    await insert("stock_txns", {
      company_id: companyId,
      sku_id: transfer.sku_id,
      location_id: transfer.from_location_id,
      qty: -qtyToReceive,
      reason: "transfer_out",
      ref_id: id,
      meta: {
        transfer_id: id,
        to_location_id: transfer.to_location_id,
        accepted_by: userId,
      },
    });

    const { data: toStock } = await queryOne(
      `SELECT * FROM stock
       WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
      [companyId, transfer.to_location_id, transfer.sku_id]
    );

    if (toStock) {
      await updateOne(
        "stock",
        {
          on_hand: toStock.on_hand + qtyToReceive,
          last_counted_at: new Date().toISOString(),
        },
        "id = $1",
        [toStock.id]
      );
    } else {
      await insert("stock", {
        company_id: companyId,
        location_id: transfer.to_location_id,
        sku_id: transfer.sku_id,
        on_hand: qtyToReceive,
        reserved: 0,
        last_counted_at: new Date().toISOString(),
      });
    }

    await insert("stock_txns", {
      company_id: companyId,
      sku_id: transfer.sku_id,
      location_id: transfer.to_location_id,
      qty: qtyToReceive,
      reason: "transfer_in",
      ref_id: id,
      meta: {
        transfer_id: id,
        from_location_id: transfer.from_location_id,
        accepted_by: userId,
      },
    });

    const { data, error } = await updateOne(
      "stock_transfers",
      {
        status: "completed",
        received_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    try {
      const notificationHelper = require("../../utils/notificationHelper");
      const { data: skuRow } = await queryMaybeOne(`SELECT name FROM skus WHERE id = $1`, [transfer.sku_id]);
      await notificationHelper.notifyStockReceived(
        companyId,
        transfer.to_location_id,
        skuRow?.name || "SKU",
        qtyToReceive,
        "stock transfer"
      );
    } catch (notifErr) {
      console.warn("Stock received notification failed:", notifErr?.message || notifErr);
    }

    res.json({
      success: true,
      message: "Stock transfer accepted and stock updated successfully",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in acceptStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to accept stock transfer",
      error: err.message,
    });
  }
};

// 📌 Reject stock transfer
exports.rejectStockTransfer = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;
    const { reason } = req.body;

    if (tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 can reject stock transfers",
      });
    }

    const { data, error } = await updateOne(
      "stock_transfers",
      {
        status: "rejected",
        notes: reason || "Rejected",
      },
      "id = $1 AND company_id = $2 AND status = $3",
      [id, companyId, "requested"]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found or cannot be rejected",
      });
    }

    res.json({
      success: true,
      message: "Stock transfer rejected",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in rejectStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to reject stock transfer",
      error: err.message,
    });
  }
};

// 📌 Update stock transfer
exports.updateStockTransfer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { from_location_id, to_location_id, sku_id, qty, notes } = req.body;

    const { data: existingTransfer, error: fetchError } = await queryOne(
      `SELECT status FROM stock_transfers WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!existingTransfer) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found",
      });
    }

    const editableStatuses = ["draft", "requested", "approved_tier1"];
    if (!editableStatuses.includes(existingTransfer.status)) {
      return res.status(400).json({
        success: false,
        message: "Only draft, requested, or approved_tier1 transfers can be edited",
      });
    }

    if (from_location_id && to_location_id && from_location_id === to_location_id) {
      return res.status(400).json({
        success: false,
        message: "From and to locations must be different",
      });
    }

    if (qty !== undefined && qty <= 0) {
      return res.status(400).json({
        success: false,
        message: "Quantity must be greater than 0",
      });
    }

    if (from_location_id && sku_id && qty) {
      const { data: fromStock } = await queryOne(
        `SELECT on_hand, reserved FROM stock
         WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
        [companyId, from_location_id, sku_id]
      );

      if (!fromStock || fromStock.on_hand - fromStock.reserved < qty) {
        return res.status(400).json({
          success: false,
          message: "Insufficient available stock at source location",
        });
      }
    }

    const updateData = { updated_at: new Date().toISOString() };
    if (from_location_id) updateData.from_location_id = from_location_id;
    if (to_location_id) updateData.to_location_id = to_location_id;
    if (sku_id) updateData.sku_id = sku_id;
    if (qty !== undefined) updateData.qty = qty;
    if (notes !== undefined) updateData.notes = notes;

    const { data, error } = await updateOne(
      "stock_transfers",
      updateData,
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Stock transfer updated successfully",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in updateStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update stock transfer",
      error: err.message,
    });
  }
};

// 📌 Resubmit stock transfer for approval (after edit)
exports.resubmitStockTransfer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: transfer, error: fetchError } = await queryOne(
      `SELECT * FROM stock_transfers WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!transfer) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found",
      });
    }

    if (transfer.status !== "approved_tier1") {
      return res.status(400).json({
        success: false,
        message: "Only approved_tier1 transfers can be resubmitted after editing",
      });
    }

    const { data, error } = await updateOne(
      "stock_transfers",
      {
        status: "requested",
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    const resubmitNotif = await notifyTierAudience({
      companyId,
      targetTierLevels: [1, 11],
      type: NOTIFICATION_TYPES.STOCK_TRANSFER_REQUEST,
      message: `Transfer #${id.substring(0, 8)} has been edited and requires re-approval`,
      severity: SEVERITY.MEDIUM,
      actionLink: `/tier1/inventory?tab=transfers&transferId=${id}`,
    });
    if (!resubmitNotif.success) {
      console.warn("Failed to create notification for transfer resubmission:", resubmitNotif.error);
    }

    res.json({
      success: true,
      message: "Stock transfer resubmitted for approval",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in resubmitStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to resubmit stock transfer",
      error: err.message,
    });
  }
};

// 📌 Cancel stock transfer (by requester)
exports.cancelStockTransfer = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    const { data, error } = await updateOne(
      "stock_transfers",
      { status: "cancelled" },
      "id = $1 AND company_id = $2 AND requested_by = $3 AND status = $4",
      [id, companyId, userId, "requested"]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Stock transfer not found or cannot be cancelled",
      });
    }

    res.json({
      success: true,
      message: "Stock transfer cancelled",
      transfer: data,
    });
  } catch (err) {
    console.error("Error in cancelStockTransfer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to cancel stock transfer",
      error: err.message,
    });
  }
};
