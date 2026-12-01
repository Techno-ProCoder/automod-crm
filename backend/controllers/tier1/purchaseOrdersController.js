const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove, upsert } = require("../../utils/pg");
const { appendSqlLocationScope } = require("../../utils/franchiseScope");
const {
  resolvePerUnitConversion,
  buildPerUnitConversionFields,
} = require("../../utils/skuUomHelper");
const {
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require("../../utils/notificationHelper");

const PO_LIST_SELECT = `
  po.*,
  json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone) AS vendors,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
      'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category)
    ) ORDER BY pi.id)
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS po_items`;

const PO_DETAIL_SELECT = `
  po.*,
  json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone, 'address_json', v.address_json) AS vendors,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
      'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category, 'brand', sk.brand)
    ) ORDER BY pi.id)
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS po_items`;

const PO_CREATE_RETURN_SELECT = `
  po.*,
  json_build_object('id', v.id, 'name', v.name, 'email', v.email, 'phone', v.phone) AS vendors,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
      'max_order_qty', pi.max_order_qty, 'exceeds_max_qty', pi.exceeds_max_qty,
      'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category)
    ) ORDER BY pi.id)
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS po_items`;

const PO_PDF_SELECT = `
  po.*,
  json_build_object('id', v.id, 'name', v.name, 'email', v.phone, 'address_json', v.address_json) AS vendors,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost,
      'discount_percent', pi.discount_percent, 'discount_type', pi.discount_type, 'discount_value', pi.discount_value,
      'skus', json_build_object(
        'id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category, 'brand', sk.brand,
        'tax_rate', sk.tax_rate, 'discount_percent', sk.discount_percent
      )
    ) ORDER BY pi.id)
    FROM po_items pi
    LEFT JOIN skus sk ON sk.id = pi.sku_id
    WHERE pi.po_id = po.id),
    '[]'::json
  ) AS po_items`;

/**
 * Get company approval settings
 */
const getCompanyApprovalSettings = async (companyId) => {
  const { data } = await queryOne(
    `SELECT * FROM company_approval_settings WHERE company_id = $1`,
    [companyId]
  );

  return data || {
    default_max_order_qty: 100,
    default_auto_approve_qty: 50,
    po_value_auto_approve_threshold: 50000,
    po_value_tier1_approval_threshold: 100000,
    po_value_tier1a_approval_threshold: 200000,
    enable_qty_based_approval: true,
    enable_value_based_approval: true
  };
};

/**
 * Get SKU order limits
 */
const getSkuOrderLimits = async (companyId, skuIds) => {
  if (!skuIds?.length) return {};

  const { data } = await query(
    `SELECT * FROM sku_order_limits WHERE company_id = $1 AND sku_id = ANY($2::uuid[])`,
    [companyId, skuIds]
  );

  const limitsMap = {};
  (data || []).forEach(limit => {
    limitsMap[limit.sku_id] = limit;
  });
  return limitsMap;
};

/**
 * Determine approval requirements based on PO items and value
 * Returns: { requiresTier2: bool, requiresTier1: bool, requiresTier1a: bool, autoApproved: bool, exceedsMaxQty: bool }
 */
const determineApprovalRequirements = async (companyId, items, poTotal, settings = null) => {
  if (!settings) {
    settings = await getCompanyApprovalSettings(companyId);
  }

  let requiresTier2 = false;
  let requiresTier1 = true;
  let requiresTier1a = false;
  let autoApproved = false;
  let exceedsMaxQty = false;

  const skuIds = items.map(item => item.sku_id);
  const skuLimits = await getSkuOrderLimits(companyId, skuIds);

  if (settings.enable_qty_based_approval) {
    for (const item of items) {
      const limit = skuLimits[item.sku_id];
      const maxQty = limit?.max_order_qty || settings.default_max_order_qty;
      const autoApproveQty = limit?.auto_approve_qty || settings.default_auto_approve_qty;

      if (item.qty > maxQty) {
        exceedsMaxQty = true;
        requiresTier2 = true;
        requiresTier1 = true;
        requiresTier1a = true;
        break;
      } else if (item.qty > autoApproveQty) {
        requiresTier2 = true;
        requiresTier1 = true;
      }
    }
  }

  if (settings.enable_value_based_approval) {
    if (poTotal >= settings.po_value_tier1a_approval_threshold) {
      requiresTier2 = true;
      requiresTier1 = true;
      requiresTier1a = true;
    } else if (poTotal >= settings.po_value_tier1_approval_threshold) {
      requiresTier2 = true;
      requiresTier1 = true;
    } else if (poTotal < settings.po_value_auto_approve_threshold && !exceedsMaxQty) {
      if (!requiresTier2) {
        autoApproved = true;
        requiresTier1 = false;
      }
    }
  }

  return {
    requiresTier2,
    requiresTier1,
    requiresTier1a,
    autoApproved,
    exceedsMaxQty
  };
};

async function sendPoApprovalNotification(
  companyId,
  message,
  targetTierLevels,
  actionLink,
  targetUserId = null
) {
  const result = await notifyTierAudience({
    companyId,
    userId: targetUserId,
    targetTierLevels: targetUserId ? null : targetTierLevels,
    type: NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
    message,
    severity: SEVERITY.HIGH,
    actionLink,
  });
  if (!result.success) {
    console.warn("PO approval notification failed:", result.error);
  } else if (!targetUserId && result.count === 0) {
    console.warn("PO approval notification: no recipients", { targetTierLevels, message });
  }
  return result;
}

exports.getAllPurchaseOrders = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status, vendor_id, start_date, end_date } = req.query;

    const parts = ["po.company_id = $1"];
    const params = [companyId];
    appendSqlLocationScope(parts, params, req.user, "location_id", "po");

    if (status) {
      params.push(status);
      parts.push(`po.status = $${params.length}`);
    }
    if (vendor_id) {
      params.push(vendor_id);
      parts.push(`po.vendor_id = $${params.length}`);
    }
    if (start_date) {
      params.push(start_date);
      parts.push(`po.created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      parts.push(`po.created_at <= $${params.length}`);
    }

    const { data, error } = await query(
      `SELECT ${PO_LIST_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE ${parts.join(" AND ")}
       ORDER BY po.created_at DESC`,
      params
    );

    if (error) throw error;

    const receivedIds = (data || []).filter(po => po.status === 'received').map(po => po.id);
    let receiptsByPo = {};
    if (receivedIds.length > 0) {
      const { data: receipts } = await query(
        `SELECT id, po_id, meta FROM goods_receipts
         WHERE po_id = ANY($1::uuid[]) AND company_id = $2`,
        [receivedIds, companyId]
      );
      for (const r of receipts || []) {
        if (!receiptsByPo[r.po_id]) receiptsByPo[r.po_id] = [];
        receiptsByPo[r.po_id].push(r);
      }
    }

    const purchase_orders = (data || []).map(po => ({
      ...po,
      goods_receipts: po.status === 'received' ? (receiptsByPo[po.id] || []) : []
    }));

    res.json({
      success: true,
      count: purchase_orders.length,
      purchase_orders
    });
  } catch (err) {
    console.error("Error in getAllPurchaseOrders:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch purchase orders",
      error: err.message
    });
  }
};

exports.getPurchaseOrderById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${PO_DETAIL_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.id = $1 AND po.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    let goodsReceipts = [];
    if (data.status === 'received') {
      const { data: receipts } = await query(
        `SELECT id, meta, received_at FROM goods_receipts
         WHERE po_id = $1 AND company_id = $2
         ORDER BY received_at DESC`,
        [id, companyId]
      );
      goodsReceipts = receipts || [];
    }

    res.json({
      success: true,
      purchase_order: { ...data, goods_receipts: goodsReceipts }
    });
  } catch (err) {
    console.error("Error in getPurchaseOrderById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch purchase order",
      error: err.message
    });
  }
};

exports.createPurchaseOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel, locationId } = req.user;
    const {
      vendor_id,
      expected_date,
      items,
      notes,
      order_type = 'vendor',
      location_id,
      shipping_charges = 0,
      special_order_charges = 0,
      other_charges = 0,
      discount_amount = 0
    } = req.body;

    if (!vendor_id || !items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID and items array are required"
      });
    }

    const settings = await getCompanyApprovalSettings(companyId);
    const skuIds = items.map(item => item.sku_id);
    const skuLimits = await getSkuOrderLimits(companyId, skuIds);

    let skuRowsForUom = [];
    if (skuIds.length) {
      const { data } = await query(
        `SELECT id, code, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
         FROM skus WHERE company_id = $1 AND id = ANY($2::uuid[])`,
        [companyId, skuIds]
      );
      skuRowsForUom = data || [];
    }
    const skuUomMap = {};
    skuRowsForUom.forEach((s) => { skuUomMap[s.id] = s; });

    let subtotal = 0;
    const processedItems = [];

    for (const item of items) {
      if (!item.sku_id || !item.qty || !item.unit_cost) {
        return res.status(400).json({
          success: false,
          message: "Each item must have sku_id, qty, and unit_cost"
        });
      }

      const itemTotal = parseFloat(item.qty) * parseFloat(item.unit_cost);
      subtotal += itemTotal;

      const skuRow = skuUomMap[item.sku_id];
      const perUnitResolved = skuRow
        ? resolvePerUnitConversion(skuRow, item)
        : null;

      const limit = skuLimits[item.sku_id];
      const maxQty = limit?.max_order_qty || settings.default_max_order_qty;
      const exceedsMax = item.qty > maxQty;

      processedItems.push({
        ...item,
        qty: parseFloat(item.qty),
        total_cost: itemTotal,
        max_order_qty: maxQty,
        exceeds_max_qty: exceedsMax,
        ...buildPerUnitConversionFields(perUnitResolved),
      });
    }

    const tax = subtotal * 0.0;
    const total = subtotal + tax;
    const grandTotal = total + Number(shipping_charges) + Number(special_order_charges) + Number(other_charges) - Number(discount_amount);

    const approvalReqs = await determineApprovalRequirements(companyId, items, grandTotal, settings);

    let initialStatus = 'draft';
    if (tierLevel === 3 || tierLevel === 6) {
      initialStatus = approvalReqs.autoApproved ? 'approved' :
                      approvalReqs.requiresTier2 ? 'pending_tier2' : 'pending_tier1';
    }

    const { data: po, error: poError } = await insert('purchase_orders', {
      company_id: companyId,
      vendor_id,
      source_warehouse_id: location_id || locationId,
      status: initialStatus,
      order_type,
      expected_date: expected_date || null,
      subtotal,
      tax,
      total,
      shipping_charges: Number(shipping_charges),
      special_order_charges: Number(special_order_charges),
      other_charges: Number(other_charges),
      discount_amount: Number(discount_amount),
      grand_total: grandTotal,
      created_by: userId,
      requires_tier2_approval: approvalReqs.requiresTier2,
      requires_tier1_approval: approvalReqs.requiresTier1,
      requires_tier1a_approval: approvalReqs.requiresTier1a,
      auto_approved: approvalReqs.autoApproved
    });

    if (poError) throw poError;

    const poItems = processedItems.map(item => ({
      company_id: companyId,
      po_id: po.id,
      sku_id: item.sku_id,
      qty: item.qty,
      unit_cost: item.unit_cost,
      total_cost: item.total_cost,
      max_order_qty: item.max_order_qty,
      exceeds_max_qty: item.exceeds_max_qty,
      per_unit_conversion: item.per_unit_conversion,
      per_unit_conversion_uom: item.per_unit_conversion_uom,
    }));

    const { error: itemsError } = await insertMany('po_items', poItems);
    if (itemsError) throw itemsError;

    if (!approvalReqs.autoApproved && (tierLevel === 3 || tierLevel === 6)) {
      if (approvalReqs.requiresTier2) {
        await sendPoApprovalNotification(
          companyId,
          `New PO #${po.id.substring(0, 8)} requires Tier 2 approval (Total: ${grandTotal.toLocaleString()})`,
          [2],
          `/tier2/inventory?tab=purchase-orders&poId=${po.id}`
        );
      } else if (approvalReqs.requiresTier1) {
        await sendPoApprovalNotification(
          companyId,
          `New PO #${po.id.substring(0, 8)} requires Tier 1 approval (Total: ${grandTotal.toLocaleString()})`,
          [1, 11],
          `/tier1/inventory?tab=purchase-orders&poId=${po.id}`
        );
      }
      if (approvalReqs.requiresTier1a) {
        await sendPoApprovalNotification(
          companyId,
          `New PO #${po.id.substring(0, 8)} will require Tier 1A approval after prior tiers`,
          [11],
          `/tier1a/inventory?tab=approvals`
        );
      }
    }

    if (approvalReqs.autoApproved) {
      console.log(`PO ${po.id} auto-approved - below threshold`);
    }

    const { data: completePO, error: fetchError } = await queryOne(
      `SELECT ${PO_CREATE_RETURN_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.id = $1`,
      [po.id]
    );

    if (fetchError) throw fetchError;

    res.status(201).json({
      success: true,
      message: approvalReqs.autoApproved
        ? "Purchase order created and auto-approved"
        : "Purchase order created and submitted for approval",
      purchase_order: completePO,
      approval_requirements: approvalReqs
    });
  } catch (err) {
    console.error("Error in createPurchaseOrder:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create purchase order",
      error: err.message
    });
  }
};

exports.updatePurchaseOrder = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { vendor_id, expected_date, items } = req.body;

    const { data: existingPO, error: fetchError } = await queryOne(
      `SELECT status FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!existingPO) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    const editableStatuses = ['draft', 'approved_tier1'];
    if (!editableStatuses.includes(existingPO.status)) {
      return res.status(400).json({
        success: false,
        message: "Only draft or approved_tier1 purchase orders can be edited"
      });
    }

    let updateData = {
      updated_at: new Date().toISOString()
    };

    if (vendor_id) {
      updateData.vendor_id = vendor_id;
    }
    if (expected_date) {
      updateData.expected_date = expected_date;
    }

    if (items && Array.isArray(items)) {
      await remove('po_items', 'po_id = $1', [id]);

      let subtotal = 0;
      for (const item of items) {
        subtotal += item.qty * item.unit_cost;
      }
      const tax = subtotal * 0.0;
      const total = subtotal + tax;

      updateData.subtotal = subtotal;
      updateData.tax = tax;
      updateData.total = total;

      const poItems = items.map(item => ({
        company_id: companyId,
        po_id: id,
        sku_id: item.sku_id,
        qty: item.qty,
        unit_cost: item.unit_cost,
        total_cost: item.qty * item.unit_cost
      }));

      await insertMany('po_items', poItems);
    }

    const { data, error } = await updateOne(
      'purchase_orders',
      updateData,
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Purchase order updated successfully",
      purchase_order: data
    });
  } catch (err) {
    console.error("Error in updatePurchaseOrder:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update purchase order",
      error: err.message
    });
  }
};

exports.submitPurchaseOrder = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: currentPO, error: fetchError } = await queryOne(
      `SELECT po.*,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', pi.id, 'sku_id', pi.sku_id, 'qty', pi.qty, 'unit_cost', pi.unit_cost, 'total_cost', pi.total_cost
          ) ORDER BY pi.id)
          FROM po_items pi WHERE pi.po_id = po.id),
          '[]'::json
        ) AS po_items
       FROM purchase_orders po
       WHERE po.id = $1 AND po.company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!currentPO) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    const allowedStatuses = ['draft', 'approved_tier1', 'approved_tier2'];
    if (!allowedStatuses.includes(currentPO.status)) {
      return res.status(400).json({
        success: false,
        message: "Purchase order cannot be submitted from current status"
      });
    }

    const grandTotal = currentPO.grand_total || currentPO.total;
    const approvalReqs = await determineApprovalRequirements(
      companyId,
      currentPO.po_items,
      grandTotal
    );

    let newStatus = 'pending_tier1';
    if (approvalReqs.autoApproved) {
      newStatus = 'approved';
    } else if (approvalReqs.requiresTier2) {
      newStatus = 'pending_tier2';
    }

    const { data, error } = await updateOne(
      'purchase_orders',
      {
        status: newStatus,
        requires_tier2_approval: approvalReqs.requiresTier2,
        requires_tier1_approval: approvalReqs.requiresTier1,
        requires_tier1a_approval: approvalReqs.requiresTier1a,
        auto_approved: approvalReqs.autoApproved,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (!approvalReqs.autoApproved) {
      if (approvalReqs.requiresTier2) {
        await sendPoApprovalNotification(
          companyId,
          `PO #${id.substring(0, 8)} submitted for Tier 2 approval`,
          [2],
          `/tier2/inventory?tab=purchase-orders&poId=${id}`
        );
      } else if (approvalReqs.requiresTier1) {
        await sendPoApprovalNotification(
          companyId,
          `PO #${id.substring(0, 8)} submitted for Tier 1 approval`,
          [1, 11],
          `/tier1/inventory?tab=purchase-orders&poId=${id}`
        );
      }
    }

    res.json({
      success: true,
      message: approvalReqs.autoApproved
        ? "Purchase order auto-approved (below threshold)"
        : `Purchase order submitted for ${approvalReqs.requiresTier2 ? 'Tier 2' : 'Tier 1'} approval`,
      purchase_order: data,
      approval_requirements: approvalReqs
    });
  } catch (err) {
    console.error("Error in submitPurchaseOrder:", err);
    res.status(500).json({
      success: false,
      message: "Failed to submit purchase order",
      error: err.message
    });
  }
};

exports.approvePurchaseOrderTier2 = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { notes } = req.body;

    if (tierLevel !== 2) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 2 can approve at this stage"
      });
    }

    const { data: currentPO } = await queryOne(
      `SELECT status, requires_tier1_approval FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!currentPO) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    if (currentPO.status !== 'pending_tier2') {
      return res.status(400).json({
        success: false,
        message: "Purchase order is not pending Tier 2 approval"
      });
    }

    const nextStatus = currentPO.requires_tier1_approval ? 'pending_tier1' : 'approved';

    const { data, error } = await updateOne(
      'purchase_orders',
      {
        status: nextStatus,
        approved_by_tier2: userId,
        tier2_approved_at: new Date().toISOString(),
        approval_notes: notes || null,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (nextStatus === 'pending_tier1') {
      await sendPoApprovalNotification(
        companyId,
        `PO #${id.substring(0, 8)} approved by Tier 2, awaiting Tier 1 approval`,
        [1, 11],
        `/tier1/inventory?tab=purchase-orders&poId=${id}`
      );
    }

    res.json({
      success: true,
      message: nextStatus === 'pending_tier1'
        ? "Purchase order approved by Tier 2, sent to Tier 1"
        : "Purchase order approved",
      purchase_order: data
    });
  } catch (err) {
    console.error("Error in approvePurchaseOrderTier2:", err);
    res.status(500).json({
      success: false,
      message: "Failed to approve purchase order",
      error: err.message
    });
  }
};

exports.approvePurchaseOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { notes } = req.body;

    if (tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 can approve purchase orders"
      });
    }

    const { data: currentPO } = await queryOne(
      `SELECT status, requires_tier1a_approval FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!currentPO) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    const approvableStatuses = ['draft', 'pending', 'pending_tier1', 'approved_tier2'];
    if (!approvableStatuses.includes(currentPO.status)) {
      return res.status(400).json({
        success: false,
        message: "Purchase order cannot be approved from current status"
      });
    }

    const nextStatus = currentPO.requires_tier1a_approval ? 'pending_tier1a' : 'approved_tier1';

    const { data, error } = await updateOne(
      'purchase_orders',
      {
        status: nextStatus,
        approved_by_tier1: userId,
        tier1_approved_at: new Date().toISOString(),
        approval_notes: notes ? (currentPO.approval_notes ? currentPO.approval_notes + '\n' + notes : notes) : currentPO.approval_notes,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    const actionLink = `/tier1a/inventory?tab=approvals`;

    await sendPoApprovalNotification(
      companyId,
      nextStatus === 'pending_tier1a'
        ? `PO #${id.substring(0, 8)} requires Tier 1A approval`
        : `PO #${id.substring(0, 8)} approved by Tier 1, awaiting Tier 1A finalization`,
      [11],
      actionLink
    );

    res.json({
      success: true,
      message: nextStatus === 'pending_tier1a'
        ? "Purchase order sent to Tier 1A for approval"
        : "Purchase order approved by Tier 1 and sent to Tier 1A for finalization",
      purchase_order: data
    });
  } catch (err) {
    console.error("Error in approvePurchaseOrder:", err);
    res.status(500).json({
      success: false,
      message: "Failed to approve purchase order",
      error: err.message
    });
  }
};

exports.rejectPurchaseOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { reason } = req.body;

    if (![1, 2, 11].includes(tierLevel)) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1, Tier 2, or Tier 1A can reject purchase orders"
      });
    }

    let rejectableStatuses = [];
    if (tierLevel === 2) {
      rejectableStatuses = ['pending_tier2'];
    } else if (tierLevel === 1) {
      rejectableStatuses = ['pending', 'pending_tier1', 'approved_tier2'];
    } else if (tierLevel === 11) {
      rejectableStatuses = ['pending_tier1a', 'approved_tier1'];
    }

    const { data: currentPO } = await queryOne(
      `SELECT status, created_by FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!currentPO || !rejectableStatuses.includes(currentPO.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot reject from status: ${currentPO?.status || 'unknown'}`
      });
    }

    const { data, error } = await updateOne(
      'purchase_orders',
      {
        status: 'rejected',
        rejected_by: userId,
        rejected_at: new Date().toISOString(),
        rejection_reason: reason || null,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (currentPO.created_by) {
      await sendPoApprovalNotification(
        companyId,
        `PO #${id.substring(0, 8)} has been rejected${reason ? ': ' + reason : ''}`,
        null,
        `/tier3/inventory?tab=purchase-orders&poId=${id}`,
        currentPO.created_by
      );
    }

    res.json({
      success: true,
      message: "Purchase order rejected",
      purchase_order: data
    });
  } catch (err) {
    console.error("Error in rejectPurchaseOrder:", err);
    res.status(500).json({
      success: false,
      message: "Failed to reject purchase order",
      error: err.message
    });
  }
};

exports.getApprovalSettings = async (req, res) => {
  try {
    const { companyId } = req.user;
    const settings = await getCompanyApprovalSettings(companyId);

    res.json({
      success: true,
      settings
    });
  } catch (err) {
    console.error("Error in getApprovalSettings:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch approval settings",
      error: err.message
    });
  }
};

exports.updateApprovalSettings = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const settings = req.body;

    if (tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 can update approval settings"
      });
    }

    const { data, error } = await upsert(
      'company_approval_settings',
      {
        company_id: companyId,
        ...settings,
        updated_at: new Date().toISOString()
      },
      ['company_id']
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Approval settings updated successfully",
      settings: data
    });
  } catch (err) {
    console.error("Error in updateApprovalSettings:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update approval settings",
      error: err.message
    });
  }
};

exports.getSkuOrderLimits = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data, error } = await query(
      `SELECT sol.*,
        json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category) AS skus
       FROM sku_order_limits sol
       LEFT JOIN skus sk ON sk.id = sol.sku_id
       WHERE sol.company_id = $1`,
      [companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      limits: data || []
    });
  } catch (err) {
    console.error("Error in getSkuOrderLimits:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch SKU order limits",
      error: err.message
    });
  }
};

exports.updateSkuOrderLimit = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { sku_id, max_order_qty, auto_approve_qty } = req.body;

    if (tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 can update SKU order limits"
      });
    }

    const { data, error } = await upsert(
      'sku_order_limits',
      {
        company_id: companyId,
        sku_id,
        max_order_qty,
        auto_approve_qty,
        updated_at: new Date().toISOString()
      },
      ['company_id', 'sku_id']
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "SKU order limit updated successfully",
      limit: data
    });
  } catch (err) {
    console.error("Error in updateSkuOrderLimit:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update SKU order limit",
      error: err.message
    });
  }
};

exports.deletePurchaseOrder = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: po } = await queryOne(
      `SELECT status FROM purchase_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!po) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    if (po.status !== 'draft') {
      return res.status(400).json({
        success: false,
        message: "Only draft purchase orders can be deleted"
      });
    }

    await remove('po_items', 'po_id = $1', [id]);

    const { error } = await remove(
      'purchase_orders',
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Purchase order deleted successfully"
    });
  } catch (err) {
    console.error("Error in deletePurchaseOrder:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete purchase order",
      error: err.message
    });
  }
};

exports.generatePurchaseOrderPDF = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: po, error: poError } = await queryOne(
      `SELECT ${PO_PDF_SELECT}
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.id = $1 AND po.company_id = $2`,
      [id, companyId]
    );

    if (poError || !po) {
      return res.status(404).json({
        success: false,
        message: "Purchase order not found"
      });
    }

    if (po.source_warehouse_id) {
      const { data: wh } = await queryMaybeOne(
        `SELECT id, name, street_address, city, state, zip_code FROM locations
         WHERE id = $1 AND company_id = $2`,
        [po.source_warehouse_id, companyId]
      );
      if (wh) po.source_warehouse = wh;
    }

    if (po.requesting_location_id) {
      const { data: reqLoc } = await queryMaybeOne(
        `SELECT id, name, street_address, city, state, zip_code FROM locations
         WHERE id = $1 AND company_id = $2`,
        [po.requesting_location_id, companyId]
      );
      if (reqLoc) po.requesting_location = reqLoc;
    }

    const { data: company } = await queryMaybeOne(
      `SELECT id, name, logo_url, logo_file_name, logo_file_path, currency FROM companies WHERE id = $1`,
      [companyId]
    );

    const { streamPurchaseOrderPdf } = require('../../utils/purchaseOrderPdfKit');
    await streamPurchaseOrderPdf(res, po, company, companyId);
  } catch (err) {
    console.error("Error in generatePurchaseOrderPDF:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate PDF",
      error: err.message
    });
  }
};
