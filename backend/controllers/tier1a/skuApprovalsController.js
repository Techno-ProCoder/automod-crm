const { query, queryOne, insert, updateOne } = require("../../utils/pg");
const {
  NOTIFICATION_TYPES,
  SEVERITY,
  notifyTierAudience,
} = require("../../utils/notificationHelper");

async function notifySkuRequester(companyId, userId, message) {
  if (!userId) return;
  const result = await notifyTierAudience({
    companyId,
    userId,
    type: NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
    message,
    severity: SEVERITY.MEDIUM,
    actionLink: "/tier1/inventory?tab=skus",
  });
  if (!result.success) {
    console.warn("SKU requester notification failed:", result.error);
  }
}

exports.getPendingSkuApprovals = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: approvals, error } = await query(
      `SELECT a.id, a.sku_id, a.field_changed, a.old_value, a.new_value, a.requested_by,
              a.requested_at, a.status,
              json_build_object(
                'id', s.id, 'code', s.code, 'name', s.name, 'category', s.category,
                'cost', s.cost, 'discount_percent', s.discount_percent
              ) AS skus
       FROM sku_price_discount_approvals a
       LEFT JOIN skus s ON s.id = a.sku_id
       WHERE a.company_id = $1 AND a.status = 'pending'
       ORDER BY a.requested_at DESC`,
      [companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      count: (approvals || []).length,
      approvals: approvals || [],
    });
  } catch (err) {
    console.error("Error in getPendingSkuApprovals:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch pending SKU approvals",
      error: err.message,
    });
  }
};

exports.approveSkuPriceDiscount = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    const { data: approval, error: fetchErr } = await queryOne(
      `SELECT * FROM sku_price_discount_approvals
       WHERE id = $1 AND company_id = $2 AND status = 'pending'`,
      [id, companyId]
    );

    if (fetchErr || !approval) {
      return res.status(404).json({
        success: false,
        message: "Approval request not found or already processed",
      });
    }

    const updatePayload = { [approval.field_changed]: approval.new_value };

    const { data: sku, error: updateErr } = await updateOne(
      "skus",
      updatePayload,
      "id = $1 AND company_id = $2",
      [approval.sku_id, companyId]
    );

    if (updateErr) throw updateErr;

    await updateOne(
      "sku_price_discount_approvals",
      {
        status: "approved",
        approved_by: userId,
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      "id = $1",
      [id]
    );

    const fieldLabel = approval.field_changed === "cost" ? "cost" : "discount";
    await notifySkuRequester(
      companyId,
      approval.requested_by,
      `Your SKU ${fieldLabel} change was approved and applied`
    );

    res.json({
      success: true,
      message: `${approval.field_changed === "cost" ? "Cost" : "Discount"} updated successfully`,
      sku,
    });
  } catch (err) {
    console.error("Error in approveSkuPriceDiscount:", err);
    res.status(500).json({
      success: false,
      message: "Failed to approve SKU change",
      error: err.message,
    });
  }
};

exports.rejectSkuPriceDiscount = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { rejection_reason } = req.body || {};

    const { data: approval, error: fetchErr } = await queryOne(
      `SELECT * FROM sku_price_discount_approvals
       WHERE id = $1 AND company_id = $2 AND status = 'pending'`,
      [id, companyId]
    );

    if (fetchErr || !approval) {
      return res.status(404).json({
        success: false,
        message: "Approval request not found or already processed",
      });
    }

    await updateOne(
      "sku_price_discount_approvals",
      {
        status: "rejected",
        approved_by: userId,
        approved_at: new Date().toISOString(),
        rejection_reason: rejection_reason || null,
        updated_at: new Date().toISOString(),
      },
      "id = $1",
      [id]
    );

    const fieldLabel = approval.field_changed === "cost" ? "cost" : "discount";
    await notifySkuRequester(
      companyId,
      approval.requested_by,
      `Your SKU ${fieldLabel} change was rejected${rejection_reason ? `: ${rejection_reason}` : ""}`
    );

    res.json({ success: true, message: "SKU change rejected" });
  } catch (err) {
    console.error("Error in rejectSkuPriceDiscount:", err);
    res.status(500).json({
      success: false,
      message: "Failed to reject SKU change",
      error: err.message,
    });
  }
};
