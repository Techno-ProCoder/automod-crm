const { query, queryOne, insert, updateOne } = require("../utils/pg");

// GET /api/tax-rates — fetch all (active or all) tax rates for company
const getTaxRates = async (req, res) => {
  try {
    const companyId = req.user.company_id ?? req.user.companyId;
    const { include_inactive } = req.query;

    let sql = `SELECT id, company_id, name, rate, description, is_active, created_at, updated_at
               FROM tax_rates WHERE company_id = $1`;
    const params = [companyId];

    if (!include_inactive || include_inactive !== "true") {
      sql += " AND is_active = true";
    }
    sql += " ORDER BY name ASC";

    const { data, error } = await query(sql, params);

    if (error) throw error;
    return res.json({ success: true, tax_rates: data || [] });
  } catch (err) {
    console.error("Error fetching tax rates:", err);
    return res.status(500).json({ success: false, message: "Failed to fetch tax rates" });
  }
};

// POST /api/tax-rates — create new tax rate
const createTaxRate = async (req, res) => {
  try {
    const companyId = req.user.company_id ?? req.user.companyId;
    const { name, rate, description, is_active } = req.body;

    if (!name || rate == null) {
      return res.status(400).json({ success: false, message: "name and rate are required" });
    }

    const { data, error } = await insert("tax_rates", {
      company_id: companyId,
      name: name.trim(),
      rate: parseFloat(rate) || 0,
      description: description || null,
      is_active: is_active !== false,
    });

    if (error) throw error;
    return res.status(201).json({ success: true, tax_rate: data });
  } catch (err) {
    console.error("Error creating tax rate:", err);
    return res.status(500).json({ success: false, message: "Failed to create tax rate" });
  }
};

// PUT /api/tax-rates/:id — update tax rate
const updateTaxRate = async (req, res) => {
  try {
    const companyId = req.user.company_id ?? req.user.companyId;
    const { id } = req.params;
    const { name, rate, description, is_active } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (rate != null) updates.rate = parseFloat(rate) || 0;
    if (description !== undefined) updates.description = description || null;
    if (is_active !== undefined) updates.is_active = is_active;
    updates.updated_at = new Date().toISOString();

    const { data, error } = await updateOne(
      "tax_rates",
      updates,
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Tax rate not found" });
    }
    return res.json({ success: true, tax_rate: data });
  } catch (err) {
    console.error("Error updating tax rate:", err);
    return res.status(500).json({ success: false, message: "Failed to update tax rate" });
  }
};

// DELETE /api/tax-rates/:id — soft delete (set is_active = false)
const deleteTaxRate = async (req, res) => {
  try {
    const companyId = req.user.company_id ?? req.user.companyId;
    const { id } = req.params;

    const { error } = await updateOne(
      "tax_rates",
      { is_active: false, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    return res.json({ success: true, message: "Tax rate deactivated" });
  } catch (err) {
    console.error("Error deleting tax rate:", err);
    return res.status(500).json({ success: false, message: "Failed to update tax rate" });
  }
};

module.exports = { getTaxRates, createTaxRate, updateTaxRate, deleteTaxRate };
