const { queryOne, updateOne } = require("../../utils/pg");
const { runStaffLinkedChangePassword } = require("../../utils/staffPasswordSync");

const STAFF_PROFILE_SELECT = `
  id, first_name, last_name, email, mobile, role, tier_level, status,
  wage_type, wage_rate, services, created_at, sin_number, user_id
`;

function formatProfile(profile, lastLogin) {
  return {
    id: profile.id,
    employee_id: profile.id,
    name: `${profile.first_name} ${profile.last_name}`.trim(),
    first_name: profile.first_name,
    last_name: profile.last_name,
    email: profile.email,
    phone: profile.mobile,
    mobile: profile.mobile,
    role: profile.role,
    tier_level: profile.tier_level,
    status: profile.status,
    wage_type: profile.wage_type,
    wage_rate: profile.wage_rate,
    services: profile.services || [],
    created_at: profile.created_at,
    last_login: lastLogin,
    sin: profile.sin_number,
  };
}

exports.getProfile = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;

    const { data: profile, error } = await queryOne(
      `SELECT ${STAFF_PROFILE_SELECT} FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (error) throw error;
    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "Profile not found. Staff record may not be linked to your user account.",
      });
    }

    const { data: userData } = await queryOne(
      "SELECT last_login FROM users WHERE id = $1",
      [userId]
    );

    res.json({ success: true, profile: formatProfile(profile, userData?.last_login || null) });
  } catch (err) {
    console.error("Error in getProfile:", err);
    res.status(500).json({ success: false, message: "Failed to fetch profile", error: err.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;
    const { first_name, last_name, email, mobile, role, services } = req.body;

    if (!first_name || !email || !mobile) {
      return res.status(400).json({
        success: false,
        message: "First name, email, and mobile are required",
      });
    }

    const { data: staffRecord, error: fetchError } = await queryOne(
      "SELECT id FROM staff WHERE user_id = $1 AND company_id = $2",
      [userId, companyId]
    );

    if (fetchError || !staffRecord) {
      return res.status(404).json({ success: false, message: "Staff profile not found" });
    }

    const { data: existingUser } = await queryOne(
      "SELECT id FROM staff WHERE company_id = $1 AND email = $2 AND id != $3",
      [companyId, email, staffRecord.id]
    );

    if (existingUser) {
      return res.status(400).json({ success: false, message: "Email is already taken by another user" });
    }

    const { data: updatedProfile, error } = await updateOne(
      "staff",
      {
        first_name: first_name.trim(),
        last_name: last_name?.trim() || "",
        email: email.trim(),
        mobile: mobile.trim(),
        role: role?.trim() || "",
        services: services || [],
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [staffRecord.id, companyId]
    );

    if (error) throw error;
    if (!updatedProfile) {
      return res.status(404).json({ success: false, message: "Profile not found" });
    }

    const { data: userData } = await queryOne(
      "SELECT last_login FROM users WHERE id = $1",
      [userId]
    );

    res.json({
      success: true,
      message: "Profile updated successfully",
      profile: formatProfile(updatedProfile, userData?.last_login || null),
    });
  } catch (err) {
    console.error("Error in updateProfile:", err);
    res.status(500).json({ success: false, message: "Failed to update profile", error: err.message });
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
      return res.status(result.status).json({ success: false, message: result.message });
    }

    res.json({ success: true, message: "Password changed successfully" });
  } catch (err) {
    console.error("Error in changePassword:", err);
    res.status(500).json({ success: false, message: "Failed to change password", error: err.message });
  }
};
