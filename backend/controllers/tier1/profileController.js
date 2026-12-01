const { query, queryOne, updateOne } = require("../../utils/pg");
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

    const { data: userData } = await queryOne("SELECT last_login FROM users WHERE id = $1", [userId]);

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

    const { data: userData } = await queryOne("SELECT last_login FROM users WHERE id = $1", [userId]);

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

exports.updateLastLogin = async (req, res) => {
  try {
    const { id: userId } = req.user;

    const { error } = await updateOne(
      "users",
      { last_login: new Date().toISOString() },
      "id = $1",
      [userId]
    );
    if (error) throw error;

    res.json({ success: true, message: "Last login updated successfully" });
  } catch (err) {
    console.error("Error in updateLastLogin:", err);
    res.status(500).json({ success: false, message: "Failed to update last login", error: err.message });
  }
};

exports.getActivityLog = async (req, res) => {
  try {
    res.json({ success: true, message: "Activity logging not yet implemented", activities: [] });
  } catch (err) {
    console.error("Error in getActivityLog:", err);
    res.status(500).json({ success: false, message: "Failed to fetch activity log", error: err.message });
  }
};

exports.getProfileStats = async (req, res) => {
  try {
    const { id: userId, companyId } = req.user;

    const { data: staffRecord, error: fetchError } = await queryOne(
      "SELECT id FROM staff WHERE user_id = $1 AND company_id = $2",
      [userId, companyId]
    );

    if (fetchError || !staffRecord) {
      return res.json({
        success: true,
        stats: {
          jobs: { total: 0, completed: 0, active: 0, completion_rate: "0.0" },
          attendance: { total_days: 0, present_days: 0, attendance_rate: "0.0" },
        },
      });
    }

    const staffId = staffRecord.id;

    const { data: jobAssignments, error: jobsError } = await query(
      `SELECT job_id, status, assigned_at FROM job_staff_assignments
       WHERE company_id = $1 AND staff_id = $2`,
      [companyId, staffId]
    );
    if (jobsError) throw jobsError;

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data: attendance, error: attendanceError } = await query(
      `SELECT status, created_at FROM attendance
       WHERE company_id = $1 AND employee_id = $2 AND created_at >= $3`,
      [companyId, staffId, thirtyDaysAgo]
    );
    if (attendanceError) throw attendanceError;

    const totalJobs = jobAssignments ? jobAssignments.length : 0;
    const activeJobs = jobAssignments ? jobAssignments.filter((job) => job.status === "active").length : 0;
    const completedJobs = jobAssignments ? jobAssignments.filter((job) => job.status === "completed").length : 0;

    const totalAttendanceDays = attendance ? attendance.length : 0;
    const presentDays = attendance
      ? attendance.filter((record) => record.status === "present" || record.status === "confirmed").length
      : 0;
    const attendanceRate = totalAttendanceDays > 0 ? ((presentDays / totalAttendanceDays) * 100).toFixed(1) : "0.0";

    res.json({
      success: true,
      stats: {
        jobs: {
          total: totalJobs,
          completed: completedJobs,
          active: activeJobs,
          completion_rate: totalJobs > 0 ? ((completedJobs / totalJobs) * 100).toFixed(1) : "0.0",
        },
        attendance: {
          total_days: totalAttendanceDays,
          present_days: presentDays,
          attendance_rate: attendanceRate,
        },
      },
    });
  } catch (err) {
    console.error("Error in getProfileStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch profile statistics", error: err.message });
  }
};
