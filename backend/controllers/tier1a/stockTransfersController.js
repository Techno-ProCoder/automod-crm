const { query, updateOne } = require("../../utils/pg");

const TRANSFER_SELECT = `
  st.*,
  json_build_object('id', sk.id, 'code', sk.code, 'name', sk.name, 'category', sk.category) AS skus,
  json_build_object('id', fl.id, 'name', fl.name, 'branch_code', fl.branch_code) AS from_location,
  json_build_object('id', tl.id, 'name', tl.name, 'branch_code', tl.branch_code) AS to_location
`;

const TRANSFER_FROM = `
  FROM stock_transfers st
  LEFT JOIN skus sk ON sk.id = st.sku_id
  LEFT JOIN locations fl ON fl.id = st.from_location_id
  LEFT JOIN locations tl ON tl.id = st.to_location_id
`;

// Get transfers filtered (default approved_tier1)
exports.getAllStockTransfers = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status = "approved_tier1" } = req.query;

    const { data, error } = await query(
      `SELECT ${TRANSFER_SELECT} ${TRANSFER_FROM}
       WHERE st.company_id = $1 AND st.status = $2
       ORDER BY st.created_at DESC`,
      [companyId, status]
    );

    if (error) throw error;

    res.json({ success: true, transfers: data || [] });
  } catch (err) {
    console.error("Tier1A getAllStockTransfers error:", err);
    res.status(500).json({ success: false, message: "Failed to fetch stock transfers", error: err.message });
  }
};

// Finalize transfer (Tier1A) → set approved (so Tier1 can accept/receive to update stock)
exports.finalizeStockTransfer = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;

    if (tierLevel !== 11) {
      return res.status(403).json({ success: false, message: "Only Tier 1A can finalize stock transfers" });
    }

    const { data, error } = await updateOne(
      "stock_transfers",
      { status: "approved" },
      "id = $1 AND company_id = $2 AND status = $3",
      [id, companyId, "approved_tier1"]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Transfer not found or not eligible" });

    res.json({ success: true, message: "Stock transfer finalized by Tier 1A", transfer: data });
  } catch (err) {
    console.error("Tier1A finalizeStockTransfer error:", err);
    res.status(500).json({ success: false, message: "Failed to finalize stock transfer", error: err.message });
  }
};
