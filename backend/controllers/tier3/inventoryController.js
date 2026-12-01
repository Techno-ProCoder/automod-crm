const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");

const INVENTORY_SELECT = `
  i.*,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const INVENTORY_FROM = `
  FROM inventory_items i
  LEFT JOIN locations l ON l.id = i.location_id`;

exports.getAllInventory = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { search } = req.query;

    let sql = `SELECT ${INVENTORY_SELECT} ${INVENTORY_FROM}
      WHERE i.company_id = $1 AND i.location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;

    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      sql += ` AND (i.name ILIKE $${idx} OR i.sku ILIKE $${idx} OR i.vendor ILIKE $${idx})`;
      params.push(`%${safeSearch}%`);
      idx++;
    }
    sql += ` ORDER BY i.name ASC`;

    const { data, error } = await query(sql, params);

    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      inventory: data || []
    });
  } catch (err) {
    console.error("Error in getAllInventory:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch inventory",
      error: err.message 
    });
  }
};

exports.getInventoryById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${INVENTORY_SELECT} ${INVENTORY_FROM}
       WHERE i.id = $1 AND i.company_id = $2 AND i.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "Inventory item not found" 
      });
    }

    res.json({ success: true, inventory: data });
  } catch (err) {
    console.error("Error in getInventoryById:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch inventory item",
      error: err.message 
    });
  }
};

exports.createInventory = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const inventoryData = req.body;

    const { data, error } = await insert("inventory_items", {
      ...inventoryData,
      company_id: companyId,
      location_id: locationId,
      last_modified_by: userId
    });

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Inventory item created successfully",
      inventory: data
    });
  } catch (err) {
    console.error("Error in createInventory:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to create inventory item",
      error: err.message 
    });
  }
};

exports.updateInventory = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    delete updates.location_id;

    const { data, error } = await updateOne(
      "inventory_items",
      { ...updates, last_modified_by: userId, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "Inventory item not found" 
      });
    }

    res.json({
      success: true,
      message: "Inventory item updated successfully",
      inventory: data
    });
  } catch (err) {
    console.error("Error in updateInventory:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to update inventory item",
      error: err.message 
    });
  }
};

exports.deleteInventory = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { error } = await remove(
      "inventory_items",
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;

    res.json({ success: true, message: "Inventory item deleted successfully" });
  } catch (err) {
    console.error("Error in deleteInventory:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to delete inventory item",
      error: err.message 
    });
  }
};

exports.getInventoryStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data, error } = await query(
      `SELECT stock, reorder_level FROM inventory_items
       WHERE company_id = $1 AND location_id = $2`,
      [companyId, locationId]
    );

    if (error) throw error;

    const rows = data || [];
    const stats = {
      total_items: rows.length,
      total_stock: rows.reduce((sum, item) => sum + (parseInt(item.stock) || 0), 0),
      out_of_stock: rows.filter(i => (parseInt(i.stock) || 0) <= 0).length,
      low_stock_items: rows.filter(i => {
        const stock = parseInt(i.stock) || 0;
        const reorderLevel = parseInt(i.reorder_level) || 0;
        return reorderLevel > 0 ? stock <= reorderLevel : stock <= 5;
      }).length
    };

    res.json({ success: true, stats });
  } catch (err) {
    console.error("Error in getInventoryStats:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch inventory statistics",
      error: err.message 
    });
  }
};
