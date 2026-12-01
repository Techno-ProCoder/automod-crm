const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");
const { hashPassword } = require("../../utils/auth");
const { syncUsersTablePassword } = require("../../utils/staffPasswordSync");
const { normalizeEmail } = require("../../utils/emailNormalize");
const notificationHelper = require("../../utils/notificationHelper");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");
const {
  normalizeWageType,
  parseMonthlyAllottedDaysOff,
  parseMonthlyApplyAttendanceSalary,
} = require("../../utils/wageHelpers");
const {
  getActiveJobBusyEnrichment,
  enrichStaffRowWithJobAvailability,
} = require("../../utils/staffJobAvailability");
const { omitStaffPassword } = require("../../utils/omitStaffPassword");

// Helper: resolve tier 3 user's location from req.user or staff table
async function resolveTier3Location(req) {
  let locId = req.user?.locationId ?? req.user?.location_id ?? null;
  const companyId = req.user?.companyId ?? req.user?.company_id ?? null;
  if (locId || !req.user?.id) return { locationId: locId, companyId };
  if ((req.user?.tierLevel ?? 0) < 3 && (req.user?.tier_level ?? 0) < 3) return { locationId: locId, companyId };
  const { data: myStaff } = await queryMaybeOne(
    `SELECT location_id FROM staff WHERE user_id = $1 AND company_id = $2`,
    [req.user.id, companyId]
  );
  if (myStaff?.location_id) locId = myStaff.location_id;
  else if (req.user?.email) {
    const { data: byEmail } = await queryMaybeOne(
      `SELECT location_id FROM staff WHERE email = $1 AND company_id = $2`,
      [normalizeEmail(req.user.email || ""), companyId]
    );
    if (byEmail?.location_id) locId = byEmail.location_id;
  }
  return { locationId: locId, companyId };
}

/** Strip SIN / wage / salary fields from all Tier 3 staff API responses. */
function redactCompensationForTier3StaffListRow(row) {
  if (!row || typeof row !== "object") return row;
  return {
    ...row,
    sin_number: null,
    wage_type: null,
    wage_rate: null,
    monthly_allotted_days_off: null,
    monthly_apply_attendance_salary: null,
  };
}

// 📌 Get all staff for user's location only (Tier 3 sees only staff at their location)
exports.getAllStaff = async (req, res) => {
  try {
    const { locationId: effectiveLocationId, companyId: effectiveCompanyId } = await resolveTier3Location(req);
    const { role, status, search, active_only } = req.query;

    if (!effectiveLocationId) {
      return res.status(400).json({
        success: false,
        message: "Your location could not be determined. Please contact an administrator to ensure your staff record is properly linked to a location."
      });
    }

    const parts = [
      "company_id = $1",
      "location_id = $2",
      "tier_level >= 3",
    ];
    const params = [effectiveCompanyId, effectiveLocationId];
    if (role) {
      params.push(role);
      parts.push(`role = $${params.length}`);
    }
    if (status) {
      params.push(status);
      parts.push(`status = $${params.length}`);
    } else if (active_only === "true" || active_only === true) {
      parts.push("(status = 'active' OR status IS NULL)");
    }
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      params.push(`%${safeSearch}%`);
      const p = `$${params.length}`;
      parts.push(`(first_name ILIKE ${p} OR last_name ILIKE ${p} OR email ILIKE ${p})`);
    }

    const { data, error } = await query(
      `SELECT * FROM staff WHERE ${parts.join(" AND ")} ORDER BY first_name ASC`,
      params
    );

    if (error) throw error;

    let jobBusyEnrichment = {
      busyStaffIds: new Set(),
      staffIdToJob: new Map(),
    };
    if (effectiveCompanyId && effectiveLocationId) {
      try {
        jobBusyEnrichment = await getActiveJobBusyEnrichment({
          companyId: effectiveCompanyId,
          locationId: effectiveLocationId,
        });
      } catch (availErr) {
        console.warn("Tier3 getAllStaff: job availability enrichment failed:", availErr?.message || availErr);
      }
    }

    const staffWithAvailability = (data || []).map((row) =>
      redactCompensationForTier3StaffListRow(
        omitStaffPassword(
          enrichStaffRowWithJobAvailability(
            row,
            jobBusyEnrichment.busyStaffIds,
            jobBusyEnrichment.staffIdToJob
          )
        )
      )
    );

    res.json({
      success: true,
      count: staffWithAvailability.length,
      staff: staffWithAvailability
    });
  } catch (err) {
    console.error("Error in getAllStaff:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch staff",
      error: err.message 
    });
  }
};

// 📌 Get staff by ID (location-restricted: only staff at tier 3 user's location)
exports.getStaffById = async (req, res) => {
  try {
    const { locationId: effectiveLocationId, companyId: effectiveCompanyId } = await resolveTier3Location(req);
    const { id } = req.params;

    if (!effectiveLocationId) {
      return res.status(400).json({ success: false, message: "Your location could not be determined." });
    }

    const { data, error } = await queryOne(
      `SELECT * FROM staff WHERE id = $1 AND company_id = $2 AND location_id = $3 AND tier_level >= 3`,
      [id, effectiveCompanyId, effectiveLocationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({ 
        success: false, 
        message: "Staff member not found" 
      });
    }

    res.json({
      success: true,
      staff: redactCompensationForTier3StaffListRow(omitStaffPassword(data))
    });
  } catch (err) {
    console.error("Error in getStaffById:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch staff member",
      error: err.message 
    });
  }
};

// 📌 Create new staff (location-restricted)
exports.createStaff = async (req, res) => {
  try {
    console.log("=== TIER 3 CREATE STAFF ===");
    console.log("Request body:", JSON.stringify(req.body, null, 2));
    console.log("User info:", req.user);

    const { locationId, companyId } = await resolveTier3Location(req);
    const userId = req.user?.id;
    const {
      firstName,
      lastName,
      role,
      mobile,
      email,
      password,
      services = [],
      expertiseTags = [],
      tierLevel
    } = req.body;

    // Validate required fields (last name is optional).
    // Tier 3 cannot set SIN / wage / salary — those stay null/default for Tier 1/1A.
    if (!String(firstName || "").trim() || !String(role || "").trim() || !mobile || !email) {
      return res.status(400).json({ 
        success: false,
        message: "All required fields must be filled: First Name, Role, Mobile, and Email" 
      });
    }

    // Get tier_level from request body or default to 5 (Operations Staff)
    // Tier 3 can create Tier 3–5 staff at their location
    const finalTierLevel = tierLevel ? parseInt(tierLevel) : 5;

    if (finalTierLevel < 3 || finalTierLevel > 5) {
      return res.status(400).json({
        success: false,
        message:
          "Tier 3 can only create Tier 3 (Store Manager), Tier 4 (Sales Rep), or Tier 5 (Operations Staff) staff members.",
      });
    }

    // Check if email already exists in staff
    console.log("Checking email uniqueness in staff...");
    const { data: emailCheck } = await query(
      `SELECT id FROM staff WHERE email = $1`,
      [normalizeEmail(email)]
    );
    
    if (emailCheck && emailCheck.length > 0) {
      return res.status(400).json({ 
        success: false,
        message: "Email already exists. Please use a different email address." 
      });
    }

    // Check if user exists with this email, if not create one
    let existingUser = null;
    let staffPasswordHash = null;
    if (password && String(password).trim()) {
      staffPasswordHash = await hashPassword(String(password).trim());
    }

    const { data: userCheck, error: userCheckError } = await queryMaybeOne(
      `SELECT id, company_id, location_id, tier_level FROM users WHERE email = $1`,
      [normalizeEmail(email)]
    );

    if (userCheckError && userCheckError.code !== 'PGRST116') {
      console.error("Error checking for existing user:", userCheckError);
    }

    if (userCheck && userCheck.id) {
      existingUser = userCheck;
      console.log("User already exists:", existingUser.id);
      if (staffPasswordHash) {
        const { error: pwdSyncErr } = await syncUsersTablePassword({
          userId: existingUser.id,
          email: normalizeEmail(email),
          passwordHash: staffPasswordHash,
        });
        if (pwdSyncErr) {
          console.warn("Could not sync password to existing user row:", pwdSyncErr);
        }
      }
    } else {
      // Create new user first
      console.log("Creating new user...");
      const userName = [firstName, lastName]
        .map((s) => (s || "").trim())
        .filter(Boolean)
        .join(" ") || "Staff";
      // Note: users table doesn't have location_id - only staff table has it
      const { data: newUser, error: userError } = await insert("users", {
        company_id: companyId,
        name: userName,
        email: normalizeEmail(email),
        tier_level: finalTierLevel,
        status: "active",
        password: staffPasswordHash,
        created_by: userId,
      });

      if (userError) {
        console.error("Error creating user:", userError);
        if (userError.code === '23505') {
          return res.status(400).json({ 
            success: false,
            message: "Email already exists in users table. Please use a different email address." 
          });
        }
        throw userError;
      }

      existingUser = newUser;
      console.log("✅ User created with ID:", existingUser.id);
    }

    if (!existingUser || !existingUser.id) {
      return res.status(500).json({ 
        success: false, 
        message: "Failed to get or create user. Please try again." 
      });
    }

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Your location could not be determined. Please contact an administrator to ensure your staff record is linked to a location."
      });
    }

    // Convert services array to text (services is TEXT in schema, not array)
    let servicesText = '';
    if (Array.isArray(services)) {
      servicesText = services.filter(s => s && s.trim().length > 0).join(', ');
    } else if (typeof services === 'string') {
      servicesText = services;
    }

    // Tier 3 cannot set compensation or SIN — defaults only; Tier 1/1A set real values later.
    const staffInsertData = {
      user_id: existingUser.id, // Always link to user_id
      company_id: companyId, // Force user's company
      location_id: locationId, // TIER 3: Force user's location
      tier_level: finalTierLevel,
      first_name: firstName.trim(),
      last_name: (lastName || "").trim(),
      role: role.trim(),
      mobile: mobile.trim(),
      email: normalizeEmail(email),
      sin_number: null,
      wage_type: "Monthly",
      wage_rate: 0,
      monthly_allotted_days_off: 0,
      monthly_apply_attendance_salary: false,
      status: 'active',
      availability: 'available',
      password: staffPasswordHash,
      services: servicesText,
      expertise_tags: Array.isArray(expertiseTags) ? expertiseTags : [],
      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    console.log("Staff insert data:", JSON.stringify(staffInsertData, null, 2));

    const { data, error } = await insert("staff", staffInsertData);

    if (error) {
      console.error("Error creating staff:", error);
      throw error;
    }

    console.log("✅ Staff member created with ID:", data.id);

    res.status(201).json({
      success: true,
      message: "Staff member created successfully",
      staff: redactCompensationForTier3StaffListRow({
        ...data,
        services: services || []
      })
    });
  } catch (err) {
    console.error("Error in createStaff (Tier 3):", err);
    res.status(500).json({ 
      success: false, 
      message: err.message || "Failed to create staff member",
      error: err.message 
    });
  }
};

// 📌 Update staff (location-restricted) — Tier 3 submits for Tier 1A approval (same as Tier 2)
exports.updateStaff = async (req, res) => {
  try {
    const { locationId, companyId } = await resolveTier3Location(req);
    const userId = req.user?.id;
    const userTier = req.user?.tier_level ?? req.user?.tierLevel;
    const { id } = req.params;
    const {
      firstName,
      lastName,
      role,
      mobile,
      email,
      tierLevel,
      password,
      services = [],
      expertiseTags = undefined
    } = req.body;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: "Your location could not be determined. Please contact an administrator."
      });
    }

    // Validate required fields (last name is optional)
    if (!String(firstName || "").trim() || !String(role || "").trim() || !mobile || !email) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled: First Name, Role, Mobile, and Email"
      });
    }

    // Check if email exists for another staff member
    const { data: emailCheck } = await query(
      `SELECT id FROM staff WHERE email = $1 AND company_id = $2 AND id != $3`,
      [normalizeEmail(email), companyId, id]
    );

    if (emailCheck && emailCheck.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Email already exists. Please use a different email address."
      });
    }

    // Get current staff (must be in same location)
    const { data: currentStaff, error: staffError } = await queryOne(
      `SELECT * FROM staff WHERE id = $1 AND company_id = $2 AND location_id = $3 AND tier_level >= 3`,
      [id, companyId, locationId]
    );

    if (staffError || !currentStaff) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found or access denied (location restricted)"
      });
    }

    // Get requester info
    const { data: requester } = await queryOne(
      `SELECT name FROM users WHERE id = $1`,
      [userId]
    );

    let proposedTierLevel = currentStaff.tier_level;
    if (tierLevel !== undefined && tierLevel !== null && tierLevel !== "") {
      const t = typeof tierLevel === "number" ? tierLevel : parseInt(tierLevel, 10);
      if (!Number.isFinite(t) || t < 3 || t > 5) {
        return res.status(400).json({
          success: false,
          message: "Tier 3 may only set staff tier to 3, 4, or 5.",
        });
      }
      proposedTierLevel = t;
    }

    // Always preserve existing SIN / wage / salary — Tier 3 cannot view or change them.
    const normalizedWt = normalizeWageType(currentStaff.wage_type || "Monthly");
    const isMonthlyWage = normalizedWt.toLowerCase() === "monthly";
    const applyMonthlyAttendance =
      isMonthlyWage &&
      parseMonthlyApplyAttendanceSalary(currentStaff.monthly_apply_attendance_salary);
    const wageRateNum = Number.isFinite(parseFloat(currentStaff.wage_rate))
      ? parseFloat(currentStaff.wage_rate)
      : 0;

    const proposedData = {
      firstName: (firstName || "").trim(),
      lastName: (lastName || "").trim(),
      role: (role || "").trim(),
      mobile: (mobile || "").trim(),
      email: normalizeEmail(email || ""),
      sin: currentStaff.sin_number || null,
      wageType: normalizedWt,
      wageRate: wageRateNum,
      monthlyAllottedDaysOff: applyMonthlyAttendance
        ? parseMonthlyAllottedDaysOff(currentStaff.monthly_allotted_days_off)
        : 0,
      monthlyApplyAttendanceSalary: applyMonthlyAttendance,
      tierLevel: proposedTierLevel,
      services: Array.isArray(services) ? services.filter(s => s && String(s).trim().length > 0) : [],
      expertiseTags: typeof expertiseTags !== 'undefined' ? (Array.isArray(expertiseTags) ? expertiseTags : []) : undefined,
      password: password ? password.trim() : undefined
    };

    const staffIdInt = parseInt(id, 10);
    if (isNaN(staffIdInt)) {
      return res.status(400).json({ success: false, message: "Invalid staff ID" });
    }

    const { data: approval, error: approvalError } = await insert("staff_approvals", {
      staff_id: staffIdInt,
      requested_by: userId,
      requested_by_name: requester?.name || "Unknown",
      requested_by_tier: userTier ?? 3,
      status: "pending",
      original_data: currentStaff,
      proposed_data: proposedData,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (approvalError) {
      console.error('Tier 3 staff approval insert error:', approvalError);
      return res.status(500).json({
        success: false,
        message: "Failed to create approval request. Please try again.",
        error: approvalError.message
      });
    }

    const staffName = `${(currentStaff.first_name || '').trim()} ${(currentStaff.last_name || '').trim()}`.trim() || 'Staff';
    try {
      await notificationHelper.notifyStaffApprovalNeeded(
        companyId,
        staffName,
        requester?.name || 'Store user',
        'Staff profile update'
      );
    } catch (notifErr) {
      console.warn('Staff approval notification failed:', notifErr);
    }

    return res.status(200).json({
      success: true,
      message: 'Staff update request submitted for approval. A Tier 1A approver will review your changes.',
      approval: approval
        ? {
            id: approval.id,
            staff_id: approval.staff_id,
            status: approval.status,
            created_at: approval.created_at,
          }
        : approval,
      requiresApproval: true
    });
  } catch (err) {
    console.error("Error in updateStaff (Tier 3):", err);
    res.status(500).json({
      success: false,
      message: err.message || "Failed to submit staff update for approval",
      error: err.message
    });
  }
};

// 📌 Delete staff (location-restricted)
exports.deleteStaff = async (req, res) => {
  try {
    const { locationId, companyId } = await resolveTier3Location(req);
    if (!locationId) {
      return res.status(400).json({ success: false, message: "Your location could not be determined." });
    }
    const { id } = req.params;

    const { error } = await remove(
      "staff",
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Staff member deleted successfully"
    });
  } catch (err) {
    console.error("Error in deleteStaff:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to delete staff member",
      error: err.message 
    });
  }
};

// 📌 Get staff statistics (location-restricted)
exports.getStaffStats = async (req, res) => {
  try {
    const { locationId, companyId } = await resolveTier3Location(req);
    if (!locationId) {
      return res.status(400).json({ success: false, message: "Your location could not be determined." });
    }

    const { data, error } = await query(
      `SELECT role, status, tier_level FROM staff
       WHERE company_id = $1 AND location_id = $2 AND tier_level >= 3`,
      [companyId, locationId]
    );

    if (error) throw error;

    const stats = {
      total: data.length,
      by_role: {},
      by_status: {
        active: data.filter(s => s.status === 'active').length,
        inactive: data.filter(s => s.status === 'inactive').length,
        on_leave: data.filter(s => s.status === 'on_leave').length
      }
    };

    // Count by role
    data.forEach(staff => {
      if (!stats.by_role[staff.role]) {
        stats.by_role[staff.role] = 0;
      }
      stats.by_role[staff.role]++;
    });

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getStaffStats:", err);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch staff statistics",
      error: err.message 
    });
  }
};

// 📌 Update staff expertise tags only (Tier 3 can assign expertise to staff at their location)
exports.updateStaffExpertise = async (req, res) => {
  try {
    const { locationId, companyId } = await resolveTier3Location(req);
    if (!locationId) {
      return res.status(400).json({ success: false, message: "Your location could not be determined." });
    }
    const { id } = req.params;
    const { expertiseTags } = req.body;

    // Validate that expertise tags is an array
    if (!Array.isArray(expertiseTags)) {
      return res.status(400).json({
        success: false,
        message: "Expertise tags must be an array"
      });
    }

    // First verify the staff member exists and is accessible to Tier 3
    const { data: existingStaff, error: fetchError } = await queryOne(
      `SELECT id, tier_level, first_name, last_name, location_id FROM staff
       WHERE id = $1 AND company_id = $2 AND location_id = $3 AND tier_level >= 3`,
      [id, companyId, locationId]
    );

    if (fetchError || !existingStaff) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found or access denied (location restricted)"
      });
    }

    // Update only the expertise_tags field
    const { data: updatedStaff, error: updateError } = await updateOne(
      "staff",
      { expertise_tags: expertiseTags, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (updateError) {
      console.error("Error updating staff expertise:", updateError);
      throw updateError;
    }

    res.json({
      success: true,
      message: "Staff expertise updated successfully",
      staff: updatedStaff
    });
  } catch (err) {
    console.error("Error in updateStaffExpertise (Tier 3):", err);
    res.status(500).json({
      success: false,
      message: "Failed to update staff expertise",
      error: err.message
    });
  }
};

