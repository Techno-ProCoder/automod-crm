const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");
const { hashPassword, verifyPassword } = require("../../utils/auth");

const STAFF_PROFILE_COLS = `
  id, first_name, last_name, email, mobile, role, tier_level, status,
  wage_type, wage_rate, services, created_at, updated_at, sin_number, user_id, location_id`;

exports.getProfile = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;

    const { data, error } = await queryOne(
      `SELECT s.id, s.first_name, s.last_name, s.email, s.mobile, s.role, s.tier_level, s.status,
              s.wage_type, s.wage_rate, s.services, s.created_at, s.updated_at, s.sin_number,
              s.user_id, s.location_id,
              json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations
       FROM staff s
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE s.user_id = $1 AND s.company_id = $2`,
      [userId, companyId]
    );

    if (error && error.code !== 'PGRST116') {
      throw error;
    }

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "Profile not found. Staff record may not be linked to your user account." 
      });
    }

    let lastLogin = null;
    try {
      const { data: userRow, error: userErr } = await queryMaybeOne(
        `SELECT last_login FROM users WHERE id = $1`,
        [userId]
      );
      if (!userErr && userRow) lastLogin = userRow.last_login;
    } catch (_) { /* ignore */ }

    res.json({
      success: true,
      profile: {
        id: data.id,
        employee_id: data.id,
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        mobile: data.mobile,
        phone: data.mobile,
        role: data.role,
        tier_level: data.tier_level,
        status: data.status,
        wage_type: data.wage_type,
        wage_rate: data.wage_rate,
        services: data.services || [],
        created_at: data.created_at,
        updated_at: data.updated_at,
        last_login: lastLogin,
        sin: data.sin_number,
        location_id: data.location_id,
        location_name: data.locations?.name || 'N/A'
      }
    });
  } catch (err) {
    console.error("Error in getProfile:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch profile",
      error: err.message 
    });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const updates = req.body;

    delete updates.id;
    delete updates.company_id;
    delete updates.location_id;
    delete updates.created_by;
    delete updates.employee_id;
    delete updates.tier_level;
    delete updates.sin;
    delete updates.wage_type;
    delete updates.wage_rate;
    delete updates.user_id;

    const { data: staffRecord, error: fetchError } = await queryOne(
      `SELECT id, location_id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (fetchError || !staffRecord) {
      return res.status(404).json({
        success: false,
        message: "Staff profile not found"
      });
    }

    const { data, error } = await updateOne(
      "staff",
      { ...updates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [staffRecord.id, companyId]
    );

    if (error) throw error;

    let locationName = 'N/A';
    if (data.location_id) {
      const { data: loc } = await queryOne(
        `SELECT name FROM locations WHERE id = $1`,
        [data.location_id]
      );
      if (loc) locationName = loc.name || 'N/A';
    }

    res.json({
      success: true,
      message: "Profile updated successfully",
      profile: {
        id: data.id,
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        mobile: data.mobile,
        phone: data.mobile,
        role: data.role,
        tier_level: data.tier_level,
        status: data.status,
        location_id: data.location_id,
        location_name: locationName
      }
    });
  } catch (err) {
    console.error("Error in updateProfile:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to update profile",
      error: err.message 
    });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { id: userId } = req.user;
    const { current_password, new_password } = req.body;

    if (!current_password || !new_password) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required"
      });
    }

    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 6 characters long"
      });
    }

    const { data: userRow, error: userError } = await queryOne(
      `SELECT id, password FROM users WHERE id = $1`,
      [userId]
    );

    if (userError || !userRow) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    if (!userRow.password) {
      return res.status(400).json({
        success: false,
        message: "Unable to verify current password"
      });
    }

    const isCurrentPasswordValid = await verifyPassword(current_password, userRow.password);

    if (!isCurrentPasswordValid) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect"
      });
    }

    const newPasswordHash = await hashPassword(new_password);

    const { error } = await updateOne(
      "users",
      { password: newPasswordHash },
      "id = $1",
      [userId]
    );

    if (error) throw error;

    const { data: staffLink } = await queryMaybeOne(
      `SELECT id FROM staff WHERE user_id = $1`,
      [userId]
    );
    if (staffLink?.id) {
      await updateOne(
        "staff",
        { password: newPasswordHash, updated_at: new Date().toISOString() },
        "id = $1",
        [staffLink.id]
      );
    }

    res.json({
      success: true,
      message: "Password changed successfully"
    });
  } catch (err) {
    console.error("Error in changePassword:", err);
    res.status(500).json({
      success: false,
      message: "Failed to change password",
      error: err.message
    });
  }
};
