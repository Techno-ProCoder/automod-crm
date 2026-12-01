const { query, queryOne } = require('../../utils/pg');

exports.getDashboardData = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'No warehouse location assigned to this user. Please ensure the store owner staff record has a location assigned.'
      });
    }

    let warehouse = null;
    try {
      const { data, error } = await queryOne(
        `SELECT * FROM locations WHERE id = $1 AND company_id = $2`,
        [locationId, companyId]
      );
      if (error) console.error('Dashboard - warehouse query error:', error.message);
      else warehouse = data;
    } catch (e) { console.error('Dashboard - warehouse error:', e.message); }

    let stockSummary = [];
    try {
      const { data, error } = await query(
        `SELECT id, on_hand, reserved, min_stock_level, sku_id FROM stock
         WHERE location_id = $1 AND company_id = $2`,
        [locationId, companyId]
      );
      if (error) console.error('Dashboard - stock query error:', error.message);
      else stockSummary = data || [];
    } catch (e) { console.error('Dashboard - stock error:', e.message); }

    const totalSkus = stockSummary.length;
    const lowStockItems = stockSummary.filter(s => Number(s.on_hand || 0) <= Number(s.min_stock_level || 0)).length;
    const totalOnHand = stockSummary.reduce((sum, s) => sum + Number(s.on_hand || 0), 0);
    const totalReserved = stockSummary.reduce((sum, s) => sum + Number(s.reserved || 0), 0);

    let recentPurchaseOrders = [];
    try {
      const { data, error } = await query(
        `SELECT po.id, po.id::text AS order_number, po.status, po.total, po.created_at, po.vendor_id,
          json_build_object('id', v.id, 'name', v.name, 'email', v.email) AS vendor
         FROM purchase_orders po
         LEFT JOIN vendors v ON v.id = po.vendor_id
         WHERE po.company_id = $1 AND po.source_warehouse_id = $2
         ORDER BY po.created_at DESC LIMIT 8`,
        [companyId, locationId]
      );
      if (error) console.error('Dashboard - PO query error:', error.message);
      else recentPurchaseOrders = data || [];
    } catch (e) { console.error('Dashboard - PO error:', e.message); }

    let branchOrders = [];
    try {
      const { data, error } = await query(
        `SELECT io.id, io.order_number, io.status, io.total_amount, io.created_at, io.priority,
          json_build_object('id', l.id, 'name', l.name) AS requesting_location,
          COALESCE(
            (SELECT json_agg(json_build_object('id', ioi.id)) FROM internal_order_items ioi WHERE ioi.internal_order_id = io.id),
            '[]'::json
          ) AS internal_order_items
         FROM internal_orders io
         LEFT JOIN locations l ON l.id = io.requesting_location_id
         WHERE io.fulfilling_location_id = $1 AND io.company_id = $2
         ORDER BY io.created_at DESC LIMIT 8`,
        [locationId, companyId]
      );
      if (error) console.error('Dashboard - branch orders query error:', error.message);
      else branchOrders = data || [];
    } catch (e) { console.error('Dashboard - branch orders error:', e.message); }

    let lowStockList = [];
    try {
      const { data: stockRows, error: stockErr } = await query(
        `SELECT s.id, s.on_hand, s.reserved, s.min_stock_level, s.sku_id,
          json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category) AS skus
         FROM stock s
         LEFT JOIN skus sk ON sk.id = s.sku_id
         WHERE s.location_id = $1 AND s.company_id = $2`,
        [locationId, companyId]
      );
      if (!stockErr && stockRows?.length) {
        const low = stockRows.filter(s => Number(s.on_hand || 0) <= Number(s.min_stock_level || 0));
        lowStockList = low.slice(0, 12).map(s => ({
          id: s.id,
          sku_id: s.sku_id,
          sku_code: s.skus?.code,
          sku_name: s.skus?.name,
          on_hand: s.on_hand,
          min_stock_level: s.min_stock_level,
          deficit: Math.max(0, Number(s.min_stock_level || 0) - Number(s.on_hand || 0))
        }));
      }
    } catch (e) { console.error('Dashboard - low stock error:', e.message); }

    let pendingTransfers = [];
    try {
      const { data, error } = await query(
        `SELECT st.id, st.qty, st.status, st.created_at, st.sku_id, st.to_location_id,
          json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name) AS sku,
          json_build_object('id', tl.id, 'name', tl.name) AS to_location
         FROM stock_transfers st
         LEFT JOIN skus sk ON sk.id = st.sku_id
         LEFT JOIN locations tl ON tl.id = st.to_location_id
         WHERE st.from_location_id = $1 AND st.company_id = $2
           AND st.status IN ('requested', 'approved', 'pending')
         ORDER BY st.created_at DESC LIMIT 5`,
        [locationId, companyId]
      );
      if (error) console.error('Dashboard - transfers query error:', error.message);
      else pendingTransfers = data || [];
    } catch (e) { console.error('Dashboard - transfers error:', e.message); }

    let recentReceipts = [];
    try {
      const { data, error } = await query(
        `SELECT id, received_at, po_id FROM goods_receipts
         WHERE location_id = $1 AND company_id = $2
         ORDER BY received_at DESC LIMIT 6`,
        [locationId, companyId]
      );
      if (error) console.error('Dashboard - receipts query error:', error.message);
      else recentReceipts = data || [];
    } catch (e) { console.error('Dashboard - receipts error:', e.message); }

    let pendingBills = [];
    try {
      const { data, error } = await query(
        `SELECT id, bill_number, total_amount, status, created_at FROM warehouse_bills
         WHERE location_id = $1 AND company_id = $2 AND status = 'pending'
         ORDER BY created_at DESC LIMIT 5`,
        [locationId, companyId]
      );
      if (!error) pendingBills = data || [];
    } catch (e) { /* warehouse_bills may not exist yet */ }

    res.json({
      success: true,
      data: {
        warehouse,
        stockMetrics: {
          totalSkus,
          lowStockItems,
          totalOnHand,
          totalReserved,
          availableStock: totalOnHand - totalReserved
        },
        recentPurchaseOrders,
        branchOrders,
        lowStockList,
        pendingStockTransfers: pendingTransfers,
        recentGoodsReceipts: recentReceipts,
        pendingBills
      }
    });
  } catch (error) {
    console.error('Error fetching Store Owner dashboard:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard data',
      error: error.message
    });
  }
};

exports.getWarehouseStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { period = '30d' } = req.query;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'No warehouse location assigned to this user.'
      });
    }

    const now = new Date();
    let startDate = new Date();
    switch (period) {
      case '7d':
        startDate.setDate(now.getDate() - 7);
        break;
      case '30d':
        startDate.setDate(now.getDate() - 30);
        break;
      case '90d':
        startDate.setDate(now.getDate() - 90);
        break;
      default:
        startDate.setDate(now.getDate() - 30);
    }

    const { data: transactions, error: txnError } = await query(
      `SELECT id, qty, reason, created_at FROM stock_txns
       WHERE location_id = $1 AND company_id = $2 AND created_at >= $3`,
      [locationId, companyId, startDate.toISOString()]
    );

    if (txnError) throw txnError;

    const inbound = transactions?.filter(t => Number(t.qty) > 0).reduce((sum, t) => sum + Number(t.qty), 0) || 0;
    const outbound = Math.abs(transactions?.filter(t => Number(t.qty) < 0).reduce((sum, t) => sum + Number(t.qty), 0) || 0);

    const { data: poStats, error: poError } = await query(
      `SELECT id, status, total FROM purchase_orders
       WHERE company_id = $1 AND created_at >= $2`,
      [companyId, startDate.toISOString()]
    );

    if (poError) throw poError;

    const poTotal = poStats?.reduce((sum, po) => sum + Number(po.total || 0), 0) || 0;
    const poCount = poStats?.length || 0;

    res.json({
      success: true,
      data: {
        period,
        stockMovement: {
          inbound,
          outbound,
          netChange: inbound - outbound
        },
        purchaseOrders: {
          count: poCount,
          totalValue: poTotal
        },
        transactionCount: transactions?.length || 0
      }
    });
  } catch (error) {
    console.error('Error fetching warehouse stats:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch warehouse statistics',
      error: error.message
    });
  }
};
