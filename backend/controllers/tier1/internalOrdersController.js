const { query, queryOne, queryMaybeOne, insert, insertMany, update, updateOne, remove, upsert } = require("../../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");
const PDFDocument = require("pdfkit");
const path = require("path");
const fs = require("fs");
const {
  buildOrderChangesSummary,
  formatInternalOrderType,
  getBillTaxAmountForPdf,
  getBillDeliveryChargesForPdf,
} = require("../../utils/internalOrderBillHelpers");
const {
  getInvoiceStyleCompanyDisplayName,
  getInvoiceStylePdfAuthorName,
  loadCompanyLogoForPdf,
} = require("../../utils/companyBrandingForPdf");
const notificationHelper = require("../../utils/notificationHelper");
const { NOTIFICATION_TYPES, SEVERITY, broadcastToTiers } = notificationHelper;
const {
  resolvePerUnitConversion,
  buildPerUnitConversionFields,
} = require("../../utils/skuUomHelper");
const {
  resolveLineDiscount,
  calcLinePricingWithDiscount,
  lineDiscountDbFields,
} = require("../../utils/lineDiscountPricing");
const {
  validatePoBranchOrderItems,
  applyPoBranchAllocations,
  releasePoBranchAllocationsForOrder,
} = require("../../utils/poBranchAllocation");

// ============================================
// Helper Functions
// ============================================

/**
 * Generate internal order number
 */
const generateOrderNumber = async (companyId) => {
  const { data: company } = await queryOne(
    `SELECT name FROM companies WHERE id = $1`,
    [companyId]
  );

  const companyCode = company?.name?.substring(0, 3).toUpperCase() || 'CMP';
  const date = new Date();
  const yearMonth = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}`;

  const { data: lastOrder } = await queryOne(
    `SELECT order_number FROM internal_orders
     WHERE company_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [companyId]
  );

  let seq = 1;
  if (lastOrder?.order_number) {
    const parts = lastOrder.order_number.split('-');
    const lastSeq = parseInt(parts[parts.length - 1]) || 0;
    seq = lastSeq + 1;
  }

  return `${companyCode}-IO-${yearMonth}-${String(seq).padStart(5, '0')}`;
};

const getCompanyApprovalSettings = async (companyId) => {
  try {
    const { data, error } = await queryOne(
      `SELECT * FROM company_approval_settings WHERE company_id = $1`,
      [companyId]
    );

    if (error || !data) {
      return {
        default_auto_approve_qty: 50,
        po_value_auto_approve_threshold: 50000
      };
    }
    return data;
  } catch {
    return {
      default_auto_approve_qty: 50,
      po_value_auto_approve_threshold: 50000
    };
  }
};

/**
 * Deliver internal-order notifications to real users (per-user rows via broadcastToTiers).
 */
async function notifyInternalOrderAudience({
  companyId,
  message,
  targetTierLevels,
  actionLink,
  locationId = null,
  locationScopedOnly = false,
  severity = SEVERITY.MEDIUM,
}) {
  const result = await broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels,
    type: NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
    message,
    severity,
    actionLink,
    locationScopedOnly,
  });
  if (!result.success) {
    console.warn("Internal order notification failed:", result.error);
  } else if (result.count === 0) {
    console.warn(
      "Internal order notification: no recipients",
      { targetTierLevels, locationId, message }
    );
  }
  return result;
}

/** Notify warehouse staff — location-scoped staff first, then all Tier 6 users as fallback. */
async function notifyWarehouseStaff(companyId, warehouseLocationId, message, actionLink) {
  let result = { success: true, count: 0 };
  if (warehouseLocationId) {
    result = await notifyInternalOrderAudience({
      companyId,
      locationId: warehouseLocationId,
      targetTierLevels: [6],
      message,
      actionLink,
      locationScopedOnly: true,
    });
  }
  if (!result.success || result.count === 0) {
    result = await notifyInternalOrderAudience({
      companyId,
      locationId: null,
      targetTierLevels: [6],
      message,
      actionLink,
    });
  }
  return result;
}

/** Notify branch managers (tier 3) at the requesting location only. */
async function notifyRequestingBranchManagers(
  companyId,
  requestingLocationId,
  message,
  actionLink
) {
  return notifyInternalOrderAudience({
    companyId,
    locationId: requestingLocationId,
    targetTierLevels: [3],
    message,
    actionLink,
    locationScopedOnly: true,
  });
}

/**
 * Optional column internal_order_items.added_by_warehouse (see migrations/add_internal_order_items_added_by_warehouse.sql).
 * If the migration is not applied, probing fails and we omit the field from selects/inserts so the API still works.
 */
let _ioAddedByWarehouseCol = null;
let _ioAddedByWarehouseColProbedAt = 0;
const IO_ADDED_BY_WAREHOUSE_TTL_MS = 5 * 60 * 1000;

function isMissingAddedByWarehouseColumnError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || error.details || "").toLowerCase();
  return (
    code === "42703" ||
    msg.includes("added_by_warehouse") ||
    (msg.includes("column") && msg.includes("does not exist"))
  );
}

async function ioItemsHasAddedByWarehouseColumn() {
  const now = Date.now();
  if (
    _ioAddedByWarehouseCol !== null &&
    now - _ioAddedByWarehouseColProbedAt < IO_ADDED_BY_WAREHOUSE_TTL_MS
  ) {
    return _ioAddedByWarehouseCol;
  }
  _ioAddedByWarehouseColProbedAt = now;
  const { error } = await query(
    `SELECT added_by_warehouse FROM internal_order_items LIMIT 1`
  );
  if (!error) {
    _ioAddedByWarehouseCol = true;
    return true;
  }
  if (isMissingAddedByWarehouseColumnError(error)) {
    _ioAddedByWarehouseCol = false;
    console.warn(
      "[internal_orders] Column internal_order_items.added_by_warehouse is missing. Run car_crm_backend/migrations/add_internal_order_items_added_by_warehouse.sql — warehouse-added line labels disabled until then."
    );
    return false;
  }
  _ioAddedByWarehouseCol = true;
  return true;
}

function ioItemsSubqueryFull(includeWarehouse) {
  const whLine = includeWarehouse ? "'added_by_warehouse', ioi.added_by_warehouse," : "";
  return `COALESCE(
    (SELECT json_agg(json_build_object(
      'id', ioi.id,
      'sku_id', ioi.sku_id,
      'requested_qty', ioi.requested_qty,
      'approved_qty', ioi.approved_qty,
      'packed_qty', ioi.packed_qty,
      'shipped_qty', ioi.shipped_qty,
      'received_qty', ioi.received_qty,
      'unit_cost', ioi.unit_cost,
      'discount_percent', ioi.discount_percent,
      'discount_type', ioi.discount_type,
      'discount_value', ioi.discount_value,
      'notes', ioi.notes,
      ${whLine}
      'skus', json_build_object(
        'id', sk.id, 'code', sk.code, 'name', sk.name,
        'category', sk.category, 'brand', sk.brand,
        'discount_percent', sk.discount_percent,
        'tax_rate', sk.tax_rate, 'tax_type_id', sk.tax_type_id
      )
    ) ORDER BY ioi.id)
    FROM internal_order_items ioi
    LEFT JOIN skus sk ON sk.id = ioi.sku_id
    WHERE ioi.internal_order_id = io.id),
    '[]'::json
  ) AS internal_order_items`;
}

function ioItemsSubqueryCreateReturn(includeWarehouse) {
  const whLine = includeWarehouse ? "'added_by_warehouse', ioi.added_by_warehouse," : "";
  return `COALESCE(
    (SELECT json_agg(json_build_object(
      'id', ioi.id,
      'sku_id', ioi.sku_id,
      'requested_qty', ioi.requested_qty,
      'unit_cost', ioi.unit_cost,
      'discount_percent', ioi.discount_percent,
      ${whLine}
      'skus', json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name)
    ) ORDER BY ioi.id)
    FROM internal_order_items ioi
    LEFT JOIN skus sk ON sk.id = ioi.sku_id
    WHERE ioi.internal_order_id = io.id),
    '[]'::json
  ) AS internal_order_items`;
}

function ioItemsSubquerySendReceipt(includeWarehouse) {
  const whLine = includeWarehouse ? "'added_by_warehouse', ioi.added_by_warehouse," : "";
  return `COALESCE(
    (SELECT json_agg(json_build_object(
      'id', ioi.id,
      'sku_id', ioi.sku_id,
      'shipped_qty', ioi.shipped_qty,
      'unit_cost', ioi.unit_cost,
      'discount_percent', ioi.discount_percent,
      'discount_type', ioi.discount_type,
      'discount_value', ioi.discount_value,
      ${whLine}
      'skus', json_build_object(
        'id', sk.id, 'code', sk.code, 'name', sk.name,
        'discount_percent', sk.discount_percent,
        'tax_rate', sk.tax_rate, 'tax_type_id', sk.tax_type_id
      )
    ) ORDER BY ioi.id)
    FROM internal_order_items ioi
    LEFT JOIN skus sk ON sk.id = ioi.sku_id
    WHERE ioi.internal_order_id = io.id),
    '[]'::json
  ) AS internal_order_items`;
}

function ioItemsSubqueryCheckInventory(includeWarehouse) {
  const whLine = includeWarehouse ? "'added_by_warehouse', ioi.added_by_warehouse," : "";
  return `COALESCE(
    (SELECT json_agg(json_build_object(
      'id', ioi.id,
      'sku_id', ioi.sku_id,
      'requested_qty', ioi.requested_qty,
      'approved_qty', ioi.approved_qty,
      ${whLine}
      'skus', json_build_object(
        'id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category, 'brand', sk.brand
      )
    ) ORDER BY ioi.id)
    FROM internal_order_items ioi
    LEFT JOIN skus sk ON sk.id = ioi.sku_id
    WHERE ioi.internal_order_id = io.id),
    '[]'::json
  ) AS internal_order_items`;
}

const IO_FROM_JOINS = `
  FROM internal_orders io
  LEFT JOIN locations rl ON rl.id = io.requesting_location_id
  LEFT JOIN locations fl ON fl.id = io.fulfilling_location_id`;

function buildInternalOrderFullSelect(includeWarehouse) {
  return `
    io.*,
    json_build_object(
      'id', rl.id, 'name', rl.name, 'address_json', rl.address_json,
      'store_owner_email', rl.store_owner_email
    ) AS requesting_location,
    json_build_object(
      'id', fl.id, 'name', fl.name, 'address_json', fl.address_json,
      'is_warehouse', fl.is_warehouse, 'store_owner_email', fl.store_owner_email
    ) AS fulfilling_location,
    ${ioItemsSubqueryFull(includeWarehouse)}`;
}

function buildInternalOrderListSelect(includeWarehouse) {
  return `
    io.*,
    json_build_object(
      'id', rl.id, 'name', rl.name, 'is_warehouse', rl.is_warehouse,
      'store_owner_email', rl.store_owner_email,
      'street_address', rl.street_address, 'city', rl.city,
      'state', rl.state, 'zip_code', rl.zip_code
    ) AS requesting_location,
    json_build_object(
      'id', fl.id, 'name', fl.name, 'is_warehouse', fl.is_warehouse,
      'store_owner_email', fl.store_owner_email,
      'street_address', fl.street_address, 'city', fl.city,
      'state', fl.state, 'zip_code', fl.zip_code
    ) AS fulfilling_location,
    ${ioItemsSubqueryFull(includeWarehouse)}`;
}

function buildCreateOrderReturnSelect(includeWarehouse) {
  return `
    io.*,
    json_build_object('id', rl.id, 'name', rl.name) AS requesting_location,
    json_build_object('id', fl.id, 'name', fl.name) AS fulfilling_location,
    ${ioItemsSubqueryCreateReturn(includeWarehouse)}`;
}

function buildSendReceiptOrderSelect(includeWarehouse) {
  return `
    io.*,
    json_build_object(
      'id', rl.id, 'name', rl.name, 'store_owner_email', rl.store_owner_email
    ) AS requesting_location,
    ${ioItemsSubquerySendReceipt(includeWarehouse)}`;
}

function buildCheckInventoryOrderSelect(includeWarehouse) {
  return `
    io.id, io.order_number, io.fulfilling_location_id, io.purchase_order_id,
    ${ioItemsSubqueryCheckInventory(includeWarehouse)}`;
}

async function fetchInternalOrderById(orderId, companyId, selectSql, includeWh) {
  const { data, error } = await queryOne(
    `SELECT ${selectSql(includeWh)} ${IO_FROM_JOINS}
     WHERE io.id = $1 AND io.company_id = $2`,
    [orderId, companyId]
  );
  if (error) throw error;
  return data;
}

const WAREHOUSE_EDITABLE_LINE_STATUSES = ["approved", "processing"];

function resolveIoLineDiscountPercent(item, skuDiscountMap) {
  const { type, value } = resolveLineDiscount(item, skuDiscountMap);
  return type === 'percent' ? value : 0;
}

function resolveIoLineDiscountFields(item, skuDiscountMap) {
  return lineDiscountDbFields(item, skuDiscountMap);
}

async function recalculateInternalOrderTotals(orderId, companyId) {
  const { data: orderRow, error: orderErr } = await queryOne(
    `SELECT shipping_charges, special_order_charges, priority_charge
     FROM internal_orders
     WHERE id = $1 AND company_id = $2`,
    [orderId, companyId]
  );
  if (orderErr || !orderRow) return;
  const { data: lines } = await query(
    `SELECT requested_qty, unit_cost FROM internal_order_items WHERE internal_order_id = $1`,
    [orderId]
  );
  let subtotal = 0;
  for (const line of lines || []) {
    subtotal += Number(line.requested_qty || 0) * Number(line.unit_cost || 0);
  }
  const shipping = Number(orderRow.shipping_charges || 0);
  const special = Number(orderRow.special_order_charges || 0);
  const priority = Number(orderRow.priority_charge || 0);
  const total_amount = subtotal + shipping + special + priority;
  await updateOne(
    "internal_orders",
    { subtotal, total_amount, updated_at: new Date().toISOString() },
    "id = $1 AND company_id = $2",
    [orderId, companyId]
  );
}

// ============================================
// Internal Orders CRUD
// ============================================

// 📌 Get all internal orders
exports.getAllInternalOrders = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { status, requesting_location_id, fulfilling_location_id, priority } = req.query;

    const includeWh = await ioItemsHasAddedByWarehouseColumn();
    const parts = ["io.company_id = $1"];
    const params = [companyId];

    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      parts.push(`(io.requesting_location_id = $${params.length} OR io.fulfilling_location_id = $${params.length})`);
    } else if (tierLevel === 3 || tierLevel === 4) {
      params.push(locationId);
      parts.push(`io.requesting_location_id = $${params.length}`);
    } else if (tierLevel === 6) {
      params.push(locationId);
      parts.push(`io.fulfilling_location_id = $${params.length}`);
    }

    if (status) {
      if (status.includes(',')) {
        params.push(status.split(','));
        parts.push(`io.status = ANY($${params.length}::text[])`);
      } else {
        params.push(status);
        parts.push(`io.status = $${params.length}`);
      }
    }
    if (requesting_location_id) {
      params.push(requesting_location_id);
      parts.push(`io.requesting_location_id = $${params.length}`);
    }
    if (fulfilling_location_id) {
      params.push(fulfilling_location_id);
      parts.push(`io.fulfilling_location_id = $${params.length}`);
    }
    if (priority) {
      if (String(priority).includes(',')) {
        params.push(String(priority).split(',').map((p) => p.trim()).filter(Boolean));
        parts.push(`io.priority = ANY($${params.length}::text[])`);
      } else {
        params.push(priority);
        parts.push(`io.priority = $${params.length}`);
      }
    }

    const { data, error } = await query(
      `SELECT ${buildInternalOrderListSelect(includeWh)} ${IO_FROM_JOINS}
       WHERE ${parts.join(" AND ")}
       ORDER BY io.created_at DESC`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      internal_orders: data || []
    });
  } catch (err) {
    console.error("Error in getAllInternalOrders:", err);
    if (err.code === '42P01' || err.code === 'PGRST205' || err.message?.includes('internal_orders')) {
      return res.json({
        success: true,
        count: 0,
        internal_orders: [],
        notice: 'Internal orders table not yet created. Please run the add_inventory_warehouse_features migration.'
      });
    }
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch internal orders",
      error: err.message 
    });
  }
};

// 📌 Get internal order by ID
exports.getInternalOrderById = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id } = req.params;

    const includeWh = await ioItemsHasAddedByWarehouseColumn();
    const { data, error } = await queryOne(
      `SELECT ${buildInternalOrderFullSelect(includeWh)} ${IO_FROM_JOINS}
       WHERE io.id = $1 AND io.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "Internal order not found" 
      });
    }

    // Tier 3 (store) can only view orders for their own location
    if (tierLevel === 3 && data.requesting_location_id !== locationId) {
      return res.status(403).json({
        success: false,
        message: "You can only view orders for your location"
      });
    }

    // Tier 6 (warehouse) can only view orders they fulfill
    if (tierLevel === 6 && data.fulfilling_location_id !== locationId) {
      return res.status(403).json({
        success: false,
        message: "You can only view orders for your warehouse"
      });
    }

    res.json({
      success: true,
      internal_order: data
    });
  } catch (err) {
    console.error("Error in getInternalOrderById:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch internal order",
      error: err.message 
    });
  }
};

// 📌 Create internal order (Branch to Warehouse)
exports.createInternalOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel, locationId } = req.user;
    const { 
      fulfilling_location_id,
      items,
      priority = 'normal',
      requested_delivery_date,
      shipping_charges = 0,
      special_order_charges = 0,
      total_amount: bodyTotalAmount,
      notes,
      priority_pricing_id,
      priority_charge = 0,
      no_delivery_charges: bodyNoDeliveryCharges,
      purchase_order_id: purchaseOrderId,
    } = req.body;

    // Validate
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Items array is required"
      });
    }

    // Get or determine warehouse
    let warehouseId = fulfilling_location_id;
    if (!warehouseId) {
      // Get default warehouse for the company
      const { data: warehouse } = await queryOne(
        `SELECT id FROM locations
         WHERE company_id = $1 AND is_warehouse = true AND is_active = true
         LIMIT 1`,
        [companyId]
      );

      if (!warehouse) {
        return res.status(400).json({
          success: false,
          message: "No warehouse found. Please specify a fulfilling location."
        });
      }
      warehouseId = warehouse.id;
    }

    // Use requesting location from user or body
    let requestingLocationId = req.body.requesting_location_id || locationId;

    // Tier 6: warehouse creates order on behalf of a branch (requires Tier 1A approval)
    if (tierLevel === 6) {
      if (!req.body.requesting_location_id) {
        return res.status(400).json({
          success: false,
          message: "Please select a branch (requesting_location_id is required)",
        });
      }
      if (!locationId) {
        return res.status(400).json({
          success: false,
          message: "Your warehouse location is not assigned. Cannot create branch orders.",
        });
      }
      requestingLocationId = req.body.requesting_location_id;
      warehouseId = locationId;

      const { data: branchLoc, error: branchErr } = await queryMaybeOne(
        `SELECT id, is_warehouse, is_active FROM locations
         WHERE id = $1 AND company_id = $2`,
        [requestingLocationId, companyId]
      );

      if (branchErr) throw branchErr;
      if (!branchLoc || !branchLoc.is_active) {
        return res.status(400).json({
          success: false,
          message: "Invalid or inactive branch selected.",
        });
      }
      if (branchLoc.is_warehouse) {
        return res.status(400).json({
          success: false,
          message: "Requesting location must be a branch, not a warehouse.",
        });
      }
    }

    // Tier 3: optional "no delivery charges" only for non-franchise requesting locations
    let noDeliveryCharges = tierLevel === 3 && !!bodyNoDeliveryCharges;
    if (noDeliveryCharges && requestingLocationId) {
      const { data: reqLocRow } = await queryOne(
        `SELECT is_franchise FROM locations WHERE id = $1 AND company_id = $2`,
        [requestingLocationId, companyId]
      );
      if (!reqLocRow || reqLocRow.is_franchise) {
        noDeliveryCharges = false;
      }
    } else if (tierLevel !== 3) {
      noDeliveryCharges = false;
    }

    let mergedNotes = notes || '';
    if (noDeliveryCharges) {
      const tag = '[No delivery charges requested]';
      mergedNotes = mergedNotes.includes(tag) ? mergedNotes : (mergedNotes ? `${mergedNotes}\n\n${tag}` : tag);
    }
    if (tierLevel === 6) {
      const whTag = '[Warehouse-initiated order]';
      mergedNotes = mergedNotes.includes(whTag) ? mergedNotes : (mergedNotes ? `${mergedNotes}\n\n${whTag}` : whTag);
    }

    if (purchaseOrderId) {
      if (tierLevel !== 6) {
        return res.status(403).json({
          success: false,
          message: 'Only warehouse staff can create branch orders linked to a purchase order',
        });
      }
      await validatePoBranchOrderItems(companyId, purchaseOrderId, items);
      const poTag = `[Linked to PO ${String(purchaseOrderId).slice(0, 8)}]`;
      mergedNotes = mergedNotes.includes(poTag) ? mergedNotes : (mergedNotes ? `${mergedNotes}\n\n${poTag}` : poTag);
    }

    // Generate order number
    const orderNumber = await generateOrderNumber(companyId);

    // Calculate totals (use frontend total_amount when provided, e.g. when tax/discount applied)
    let subtotal = 0;
    for (const item of items) {
      subtotal += (item.requested_qty || 0) * (item.unit_cost || 0);
    }
    const effectiveShipping = noDeliveryCharges ? 0 : Number(shipping_charges);
    const totalAmount = bodyTotalAmount != null && bodyTotalAmount !== ''
      ? Number(bodyTotalAmount)
      : subtotal + effectiveShipping + Number(special_order_charges);

    // Determine approval requirements
    const settings = await getCompanyApprovalSettings(companyId);
    let requiresTier2 = false;
    let requiresTier1 = true;
    let requiresTier1a = true;
    let autoApproved = false;

    // Fetch SKU min_quantity_ordered for each item to determine Tier 1A approval
    const skuIds = [...new Set(items.map(i => i.sku_id).filter(Boolean))];
    let skuMinQtyMap = {};
    let skuDiscountMap = {};
    let skuUomMap = {};
    if (skuIds.length > 0) {
      const { data: skuRows } = await query(
        `SELECT id, code, min_quantity_ordered, discount_percent, volume_per_unit,
                weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
         FROM skus
         WHERE id = ANY($1::uuid[]) AND company_id = $2`,
        [skuIds, companyId]
      );
      skuMinQtyMap = (skuRows || []).reduce((acc, s) => { acc[s.id] = s.min_quantity_ordered; return acc; }, {});
      skuDiscountMap = (skuRows || []).reduce((acc, s) => { acc[s.id] = s.discount_percent; return acc; }, {});
      (skuRows || []).forEach((s) => { skuUomMap[s.id] = s; });
    }
    // If ANY item has requested_qty > min_quantity_ordered (and min is set), Tier 1A approval is required
    const anyExceedsMinQty = items.some(item => {
      const minQty = skuMinQtyMap[item.sku_id];
      if (minQty == null || minQty === '') return false; // No threshold for this SKU
      return (item.requested_qty || 0) > parseFloat(minQty);
    });
    requiresTier1a = anyExceedsMinQty;

    // Check if any item exceeds auto-approve qty or if total exceeds threshold
    const hasHighQty = items.some(item => item.requested_qty > settings.default_auto_approve_qty);
    
    if (!hasHighQty && totalAmount < settings.po_value_auto_approve_threshold) {
      requiresTier1 = false;
    } else if (totalAmount >= settings.po_value_auto_approve_threshold) {
      requiresTier2 = true;
    }

    // Determine initial status based on tier creating the order
    let initialStatus = 'draft';
    if (tierLevel === 11) {
      // T1A orders are fully auto-approved (they are the final approver)
      initialStatus = 'approved';
      autoApproved = true;
      requiresTier1 = false;
      requiresTier2 = false;
      requiresTier1a = false;
    } else if (tierLevel === 1) {
      // Tier 1 orders skip T1/T2; T1A approval only if any SKU exceeds min_quantity_ordered
      initialStatus = requiresTier1a ? 'pending_tier1a' : 'approved';
      requiresTier1 = false;
      requiresTier2 = false;
    } else if (tierLevel === 2) {
      // Tier 2 orders skip T2, may need T1, then T1A (or approved if no T1A needed)
      initialStatus = requiresTier1 ? 'pending_tier1' : (requiresTier1a ? 'pending_tier1a' : 'approved');
      requiresTier2 = false;
    } else if (tierLevel === 3) {
      initialStatus = requiresTier2 ? 'pending_tier2' :
                      requiresTier1 ? 'pending_tier1' : (requiresTier1a ? 'pending_tier1a' : 'approved');
    } else if (tierLevel === 6) {
      // Warehouse-initiated — always requires Tier 1A approval before fulfillment
      initialStatus = 'pending_tier1a';
      requiresTier1 = false;
      requiresTier2 = false;
      requiresTier1a = true;
    }

    // Create internal order
    const orderInsert = {
      company_id: companyId,
      order_number: orderNumber,
      requesting_location_id: requestingLocationId,
      fulfilling_location_id: warehouseId,
      status: initialStatus,
      priority,
      requested_delivery_date,
      subtotal,
      shipping_charges: effectiveShipping,
      special_order_charges: Number(special_order_charges),
      total_amount: totalAmount,
      requires_tier2_approval: requiresTier2,
      requires_tier1_approval: requiresTier1,
      requires_tier1a_approval: requiresTier1a,
      auto_approved: autoApproved,
      submitted_by: userId,
      submitted_at: (tierLevel === 3 || tierLevel === 6) ? new Date().toISOString() : null,
      notes: mergedNotes,
      created_by: userId,
      priority_charge: Number(priority_charge) || 0
    };
    if (priority_pricing_id) {
      orderInsert.priority_pricing_id = priority_pricing_id;
    }
    if (purchaseOrderId) {
      orderInsert.purchase_order_id = purchaseOrderId;
    }

    const { data: order, error: orderError } = await insert('internal_orders', orderInsert);

    if (orderError) throw orderError;

    // Create order items
    const orderItems = [];
    for (const item of items) {
      const skuRow = skuUomMap[item.sku_id];
      const perUnitResolved = skuRow
        ? resolvePerUnitConversion(skuRow, item)
        : null;
      orderItems.push({
        internal_order_id: order.id,
        sku_id: item.sku_id,
        requested_qty: parseFloat(item.requested_qty),
        unit_cost: item.unit_cost || 0,
        po_item_id: item.po_item_id || null,
        ...resolveIoLineDiscountFields(item, skuDiscountMap),
        notes: item.notes,
        ...buildPerUnitConversionFields(perUnitResolved),
      });
    }

    const { error: itemsError } = await insertMany('internal_order_items', orderItems);

    if (itemsError) throw itemsError;

    if (purchaseOrderId) {
      await applyPoBranchAllocations(
        companyId,
        purchaseOrderId,
        items.map((item) => ({
          po_item_id: item.po_item_id,
          requested_qty: item.requested_qty,
        }))
      );
    }

    // --- Notifications (per-user delivery via broadcastToTiers) ---
    const warehousePlacedOrder = tierLevel === 6;

    if (initialStatus === 'pending_tier2') {
      await notifyInternalOrderAudience({
        companyId,
        message: `New branch order ${orderNumber} requires Tier 2 approval`,
        targetTierLevels: [2],
        actionLink: `/tier2/inventory?tab=internal-orders&orderId=${order.id}`,
        severity: SEVERITY.HIGH,
      });
    } else if (initialStatus === 'pending_tier1') {
      await notifyInternalOrderAudience({
        companyId,
        message: `New branch order ${orderNumber} requires Tier 1 approval`,
        targetTierLevels: [1, 11],
        actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${order.id}`,
        severity: SEVERITY.HIGH,
      });
    } else if (initialStatus === 'pending_tier1a') {
      const t1aMessage = warehousePlacedOrder
        ? `Branch order ${orderNumber} (warehouse-initiated) requires your approval`
        : `Branch order ${orderNumber} requires your approval`;
      await notifyInternalOrderAudience({
        companyId,
        message: t1aMessage,
        targetTierLevels: [11],
        actionLink: `/tier1a/inventory?tab=approvals`,
        severity: SEVERITY.HIGH,
      });
    }

    // Keep Tier 1A informed when an order is created (except T1A-created orders)
    if (tierLevel !== 11 && initialStatus !== 'pending_tier1a') {
      const tier1aMessage =
        initialStatus === 'approved'
          ? `Branch order ${orderNumber} has been placed (no approval required)`
          : `Branch order ${orderNumber} has been placed`;
      await notifyInternalOrderAudience({
        companyId,
        message: tier1aMessage,
        targetTierLevels: [11],
        actionLink:
          initialStatus === 'approved'
            ? `/tier1a/inventory?tab=internal-orders&orderId=${order.id}`
            : `/tier1a/inventory?tab=approvals`,
      });
    }

    // Warehouse-initiated: inform company admins and the requesting branch
    if (warehousePlacedOrder) {
      await notifyInternalOrderAudience({
        companyId,
        message: `Warehouse placed branch order ${orderNumber} — pending Tier 1A approval`,
        targetTierLevels: [1, 2],
        actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${order.id}`,
      });
      await notifyRequestingBranchManagers(
        companyId,
        requestingLocationId,
        `Warehouse placed branch order ${orderNumber} for your location — pending approval`,
        `/tier3/inventory?tab=internal-orders&orderId=${order.id}`
      );
    }

    // Branch tiers (1–3) placed an order — always inform warehouse at fulfilling location
    if (tierLevel >= 1 && tierLevel <= 3) {
      const whMessage =
        initialStatus === 'approved'
          ? `New branch order ${orderNumber} ready for processing`
          : `New branch order ${orderNumber} placed (pending approval)`;
      await notifyWarehouseStaff(
        companyId,
        warehouseId,
        whMessage,
        `/tier6/dashboard?orderId=${order.id}`
      );
    } else if (initialStatus === 'approved' && tierLevel === 11) {
      await notifyWarehouseStaff(
        companyId,
        warehouseId,
        `New branch order ${orderNumber} ready for processing`,
        `/tier6/dashboard?orderId=${order.id}`
      );
    }

    // Fetch complete order
    const includeWhCreate = await ioItemsHasAddedByWarehouseColumn();
    const completeOrder = await fetchInternalOrderById(
      order.id,
      companyId,
      buildCreateOrderReturnSelect,
      includeWhCreate
    );

    res.status(201).json({
      success: true,
      message: autoApproved 
        ? "Internal order created and auto-approved" 
        : "Internal order created and submitted for approval",
      internal_order: completeOrder
    });
  } catch (err) {
    console.error("Error in createInternalOrder:", err);
    res.status(err.statusCode || 500).json({ 
      success: false, 
      message: err.message || "Failed to create internal order",
      error: err.message,
      details: err.details,
    });
  }
};

// 📌 Approve internal order (Tier 2)
exports.approveInternalOrderTier2 = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { notes, approved_items } = req.body;

    if (tierLevel !== 2) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 2 can approve at this stage"
      });
    }

    const { data: order } = await queryOne(
      `SELECT status, requires_tier1_approval, requires_tier1a_approval, order_number, fulfilling_location_id
       FROM internal_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!order || order.status !== 'pending_tier2') {
      return res.status(400).json({
        success: false,
        message: "Order is not pending Tier 2 approval"
      });
    }

    // Update approved quantities if provided
    if (approved_items && Array.isArray(approved_items)) {
      for (const item of approved_items) {
        await updateOne(
          'internal_order_items',
          { approved_qty: item.approved_qty },
          'id = $1 AND internal_order_id = $2',
          [item.id, id]
        );
      }
    }

    const nextStatus = order.requires_tier1_approval
      ? 'pending_tier1'
      : order.requires_tier1a_approval
        ? 'pending_tier1a'
        : 'approved';

    const { data, error } = await updateOne(
      'internal_orders',
      {
        status: nextStatus,
        approved_by_tier2: userId,
        tier2_approved_at: new Date().toISOString(),
        internal_notes: notes,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (nextStatus === 'pending_tier1') {
      await notifyInternalOrderAudience({
        companyId,
        message: `Order ${order.order_number} approved by T2, awaiting T1 approval`,
        targetTierLevels: [1, 11],
        actionLink: `/tier1/inventory?tab=internal-orders&orderId=${id}`,
        severity: SEVERITY.HIGH,
      });
    } else if (nextStatus === 'pending_tier1a') {
      await notifyInternalOrderAudience({
        companyId,
        message: `Order ${order.order_number} approved by T2, awaiting Tier 1A approval`,
        targetTierLevels: [11],
        actionLink: `/tier1a/inventory?tab=approvals`,
        severity: SEVERITY.HIGH,
      });
    } else {
      await notifyWarehouseStaff(
        companyId,
        order.fulfilling_location_id,
        `Order ${order.order_number} approved and ready for processing`,
        `/tier6/dashboard?orderId=${id}`
      );
    }

    res.json({
      success: true,
      message: nextStatus === 'pending_tier1' 
        ? "Order approved by Tier 2, sent to Tier 1" 
        : "Order approved",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in approveInternalOrderTier2:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to approve order",
      error: err.message 
    });
  }
};

// 📌 Approve internal order (Tier 1 or Tier 1A)
exports.approveInternalOrderTier1 = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { notes, approved_items } = req.body;

    if (tierLevel !== 1 && tierLevel !== 11) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1 or Tier 1A can approve at this stage"
      });
    }

    const { data: order } = await queryOne(
      `SELECT status, requires_tier1a_approval, order_number, fulfilling_location_id
       FROM internal_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!order || !['draft', 'submitted', 'pending_tier1', 'pending_tier2'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Order is not in an approvable state"
      });
    }

    // Update approved quantities if provided
    if (approved_items && Array.isArray(approved_items)) {
      for (const item of approved_items) {
        await updateOne(
          'internal_order_items',
          { approved_qty: item.approved_qty },
          'id = $1 AND internal_order_id = $2',
          [item.id, id]
        );
      }
    }

    // Tier 1A approving directly => skip the pending_tier1a step, go straight to approved
    const isTier1A = tierLevel === 11;
    const nextStatus = isTier1A ? 'approved' : (order.requires_tier1a_approval ? 'pending_tier1a' : 'approved');

    const updatePayload = {
      status: nextStatus,
      approved_by_tier1: userId,
      tier1_approved_at: new Date().toISOString(),
      internal_notes: notes,
      updated_at: new Date().toISOString()
    };
    if (isTier1A) {
      updatePayload.approved_by_tier1a = userId;
      updatePayload.tier1a_approved_at = new Date().toISOString();
    }

    const { data, error } = await updateOne(
      'internal_orders',
      updatePayload,
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    if (nextStatus === 'approved') {
      await notifyWarehouseStaff(
        companyId,
        order.fulfilling_location_id,
        `Order ${order.order_number} approved and ready for processing`,
        `/tier6/dashboard?orderId=${id}`
      );
      if (!isTier1A) {
        await notifyInternalOrderAudience({
          companyId,
          message: `Branch order ${order.order_number} approved by Tier 1 — sent to warehouse`,
          targetTierLevels: [11],
          actionLink: `/tier1a/inventory?tab=internal-orders&orderId=${id}`,
        });
      }
    } else {
      await notifyInternalOrderAudience({
        companyId,
        message: `Order ${order.order_number} requires Tier 1A approval`,
        targetTierLevels: [11],
        actionLink: `/tier1a/inventory?tab=approvals`,
        severity: SEVERITY.HIGH,
      });
    }

    res.json({
      success: true,
      message: nextStatus === 'approved' 
        ? "Order approved and sent to warehouse" 
        : "Order sent to Tier 1A for final approval",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in approveInternalOrderTier1:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to approve order",
      error: err.message 
    });
  }
};

// 📌 Approve internal order (Tier 1A - final approval before warehouse)
exports.approveInternalOrderTier1a = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { notes, approved_items } = req.body;

    if (tierLevel !== 11) {
      return res.status(403).json({
        success: false,
        message: "Only Tier 1A can approve at this stage"
      });
    }

    const { data: order } = await queryOne(
      `SELECT status, order_number, fulfilling_location_id, requesting_location_id
       FROM internal_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!order || order.status !== 'pending_tier1a') {
      return res.status(400).json({
        success: false,
        message: "Order is not pending Tier 1A approval"
      });
    }

    if (approved_items && Array.isArray(approved_items)) {
      for (const item of approved_items) {
        await updateOne(
          'internal_order_items',
          { approved_qty: item.approved_qty },
          'id = $1 AND internal_order_id = $2',
          [item.id, id]
        );
      }
    }

    const { data, error } = await updateOne(
      'internal_orders',
      {
        status: 'approved',
        approved_by_tier1a: userId,
        tier1a_approved_at: new Date().toISOString(),
        internal_notes: notes,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    await notifyWarehouseStaff(
      companyId,
      order.fulfilling_location_id,
      `Branch order ${order.order_number} approved and ready for processing`,
      `/tier6/dashboard?orderId=${id}`
    );

    await notifyInternalOrderAudience({
      companyId,
      message: `Branch order ${order.order_number} has been approved`,
      targetTierLevels: [1, 2],
      actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${id}`,
    });
    await notifyRequestingBranchManagers(
      companyId,
      order.requesting_location_id,
      `Your branch order ${order.order_number} has been approved`,
      `/tier3/inventory?tab=internal-orders&orderId=${id}`
    );

    res.json({
      success: true,
      message: "Branch order approved and sent to warehouse",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in approveInternalOrderTier1a:", err);
    res.status(500).json({
      success: false,
      message: "Failed to approve order",
      error: err.message
    });
  }
};

// 📌 Process order (Warehouse - pack items)
exports.processInternalOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { packed_items, notes } = req.body;

    if (tierLevel !== 6 && tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only warehouse staff can process orders"
      });
    }

    const { data: order } = await queryOne(
      `SELECT status, order_number, requesting_location_id
       FROM internal_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!order || !['approved', 'processing'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Order cannot be processed"
      });
    }

    const { data: orderLines } = await query(
      `SELECT id, sku_id, requested_qty, approved_qty, per_unit_conversion, per_unit_conversion_uom
       FROM internal_order_items WHERE internal_order_id = $1`,
      [id]
    );

    const lineSkuIds = [...new Set((orderLines || []).map((l) => l.sku_id).filter(Boolean))];
    const { data: skuRowsForProcess } = lineSkuIds.length
      ? await query(
          `SELECT id, code, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
           FROM skus WHERE company_id = $1 AND id = ANY($2::uuid[])`,
          [companyId, lineSkuIds]
        )
      : { data: [] };
    const skuProcessMap = {};
    (skuRowsForProcess || []).forEach((s) => { skuProcessMap[s.id] = s; });

    const packedById = {};
    if (packed_items && Array.isArray(packed_items)) {
      packed_items.forEach((p) => { packedById[p.id] = p; });
    }

    for (const line of orderLines || []) {
      const packedOverride = packedById[line.id] || {};
      const skuRow = skuProcessMap[line.sku_id];
      const perUnitResolved = resolvePerUnitConversion(skuRow, { ...line, ...packedOverride });
      const patch = {
        ...buildPerUnitConversionFields(perUnitResolved),
      };
      if (packedOverride.packed_qty != null) {
        patch.packed_qty = parseFloat(packedOverride.packed_qty);
      }
      await updateOne(
        'internal_order_items',
        patch,
        'id = $1 AND internal_order_id = $2',
        [line.id, id]
      );
    }

    const { data, error } = await updateOne(
      'internal_orders',
      {
        status: 'packed',
        packed_by: userId,
        packed_at: new Date().toISOString(),
        internal_notes: notes,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    await notifyInternalOrderAudience({
      companyId,
      message: `Order ${order.order_number} has been packed and is ready for shipping`,
      targetTierLevels: [1, 2],
      actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${id}`,
    });
    await notifyRequestingBranchManagers(
      companyId,
      order.requesting_location_id,
      `Your order ${order.order_number} has been packed at the warehouse`,
      `/tier3/inventory?tab=internal-orders&orderId=${id}`
    );

    res.json({
      success: true,
      message: "Order packed and ready for shipping",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in processInternalOrder:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to process order",
      error: err.message 
    });
  }
};

// 📌 Ship order (Warehouse)
exports.shipInternalOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { tracking_number, shipped_items, notes } = req.body;

    if (tierLevel !== 6 && tierLevel !== 1) {
      return res.status(403).json({
        success: false,
        message: "Only warehouse staff can ship orders"
      });
    }

    const { data: order } = await queryOne(
      `SELECT
        io.status,
        io.order_number,
        io.purchase_order_id,
        io.requesting_location_id,
        io.fulfilling_location_id,
        json_build_object('store_owner_email', rl.store_owner_email, 'name', rl.name) AS requesting_location,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', ioi.id, 'sku_id', ioi.sku_id, 'packed_qty', ioi.packed_qty, 'shipped_qty', ioi.shipped_qty
          ) ORDER BY ioi.id)
          FROM internal_order_items ioi WHERE ioi.internal_order_id = io.id),
          '[]'::json
        ) AS internal_order_items
       FROM internal_orders io
       LEFT JOIN locations rl ON rl.id = io.requesting_location_id
       WHERE io.id = $1 AND io.company_id = $2`,
      [id, companyId]
    );

    if (!order || order.status !== 'packed') {
      return res.status(400).json({
        success: false,
        message: "Order must be packed before shipping"
      });
    }

    const warehouseLocationId = order.fulfilling_location_id;
    const poLinkedOrder = !!order.purchase_order_id;

    // Update shipped quantities
    if (shipped_items && Array.isArray(shipped_items)) {
      for (const item of shipped_items) {
        await updateOne(
          'internal_order_items',
          { shipped_qty: item.shipped_qty },
          'id = $1 AND internal_order_id = $2',
          [item.id, id]
        );
      }
    }

    // PO-linked branch orders ship directly from PO allocation — do not deduct warehouse stock.
    const itemsToDeduct = poLinkedOrder
      ? []
      : (shipped_items && shipped_items.length > 0
        ? shipped_items
        : (order.internal_order_items || []).map(i => ({
            sku_id: i.sku_id,
            shipped_qty: i.packed_qty || i.shipped_qty || 0
          })));

    for (const item of itemsToDeduct) {
      const shippedQty = parseFloat(item.shipped_qty || 0);
      if (shippedQty <= 0) continue;

      const skuId = item.sku_id;
      if (!skuId) {
        const { data: orderItem } = await queryOne(
          `SELECT sku_id FROM internal_order_items WHERE id = $1`,
          [item.id]
        );
        if (!orderItem) continue;
        item.sku_id = orderItem.sku_id;
      }

      const { data: warehouseStock } = await queryOne(
        `SELECT id, on_hand FROM stock
         WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
        [companyId, warehouseLocationId, item.sku_id]
      );

      if (warehouseStock) {
        const newOnHand = Math.max(0, parseFloat(warehouseStock.on_hand) - shippedQty);
        await updateOne(
          'stock',
          { on_hand: newOnHand },
          'id = $1',
          [warehouseStock.id]
        );

        await insert('stock_txns', {
          company_id: companyId,
          location_id: warehouseLocationId,
          sku_id: item.sku_id,
          qty: -shippedQty,
          reason: 'internal_order_shipped',
          ref_id: id,
          meta: { order_number: order.order_number, shipped_to: order.requesting_location_id }
        });
      }
    }

    const { data, error } = await updateOne(
      'internal_orders',
      {
        status: 'shipped',
        shipped_by: userId,
        shipped_at: new Date().toISOString(),
        tracking_number,
        internal_notes: notes,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    const trackingSuffix = tracking_number ? ` (Tracking: ${tracking_number})` : "";
    await notifyInternalOrderAudience({
      companyId,
      message: `Order ${order.order_number} has been shipped from warehouse${trackingSuffix}`,
      targetTierLevels: [1, 2],
      actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${id}`,
    });
    await notifyRequestingBranchManagers(
      companyId,
      order.requesting_location_id,
      `Your order ${order.order_number} has been shipped${trackingSuffix}. Please confirm receipt when delivered.`,
      `/tier3/inventory?tab=internal-orders&orderId=${id}`
    );

    res.json({
      success: true,
      message: "Order shipped",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in shipInternalOrder:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to ship order",
      error: err.message 
    });
  }
};

// 📌 Receive order (Branch)
exports.receiveInternalOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel, locationId } = req.user;
    const { id } = req.params;
    const { received_items, receipt_file_path, notes } = req.body;

    const { data: order } = await queryOne(
      `SELECT
        io.status,
        io.order_number,
        io.requesting_location_id,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', ioi.id, 'sku_id', ioi.sku_id, 'shipped_qty', ioi.shipped_qty
          ) ORDER BY ioi.id)
          FROM internal_order_items ioi WHERE ioi.internal_order_id = io.id),
          '[]'::json
        ) AS internal_order_items
       FROM internal_orders io
       WHERE io.id = $1 AND io.company_id = $2`,
      [id, companyId]
    );

    if (!order || !['shipped', 'delivered'].includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Order must be shipped before receiving"
      });
    }

    // Verify user's location matches requesting location (for T3)
    if (tierLevel === 3 && order.requesting_location_id !== locationId) {
      return res.status(403).json({
        success: false,
        message: "You can only receive orders for your location"
      });
    }

    // Build items to process: use received_items from request, or fall back to order's shipped items
    const orderItemMap = {};
    (order.internal_order_items || []).forEach(oi => { orderItemMap[oi.id] = oi; });

    let itemsToProcess = [];
    if (received_items && Array.isArray(received_items) && received_items.length > 0) {
      itemsToProcess = received_items.map(item => ({
        id: item.id,
        sku_id: item.sku_id || orderItemMap[item.id]?.sku_id,
        received_qty: item.received_qty
      }));
    } else {
      itemsToProcess = (order.internal_order_items || []).map(oi => ({
        id: oi.id,
        sku_id: oi.sku_id,
        received_qty: oi.shipped_qty || 0
      }));
    }

    for (const item of itemsToProcess) {
      await updateOne(
        'internal_order_items',
        { received_qty: item.received_qty },
        'id = $1 AND internal_order_id = $2',
        [item.id, id]
      );

      const receivedQty = parseFloat(item.received_qty) || 0;
      if (receivedQty > 0 && item.sku_id) {
        const { data: stockRecord } = await queryOne(
          `SELECT id, on_hand FROM stock
           WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
          [companyId, order.requesting_location_id, item.sku_id]
        );

        if (stockRecord) {
          await updateOne(
            'stock',
            { on_hand: parseFloat(stockRecord.on_hand) + receivedQty },
            'id = $1',
            [stockRecord.id]
          );
        } else {
          await insert('stock', {
            company_id: companyId,
            location_id: order.requesting_location_id,
            sku_id: item.sku_id,
            on_hand: receivedQty,
            reserved: 0
          });
        }

        await insert('stock_txns', {
          company_id: companyId,
          location_id: order.requesting_location_id,
          sku_id: item.sku_id,
          qty: receivedQty,
          reason: 'internal_order_received',
          ref_id: id,
          meta: {
            order_number: order.order_number,
            received_by: userId,
          }
        });
      }
    }

    const { data, error } = await updateOne(
      'internal_orders',
      {
        status: 'received',
        received_by: userId,
        received_at: new Date().toISOString(),
        actual_delivery_date: new Date().toISOString().split('T')[0],
        notes,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    await notifyInternalOrderAudience({
      companyId,
      message: `Order ${order.order_number} has been received and stock updated at the location`,
      targetTierLevels: [1, 2],
      actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${id}`,
    });

    res.json({
      success: true,
      message: "Order received and stock updated",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in receiveInternalOrder:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to receive order",
      error: err.message 
    });
  }
};

// 📌 Send receipt (Warehouse to Branch)
exports.sendOrderReceipt = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    const includeWhReceipt = await ioItemsHasAddedByWarehouseColumn();
    const order = await fetchInternalOrderById(
      id,
      companyId,
      buildSendReceiptOrderSelect,
      includeWhReceipt
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    // Build receipt summary with per-SKU discount, tax, and totals
    let subtotalBeforeDiscount = 0;
    let totalDiscountAmount = 0;
    let totalTaxAmount = 0;
    const itemsSummary = (order.internal_order_items || []).map(item => {
      const qty = Number(item.shipped_qty || 0);
      const rate = Number(item.unit_cost || 0);
      const { type: discType, value: discValue } = resolveLineDiscount(item, {
        [item.sku_id]: item.skus?.discount_percent,
      });
      const taxRate = Number(item.skus?.tax_rate || 0) || 0;
      const pricing = calcLinePricingWithDiscount({
        qty,
        unitCost: rate,
        discountType: discType,
        discountValue: discValue,
        taxRatePct: taxRate,
      });
      subtotalBeforeDiscount += pricing.lineBefore;
      totalDiscountAmount += pricing.discountAmt;
      totalTaxAmount += pricing.taxAmt;
      return {
        sku_code: item.skus?.code,
        item_name: item.skus?.name,
        qty,
        rate,
        discount_percent: discType === 'percent' ? discValue : 0,
        discount_type: discType,
        discount_value: discValue,
        tax_rate: taxRate,
        tax_amount: Math.round(pricing.taxAmt * 100) / 100,
        line_total_before: Math.round(pricing.lineBefore * 100) / 100,
        line_discount: Math.round(pricing.discountAmt * 100) / 100,
        // Amount column = after discount, before tax (tax shown in summary)
        total: Math.round(pricing.lineAfterDiscount * 100) / 100
      };
    });
    const subtotalAfterDiscount = subtotalBeforeDiscount - totalDiscountAmount;
    const priorityCharge = Number(order.priority_charge || 0);
    const totalAmount =
      subtotalAfterDiscount +
      totalTaxAmount +
      Number(order.shipping_charges || 0) +
      Number(order.special_order_charges || 0) +
      priorityCharge;

    // Create receipt record (with discount + tax)
    const { data: receipt, error: receiptError } = await insert('order_receipts', {
      company_id: companyId,
      receipt_type: 'internal_order',
      reference_id: id,
      receipt_number: `RCP-${order.order_number}`,
      location_id: order.requesting_location_id,
      recipient_email: order.requesting_location?.store_owner_email,
      recipient_name: order.requesting_location?.name,
      items_summary: itemsSummary,
      subtotal: Math.round(subtotalBeforeDiscount * 100) / 100,
      discount_amount: Math.round(totalDiscountAmount * 100) / 100,
      tax_amount: Math.round(totalTaxAmount * 100) / 100,
      shipping_charges: order.shipping_charges,
      other_charges: order.special_order_charges,
      priority_charge: priorityCharge,
      total_amount: Math.round(totalAmount * 100) / 100,
      sent_at: new Date().toISOString(),
      sent_by: userId
    });

    if (receiptError) throw receiptError;

    // Update order
    await updateOne(
      'internal_orders',
      {
        receipt_sent: true,
        receipt_sent_at: new Date().toISOString(),
        receipt_email: order.requesting_location?.store_owner_email,
        updated_at: new Date().toISOString()
      },
      'id = $1',
      [id]
    );

    // TODO: Send actual email with receipt details

    res.json({
      success: true,
      message: "Receipt sent successfully",
      receipt
    });
  } catch (err) {
    console.error("Error in sendOrderReceipt:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to send receipt",
      error: err.message 
    });
  }
};

// 📌 Get receipt/bill for an internal order (for Tier 1 Bill button)
exports.getOrderReceipt = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id } = req.params;

    const { data: receipt, error } = await queryMaybeOne(
      `SELECT * FROM order_receipts
       WHERE company_id = $1 AND receipt_type = $2 AND reference_id = $3
       ORDER BY sent_at DESC
       LIMIT 1`,
      [companyId, 'internal_order', id]
    );

    if (error) throw error;

    if (!receipt) {
      return res.status(404).json({
        success: false,
        message: "No receipt/bill found for this order. Receipt is created when the warehouse sends the bill after shipping."
      });
    }

    const includeWhGetRcpt = await ioItemsHasAddedByWarehouseColumn();
    const { data: internal_order, error: orderFetchError } = await queryMaybeOne(
      `SELECT ${buildInternalOrderFullSelect(includeWhGetRcpt)} ${IO_FROM_JOINS}
       WHERE io.id = $1 AND io.company_id = $2`,
      [id, companyId]
    );

    if (orderFetchError) {
      console.error("getOrderReceipt: order fetch", orderFetchError);
    }

    let orderForAcl = internal_order;
    if (!orderForAcl && (tierLevel === 3 || tierLevel === 6)) {
      const { data: aclRow } = await queryMaybeOne(
        `SELECT requesting_location_id, fulfilling_location_id FROM internal_orders
         WHERE id = $1 AND company_id = $2`,
        [id, companyId]
      );
      orderForAcl = aclRow;
    }

    if (orderForAcl) {
      if (tierLevel === 3 && orderForAcl.requesting_location_id !== locationId) {
        return res.status(403).json({
          success: false,
          message: "You can only view receipts for your location's orders",
        });
      }
      if (tierLevel === 6 && orderForAcl.fulfilling_location_id !== locationId) {
        return res.status(403).json({
          success: false,
          message: "You can only view receipts for orders fulfilled by your warehouse",
        });
      }
    }

    res.json({
      success: true,
      receipt,
      internal_order: internal_order || null,
    });
  } catch (err) {
    console.error("Error in getOrderReceipt:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch receipt",
      error: err.message
    });
  }
};

// 📌 Get internal order statistics
exports.getInternalOrderStats = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;

    const parts = ["company_id = $1"];
    const params = [companyId];

    if (tierLevel === 3) {
      params.push(locationId);
      parts.push(`requesting_location_id = $${params.length}`);
    } else if (tierLevel === 6) {
      params.push(locationId);
      parts.push(`fulfilling_location_id = $${params.length}`);
    }

    const { data: orders } = await query(
      `SELECT status, total_amount FROM internal_orders WHERE ${parts.join(" AND ")}`,
      params
    );

    const stats = {
      draft: 0,
      pending_approval: 0,
      approved: 0,
      processing: 0,
      shipped: 0,
      received: 0,
      total_value: 0
    };

    (orders || []).forEach(order => {
      if (order.status === 'draft') stats.draft++;
      else if (['pending_tier2', 'pending_tier1', 'pending_tier1a', 'submitted'].includes(order.status)) stats.pending_approval++;
      else if (order.status === 'approved') stats.approved++;
      else if (['processing', 'packed'].includes(order.status)) stats.processing++;
      else if (order.status === 'shipped') stats.shipped++;
      else if (['received', 'completed'].includes(order.status)) stats.received++;
      
      stats.total_value += order.total_amount || 0;
    });

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getInternalOrderStats:", err);
    // Handle table not existing yet (migration not run)
    if (err.code === '42P01' || err.code === 'PGRST205' || err.message?.includes('internal_orders')) {
      return res.json({
        success: true,
        stats: { draft: 0, pending_approval: 0, approved: 0, processing: 0, shipped: 0, received: 0, total_value: 0 },
        notice: 'Internal orders table not yet created. Please run the add_inventory_warehouse_features migration.'
      });
    }
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch statistics",
      error: err.message 
    });
  }
};

// 📌 Inventory check for a branch order (Warehouse checks stock availability)
exports.checkOrderInventory = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const includeWhInv = await ioItemsHasAddedByWarehouseColumn();
    const { data: order, error: orderError } = await queryOne(
      `SELECT ${buildCheckInventoryOrderSelect(includeWhInv)}
       FROM internal_orders io
       WHERE io.id = $1 AND io.company_id = $2`,
      [id, companyId]
    );

    if (orderError || !order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const warehouseLocationId = order.fulfilling_location_id || locationId;
    const skuIds = (order.internal_order_items || []).map(item => item.sku_id).filter(Boolean);

    if (skuIds.length === 0) {
      return res.json({ success: true, inventory_check: [], low_stock_skus: [] });
    }

    const { data: stockRecords } = await query(
      `SELECT sku_id, on_hand, reserved, min_stock_level FROM stock
       WHERE company_id = $1 AND location_id = $2 AND sku_id = ANY($3::uuid[])`,
      [companyId, warehouseLocationId, skuIds]
    );

    const stockMap = {};
    (stockRecords || []).forEach(s => { stockMap[s.sku_id] = s; });

    const poLinkedOrder = !!order.purchase_order_id;

    const inventoryCheck = (order.internal_order_items || []).map(item => {
      const stock = stockMap[item.sku_id] || { on_hand: 0, reserved: 0, min_stock_level: 0 };
      const available = (stock.on_hand || 0) - (stock.reserved || 0);
      const requiredQty = item.approved_qty || item.requested_qty || 0;
      const hasSufficient = poLinkedOrder ? true : available >= requiredQty;
      const shortfall = hasSufficient ? 0 : requiredQty - available;

      return {
        item_id: item.id,
        sku_id: item.sku_id,
        sku_code: item.skus?.code,
        sku_name: item.skus?.name,
        sku_category: item.skus?.category,
        requested_qty: item.requested_qty,
        approved_qty: item.approved_qty,
        added_by_warehouse: !!item.added_by_warehouse,
        warehouse_on_hand: stock.on_hand || 0,
        warehouse_reserved: stock.reserved || 0,
        warehouse_available: available,
        min_stock_level: stock.min_stock_level || 0,
        has_sufficient_stock: hasSufficient,
        shortfall
      };
    });

    const lowStockSkus = inventoryCheck.filter(i => !i.has_sufficient_stock);

    res.json({
      success: true,
      inventory_check: inventoryCheck,
      low_stock_skus: lowStockSkus,
      warehouse_location_id: warehouseLocationId,
      summary: {
        total_items: inventoryCheck.length,
        sufficient_count: inventoryCheck.filter(i => i.has_sufficient_stock).length,
        low_stock_count: lowStockSkus.length
      }
    });
  } catch (err) {
    console.error("Error in checkOrderInventory:", err);
    res.status(500).json({ success: false, message: "Failed to check inventory", error: err.message });
  }
};

// 📌 Reject internal order
exports.rejectInternalOrder = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;
    const { id } = req.params;
    const { reason } = req.body;

    if (![1, 2, 11].includes(tierLevel)) {
      return res.status(403).json({
        success: false,
        message: "Only approvers can reject orders"
      });
    }

    const { data: order } = await queryOne(
      `SELECT status, order_number, created_by, requesting_location_id, purchase_order_id
       FROM internal_orders WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found"
      });
    }

    if (order.purchase_order_id) {
      await releasePoBranchAllocationsForOrder(companyId, id);
    }

    const { data, error } = await updateOne(
      'internal_orders',
      {
        status: 'rejected',
        rejected_by: userId,
        rejected_at: new Date().toISOString(),
        rejection_reason: reason,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2',
      [id, companyId]
    );

    if (error) throw error;

    await notifyInternalOrderAudience({
      companyId,
      message: `Order ${order.order_number} has been rejected${reason ? ': ' + reason : ''}`,
      targetTierLevels: [1, 2],
      actionLink: `/tier1/inventory?tab=purchase-orders&orderId=${id}`,
      severity: SEVERITY.HIGH,
    });
    if (order.requesting_location_id) {
      await notifyRequestingBranchManagers(
        companyId,
        order.requesting_location_id,
        `Your branch order ${order.order_number} has been rejected${reason ? ': ' + reason : ''}`,
        `/tier3/inventory?tab=internal-orders&orderId=${id}`
      );
    }

    res.json({
      success: true,
      message: "Order rejected",
      internal_order: data
    });
  } catch (err) {
    console.error("Error in rejectInternalOrder:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to reject order",
      error: err.message 
    });
  }
};

/**
 * Generate Bill/Receipt PDF for an internal order (same visual style as invoice PDF)
 */
exports.getOrderReceiptPdf = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id } = req.params;

    const { data: receipt, error: receiptError } = await queryMaybeOne(
      `SELECT * FROM order_receipts
       WHERE company_id = $1 AND receipt_type = $2 AND reference_id = $3
       ORDER BY sent_at DESC
       LIMIT 1`,
      [companyId, 'internal_order', id]
    );

    if (receiptError) throw receiptError;
    if (!receipt) {
      return res.status(404).json({
        success: false,
        message: "No receipt/bill found for this order. Receipt is created when the warehouse sends the bill after shipping."
      });
    }

    if (tierLevel === 3 || tierLevel === 6) {
      const { data: aclRow } = await queryMaybeOne(
        `SELECT requesting_location_id, fulfilling_location_id FROM internal_orders
         WHERE id = $1 AND company_id = $2`,
        [id, companyId]
      );
      if (aclRow) {
        if (tierLevel === 3 && aclRow.requesting_location_id !== locationId) {
          return res.status(403).json({
            success: false,
            message: "You can only download receipts for your location's orders",
          });
        }
        if (tierLevel === 6 && aclRow.fulfilling_location_id !== locationId) {
          return res.status(403).json({
            success: false,
            message: "You can only download receipts for orders fulfilled by your warehouse",
          });
        }
      }
    }

    const { data: company, error: companyFetchError } = await queryMaybeOne(
      `SELECT id, name, logo_url, logo_file_name, logo_file_path, currency
       FROM companies WHERE id = $1`,
      [companyId]
    );
    if (companyFetchError) {
      console.error("getOrderReceiptPdf: company fetch error:", companyFetchError.message);
    }
    const companyDisplayName = getInvoiceStyleCompanyDisplayName(company);
    const pdfAuthorName = getInvoiceStylePdfAuthorName(company);
    const logoForPdf = await loadCompanyLogoForPdf(company, companyId);

    // Full internal order for addresses, tracking, and bill detail lines
    const { data: order } = await queryMaybeOne(
      `SELECT
        io.order_number,
        io.status,
        io.priority,
        io.created_at,
        io.tracking_number,
        io.notes,
        io.priority_charge,
        io.total_amount,
        json_build_object(
          'id', fl.id, 'name', fl.name, 'street_address', fl.street_address,
          'city', fl.city, 'state', fl.state, 'zip_code', fl.zip_code
        ) AS fulfilling_location,
        json_build_object(
          'id', rl.id, 'name', rl.name, 'street_address', rl.street_address,
          'city', rl.city, 'state', rl.state, 'zip_code', rl.zip_code
        ) AS requesting_location,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'sku_id', ioi.sku_id,
            'requested_qty', ioi.requested_qty,
            'approved_qty', ioi.approved_qty,
            'shipped_qty', ioi.shipped_qty,
            'unit_cost', ioi.unit_cost,
            'discount_percent', ioi.discount_percent,
            'discount_type', ioi.discount_type,
            'discount_value', ioi.discount_value,
            'skus', json_build_object(
              'code', sk.code,
              'discount_percent', sk.discount_percent,
              'tax_rate', sk.tax_rate
            )
          ) ORDER BY ioi.id)
          FROM internal_order_items ioi
          LEFT JOIN skus sk ON sk.id = ioi.sku_id
          WHERE ioi.internal_order_id = io.id),
          '[]'::json
        ) AS internal_order_items
       FROM internal_orders io
       LEFT JOIN locations fl ON fl.id = io.fulfilling_location_id
       LEFT JOIN locations rl ON rl.id = io.requesting_location_id
       WHERE io.id = $1 AND io.company_id = $2`,
      [id, companyId]
    );

    const warehouse = order?.fulfilling_location || null;
    const branch = order?.requesting_location || null;
    if (warehouse) {
      warehouse.address = warehouse.street_address || "";
      warehouse.pincode = warehouse.zip_code;
    }
    if (branch) {
      branch.address = branch.street_address || "";
      branch.pincode = branch.zip_code;
    }

    // Fallback: single location from receipt (destination) for header if no order
    let location = branch || null;
    if (!location && receipt.location_id) {
      const { data: locationData } = await queryOne(
        `SELECT id, name, street_address, city, state, zip_code FROM locations WHERE id = $1`,
        [receipt.location_id]
      );
      location = locationData;
      if (location) {
        location.address = location.street_address;
        location.pincode = location.zip_code;
      }
    }

    const primaryColor = "#FF7A00";
    const darkColor = "#1A1A1A";
    const grayColor = "#6B7280";
    const lightGrayColor = "#F9FAFB";
    const whiteColor = "#FFFFFF";
    const pageWidth = 595;
    const pageHeight = 842;
    const margin = 40;

    const doc = new PDFDocument({
      size: "A4",
      margin: 0,
      info: { Title: `Bill ${receipt.receipt_number}`, Author: pdfAuthorName }
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${(receipt.receipt_number || "bill").replace(/\s/g, "-")}.pdf"`);
    doc.pipe(res);

    // Header bar
    doc.rect(0, 0, pageWidth, 100).fillColor(primaryColor).fill();

    let logoX = margin;
    let logoY = 20;
    if (logoForPdf.path || logoForPdf.buffer) {
      try {
        doc.image(logoForPdf.path || logoForPdf.buffer, logoX, logoY, { width: 80, height: 60, fit: [80, 60] });
      } catch (err) {
        console.error("getOrderReceiptPdf: error embedding logo:", err.message);
      }
    }

    doc.fontSize(22).fillColor(whiteColor).font("Helvetica-Bold")
      .text(companyDisplayName, margin, 25, { align: "right", width: pageWidth - margin * 2 });
    if (location?.name) {
      doc.fontSize(12).fillColor(whiteColor).font("Helvetica")
        .text(location.name, margin, 52, { align: "right", width: pageWidth - margin * 2 });
    }
    const locationAddress = location?.address || "";
    const cityStatePin = [location?.city, location?.state, location?.pincode].filter(Boolean).join(", ");
    const fullAddress = [locationAddress, cityStatePin].filter(Boolean).join(", ");
    if (fullAddress) {
      doc.fontSize(9).fillColor("rgba(255,255,255,0.9)")
        .text(fullAddress, margin, 70, { align: "right", width: pageWidth - margin * 2 });
    }

    // Title + metadata box (stacked vertically so the title does not overlap the grey box)
    const titleY = 118;
    doc.fontSize(32).fillColor(primaryColor).font("Helvetica-Bold").text("BILL / RECEIPT", margin, titleY);

    const detailsBoxX = 300;
    const detailsBoxWidth = pageWidth - detailsBoxX - margin;
    const detailsTop = titleY + 34;
    const detailsH = 88;
    doc.rect(detailsBoxX, detailsTop, detailsBoxWidth, detailsH).fillColor(lightGrayColor).fill();

    let detailY = detailsTop + 5;
    doc.fontSize(9).fillColor(grayColor).font("Helvetica").text("Receipt #:", detailsBoxX + 10, detailY);
    doc.fillColor(darkColor).font("Helvetica-Bold").text(receipt.receipt_number || "—", detailsBoxX + 92, detailY, { width: detailsBoxWidth - 102 });

    detailY += 16;
    if (order?.order_number) {
      doc.fillColor(grayColor).font("Helvetica").text("Order #:", detailsBoxX + 10, detailY);
      doc.fillColor(darkColor).font("Helvetica-Bold").text(String(order.order_number), detailsBoxX + 92, detailY, { width: detailsBoxWidth - 102 });
      detailY += 16;
    }
    const sentDate = receipt.sent_at
      ? new Date(receipt.sent_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
      : "—";
    doc.fillColor(grayColor).font("Helvetica").text("Sent:", detailsBoxX + 10, detailY);
    doc.fillColor(darkColor).font("Helvetica").text(sentDate, detailsBoxX + 92, detailY, { width: detailsBoxWidth - 102 });

    detailY += 16;
    doc.fillColor(grayColor).font("Helvetica").text("Order ID:", detailsBoxX + 10, detailY);
    doc.fillColor(darkColor).font("Helvetica").fontSize(7).text(String(id), detailsBoxX + 92, detailY + 1, { width: detailsBoxWidth - 102 });
    doc.fontSize(9);

    let currentY = detailsTop + detailsH + 10;
    if (order) {
      const typeLine = formatInternalOrderType(order);
      const changesBlock = buildOrderChangesSummary(order);
      const createdStr = order.created_at
        ? new Date(order.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
        : "—";
      const trackStr = order.tracking_number ? String(order.tracking_number) : "—";
      doc.fontSize(9).fillColor(primaryColor).font("Helvetica-Bold").text("Order information", margin, currentY);
      currentY += 14;
      doc.fontSize(8).fillColor(grayColor).font("Helvetica").text("Status:", margin, currentY);
      doc.fillColor(darkColor).font("Helvetica-Bold").text(String(order.status || "—").replace(/_/g, " "), margin + 80, currentY, { width: pageWidth - margin * 2 - 80 });
      currentY += 14;
      doc.fillColor(grayColor).font("Helvetica").text("Priority:", margin, currentY);
      doc.fillColor(darkColor).font("Helvetica").text(String(order.priority || "—"), margin + 80, currentY, { width: pageWidth - margin * 2 - 80 });
      currentY += 14;
      doc.fillColor(grayColor).font("Helvetica").text("Created:", margin, currentY);
      doc.fillColor(darkColor).font("Helvetica").text(createdStr, margin + 80, currentY);
      currentY += 14;
      doc.fillColor(grayColor).font("Helvetica").text("Type:", margin, currentY);
      currentY += 11;
      doc.fillColor(darkColor).font("Helvetica").fontSize(7).text(typeLine, margin, currentY, { width: pageWidth - margin * 2, lineGap: 2 });
      currentY += 28;
      doc.fontSize(8).fillColor(grayColor).font("Helvetica").text("Shipping track ID:", margin, currentY);
      doc.fillColor(darkColor).font("Helvetica").text(trackStr, margin + 118, currentY, { width: pageWidth - margin * 2 - 118 });
      currentY += 14;
      doc.fillColor(grayColor).font("Helvetica").text("Order changes:", margin, currentY);
      currentY += 11;
      doc.fillColor(darkColor).font("Helvetica").fontSize(7).text(changesBlock, margin, currentY, { width: pageWidth - margin * 2, lineGap: 2 });
      const changeLines = Math.max(1, String(changesBlock).split("\n").length);
      currentY += Math.min(96, changeLines * 10 + 10);
    } else {
      currentY = detailsTop + detailsH + 14;
    }

    // From (Warehouse) to To (Location) — ASCII only (PDF standard fonts lack arrow glyphs)
    const flowBoxHeight = 62;
    const innerW = pageWidth - margin * 2;
    const flowGap = 26;
    const flowBoxW = (innerW - flowGap) / 2;
    const flowLeftX = margin;
    const flowRightX = margin + flowBoxW + flowGap;

    if (warehouse || branch) {
      doc.rect(flowLeftX, currentY - 3, flowBoxW, flowBoxHeight).fillColor(lightGrayColor).fill();
      doc.rect(flowRightX, currentY - 3, flowBoxW, flowBoxHeight).fillColor(lightGrayColor).fill();

      doc.fontSize(8).fillColor(primaryColor).font("Helvetica-Bold").text("FROM (Warehouse)", flowLeftX + 8, currentY);
      if (warehouse?.name) {
        doc.fontSize(10).fillColor(darkColor).font("Helvetica-Bold").text(warehouse.name, flowLeftX + 8, currentY + 13);
        const fromAddr = [warehouse.address, [warehouse.city, warehouse.state, warehouse.pincode].filter(Boolean).join(", ")].filter(Boolean).join(", ");
        if (fromAddr) doc.fontSize(8).fillColor(grayColor).font("Helvetica").text(fromAddr, flowLeftX + 8, currentY + 26, { width: flowBoxW - 14 });
      } else {
        doc.fontSize(9).fillColor(grayColor).font("Helvetica").text("—", flowLeftX + 8, currentY + 14);
      }

      doc.fontSize(9).fillColor(primaryColor).font("Helvetica-Bold")
        .text("to", flowLeftX + flowBoxW + 2, currentY + 22, { width: flowGap - 4, align: "center" });

      doc.fontSize(8).fillColor(primaryColor).font("Helvetica-Bold").text("TO (Branch / Location)", flowRightX + 8, currentY);
      if (branch?.name) {
        doc.fontSize(10).fillColor(darkColor).font("Helvetica-Bold").text(branch.name, flowRightX + 8, currentY + 13);
        const toAddr = [branch.address, [branch.city, branch.state, branch.pincode].filter(Boolean).join(", ")].filter(Boolean).join(", ");
        if (toAddr) doc.fontSize(8).fillColor(grayColor).font("Helvetica").text(toAddr, flowRightX + 8, currentY + 26, { width: flowBoxW - 14 });
      } else {
        doc.fontSize(9).fillColor(grayColor).font("Helvetica").text("—", flowRightX + 8, currentY + 14);
      }
      currentY += flowBoxHeight + 8;
    }

    // Items table
    currentY = currentY + 5;
    const tableX = margin;
    const tableWidth = pageWidth - margin * 2;
    // Sum must fit tableWidth - 2*pad (515 - 12 = 503)
    const colWidths = {
      idx: 16,
      sku: 44,
      item: 100,
      req: 22,
      appr: 22,
      qty: 22,
      rate: 44,
      discPct: 22,
      linePre: 40,
      discAmt: 36,
      total: 44
    };
    const headerH = 28;
    const pad = 6;

    const findOrderLineForReceiptSku = (skuCode) => {
      const lines = order?.internal_order_items || [];
      return lines.find((li) => (li.skus?.code || "") === (skuCode || ""));
    };

    doc.rect(tableX, currentY, tableWidth, headerH).fillColor(primaryColor).fill();
    doc.fontSize(6).fillColor(whiteColor).font("Helvetica-Bold");
    let colX = tableX + pad;
    doc.text("#", colX, currentY + 10, { width: colWidths.idx, align: "center" });
    colX += colWidths.idx;
    doc.text("SKU", colX, currentY + 10, { width: colWidths.sku });
    colX += colWidths.sku;
    doc.text("Item", colX, currentY + 10, { width: colWidths.item });
    colX += colWidths.item;
    doc.text("Req", colX, currentY + 10, { width: colWidths.req, align: "right" });
    colX += colWidths.req;
    doc.text("Appr", colX, currentY + 10, { width: colWidths.appr, align: "right" });
    colX += colWidths.appr;
    doc.text("Qty", colX, currentY + 10, { width: colWidths.qty, align: "center" });
    colX += colWidths.qty;
    doc.text("Rate", colX, currentY + 10, { width: colWidths.rate, align: "right" });
    colX += colWidths.rate;
    doc.text("Disc%", colX, currentY + 10, { width: colWidths.discPct, align: "right" });
    colX += colWidths.discPct;
    doc.text("Before", colX, currentY + 10, { width: colWidths.linePre, align: "right" });
    colX += colWidths.linePre;
    doc.text("Disc", colX, currentY + 10, { width: colWidths.discAmt, align: "right" });
    colX += colWidths.discAmt;
    doc.text("Amount", colX, currentY + 10, { width: colWidths.total - pad, align: "right" });
    currentY += headerH;

    const { formatCurrencyPdfSafe } = require("../../utils/countryConfig");
    const _cc = company?.currency || company?.settings?.currency || "INR";
    const fmtAmt = (n) => formatCurrencyPdfSafe(Number(n || 0), _cc);

    const items = receipt.items_summary || [];
    let isAlternate = false;
    const rowHeight = 28;
    let rowNum = 0;
    for (const item of items) {
      rowNum += 1;
      if (isAlternate) {
        doc.rect(tableX, currentY, tableWidth, rowHeight).fillColor(lightGrayColor).fill();
      }
      doc.fontSize(7).fillColor(darkColor).font("Helvetica");
      const itemName = item.item_name || "—";
      const skuCode = item.sku_code || "—";
      const qty = item.qty != null ? item.qty : 0;
      const rate = parseFloat(item.rate) || 0;
      const discType = item.discount_type === 'flat' ? 'flat' : 'percent';
      const discValue =
        item.discount_value != null && item.discount_value !== ''
          ? Number(item.discount_value)
          : (item.discount_percent != null ? Number(item.discount_percent) : 0);
      const linePre = item.line_total_before != null ? Number(item.line_total_before) : qty * rate;
      const disc = item.line_discount != null ? Number(item.line_discount) : 0;
      const total = item.total != null ? Number(item.total) : linePre - disc;
      const discLabel =
        disc > 0
          ? (discType === 'flat' ? fmtAmt(discValue) : `${discValue}%`)
          : '—';
      const oLine = findOrderLineForReceiptSku(skuCode);
      const reqQ = oLine?.requested_qty != null ? String(oLine.requested_qty) : "—";
      const apprQ =
        oLine?.approved_qty != null && oLine.approved_qty !== "" ? String(oLine.approved_qty) : "—";
      colX = tableX + pad;
      doc.text(String(rowNum), colX, currentY + 8, { width: colWidths.idx, align: "center" });
      colX += colWidths.idx;
      doc.text(String(skuCode).substring(0, 12), colX, currentY + 8, { width: colWidths.sku - 2 });
      colX += colWidths.sku;
      doc.text(itemName.substring(0, 22), colX, currentY + 8, { width: colWidths.item - 2 });
      colX += colWidths.item;
      doc.text(reqQ, colX, currentY + 8, { width: colWidths.req, align: "right" });
      colX += colWidths.req;
      doc.text(apprQ, colX, currentY + 8, { width: colWidths.appr, align: "right" });
      colX += colWidths.appr;
      doc.text(String(qty), colX, currentY + 8, { width: colWidths.qty, align: "center" });
      colX += colWidths.qty;
      doc.text(fmtAmt(rate), colX, currentY + 8, { width: colWidths.rate, align: "right" });
      colX += colWidths.rate;
      doc.text(discLabel, colX, currentY + 8, { width: colWidths.discPct, align: "right" });
      colX += colWidths.discPct;
      doc.text(fmtAmt(linePre), colX, currentY + 8, { width: colWidths.linePre, align: "right" });
      colX += colWidths.linePre;
      doc.text(disc > 0 ? fmtAmt(disc) : "—", colX, currentY + 8, { width: colWidths.discAmt, align: "right" });
      colX += colWidths.discAmt;
      doc.text(fmtAmt(total), colX, currentY + 8, { width: colWidths.total - pad, align: "right" });
      currentY += rowHeight;
      isAlternate = !isAlternate;
    }
    if (items.length === 0) {
      doc.fontSize(10).fillColor(grayColor).text("No items", tableX + 12, currentY + 6);
      currentY += rowHeight;
    }
    const tableEndY = currentY;

    doc.strokeColor("#E5E7EB").lineWidth(1).moveTo(tableX, tableEndY).lineTo(tableX + tableWidth, tableEndY).stroke();

    // Totals (full width of table)
    currentY = tableEndY + 14;
    const fmt = fmtAmt;
    const labelX = tableX + 12;
    const valueX = tableX + tableWidth - 12;
    const lineGap = 16;

    doc.fontSize(9).fillColor(grayColor).font("Helvetica").text("Subtotal (before line discounts):", labelX, currentY, { width: tableWidth - 140 });
    doc.fillColor(darkColor).text(fmt(receipt.subtotal), labelX, currentY, { width: tableWidth - 24, align: "right" });
    currentY += lineGap;

    if (receipt.discount_amount != null && Number(receipt.discount_amount) > 0) {
      doc.fillColor("#059669").font("Helvetica").text("Line discounts:", labelX, currentY, { width: tableWidth - 140 });
      doc.text(`-${fmt(receipt.discount_amount)}`, labelX, currentY, { width: tableWidth - 24, align: "right" });
      currentY += lineGap;
    }
    const afterLine =
      receipt.subtotal != null
        ? Number(receipt.subtotal) - Number(receipt.discount_amount || 0)
        : null;
    if (afterLine != null) {
      doc.fillColor(grayColor).font("Helvetica").text("Subtotal after line discounts:", labelX, currentY, { width: tableWidth - 140 });
      doc.fillColor(darkColor).text(fmt(afterLine), labelX, currentY, { width: tableWidth - 24, align: "right" });
      currentY += lineGap;
    }
    const taxAmt = getBillTaxAmountForPdf(receipt, order);
    if (taxAmt > 0) {
      doc.fillColor(grayColor).font("Helvetica").text("Tax:", labelX, currentY, { width: tableWidth - 140 });
      doc.fillColor(darkColor).text(`+${fmt(taxAmt)}`, labelX, currentY, { width: tableWidth - 24, align: "right" });
      currentY += lineGap;
    }
    const delivery = getBillDeliveryChargesForPdf(receipt, order);
    if (delivery.total > 0) {
      doc.fillColor(grayColor).font("Helvetica").text("Delivery charges:", labelX, currentY, { width: tableWidth - 140 });
      doc.fillColor(primaryColor).font("Helvetica-Bold").text(`+${fmt(delivery.total)}`, labelX, currentY, { width: tableWidth - 24, align: "right" });
      currentY += lineGap;
      doc.fontSize(7).fillColor(grayColor).font("Helvetica")
        .text("Includes shipping, special order fees & priority surcharge (if any).", labelX, currentY, { width: tableWidth - 40 });
      currentY += 12;
    }

    const computedGrand =
      afterLine != null
        ? Math.round((afterLine + taxAmt + delivery.total) * 100) / 100
        : null;
    const storedGrand =
      order?.total_amount != null && order.total_amount !== ""
        ? Number(order.total_amount)
        : Number(receipt.total_amount || 0);
    // Prefer computed so legacy receipts (tax omitted from stored total) still show correct grand total
    const pdfGrandTotal = computedGrand != null ? computedGrand : storedGrand;

    currentY += 4;
    doc.rect(tableX, currentY, tableWidth, 28).fillColor(primaryColor).fill();
    doc.fontSize(11).fillColor(whiteColor).font("Helvetica-Bold")
      .text("GRAND TOTAL:", labelX, currentY + 8, { width: 120 });
    doc.text(fmt(pdfGrandTotal), labelX, currentY + 8, { width: tableWidth - 24, align: "right" });
    currentY += 40;

    const footerY = pageHeight - 50;
    doc.rect(0, footerY, pageWidth, 50).fillColor(primaryColor).fill();
    doc.fontSize(10).fillColor(whiteColor).font("Helvetica-Bold")
      .text("Thank you for your business!", margin, footerY + 12, { align: "center", width: pageWidth - margin * 2 });
    doc.fontSize(8).font("Helvetica")
      .text(`Generated on ${new Date().toLocaleString("en-IN")}`, margin, footerY + 28, { align: "center", width: pageWidth - margin * 2 });

    doc.end();
  } catch (err) {
    console.error("Error in getOrderReceiptPdf:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate bill PDF",
      error: err.message
    });
  }
};

// Get active priority pricing for a warehouse (used by branches when creating orders)
exports.getWarehousePriorityPricing = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { warehouse_id } = req.params;

    const { data, error } = await query(
      `SELECT * FROM order_priority_pricing
       WHERE company_id = $1 AND warehouse_location_id = $2 AND is_active = true
       ORDER BY priority_key ASC`,
      [companyId, warehouse_id]
    );

    if (error) throw error;

    res.json({ success: true, pricing: data || [] });
  } catch (err) {
    console.error("Error fetching warehouse priority pricing:", err);
    res.status(500).json({ success: false, message: "Failed to fetch priority pricing" });
  }
};

/**
 * Tier 6 — add a line item to an internal order before packing (updates totals on same order).
 */
exports.warehouseAddInternalOrderItem = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id: orderId } = req.params;
    const { sku_id, requested_qty, unit_cost: bodyUnitCost, approved_qty, discount_percent: bodyDiscountPercent } = req.body;

    if (tierLevel !== 6) {
      return res.status(403).json({ success: false, message: "Only warehouse staff can modify order lines" });
    }
    if (!sku_id) {
      return res.status(400).json({ success: false, message: "sku_id is required" });
    }
    const qty = Number(requested_qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ success: false, message: "requested_qty must be a positive number" });
    }

    const { data: order, error: orderErr } = await queryOne(
      `SELECT id, status, fulfilling_location_id, company_id FROM internal_orders
       WHERE id = $1 AND company_id = $2`,
      [orderId, companyId]
    );

    if (orderErr || !order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (order.fulfilling_location_id !== locationId) {
      return res.status(403).json({ success: false, message: "You can only edit orders for your warehouse" });
    }
    if (!WAREHOUSE_EDITABLE_LINE_STATUSES.includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Line items can only be changed while the order is approved or processing",
      });
    }

    const { data: sku, error: skuErr } = await queryOne(
      `SELECT id, code, cost, discount_percent, company_id, volume_per_unit, weight_per_unit,
              length_per_unit, per_unit_uom, unit_of_procurement
       FROM skus WHERE id = $1 AND company_id = $2`,
      [sku_id, companyId]
    );

    if (skuErr || !sku) {
      return res.status(400).json({ success: false, message: "Invalid SKU" });
    }

    const perUnitResolved = resolvePerUnitConversion(sku, req.body);

    let unitCost = bodyUnitCost != null && bodyUnitCost !== "" ? Number(bodyUnitCost) : Number(sku.cost || 0);
    if (!Number.isFinite(unitCost) || unitCost < 0) unitCost = 0;

    const approvedNum =
      approved_qty != null && approved_qty !== ""
        ? Number(approved_qty)
        : qty;
    const approvedFinal = Number.isFinite(approvedNum) && approvedNum >= 0 ? approvedNum : qty;

    const includeWhAdd = await ioItemsHasAddedByWarehouseColumn();
    const insertRow = {
      internal_order_id: orderId,
      sku_id,
      requested_qty: qty,
      approved_qty: approvedFinal,
      unit_cost: unitCost,
      ...resolveIoLineDiscountFields(
        {
          sku_id,
          discount_percent: bodyDiscountPercent,
          discount_type: req.body.discount_type,
          discount_value: req.body.discount_value,
        },
        { [sku_id]: sku.discount_percent }
      ),
      ...buildPerUnitConversionFields(perUnitResolved),
    };
    if (includeWhAdd) insertRow.added_by_warehouse = true;

    const { error: insErr } = await insert("internal_order_items", insertRow);

    if (insErr) throw insErr;

    await recalculateInternalOrderTotals(orderId, companyId);

    const full = await fetchInternalOrderById(
      orderId,
      companyId,
      buildInternalOrderFullSelect,
      includeWhAdd
    );

    res.json({ success: true, message: "Item added", internal_order: full });
  } catch (err) {
    console.error("warehouseAddInternalOrderItem:", err);
    res.status(500).json({ success: false, message: "Failed to add item", error: err.message });
  }
};

/**
 * Tier 6 — update quantities / unit cost on a line before packing.
 */
exports.warehousePatchInternalOrderItem = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id: orderId, itemId } = req.params;
    const { requested_qty, approved_qty, unit_cost } = req.body;

    if (tierLevel !== 6) {
      return res.status(403).json({ success: false, message: "Only warehouse staff can modify order lines" });
    }

    const hasAny =
      requested_qty !== undefined ||
      approved_qty !== undefined ||
      (unit_cost !== undefined && unit_cost !== "");
    if (!hasAny) {
      return res.status(400).json({ success: false, message: "No fields to update" });
    }

    const { data: order, error: orderErr } = await queryOne(
      `SELECT id, status, fulfilling_location_id FROM internal_orders
       WHERE id = $1 AND company_id = $2`,
      [orderId, companyId]
    );

    if (orderErr || !order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (order.fulfilling_location_id !== locationId) {
      return res.status(403).json({ success: false, message: "You can only edit orders for your warehouse" });
    }
    if (!WAREHOUSE_EDITABLE_LINE_STATUSES.includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Line items can only be changed while the order is approved or processing",
      });
    }

    const { data: line, error: lineErr } = await queryOne(
      `SELECT id, internal_order_id, sku_id FROM internal_order_items
       WHERE id = $1 AND internal_order_id = $2`,
      [itemId, orderId]
    );

    if (lineErr || !line) {
      return res.status(404).json({ success: false, message: "Line item not found" });
    }

    const { data: skuRow } = await queryMaybeOne(
      `SELECT id, code, volume_per_unit, weight_per_unit, length_per_unit, per_unit_uom, unit_of_procurement
       FROM skus WHERE id = $1 AND company_id = $2`,
      [line.sku_id, companyId]
    );

    const patch = {};
    if (requested_qty !== undefined) {
      const q = Number(requested_qty);
      if (!Number.isFinite(q) || q <= 0) {
        return res.status(400).json({ success: false, message: "requested_qty must be a positive number" });
      }
      patch.requested_qty = q;
    }
    if (approved_qty !== undefined) {
      if (approved_qty === null || approved_qty === "") {
        patch.approved_qty = null;
      } else {
        const a = Number(approved_qty);
        if (!Number.isFinite(a) || a < 0) {
          return res.status(400).json({ success: false, message: "approved_qty must be a non-negative number" });
        }
        patch.approved_qty = a;
      }
    }
    if (unit_cost !== undefined && unit_cost !== "") {
      const u = Number(unit_cost);
      if (!Number.isFinite(u) || u < 0) {
        return res.status(400).json({ success: false, message: "unit_cost must be a non-negative number" });
      }
      patch.unit_cost = u;
    }

    if (
      requested_qty !== undefined ||
      req.body.per_unit_conversion !== undefined
    ) {
      const perUnitResolved = resolvePerUnitConversion(skuRow, {
        ...line,
        ...req.body,
        requested_qty: patch.requested_qty ?? line.requested_qty,
      });
      Object.assign(patch, buildPerUnitConversionFields(perUnitResolved));
    }

    const { error: updErr } = await updateOne(
      "internal_order_items",
      patch,
      "id = $1",
      [itemId]
    );

    if (updErr) throw updErr;

    await recalculateInternalOrderTotals(orderId, companyId);

    const includeWhPatch = await ioItemsHasAddedByWarehouseColumn();
    const full = await fetchInternalOrderById(
      orderId,
      companyId,
      buildInternalOrderFullSelect,
      includeWhPatch
    );

    res.json({ success: true, message: "Line updated", internal_order: full });
  } catch (err) {
    console.error("warehousePatchInternalOrderItem:", err);
    res.status(500).json({ success: false, message: "Failed to update line", error: err.message });
  }
};

/**
 * Tier 6 — remove a line item (keeps at least one line on the order).
 */
exports.warehouseDeleteInternalOrderItem = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id: orderId, itemId } = req.params;

    if (tierLevel !== 6) {
      return res.status(403).json({ success: false, message: "Only warehouse staff can modify order lines" });
    }

    const { data: order, error: orderErr } = await queryOne(
      `SELECT id, status, fulfilling_location_id FROM internal_orders
       WHERE id = $1 AND company_id = $2`,
      [orderId, companyId]
    );

    if (orderErr || !order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (order.fulfilling_location_id !== locationId) {
      return res.status(403).json({ success: false, message: "You can only edit orders for your warehouse" });
    }
    if (!WAREHOUSE_EDITABLE_LINE_STATUSES.includes(order.status)) {
      return res.status(400).json({
        success: false,
        message: "Line items can only be changed while the order is approved or processing",
      });
    }

    const { data: lines, error: cntErr } = await query(
      `SELECT id FROM internal_order_items WHERE internal_order_id = $1`,
      [orderId]
    );

    if (cntErr) throw cntErr;
    if (!lines || lines.length <= 1) {
      return res.status(400).json({ success: false, message: "An order must keep at least one line item" });
    }

    const { data: line, error: lineErr } = await queryOne(
      `SELECT id FROM internal_order_items WHERE id = $1 AND internal_order_id = $2`,
      [itemId, orderId]
    );

    if (lineErr || !line) {
      return res.status(404).json({ success: false, message: "Line item not found" });
    }

    const { error: delErr } = await remove("internal_order_items", "id = $1", [itemId]);

    if (delErr) throw delErr;

    await recalculateInternalOrderTotals(orderId, companyId);

    const includeWhDel = await ioItemsHasAddedByWarehouseColumn();
    const full = await fetchInternalOrderById(
      orderId,
      companyId,
      buildInternalOrderFullSelect,
      includeWhDel
    );

    res.json({ success: true, message: "Line removed", internal_order: full });
  } catch (err) {
    console.error("warehouseDeleteInternalOrderItem:", err);
    res.status(500).json({ success: false, message: "Failed to remove line", error: err.message });
  }
};

/**
 * Tier 6 — persist per-line discount on order items (order-time snapshot; works in any status).
 */
exports.patchInternalOrderItemsPricing = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { id: orderId } = req.params;
    const { items } = req.body;

    if (tierLevel !== 6) {
      return res.status(403).json({ success: false, message: "Only warehouse staff can update order line pricing" });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "items array is required" });
    }

    const { data: order, error: orderErr } = await queryOne(
      `SELECT id, fulfilling_location_id FROM internal_orders
       WHERE id = $1 AND company_id = $2`,
      [orderId, companyId]
    );

    if (orderErr || !order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    if (order.fulfilling_location_id !== locationId) {
      return res.status(403).json({ success: false, message: "You can only edit orders for your warehouse" });
    }

    for (const row of items) {
      if (!row?.id) continue;
      const hasDiscount =
        (row.discount_value !== undefined && row.discount_value !== null && row.discount_value !== '') ||
        (row.discount_percent !== undefined && row.discount_percent !== null && row.discount_percent !== '');
      if (!hasDiscount && !row.discount_type) continue;

      const fields = resolveIoLineDiscountFields(
        {
          sku_id: row.sku_id,
          discount_type: row.discount_type,
          discount_value: row.discount_value,
          discount_percent: row.discount_percent,
        },
        {}
      );

      const { error: updErr } = await updateOne(
        "internal_order_items",
        fields,
        "id = $1 AND internal_order_id = $2",
        [row.id, orderId]
      );
      if (updErr) throw updErr;
    }

    const includeWh = await ioItemsHasAddedByWarehouseColumn();
    const full = await fetchInternalOrderById(
      orderId,
      companyId,
      buildInternalOrderFullSelect,
      includeWh
    );

    res.json({ success: true, message: "Line pricing saved", internal_order: full });
  } catch (err) {
    console.error("patchInternalOrderItemsPricing:", err);
    res.status(500).json({ success: false, message: "Failed to save line pricing", error: err.message });
  }
};
