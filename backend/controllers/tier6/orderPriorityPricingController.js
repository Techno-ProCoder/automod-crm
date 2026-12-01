const { query, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");

exports.getAllPricing = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { warehouse_location_id } = req.query;
    const whLocId = warehouse_location_id || locationId;

    let sql = `SELECT * FROM order_priority_pricing WHERE company_id = $1`;
    const params = [companyId];

    if (whLocId) {
      sql += ` AND warehouse_location_id = $2`;
      params.push(whLocId);
    }
    sql += ` ORDER BY created_at ASC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, pricing: data || [] });
  } catch (err) {
    console.error("Error fetching priority pricing:", err);
    res.status(500).json({ success: false, message: "Failed to fetch priority pricing" });
  }
};

exports.upsertPricing = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const { priority_key, label, extra_charge, charge_type, description, is_active } = req.body;
    const warehouse_location_id = req.body.warehouse_location_id || locationId;

    if (!warehouse_location_id || !priority_key || !label) {
      return res.status(400).json({ success: false, message: "warehouse_location_id, priority_key, and label are required" });
    }

    const validKeys = ['low', 'normal', 'high', 'urgent'];
    if (!validKeys.includes(priority_key)) {
      return res.status(400).json({ success: false, message: "priority_key must be one of: low, normal, high, urgent" });
    }

    const { data: existing } = await queryMaybeOne(
      `SELECT id FROM order_priority_pricing
       WHERE company_id = $1 AND warehouse_location_id = $2 AND priority_key = $3`,
      [companyId, warehouse_location_id, priority_key]
    );

    const row = {
      company_id: companyId,
      warehouse_location_id,
      priority_key,
      label,
      extra_charge: extra_charge || 0,
      charge_type: charge_type || 'flat',
      description: description || null,
      is_active: is_active !== undefined ? is_active : true,
      updated_at: new Date().toISOString()
    };

    let data, error;
    if (existing) {
      ({ data, error } = await updateOne("order_priority_pricing", row, "id = $1", [existing.id]));
    } else {
      row.created_by = userId;
      ({ data, error } = await insert("order_priority_pricing", row));
    }

    if (error) throw error;

    res.json({ success: true, pricing: data, message: existing ? "Priority pricing updated" : "Priority pricing created" });
  } catch (err) {
    console.error("Error upserting priority pricing:", err);
    if (err.code === '23505') {
      return res.status(409).json({ success: false, message: "Priority pricing for this key already exists" });
    }
    res.status(500).json({ success: false, message: "Failed to save priority pricing" });
  }
};

exports.deletePricing = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("order_priority_pricing", "id = $1 AND company_id = $2", [id, companyId]);

    if (error) throw error;

    res.json({ success: true, message: "Priority pricing deleted" });
  } catch (err) {
    console.error("Error deleting priority pricing:", err);
    res.status(500).json({ success: false, message: "Failed to delete priority pricing" });
  }
};

exports.toggleActive = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { is_active } = req.body;

    const { data, error } = await updateOne(
      "order_priority_pricing",
      { is_active, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    res.json({ success: true, pricing: data });
  } catch (err) {
    console.error("Error toggling priority pricing:", err);
    res.status(500).json({ success: false, message: "Failed to update priority pricing" });
  }
};

exports.getActivePricingForWarehouse = async (req, res) => {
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
    console.error("Error fetching active pricing for warehouse:", err);
    res.status(500).json({ success: false, message: "Failed to fetch priority pricing" });
  }
};
