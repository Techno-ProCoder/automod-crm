const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");

const LOCATION_EMBED = `json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

function buildInventorySelect(extraWhere = "", params = []) {
  return {
    sql: `SELECT ii.*, ii.stock AS current_stock, ii.reorder_level AS minimum_stock_level, ${LOCATION_EMBED}
          FROM inventory_items ii
          LEFT JOIN locations l ON l.id = ii.location_id
          WHERE ii.company_id = $1${extraWhere}`,
    params,
  };
}

exports.getAllInventory = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id, category, low_stock } = req.query;

    let extraWhere = "";
    const params = [companyId];
    let idx = 2;

    if (req.user.isScopedToLocation && req.user.locationId) {
      extraWhere += ` AND ii.location_id = $${idx++}`;
      params.push(req.user.locationId);
    } else if (location_id) {
      extraWhere += ` AND ii.location_id = $${idx++}`;
      params.push(location_id);
    }
    if (category) {
      extraWhere += ` AND ii.category = $${idx++}`;
      params.push(category);
    }

    const { sql } = buildInventorySelect(extraWhere, params);
    const { data, error } = await query(`${sql} ORDER BY ii.created_at DESC`, params);
    if (error) throw error;

    let items = data;
    if (low_stock === "true") {
      items = data.filter((item) => Number(item.current_stock || 0) <= Number(item.minimum_stock_level || 0));
    }

    res.json({ success: true, count: items.length, inventory: items });
  } catch (err) {
    console.error("Error in getAllInventory:", err);
    res.status(500).json({ success: false, message: "Failed to fetch inventory", error: err.message });
  }
};

exports.getInventoryById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    let extraWhere = ` AND ii.id = $2`;
    const params = [companyId, id];
    if (req.user.isScopedToLocation && req.user.locationId) {
      extraWhere += ` AND ii.location_id = $3`;
      params.push(req.user.locationId);
    }

    const { sql } = buildInventorySelect(extraWhere, params);
    const { data, error } = await queryOne(sql, params);
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Inventory item not found" });
    }

    res.json({ success: true, item: data });
  } catch (err) {
    console.error("Error in getInventoryById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch inventory item", error: err.message });
  }
};

exports.createInventory = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const itemData = { ...req.body };
    if (itemData.current_stock !== undefined) {
      itemData.stock = itemData.current_stock;
      delete itemData.current_stock;
    }
    if (itemData.minimum_stock_level !== undefined) {
      itemData.reorder_level = itemData.minimum_stock_level;
      delete itemData.minimum_stock_level;
    }

    if (req.user.isScopedToLocation && req.user.locationId) {
      itemData.location_id = req.user.locationId;
    }

    const { data, error } = await insert("inventory_items", {
      ...itemData,
      company_id: companyId,
      last_modified_by: userId,
    });
    if (error) throw error;

    res.status(201).json({ success: true, message: "Inventory item created successfully", item: data });
  } catch (err) {
    console.error("Error in createInventory:", err);
    res.status(500).json({ success: false, message: "Failed to create inventory item", error: err.message });
  }
};

exports.updateInventory = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = { ...req.body };
    if (updates.current_stock !== undefined) {
      updates.stock = updates.current_stock;
      delete updates.current_stock;
    }
    if (updates.minimum_stock_level !== undefined) {
      updates.reorder_level = updates.minimum_stock_level;
      delete updates.minimum_stock_level;
    }

    let where = "id = $1 AND company_id = $2";
    const params = [id, companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      where += " AND location_id = $3";
      params.push(req.user.locationId);
    }

    const { data, error } = await updateOne(
      "inventory_items",
      { ...updates, updated_at: new Date().toISOString() },
      where,
      params
    );
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Inventory item not found" });
    }

    res.json({ success: true, message: "Inventory item updated successfully", item: data });
  } catch (err) {
    console.error("Error in updateInventory:", err);
    res.status(500).json({ success: false, message: "Failed to update inventory item", error: err.message });
  }
};

exports.deleteInventory = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    let where = "id = $1 AND company_id = $2";
    const params = [id, companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      where += " AND location_id = $3";
      params.push(req.user.locationId);
    }

    const { error } = await remove("inventory_items", where, params);
    if (error) throw error;

    res.json({ success: true, message: "Inventory item deleted successfully" });
  } catch (err) {
    console.error("Error in deleteInventory:", err);
    res.status(500).json({ success: false, message: "Failed to delete inventory item", error: err.message });
  }
};

exports.adjustStock = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { quantity, type } = req.body;

    let where = "id = $1 AND company_id = $2";
    const params = [id, companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      where += " AND location_id = $3";
      params.push(req.user.locationId);
    }

    const { data: item, error: fetchError } = await queryOne(
      `SELECT stock AS current_stock FROM inventory_items WHERE ${where}`,
      params
    );
    if (fetchError) throw fetchError;
    if (!item) {
      return res.status(404).json({ success: false, message: "Inventory item not found" });
    }

    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount <= 0 || !["add", "subtract"].includes(type)) {
      return res.status(400).json({ success: false, message: "A positive quantity and add/subtract type are required" });
    }
    const newStock = type === "add" ? item.current_stock + amount : item.current_stock - amount;
    if (newStock < 0) {
      return res.status(400).json({ success: false, message: "Insufficient stock" });
    }

    const { data, error } = await updateOne(
      "inventory_items",
      {
        stock: newStock,
        last_modified_by: req.user.id,
        updated_at: new Date().toISOString(),
      },
      where,
      params
    );
    if (error) throw error;

    res.json({ success: true, message: "Stock adjusted successfully", item: data });
  } catch (err) {
    console.error("Error in adjustStock:", err);
    res.status(500).json({ success: false, message: "Failed to adjust stock", error: err.message });
  }
};

exports.getLowStockAlerts = async (req, res) => {
  try {
    const { companyId } = req.user;

    let extraWhere = "";
    const params = [companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      extraWhere = ` AND ii.location_id = $2`;
      params.push(req.user.locationId);
    }

    const { sql } = buildInventorySelect(extraWhere, params);
    const { data, error } = await query(`${sql} ORDER BY ii.stock ASC`, params);
    if (error) throw error;

    const lowStockItems = (data || []).filter((item) => item.current_stock <= item.minimum_stock_level);

    res.json({ success: true, count: lowStockItems.length, items: lowStockItems });
  } catch (err) {
    console.error("Error in getLowStockAlerts:", err);
    res.status(500).json({ success: false, message: "Failed to fetch low stock alerts", error: err.message });
  }
};

exports.getInventoryStats = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data, error } = await query(`SELECT * FROM inventory_items WHERE company_id = $1`, [companyId]);
    if (error) throw error;

    const stats = {
      total_items: data.length,
      total_value: data.reduce((sum, item) => sum + item.stock * (parseFloat(item.unit_price) || 0), 0),
      low_stock_count: data.filter((item) => item.stock <= item.reorder_level).length,
      out_of_stock: data.filter((item) => item.stock === 0).length,
      categories: [...new Set(data.map((item) => item.category))].map((category) => ({
        name: category,
        count: data.filter((item) => item.category === category).length,
      })),
    };

    res.json({ success: true, stats });
  } catch (err) {
    console.error("Error in getInventoryStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch inventory statistics", error: err.message });
  }
};
