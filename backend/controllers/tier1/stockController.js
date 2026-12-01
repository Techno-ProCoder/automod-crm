const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne } = require("../../utils/pg");
const notificationHelper = require("../../utils/notificationHelper");
const { normalizeUnitOfProcurement } = require("../../utils/skuUomHelper");

/** Stock Addon (Excel add-to-stock) is available to Tier 1, 1A, and 2 */
function canUseStockAddon(tierLevel) {
  const tier = Number(tierLevel);
  return tier === 1 || tier === 2 || tier === 11;
}

function stockAddonActorLabel(tierLevel, userName) {
  if (userName) return userName;
  const tier = Number(tierLevel);
  if (tier === 11) return "Tier 1A";
  if (tier === 2) return "Tier 2";
  return "Tier 1";
}

function normalizeSkuLookupKey(value) {
  return String(value || "").trim().toLowerCase();
}

function findSkuByCodeOrName(allSkus, skuCode, skuName) {
  const codeKey = normalizeSkuLookupKey(skuCode);
  const nameKey = normalizeSkuLookupKey(skuName);

  if (codeKey) {
    const byCode = (allSkus || []).find(
      (s) => normalizeSkuLookupKey(s.code) === codeKey
    );
    if (byCode) return { sku: byCode, matchedBy: "code" };
  }

  if (nameKey) {
    const byName = (allSkus || []).find(
      (s) => normalizeSkuLookupKey(s.name) === nameKey
    );
    if (byName) return { sku: byName, matchedBy: "name" };
  }

  return null;
}

const STOCK_LIST_SELECT = `
  s.*,
  json_build_object(
    'id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category,
    'reorder_point', sk.reorder_point, 'cost', sk.cost
  ) AS skus,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const STOCK_BY_LOCATION_SELECT = `
  s.*,
  json_build_object(
    'id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category,
    'brand', sk.brand, 'reorder_point', sk.reorder_point, 'cost', sk.cost
  ) AS skus,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const STOCK_TXN_HISTORY_SELECT = `
  t.*,
  json_build_object('code', sk.code, 'name', sk.name, 'category', sk.category) AS skus,
  json_build_object('name', l.name, 'branch_code', l.branch_code) AS locations`;

async function fetchSkuByCode(companyId, skuCode) {
  const trimmed = String(skuCode || "").trim();
  if (!trimmed) return null;

  const { data, error } = await queryMaybeOne(
    `SELECT id, code, name FROM skus WHERE company_id = $1 AND code = $2`,
    [companyId, trimmed]
  );

  if (error) throw error;
  if (data) return data;

  const codeKey = normalizeSkuLookupKey(trimmed);
  const { data: companySkus, error: listErr } = await query(
    `SELECT id, code, name FROM skus WHERE company_id = $1`,
    [companyId]
  );

  if (listErr) throw listErr;
  return (
    (companySkus || []).find(
      (s) => normalizeSkuLookupKey(s.code) === codeKey
    ) || null
  );
}

async function createSkuFromStockAddon(companyId, skuCode, skuName) {
  const code = String(skuCode || "").trim();
  const name = String(skuName || "").trim() || code;

  if (!code) {
    throw new Error("SKU code is required to create a new SKU");
  }

  const insertPayload = {
    company_id: companyId,
    code,
    name,
    category: "other",
    brand: null,
    description: null,
    attributes: {},
    cost: 0,
    reorder_point: 0,
    min_quantity_ordered: null,
    is_priority_item: false,
    consumption: "absolute",
    tax_type_id: null,
    tax_rate: 0,
    discount_percent: 0,
    unit_of_procurement: normalizeUnitOfProcurement("pieces"),
    volume_per_unit: null,
    weight_per_unit: null,
    length_per_unit: null,
    per_unit_uom: null,
  };

  const { data, error } = await insert("skus", insertPayload);

  if (error) {
    if (error.code === "23505") {
      const existing = await fetchSkuByCode(companyId, code);
      if (existing) return existing;
    }
    throw error;
  }

  return data;
}

async function resolveOrCreateSkuForStockAddon(companyId, skuCode, skuName, workingSkus) {
  const match = findSkuByCodeOrName(workingSkus, skuCode, skuName);
  if (match?.sku) {
    return { sku: match.sku, skuCreated: false, matchedBy: match.matchedBy };
  }

  const existing = await fetchSkuByCode(companyId, skuCode);
  if (existing) {
    return { sku: existing, skuCreated: false, matchedBy: "code" };
  }

  const created = await createSkuFromStockAddon(companyId, skuCode, skuName);
  return { sku: created, skuCreated: true, matchedBy: null };
}

async function bulkUpsertStockRows(rows) {
  if (!rows?.length) return { data: [], error: null };

  const keys = [
    "company_id",
    "location_id",
    "sku_id",
    "on_hand",
    "reserved",
    "last_counted_at",
  ];
  const values = [];
  const tuples = rows.map((row, ri) => {
    const ph = keys.map((_, ci) => `$${ri * keys.length + ci + 1}`).join(", ");
    keys.forEach((k) => values.push(row[k]));
    return `(${ph})`;
  });

  const sql = `
    INSERT INTO stock (${keys.join(", ")})
    VALUES ${tuples.join(", ")}
    ON CONFLICT (company_id, location_id, sku_id) DO UPDATE SET
      on_hand = EXCLUDED.on_hand,
      reserved = EXCLUDED.reserved,
      last_counted_at = EXCLUDED.last_counted_at
    RETURNING *`;

  return query(sql, values);
}

exports.getAllStock = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { location_id, sku_id, low_stock } = req.query;

    const parts = ["s.company_id = $1"];
    const params = [companyId];

    if (tierLevel === 3 || tierLevel === 4) {
      if (locationId) {
        params.push(locationId);
        parts.push(`s.location_id = $${params.length}`);
      }
    } else if (req.user.isScopedToLocation && req.user.locationId) {
      params.push(req.user.locationId);
      parts.push(`s.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      parts.push(`s.location_id = $${params.length}`);
    }
    if (sku_id) {
      params.push(sku_id);
      parts.push(`s.sku_id = $${params.length}`);
    }

    const { data, error } = await query(
      `SELECT ${STOCK_LIST_SELECT}
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE ${parts.join(" AND ")}
       ORDER BY s.last_counted_at DESC NULLS LAST`,
      params
    );

    if (error) throw error;

    let stock = data || [];

    if (low_stock === "true") {
      stock = stock.filter((item) => {
        const reorderPoint = item.skus?.reorder_point || 0;
        const available = (item.on_hand || 0) - (item.reserved || 0);
        return available <= reorderPoint;
      });
    }

    res.json({
      success: true,
      count: stock.length,
      stock,
    });
  } catch (err) {
    console.error("Error in getAllStock:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stock",
      error: err.message,
    });
  }
};

exports.getStockByLocation = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId: userLocationId } = req.user;
    const { locationId } = req.params;
    const { category, search } = req.query;

    if (tierLevel === 3 || tierLevel === 4) {
      if (String(locationId) !== String(userLocationId)) {
        return res.status(403).json({
          success: false,
          message: "You can only view stock for your assigned location",
        });
      }
    }

    const { data, error } = await query(
      `SELECT ${STOCK_BY_LOCATION_SELECT}
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE s.company_id = $1 AND s.location_id = $2`,
      [companyId, locationId]
    );

    if (error) throw error;

    let stock = data || [];

    if (category) {
      stock = stock.filter((item) => item.skus?.category === category);
    }
    if (search) {
      const searchLower = search.toLowerCase();
      stock = stock.filter(
        (item) =>
          item.skus?.code?.toLowerCase().includes(searchLower) ||
          item.skus?.name?.toLowerCase().includes(searchLower)
      );
    }

    res.json({
      success: true,
      count: stock.length,
      stock,
    });
  } catch (err) {
    console.error("Error in getStockByLocation:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stock by location",
      error: err.message,
    });
  }
};

exports.initializeStock = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { sku_id, location_id, on_hand } = req.body;

    if (!sku_id || !location_id) {
      return res.status(400).json({
        success: false,
        message: "SKU ID and Location ID are required",
      });
    }

    const { data: existingStock } = await queryOne(
      `SELECT id FROM stock
       WHERE company_id = $1 AND sku_id = $2 AND location_id = $3`,
      [companyId, sku_id, location_id]
    );

    if (existingStock) {
      return res.status(400).json({
        success: false,
        message: "Stock entry already exists for this SKU at this location",
      });
    }

    const { data, error } = await insert("stock", {
      company_id: companyId,
      location_id,
      sku_id,
      on_hand: on_hand || 0,
      reserved: 0,
      last_counted_at: new Date().toISOString(),
    });

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Stock initialized successfully",
      stock: data,
    });
  } catch (err) {
    console.error("Error in initializeStock:", err);
    res.status(500).json({
      success: false,
      message: "Failed to initialize stock",
      error: err.message,
    });
  }
};

exports.updateStock = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    // Tier 1 routes name this parameter stock_id; Tier 6's shared route names it id.
    const stock_id = req.params.stock_id || req.params.id;
    const { on_hand, reason, notes } = req.body;

    if (on_hand === undefined || on_hand === null) {
      return res.status(400).json({
        success: false,
        message: "on_hand quantity is required",
      });
    }

    const { data: currentStock, error: fetchError } = await queryOne(
      `SELECT s.*, json_build_object('code', sk.code, 'name', sk.name) AS skus
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       WHERE s.id = $1 AND s.company_id = $2`,
      [stock_id, companyId]
    );

    if (fetchError) throw fetchError;

    if (!currentStock) {
      return res.status(404).json({
        success: false,
        message: "Stock entry not found",
      });
    }

    const oldQuantity = currentStock.on_hand;
    const quantityDiff = on_hand - oldQuantity;

    const { data: updatedStock, error: updateError } = await updateOne(
      "stock",
      {
        on_hand,
        last_counted_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [stock_id, companyId]
    );

    if (updateError) throw updateError;

    const { error: txnError } = await insert("stock_txns", {
      company_id: companyId,
      sku_id: currentStock.sku_id,
      location_id: currentStock.location_id,
      qty: quantityDiff,
      reason: reason || "manual_adjustment",
      meta: {
        notes,
        old_qty: oldQuantity,
        new_qty: on_hand,
        updated_by: userId,
      },
    });

    if (txnError) {
      console.error("Error logging stock transaction:", txnError);
    }

    res.json({
      success: true,
      message: "Stock updated successfully",
      stock: updatedStock,
    });
  } catch (err) {
    console.error("Error in updateStock:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update stock",
      error: err.message,
    });
  }
};

const BULK_STOCK_UPSERT_CHUNK = 200;

exports.bulkUpdateStock = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel, locationId: userLocationId } = req.user;
    const { location_id, stock_updates, form_date } = req.body;

    if (!location_id || !stock_updates || !Array.isArray(stock_updates)) {
      return res.status(400).json({
        success: false,
        message: "Location ID and stock_updates array are required",
      });
    }

    // Tier 3/4 can only update stock for their assigned location
    if ((Number(tierLevel) === 3 || Number(tierLevel) === 4) && userLocationId) {
      if (String(location_id) !== String(userLocationId)) {
        return res.status(403).json({
          success: false,
          message: "You can only update stock for your assigned location",
        });
      }
    }

    const errors = [];
    const normalizedUpdates = [];

    for (const update of stock_updates) {
      const { sku_id, on_hand } = update;
      const parsedQty = parseFloat(on_hand);

      if (!sku_id || on_hand == null || Number.isNaN(parsedQty)) {
        errors.push({ sku_id, error: "Invalid sku_id or on_hand" });
        continue;
      }

      normalizedUpdates.push({ sku_id, on_hand: parsedQty });
    }

    if (normalizedUpdates.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid stock updates provided",
        failed: errors.length,
        errors: errors.length > 0 ? errors : undefined,
      });
    }

    const skuIds = normalizedUpdates.map((u) => u.sku_id);
    const countedAt = new Date().toISOString();

    const { data: existingRows, error: fetchError } = await query(
      `SELECT id, sku_id, on_hand, reserved FROM stock
       WHERE company_id = $1 AND location_id = $2 AND sku_id = ANY($3::uuid[])`,
      [companyId, location_id, skuIds]
    );

    if (fetchError) throw fetchError;

    const existingBySkuId = new Map(
      (existingRows || []).map((row) => [String(row.sku_id), row])
    );

    const upsertRows = [];
    const txnRows = [];

    for (const { sku_id, on_hand } of normalizedUpdates) {
      const existing = existingBySkuId.get(String(sku_id));
      const oldQty = existing?.on_hand ?? 0;
      const isExisting = Boolean(existing);

      upsertRows.push({
        company_id: companyId,
        location_id,
        sku_id,
        on_hand,
        reserved: existing?.reserved ?? 0,
        last_counted_at: countedAt,
      });

      txnRows.push({
        company_id: companyId,
        sku_id,
        location_id,
        qty: isExisting ? on_hand - oldQty : on_hand,
        reason: isExisting ? "monthly_inventory_update" : "monthly_inventory_initial",
        meta: isExisting
          ? { form_date, old_qty: oldQty, new_qty: on_hand, updated_by: userId }
          : { form_date, updated_by: userId },
      });
    }

    const results = [];

    for (let i = 0; i < upsertRows.length; i += BULK_STOCK_UPSERT_CHUNK) {
      const chunk = upsertRows.slice(i, i + BULK_STOCK_UPSERT_CHUNK);
      const { data, error } = await bulkUpsertStockRows(chunk);
      if (error) throw error;
      if (data) results.push(...data);
    }

    for (let i = 0; i < txnRows.length; i += BULK_STOCK_UPSERT_CHUNK) {
      const chunk = txnRows.slice(i, i + BULK_STOCK_UPSERT_CHUNK);
      const { error: txnError } = await insertMany("stock_txns", chunk);
      if (txnError) {
        console.error("Error logging bulk stock transactions:", txnError);
      }
    }

    res.json({
      success: errors.length === 0,
      message: `Bulk update completed. ${results.length} successful, ${errors.length} failed.`,
      updated: results.length,
      failed: errors.length,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    console.error("Error in bulkUpdateStock:", err);
    res.status(500).json({
      success: false,
      message: "Failed to bulk update stock",
      error: err.message,
    });
  }
};

async function enrichStockTxnRows(companyId, rows) {
  const poIds = [...new Set((rows || []).map((r) => r.po_id).filter(Boolean))];
  const shippedToIds = [
    ...new Set(
      (rows || [])
        .map((r) => r?.meta?.shipped_to)
        .filter((v) => v != null && v !== "")
        .map((v) => String(v))
    ),
  ];

  // Look up branch receiver for receive rows (legacy) and for shipped rows (warehouse history).
  const orderRefIds = [
    ...new Set(
      (rows || [])
        .filter(
          (r) =>
            r.ref_id &&
            (r.reason === "internal_order_shipped" ||
              (r.reason === "internal_order_received" &&
                r?.meta?.received_by == null))
        )
        .map((r) => String(r.ref_id))
    ),
  ];

  const vendorByPoId = {};
  if (poIds.length) {
    const { data: pos, error: poErr } = await query(
      `SELECT po.id, json_build_object('name', v.name) AS vendor
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.company_id = $1 AND po.id = ANY($2::uuid[])`,
      [companyId, poIds]
    );
    if (poErr) throw poErr;
    (pos || []).forEach((po) => {
      vendorByPoId[String(po.id)] = po?.vendor?.name || "";
    });
  }

  const locationById = {};
  if (shippedToIds.length) {
    const { data: locs, error: locErr } = await query(
      `SELECT id, name, branch_code FROM locations
       WHERE company_id = $1 AND id = ANY($2::uuid[])`,
      [companyId, shippedToIds]
    );
    if (locErr) throw locErr;
    (locs || []).forEach((l) => {
      const label =
        (l?.name || "Location") + (l?.branch_code ? ` (${l.branch_code})` : "");
      locationById[String(l.id)] = label;
    });
  }

  const receivedByByOrderId = {};
  if (orderRefIds.length) {
    const { data: orders, error: orderErr } = await query(
      `SELECT id, received_by FROM internal_orders
       WHERE company_id = $1 AND id = ANY($2::uuid[])`,
      [companyId, orderRefIds]
    );
    if (orderErr) throw orderErr;
    (orders || []).forEach((o) => {
      if (o.received_by != null) {
        receivedByByOrderId[String(o.id)] = o.received_by;
      }
    });
  }

  const userIds = [
    ...new Set(
      (rows || [])
        .flatMap((r) => {
          const ids = [];
          if (r?.meta?.updated_by != null) ids.push(r.meta.updated_by);
          if (r?.meta?.received_by != null) ids.push(r.meta.received_by);
          if (r?.meta?.adjusted_by != null) ids.push(r.meta.adjusted_by);
          if (
            (r.reason === "internal_order_received" ||
              r.reason === "internal_order_shipped") &&
            r.ref_id &&
            receivedByByOrderId[String(r.ref_id)] != null
          ) {
            ids.push(receivedByByOrderId[String(r.ref_id)]);
          }
          return ids;
        })
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id))
    ),
  ];

  const nameByUserId = {};
  if (userIds.length) {
    const { data: users, error: userErr } = await query(
      `SELECT id, name FROM users WHERE id = ANY($1::int[])`,
      [userIds]
    );
    if (userErr) throw userErr;
    (users || []).forEach((u) => {
      nameByUserId[String(u.id)] = u.name || "";
    });
  }

  return (rows || []).map((r) => {
    let display_reason = r.reason || "";
    if (r.reason === "po_received" || r.reason === "po_receipt") {
      const vName = vendorByPoId[String(r.po_id)] || "Vendor";
      display_reason = `PO Received from ${vName}`;
    } else if (r.reason === "internal_order_shipped") {
      const toId = r?.meta?.shipped_to != null ? String(r.meta.shipped_to) : "";
      const toName = (toId && locationById[toId]) || "Branch/Location";
      display_reason = `Order Shipped to ${toName}`;
    } else if (r.reason === "internal_order_received") {
      display_reason = "Received Order";
    } else if (r.reason === "stock_addon") {
      display_reason =
        r?.meta?.sku_created === true
          ? "Stock Addon — new SKU created"
          : "Stock Addon";
    } else if (r.reason === "monthly_inventory_update") {
      display_reason = "Stock Update";
    } else if (r.reason === "monthly_inventory_initial") {
      display_reason = "Initial Stock Update";
    } else if (r.reason === "manual_adjustment") {
      display_reason = "Stock Update";
    }

    // Warehouse shipped rows: show branch user who clicked Receive (when available).
    const actorId =
      r.reason === "internal_order_shipped" && r.ref_id
        ? receivedByByOrderId[String(r.ref_id)] ?? null
        : r?.meta?.updated_by ??
          r?.meta?.received_by ??
          r?.meta?.adjusted_by ??
          (r.reason === "internal_order_received" && r.ref_id
            ? receivedByByOrderId[String(r.ref_id)]
            : null);
    const user_name =
      r?.meta?.updated_by_name ||
      (actorId != null ? nameByUserId[String(actorId)] : "") ||
      "";

    return { ...r, display_reason, user_name };
  });
}

exports.enrichStockTxnRows = enrichStockTxnRows;

exports.bulkStockAddon = async (req, res) => {
  try {
    const { companyId, id: userId, tierLevel } = req.user;

    if (!canUseStockAddon(tierLevel)) {
      return res.status(403).json({
        success: false,
        message: "Stock addon is only available for Tier 1, Tier 1A, and Tier 2 users",
      });
    }

    const { location_id, stock_addons } = req.body;

    if (!location_id || !stock_addons || !Array.isArray(stock_addons)) {
      return res.status(400).json({
        success: false,
        message: "location_id and stock_addons array are required",
      });
    }

    const { data: location, error: locErr } = await queryOne(
      `SELECT id, name, branch_code FROM locations
       WHERE id = $1 AND company_id = $2`,
      [location_id, companyId]
    );

    if (locErr || !location) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    const { data: userRow } = await queryMaybeOne(
      `SELECT name FROM users WHERE id = $1`,
      [userId]
    );

    const nameFromUser = (userRow?.name || "").trim();
    const updatedByName = stockAddonActorLabel(tierLevel, nameFromUser);

    const { data: allSkus, error: skuErr } = await query(
      `SELECT id, code, name FROM skus WHERE company_id = $1`,
      [companyId]
    );

    if (skuErr) throw skuErr;

    const skuByCode = {};
    (allSkus || []).forEach((s) => {
      if (s.code) skuByCode[normalizeSkuLookupKey(s.code)] = s;
    });

    const errors = [];
    let totalAdded = 0;
    let skuCount = 0;
    let createdSkuCount = 0;
    const createdSkus = [];
    let workingSkus = [...(allSkus || [])];

    for (const item of stock_addons) {
      const skuCode = String(item.sku_code || item.code || "").trim();
      const skuName = String(item.sku_name || item.name || "").trim();
      const addQty = parseFloat(item.quantity);

      if (!skuCode || !Number.isFinite(addQty) || addQty <= 0) continue;

      let skuCreated = false;
      let matchedBy = null;
      let sku;

      try {
        const resolved = await resolveOrCreateSkuForStockAddon(
          companyId,
          skuCode,
          skuName,
          workingSkus
        );
        sku = resolved.sku;
        skuCreated = resolved.skuCreated;
        matchedBy = resolved.matchedBy;

        if (skuCreated) {
          createdSkuCount += 1;
          createdSkus.push({ code: sku.code, name: sku.name });
        }

        if (!workingSkus.some((s) => String(s.id) === String(sku.id))) {
          workingSkus.push(sku);
        }
        skuByCode[normalizeSkuLookupKey(sku.code)] = sku;
      } catch (createErr) {
        console.error("Stock addon SKU resolve/create failed:", createErr);
        errors.push({ sku_code: skuCode, error: createErr.message });
        continue;
      }

      try {
        const { data: existingStock } = await queryMaybeOne(
          `SELECT id, on_hand FROM stock
           WHERE company_id = $1 AND location_id = $2 AND sku_id = $3`,
          [companyId, location_id, sku.id]
        );

        const oldQty = existingStock?.on_hand || 0;
        const newQty = oldQty + addQty;

        if (existingStock) {
          const { error: updateError } = await updateOne(
            "stock",
            {
              on_hand: newQty,
              last_counted_at: new Date().toISOString(),
            },
            "id = $1",
            [existingStock.id]
          );

          if (updateError) throw updateError;
        } else {
          const { error: insertError } = await insert("stock", {
            company_id: companyId,
            location_id,
            sku_id: sku.id,
            on_hand: addQty,
            reserved: 0,
            last_counted_at: new Date().toISOString(),
          });

          if (insertError) throw insertError;
        }

        const { error: txnError } = await insert("stock_txns", {
          company_id: companyId,
          sku_id: sku.id,
          location_id,
          qty: addQty,
          reason: "stock_addon",
          meta: {
            old_qty: oldQty,
            new_qty: newQty,
            added_qty: addQty,
            updated_by: userId,
            updated_by_name: updatedByName,
            sku_code: sku.code,
            sku_name: sku.name,
            sku_created: skuCreated,
            matched_by: matchedBy,
          },
        });

        if (txnError) {
          console.error("Error logging stock addon transaction:", txnError);
        }

        totalAdded += addQty;
        skuCount += 1;
      } catch (err) {
        errors.push({ sku_code: skuCode, error: err.message });
      }
    }

    if (skuCount === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid stock updates found. Ensure quantities are greater than 0.",
        failed: errors.length,
        errors: errors.length > 0 ? errors : undefined,
      });
    }

    const locationLabel =
      (location.name || "Location") +
      (location.branch_code ? ` (${location.branch_code})` : "");

    try {
      await notificationHelper.notifyStockAddon(
        companyId,
        location_id,
        locationLabel,
        skuCount,
        totalAdded,
        updatedByName,
        createdSkuCount
      );
    } catch (notifErr) {
      console.warn("Stock addon notification failed:", notifErr?.message || notifErr);
    }

    const createdPart =
      createdSkuCount > 0 ? ` ${createdSkuCount} new SKU(s) created.` : "";

    res.json({
      success: skuCount > 0,
      message: `Stock addon completed. ${skuCount} SKU(s) updated, ${totalAdded} units added.${createdPart}${
        errors.length ? ` ${errors.length} row(s) could not be processed.` : ""
      }`,
      updated: skuCount,
      total_added: totalAdded,
      created_skus: createdSkuCount,
      created_sku_details: createdSkus.length > 0 ? createdSkus : undefined,
      failed: errors.length,
      errors: errors.length > 0 ? errors : undefined,
    });
  } catch (err) {
    console.error("Error in bulkStockAddon:", err);
    res.status(500).json({
      success: false,
      message: "Failed to process stock addon",
      error: err.message,
    });
  }
};

exports.getStockItemHistory = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId: userLocationId, isScopedToLocation } = req.user;
    const { stock_id } = req.params;
    const { limit = 50 } = req.query;

    const { data: stockItem, error: stockError } = await queryOne(
      `SELECT sku_id, location_id FROM stock WHERE id = $1 AND company_id = $2`,
      [stock_id, companyId]
    );

    if (stockError || !stockItem) {
      return res.status(404).json({
        success: false,
        message: "Stock item not found",
      });
    }

    if ((tierLevel === 3 || tierLevel === 4) && userLocationId) {
      if (String(stockItem.location_id) !== String(userLocationId)) {
        return res.status(403).json({
          success: false,
          message: "You can only view history for your assigned location",
        });
      }
    } else if (isScopedToLocation && req.user.locationId) {
      if (String(stockItem.location_id) !== String(req.user.locationId)) {
        return res.status(403).json({
          success: false,
          message: "You cannot view history for that location",
        });
      }
    }

    const { data: history, error } = await query(
      `SELECT * FROM stock_txns
       WHERE sku_id = $1 AND location_id = $2 AND company_id = $3
       ORDER BY created_at DESC
       LIMIT $4`,
      [stockItem.sku_id, stockItem.location_id, companyId, Number(limit)]
    );

    if (error) throw error;

    const enriched = await enrichStockTxnRows(companyId, history || []);

    res.json({
      success: true,
      history: enriched,
      count: enriched.length,
    });
  } catch (err) {
    console.error("Error in getStockItemHistory:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stock history",
      error: err.message,
    });
  }
};

exports.getStockHistory = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { sku_id, location_id, start_date, end_date, limit = 50 } = req.query;

    const parts = ["t.company_id = $1"];
    const params = [companyId];

    if ((tierLevel === 3 || tierLevel === 4) && locationId) {
      params.push(locationId);
      parts.push(`t.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      parts.push(`t.location_id = $${params.length}`);
    }
    if (sku_id) {
      params.push(sku_id);
      parts.push(`t.sku_id = $${params.length}`);
    }
    if (start_date) {
      params.push(start_date);
      parts.push(`t.created_at >= $${params.length}`);
    }
    if (end_date) {
      params.push(end_date);
      parts.push(`t.created_at <= $${params.length}`);
    }

    params.push(parseInt(limit, 10));

    const { data, error } = await query(
      `SELECT ${STOCK_TXN_HISTORY_SELECT}
       FROM stock_txns t
       LEFT JOIN skus sk ON sk.id = t.sku_id
       LEFT JOIN locations l ON l.id = t.location_id
       WHERE ${parts.join(" AND ")}
       ORDER BY t.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      transactions: data || [],
    });
  } catch (err) {
    console.error("Error in getStockHistory:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stock history",
      error: err.message,
    });
  }
};

exports.getLowStockAlerts = async (req, res) => {
  try {
    const { companyId, tierLevel, locationId } = req.user;
    const { location_id } = req.query;

    const parts = ["s.company_id = $1"];
    const params = [companyId];

    if ((tierLevel === 3 || tierLevel === 4) && locationId) {
      params.push(locationId);
      parts.push(`s.location_id = $${params.length}`);
    } else if (location_id) {
      params.push(location_id);
      parts.push(`s.location_id = $${params.length}`);
    }

    const { data, error } = await query(
      `SELECT ${STOCK_LIST_SELECT}
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const lowStock = (data || []).filter((item) => {
      const reorderPoint = item.skus?.reorder_point || 0;
      const available = (item.on_hand || 0) - (item.reserved || 0);
      return available <= reorderPoint;
    });

    res.json({
      success: true,
      count: lowStock.length,
      alerts: lowStock,
    });
  } catch (err) {
    console.error("Error in getLowStockAlerts:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch low stock alerts",
      error: err.message,
    });
  }
};
