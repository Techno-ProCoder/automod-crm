const { query, queryOne, queryMaybeOne, updateOne } = require("../utils/pg");
const { appendSqlLocationScope } = require("../utils/franchiseScope");

const VALID_STATUS = new Set(["pending", "genuine", "false_positive"]);

const CHECKOUT_FEEDBACK_SELECT = `
  a.id, a.company_id, a.employee_id, a.location_id, a.in_time, a.out_time,
  a.local_in_time, a.local_out_time, a.checkout_rating, a.rating_feedback,
  a.feedback_review_status, a.feedback_progress_notes,
  json_build_object(
    'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
    'role', s.role, 'tier_level', s.tier_level
  ) AS staff,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const CHECKOUT_FEEDBACK_FROM = `
  FROM attendance a
  LEFT JOIN staff s ON s.id = a.employee_id
  LEFT JOIN locations l ON l.id = a.location_id`;

/**
 * Tier 1: all low-rating checkouts in company (respect location scope on user).
 * Tier 2: only staff tiers 3–5 (same visibility as tier2 attendance list).
 */
exports.listCheckoutFeedback = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { staff_id, location_id } = req.query;

    let allowedEmployeeIds = null;
    if (Number(tierLevel) === 2) {
      const staffParts = ["company_id = $1", "tier_level = ANY($2::int[])"];
      const staffParams = [companyId, [3, 4, 5]];
      appendSqlLocationScope(staffParts, staffParams, req.user);

      const { data: staffRows, error: staffErr } = await query(
        `SELECT id FROM staff WHERE ${staffParts.join(" AND ")}`,
        staffParams
      );
      if (staffErr) throw staffErr;
      allowedEmployeeIds = (staffRows || []).map((s) => s.id);
      if (allowedEmployeeIds.length === 0) {
        return res.json({ success: true, rows: [] });
      }
    }

    const parts = [
      "a.company_id = $1",
      "a.checkout_rating IS NOT NULL",
      "a.checkout_rating < 4",
    ];
    const params = [companyId];
    let idx = 2;

    if (allowedEmployeeIds) {
      parts.push(`a.employee_id = ANY($${idx++}::int[])`);
      params.push(allowedEmployeeIds);
    }
    appendSqlLocationScope(parts, params, req.user, "location_id", "a");
    if (staff_id) {
      parts.push(`a.employee_id = $${idx++}`);
      params.push(staff_id);
    }
    if (location_id) {
      parts.push(`a.location_id = $${idx++}`);
      params.push(location_id);
    }

    const { data, error } = await query(
      `SELECT ${CHECKOUT_FEEDBACK_SELECT} ${CHECKOUT_FEEDBACK_FROM}
       WHERE ${parts.join(" AND ")}
       ORDER BY a.out_time DESC NULLS LAST
       LIMIT 500`,
      params
    );
    if (error) throw error;

    res.json({ success: true, rows: data || [] });
  } catch (err) {
    console.error("listCheckoutFeedback:", err);
    res.status(500).json({ success: false, message: "Failed to load checkout feedback", error: err.message });
  }
};

exports.patchCheckoutFeedbackReview = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.user;
    const { id } = req.params;
    const { feedback_review_status, feedback_progress_notes } = req.body;

    if (!VALID_STATUS.has(String(feedback_review_status || ""))) {
      return res.status(400).json({
        success: false,
        message: "feedback_review_status must be pending, genuine, or false_positive",
      });
    }

    const notes = feedback_progress_notes != null ? String(feedback_progress_notes).trim() : "";

    const { data: row, error: fetchErr } = await queryOne(
      `SELECT id, employee_id, checkout_rating, company_id, location_id
       FROM attendance WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchErr || !row) {
      return res.status(404).json({ success: false, message: "Attendance record not found" });
    }

    if (row.checkout_rating == null || row.checkout_rating >= 4) {
      return res.status(400).json({ success: false, message: "This record is not a low-rating checkout" });
    }

    if (req.user.isScopedToLocation && req.user.locationId && row.location_id !== req.user.locationId) {
      return res.status(403).json({ success: false, message: "Not allowed to update this record" });
    }

    if (Number(tierLevel) === 2) {
      const { data: st } = await queryOne(
        `SELECT id, tier_level, location_id FROM staff WHERE id = $1 AND company_id = $2`,
        [row.employee_id, companyId]
      );

      if (!st || ![3, 4, 5].includes(Number(st.tier_level))) {
        return res.status(403).json({ success: false, message: "Not allowed to update this record" });
      }
      if (req.user.isScopedToLocation && req.user.locationId && st.location_id !== req.user.locationId) {
        return res.status(403).json({ success: false, message: "Not allowed to update this record" });
      }
    }

    const updatePayload = {
      feedback_review_status,
      feedback_progress_notes: feedback_review_status === "genuine" ? notes || null : null,
      updated_at: new Date().toISOString(),
    };

    const { error } = await updateOne(
      "attendance",
      updatePayload,
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    const { data, error: selectErr } = await queryOne(
      `SELECT ${CHECKOUT_FEEDBACK_SELECT} ${CHECKOUT_FEEDBACK_FROM}
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );
    if (selectErr) throw selectErr;

    res.json({ success: true, row: data });
  } catch (err) {
    console.error("patchCheckoutFeedbackReview:", err);
    res.status(500).json({ success: false, message: "Failed to update review", error: err.message });
  }
};
