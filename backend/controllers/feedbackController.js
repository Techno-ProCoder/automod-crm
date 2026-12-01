const { query, queryOne, insert, updateOne } = require("../utils/pg");

// Create a new feedback ticket (any authenticated user, all tiers)
exports.createFeedback = async (req, res) => {
  try {
    const { company_id, location_id, id, tier_level, name, email } = req.user || {};
    const { subject, description, category, priority } = req.body;

    if (!company_id) {
      return res.status(400).json({
        success: false,
        message: "Company context missing on user",
      });
    }

    if (!subject || !description) {
      return res.status(400).json({
        success: false,
        message: "Subject and description are required",
      });
    }

    const { data, error } = await insert("feedback_tickets", {
      company_id,
      location_id,
      created_by: id,
      created_by_name: name || email || "User",
      created_by_tier: tier_level,
      subject,
      description,
      category: category || "issue",
      priority: priority || "medium",
      status: "open",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (error) {
      console.error("createFeedback error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to create feedback",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Feedback submitted successfully",
      feedback: data,
    });
  } catch (err) {
    console.error("createFeedback exception:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to create feedback",
    });
  }
};

// Get feedback tickets created by the current user
exports.getMyFeedback = async (req, res) => {
  try {
    const { company_id, id } = req.user || {};

    if (!company_id || !id) {
      return res.status(400).json({
        success: false,
        message: "User context missing",
      });
    }

    const { data, error } = await query(
      `SELECT * FROM feedback_tickets
       WHERE company_id = $1 AND created_by = $2
       ORDER BY created_at DESC`,
      [company_id, id]
    );

    if (error) {
      console.error("getMyFeedback error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch feedback",
      });
    }

    return res.json({
      success: true,
      feedback: data || [],
    });
  } catch (err) {
    console.error("getMyFeedback exception:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch feedback",
    });
  }
};

// Tier 0 – list all feedback tickets (optionally filtered)
exports.getAllFeedbackForAdmin = async (req, res) => {
  try {
    const { status, company_id, location_id } = req.query;

    let sql = "SELECT * FROM feedback_tickets WHERE 1=1";
    const params = [];
    let pi = 1;

    if (status) {
      sql += ` AND status = $${pi++}`;
      params.push(status);
    }
    if (company_id) {
      sql += ` AND company_id = $${pi++}`;
      params.push(company_id);
    }
    if (location_id) {
      sql += ` AND location_id = $${pi++}`;
      params.push(location_id);
    }
    sql += " ORDER BY created_at DESC";

    const { data, error } = await query(sql, params);

    if (error) {
      console.error("getAllFeedbackForAdmin error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch feedback",
      });
    }

    return res.json({
      success: true,
      feedback: data || [],
    });
  } catch (err) {
    console.error("getAllFeedbackForAdmin exception:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch feedback",
    });
  }
};

// Tier 0 – get single feedback ticket
exports.getFeedbackByIdForAdmin = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await queryOne(
      "SELECT * FROM feedback_tickets WHERE id = $1",
      [id]
    );

    if (error || !data) {
      console.error("getFeedbackByIdForAdmin error:", error);
      return res.status(404).json({
        success: false,
        message: "Feedback not found",
      });
    }

    return res.json({
      success: true,
      feedback: data,
    });
  } catch (err) {
    console.error("getFeedbackByIdForAdmin exception:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch feedback",
    });
  }
};

// Tier 0 – reply/update status on a ticket
exports.updateFeedbackForAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, admin_response } = req.body;
    const { id: adminId, name, tier_level } = req.user || {};

    const updatePayload = {
      updated_at: new Date().toISOString(),
    };

    if (status) {
      updatePayload.status = status;
    }
    if (admin_response !== undefined) {
      updatePayload.admin_response = admin_response;
      updatePayload.responded_by = adminId;
      updatePayload.responded_by_name = name || "Super Admin";
      updatePayload.responded_by_tier = tier_level;
      updatePayload.responded_at = new Date().toISOString();
    }

    const { data, error } = await updateOne(
      "feedback_tickets",
      updatePayload,
      "id = $1",
      [id]
    );

    if (error) {
      console.error("updateFeedbackForAdmin error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to update feedback",
      });
    }

    return res.json({
      success: true,
      message: "Feedback updated successfully",
      feedback: data,
    });
  } catch (err) {
    console.error("updateFeedbackForAdmin exception:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to update feedback",
    });
  }
};
