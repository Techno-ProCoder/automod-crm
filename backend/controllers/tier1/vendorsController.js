const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");

exports.getAllVendors = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { search } = req.query;

    let sql = `SELECT * FROM vendors WHERE company_id = $1`;
    const params = [companyId];
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      params.push(`%${safeSearch}%`);
      sql += ` AND (name ILIKE $${params.length} OR email ILIKE $${params.length} OR phone ILIKE $${params.length})`;
    }
    sql += ` ORDER BY name ASC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: data.length, vendors: data });
  } catch (err) {
    console.error("Error in getAllVendors:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vendors", error: err.message });
  }
};

exports.getVendorById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT * FROM vendors WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    res.json({ success: true, vendor: data });
  } catch (err) {
    console.error("Error in getVendorById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vendor", error: err.message });
  }
};

exports.createVendor = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { name, email, phone, address_json } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, message: "Vendor name is required" });
    }

    const { data, error } = await insert("vendors", {
      company_id: companyId,
      name,
      email: email || null,
      phone: phone || null,
      address_json: address_json || {},
    });
    if (error) throw error;

    res.status(201).json({ success: true, message: "Vendor created successfully", vendor: data });
  } catch (err) {
    console.error("Error in createVendor:", err);
    res.status(500).json({ success: false, message: "Failed to create vendor", error: err.message });
  }
};

exports.updateVendor = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await updateOne(
      "vendors",
      { ...updates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Vendor not found" });
    }

    res.json({ success: true, message: "Vendor updated successfully", vendor: data });
  } catch (err) {
    console.error("Error in updateVendor:", err);
    res.status(500).json({ success: false, message: "Failed to update vendor", error: err.message });
  }
};

exports.deleteVendor = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: poData } = await query(
      `SELECT id FROM purchase_orders WHERE vendor_id = $1 LIMIT 1`,
      [id]
    );
    if (poData && poData.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete vendor with existing purchase orders",
      });
    }

    const { error } = await remove("vendors", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Vendor deleted successfully" });
  } catch (err) {
    console.error("Error in deleteVendor:", err);
    res.status(500).json({ success: false, message: "Failed to delete vendor", error: err.message });
  }
};
