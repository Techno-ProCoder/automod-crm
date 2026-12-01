const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");
const { runStaffLinkedChangePassword } = require("../../utils/staffPasswordSync");

const STAFF_PROFILE_COLS = `
  id, first_name, last_name, email, mobile, role, tier_level, status,
  wage_type, wage_rate, services, created_at, updated_at, sin_number, user_id, location_id`;

exports.getProfile = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;

    const { data, error } = await queryOne(
      `SELECT ${STAFF_PROFILE_COLS} FROM staff
       WHERE user_id = $1 AND company_id = $2 AND location_id = $3`,
      [userId, companyId, locationId]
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
    const { data: userData } = await queryOne(
      `SELECT last_login FROM users WHERE id = $1`,
      [userId]
    );
    
    if (userData) {
      lastLogin = userData.last_login;
    }

    let locationName = 'N/A';
    if (data.location_id) {
      const { data: locationData } = await queryOne(
        `SELECT id, name, branch_code FROM locations WHERE id = $1 AND company_id = $2`,
        [data.location_id, companyId]
      );

      if (locationData) {
        locationName = locationData.name || 'N/A';
      }
    }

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
        location_name: locationName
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
    const { companyId, locationId, id: userId } = req.user;
    const updates = req.body;

    delete updates.id;
    delete updates.company_id;
    delete updates.location_id;
    delete updates.created_by;
    delete updates.employee_id;
    delete updates.tier_level;
    delete updates.sin;
    delete updates.user_id;

    const { data: staffRecord, error: fetchError } = await queryOne(
      `SELECT id, location_id FROM staff
       WHERE user_id = $1 AND company_id = $2 AND location_id = $3`,
      [userId, companyId, locationId]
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
      "id = $1 AND company_id = $2 AND location_id = $3",
      [staffRecord.id, companyId, locationId]
    );

    if (error) throw error;

    let locationName = 'N/A';
    if (data.location_id) {
      const { data: locationData } = await queryOne(
        `SELECT id, name, branch_code FROM locations WHERE id = $1 AND company_id = $2`,
        [data.location_id, companyId]
      );

      if (locationData) {
        locationName = locationData.name || 'N/A';
      }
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
    const companyId = req.user.companyId ?? req.user.company_id;
    const { current_password, new_password } = req.body;

    const result = await runStaffLinkedChangePassword({
      userId,
      companyId,
      current_password,
      new_password,
    });
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
      });
    }

    res.json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (err) {
    console.error("Error in changePassword:", err);
    res.status(500).json({
      success: false,
      message: "Failed to change password",
      error: err.message,
    });
  }
};
