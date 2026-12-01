const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove } = require('../../utils/pg');
const { enrichStockTxnRows } = require('../tier1/stockController');

const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' };

const STOCK_SKU_JSON = `
  json_build_object(
    'id', sk.id, 'code', sk.code, 'name', sk.name, 'brand', sk.brand,
    'category', sk.category, 'cost', sk.cost, 'consumption', sk.consumption,
    'tax_rate', sk.tax_rate, 'tax_type_id', sk.tax_type_id, 'discount_percent', sk.discount_percent
  ) AS sku`;

const STOCK_LIST_SELECT = `
  s.id, s.on_hand, s.reserved, s.min_stock_level, s.max_stock_level, s.last_counted_at,
  ${STOCK_SKU_JSON}`;

function sendNoStoreJson(res, payload) {
  Object.entries(NO_STORE).forEach(([k, v]) => res.setHeader(k, v));
  res.json(payload);
}

/** Warehouses this Tier-6 user may view (JWT location + staff primary + assigned_locations). */
async function tier6LoadStaffWarehouses(userId, companyId, jwtLocationId) {
  const allowed = new Set();
  if (jwtLocationId != null && jwtLocationId !== '') allowed.add(String(jwtLocationId));
  const { data: staffRow } = await queryMaybeOne(
    `SELECT location_id, assigned_locations FROM staff WHERE user_id = $1 AND company_id = $2`,
    [userId, companyId]
  );
  if (staffRow?.location_id) allowed.add(String(staffRow.location_id));
  if (Array.isArray(staffRow?.assigned_locations)) {
    staffRow.assigned_locations.forEach((lid) => {
      if (lid != null && lid !== '') allowed.add(String(lid));
    });
  }
  const idList = [...allowed].filter(Boolean);
  let locations = [];
  if (idList.length) {
    const { data: locs, error: locErr } = await query(
      `SELECT id, name, branch_code FROM locations WHERE company_id = $1 AND id = ANY($2::uuid[])`,
      [companyId, idList]
    );
    if (locErr) throw locErr;
    locations = locs || [];
  }
  locations.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  return { allowed, locations };
}

/** Picks warehouse for list/stats: explicit query if allowed, else JWT if allowed, else sole allowed id. */
function tier6ResolveViewLocationId(explicit, jwtLocationId, allowed) {
  if (explicit != null && explicit !== '' && allowed.has(String(explicit))) return String(explicit);
  if (jwtLocationId != null && jwtLocationId !== '' && allowed.has(String(jwtLocationId))) return String(jwtLocationId);
  if (allowed.size === 1) return [...allowed][0];
  return null;
}

// @desc    Warehouses this store owner may manage (for inventory UI selector)
// @route   GET /api/tier6/inventory/warehouses
// @access  Tier 6
exports.getInventoryWarehouses = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { allowed, locations } = await tier6LoadStaffWarehouses(userId, companyId, locationId);
    let defaultLocationId = tier6ResolveViewLocationId(null, locationId, allowed);
    if (!defaultLocationId && locations.length) defaultLocationId = String(locations[0].id);
    sendNoStoreJson(res, {
      success: true,
      locations,
      defaultLocationId
    });
  } catch (error) {
    console.error('Error fetching Tier 6 inventory warehouses:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to load warehouses',
      error: error.message
    });
  }
};

// @desc    Get inventory for assigned warehouse
// @route   GET /api/tier6/inventory
// @access  Tier 6 (Store Owner)
exports.getInventory = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { search, category, lowStock } = req.query;
    const raw = req.query.location_id;
    const explicit = Array.isArray(raw) ? raw[0] : raw;

    const { allowed } = await tier6LoadStaffWarehouses(userId, companyId, locationId);
    if (explicit != null && explicit !== '' && !allowed.has(String(explicit))) {
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to view inventory for that warehouse.'
      });
    }
    const viewLoc = tier6ResolveViewLocationId(explicit, locationId, allowed);
    if (!viewLoc) {
      return res.status(400).json({
        success: false,
        message:
          'Choose a warehouse (you have multiple). If none appear, ask an admin to set your staff primary or assigned locations.'
      });
    }

    const { data: stock, error } = await query(
      `SELECT ${STOCK_LIST_SELECT}
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       WHERE s.location_id = $1 AND s.company_id = $2`,
      [viewLoc, companyId]
    );

    if (error) throw error;

    let filtered = stock || [];

    if (search) {
      const searchLower = search.toLowerCase();
      filtered = filtered.filter(s =>
        s.sku?.name?.toLowerCase().includes(searchLower) ||
        s.sku?.code?.toLowerCase().includes(searchLower) ||
        s.sku?.brand?.toLowerCase().includes(searchLower)
      );
    }

    if (category) {
      filtered = filtered.filter(s => s.sku?.category === category);
    }

    if (lowStock === 'true') {
      filtered = filtered.filter(s => Number(s.on_hand) <= Number(s.min_stock_level || 0));
    }

    sendNoStoreJson(res, {
      success: true,
      inventory: filtered,
      count: filtered.length,
      locationId: viewLoc
    });
  } catch (error) {
    console.error('Error fetching inventory:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory',
      error: error.message
    });
  }
};

// @desc    Get inventory statistics
// @route   GET /api/tier6/inventory/stats
// @access  Tier 6 (Store Owner)
exports.getInventoryStats = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const raw = req.query.location_id;
    const explicit = Array.isArray(raw) ? raw[0] : raw;

    const { allowed } = await tier6LoadStaffWarehouses(userId, companyId, locationId);
    if (explicit != null && explicit !== '' && !allowed.has(String(explicit))) {
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to view stats for that warehouse.'
      });
    }
    const viewLoc = tier6ResolveViewLocationId(explicit, locationId, allowed);
    if (!viewLoc) {
      return res.status(400).json({
        success: false,
        message:
          'Choose a warehouse (you have multiple). If none appear, ask an admin to set your staff primary or assigned locations.'
      });
    }

    const { data: stock, error } = await query(
      `SELECT s.id, s.on_hand, s.reserved, s.min_stock_level,
        json_build_object('id', sk.id, 'name', sk.name, 'category', sk.category, 'cost', sk.cost) AS sku
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       WHERE s.location_id = $1 AND s.company_id = $2`,
      [viewLoc, companyId]
    );

    if (error) throw error;

    const totalItems = stock?.length || 0;
    const lowStockItems = stock?.filter(s => Number(s.on_hand) <= Number(s.min_stock_level || 0)).length || 0;
    const outOfStock = stock?.filter(s => Number(s.on_hand) <= 0).length || 0;
    const totalValue = stock?.reduce((sum, s) => {
      const qty = Number(s.on_hand || 0);
      const cost = Number(s.sku?.cost || 0);
      return sum + (qty * cost);
    }, 0) || 0;

    const categoryMap = {};
    stock?.forEach(s => {
      const cat = s.sku?.category || 'Uncategorized';
      if (!categoryMap[cat]) {
        categoryMap[cat] = { count: 0, value: 0 };
      }
      categoryMap[cat].count++;
      categoryMap[cat].value += Number(s.on_hand || 0) * Number(s.sku?.cost || 0);
    });

    sendNoStoreJson(res, {
      success: true,
      stats: {
        totalItems,
        lowStockItems,
        outOfStock,
        totalValue,
        categories: Object.entries(categoryMap).map(([name, data]) => ({
          name,
          ...data
        }))
      },
      locationId: viewLoc
    });
  } catch (error) {
    console.error('Error fetching inventory stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory statistics',
      error: error.message
    });
  }
};

// @desc    Update stock levels
// @route   PATCH /api/tier6/inventory/:id
// @access  Tier 6 (Store Owner)
exports.updateStock = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;
    const { on_hand, min_stock_level, max_stock_level, reason } = req.body;

    const { allowed } = await tier6LoadStaffWarehouses(userId, companyId, locationId);

    const { data: currentStock, error: fetchError } = await queryOne(
      `SELECT * FROM stock WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError || !currentStock) {
      return res.status(404).json({
        success: false,
        message: 'Stock item not found'
      });
    }

    if (!allowed.has(String(currentStock.location_id))) {
      return res.status(403).json({
        success: false,
        message: 'You cannot edit stock for that warehouse.'
      });
    }

    const rowLocationId = currentStock.location_id;

    const updateData = {};
    if (min_stock_level !== undefined) updateData.min_stock_level = min_stock_level;
    if (max_stock_level !== undefined) updateData.max_stock_level = max_stock_level;

    if (on_hand !== undefined && Number(on_hand) !== Number(currentStock.on_hand)) {
      const qtyChange = Number(on_hand) - Number(currentStock.on_hand);

      await insert('stock_txns', {
        company_id: companyId,
        sku_id: currentStock.sku_id,
        location_id: rowLocationId,
        qty: qtyChange,
        reason: reason || 'manual_adjustment',
        meta: { adjusted_by: userId }
      });

      updateData.on_hand = on_hand;
      updateData.last_counted_at = new Date().toISOString();
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'No valid fields to update'
      });
    }

    const { data, error } = await updateOne(
      'stock',
      updateData,
      'id = $1',
      [id]
    );

    if (error) throw error;

    if (on_hand !== undefined && Number(data.on_hand) <= Number(data.min_stock_level || 0)) {
      try {
        const notificationHelper = require('../../utils/notificationHelper');
        const { data: skuRow } = await queryMaybeOne(
          `SELECT name FROM skus WHERE id = $1`,
          [currentStock.sku_id]
        );
        await notificationHelper.notifyLowStock(
          companyId,
          rowLocationId,
          skuRow?.name || 'SKU',
          Number(data.on_hand),
          Number(data.min_stock_level || 0)
        );
      } catch (lowStockErr) {
        console.warn('Low stock notification failed:', lowStockErr?.message || lowStockErr);
      }
    }

    res.json({
      success: true,
      message: 'Stock updated successfully',
      data
    });
  } catch (error) {
    console.error('Error updating stock:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update stock',
      error: error.message
    });
  }
};

// @desc    Get stock transaction history
// @route   GET /api/tier6/inventory/:id/history
// @access  Tier 6 (Store Owner)
exports.getStockHistory = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;
    const { limit = 50 } = req.query;

    const { allowed } = await tier6LoadStaffWarehouses(userId, companyId, locationId);

    const { data: stockItem, error: stockError } = await queryOne(
      `SELECT sku_id, location_id FROM stock WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (stockError || !stockItem) {
      return res.status(404).json({
        success: false,
        message: 'Stock item not found'
      });
    }

    if (!allowed.has(String(stockItem.location_id))) {
      return res.status(403).json({
        success: false,
        message: 'You cannot view history for that warehouse.'
      });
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

    sendNoStoreJson(res, {
      success: true,
      history: enriched,
      count: enriched.length
    });
  } catch (error) {
    console.error('Error fetching stock history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch stock history',
      error: error.message
    });
  }
};

// @desc    Sync warehouse with company SKUs
// @route   POST /api/tier6/inventory/sync
// @access  Tier 6 (Store Owner)
exports.syncFromTier1Skus = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const raw = req.body?.location_id ?? req.query?.location_id;
    const explicit = Array.isArray(raw) ? raw[0] : raw;

    const { allowed } = await tier6LoadStaffWarehouses(userId, companyId, locationId);
    if (explicit != null && explicit !== '' && !allowed.has(String(explicit))) {
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to sync that warehouse.'
      });
    }
    const syncLoc = tier6ResolveViewLocationId(explicit, locationId, allowed);
    if (!syncLoc) {
      return res.status(400).json({
        success: false,
        message:
          'Choose a warehouse to sync (you have multiple). If none appear, ask an admin to set your staff primary or assigned locations.'
      });
    }

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: 'Company is required'
      });
    }

    const { data: existingStock, error: stockErr } = await query(
      `SELECT id, sku_id FROM stock WHERE company_id = $1 AND location_id = $2`,
      [companyId, syncLoc]
    );

    if (stockErr) throw stockErr;

    const warehouseSkuIds = new Set((existingStock || []).map(s => s.sku_id));

    const { data: allSkus, error: skuErr } = await query(
      `SELECT id, code, name, category FROM skus WHERE company_id = $1`,
      [companyId]
    );

    if (skuErr) throw skuErr;

    if (!allSkus || allSkus.length === 0) {
      return res.json({
        success: true,
        message: 'No company SKUs defined. Warehouse has ' + warehouseSkuIds.size + ' item(s).',
        synced: 0,
        totalInWarehouse: warehouseSkuIds.size
      });
    }

    const missingSkus = allSkus.filter(sku => !warehouseSkuIds.has(sku.id));

    if (missingSkus.length === 0) {
      return res.json({
        success: true,
        message: 'Warehouse already has all company SKUs. No new items added.',
        synced: 0,
        totalInWarehouse: warehouseSkuIds.size
      });
    }

    const stockEntries = missingSkus.map(sku => ({
      company_id: companyId,
      location_id: syncLoc,
      sku_id: sku.id,
      on_hand: 0,
      reserved: 0,
      min_stock_level: 5,
      max_stock_level: null,
      last_counted_at: new Date().toISOString()
    }));

    const { error: insertErr } = await insertMany('stock', stockEntries);

    if (insertErr) throw insertErr;

    res.json({
      success: true,
      message: `Added ${missingSkus.length} new SKU(s) to this warehouse. Total items here: ${warehouseSkuIds.size + missingSkus.length}.`,
      synced: missingSkus.length,
      totalInWarehouse: warehouseSkuIds.size + missingSkus.length
    });
  } catch (error) {
    console.error('Error syncing inventory:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to sync warehouse with company SKUs',
      error: error.message
    });
  }
};

// @desc    Get low stock alerts
// @route   GET /api/tier6/inventory/low-stock
// @access  Tier 6 (Store Owner)
exports.getLowStockAlerts = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const raw = req.query.location_id;
    const explicit = Array.isArray(raw) ? raw[0] : raw;

    const { allowed } = await tier6LoadStaffWarehouses(userId, companyId, locationId);
    if (explicit != null && explicit !== '' && !allowed.has(String(explicit))) {
      return res.status(403).json({
        success: false,
        message: 'You are not allowed to view alerts for that warehouse.'
      });
    }
    const viewLoc = tier6ResolveViewLocationId(explicit, locationId, allowed);
    if (!viewLoc) {
      return res.status(400).json({
        success: false,
        message:
          'Choose a warehouse (you have multiple). If none appear, ask an admin to set your staff primary or assigned locations.'
      });
    }

    const { data: stock, error } = await query(
      `SELECT s.id, s.on_hand, s.reserved, s.min_stock_level,
        json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'brand', sk.brand, 'category', sk.category, 'cost', sk.cost) AS sku
       FROM stock s
       LEFT JOIN skus sk ON sk.id = s.sku_id
       WHERE s.location_id = $1 AND s.company_id = $2`,
      [viewLoc, companyId]
    );

    if (error) throw error;

    const lowStockItems = (stock || []).filter(s =>
      Number(s.on_hand) <= Number(s.min_stock_level || 0)
    ).map(item => ({
      ...item,
      deficit: Number(item.min_stock_level || 0) - Number(item.on_hand)
    }));

    sendNoStoreJson(res, {
      success: true,
      alerts: lowStockItems,
      count: lowStockItems.length,
      locationId: viewLoc
    });
  } catch (error) {
    console.error('Error fetching low stock alerts:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch low stock alerts',
      error: error.message
    });
  }
};
