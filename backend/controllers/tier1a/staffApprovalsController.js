const { query, queryOne, queryMaybeOne, updateOne, update, insert } = require("../../utils/pg");
const { hashPassword } = require("../../utils/auth");
const { syncUsersTablePassword } = require("../../utils/staffPasswordSync");
const { normalizeEmail } = require("../../utils/emailNormalize");
const {
  normalizeWageType,
  parseMonthlyAllottedDaysOff,
  parseMonthlyApplyAttendanceSalary,
} = require("../../utils/wageHelpers");
const { syncStaffAvailabilityColumn } = require("../../utils/staffJobAvailability");
const notificationHelper = require("../../utils/notificationHelper");
const {
  insertStaffProfileActivityLog,
} = require("../../utils/staffProfileChangeSummary");

const STAFF_EMBED = `json_build_object(
  'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
  'email', s.email, 'role', s.role, 'company_id', s.company_id, 'location_id', s.location_id
) AS staff`;

// @desc    Get all pending staff approvals (for tier 1a)
// @route   GET /api/tier1a/staff-approvals/pending
// @access  Tier 1a (Tier 11)
exports.getPendingApprovals = async (req, res) => {
  try {
    const { company_id } = req.user;

    const { data: approvals, error } = await query(
      `SELECT sa.*, ${STAFF_EMBED}
       FROM staff_approvals sa
       LEFT JOIN staff s ON s.id = sa.staff_id
       WHERE sa.status = 'pending'
       ORDER BY sa.created_at DESC`
    );

    if (error) throw error;

    const filteredApprovals = (approvals || []).filter((approval) => {
      if (approval.staff && approval.staff.company_id === company_id) {
        return true;
      }
      return approval.original_data?.company_id === company_id;
    });

    res.json({
      success: true,
      count: filteredApprovals.length,
      approvals: filteredApprovals,
    });
  } catch (err) {
    console.error("Error in getPendingApprovals:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch pending approvals",
      error: err.message,
    });
  }
};

// @desc    Approve a staff update request
// @route   PUT /api/tier1a/staff-approvals/:id/approve
// @access  Tier 1a (Tier 11)
exports.approveStaffUpdate = async (req, res) => {
  try {
    const { id: userId, company_id } = req.user;
    const { id } = req.params;

    const { data: approval, error: approvalError } = await queryOne(
      `SELECT * FROM staff_approvals WHERE id = $1 AND status = 'pending'`,
      [id]
    );

    if (approvalError || !approval) {
      return res.status(404).json({
        success: false,
        message: "Approval request not found or already processed",
      });
    }

    const { data: staff } = await queryOne(
      `SELECT company_id FROM staff WHERE id = $1`,
      [approval.staff_id]
    );

    if (!staff || staff.company_id !== company_id) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized: Staff member does not belong to your company",
      });
    }

    const { data: approver } = await queryOne(
      `SELECT name FROM users WHERE id = $1`,
      [userId]
    );

    const proposedData = approval.proposed_data;

    let servicesText = "";
    if (Array.isArray(proposedData.services)) {
      servicesText = proposedData.services.filter((s) => s && s.trim().length > 0).join(", ");
    } else if (typeof proposedData.services === "string") {
      servicesText = proposedData.services;
    }

    const rawTier =
      proposedData.tierLevel !== undefined && proposedData.tierLevel !== null && proposedData.tierLevel !== ""
        ? proposedData.tierLevel
        : proposedData.tier_level;
    let nextTierLevel = null;
    if (rawTier !== undefined && rawTier !== null && rawTier !== "") {
      const n = typeof rawTier === "number" ? rawTier : parseInt(rawTier, 10);
      if (Number.isFinite(n) && (n === 1 || n === 11 || (n >= 2 && n <= 8))) {
        nextTierLevel = n;
      }
    }

    const proposedWt = normalizeWageType(proposedData.wageType || proposedData.wage_type);
    const isMonthlyWage = proposedWt.toLowerCase() === "monthly";
    const originalRow = approval.original_data || {};

    let monthlyApplyAttendance = false;
    if (isMonthlyWage) {
      if (
        Object.prototype.hasOwnProperty.call(proposedData, "monthlyApplyAttendanceSalary") ||
        Object.prototype.hasOwnProperty.call(proposedData, "monthly_apply_attendance_salary")
      ) {
        monthlyApplyAttendance = parseMonthlyApplyAttendanceSalary(
          proposedData.monthlyApplyAttendanceSalary !== undefined
            ? proposedData.monthlyApplyAttendanceSalary
            : proposedData.monthly_apply_attendance_salary
        );
      } else {
        monthlyApplyAttendance = parseMonthlyApplyAttendanceSalary(
          originalRow.monthly_apply_attendance_salary
        );
      }
    }

    let monthlyAllotted = 0;
    if (isMonthlyWage && monthlyApplyAttendance) {
      if (
        proposedData.monthlyAllottedDaysOff !== undefined &&
        proposedData.monthlyAllottedDaysOff !== null
      ) {
        monthlyAllotted = parseMonthlyAllottedDaysOff(proposedData.monthlyAllottedDaysOff);
      } else if (
        proposedData.monthly_allotted_days_off !== undefined &&
        proposedData.monthly_allotted_days_off !== null
      ) {
        monthlyAllotted = parseMonthlyAllottedDaysOff(proposedData.monthly_allotted_days_off);
      } else {
        monthlyAllotted = parseMonthlyAllottedDaysOff(originalRow.monthly_allotted_days_off);
      }
    }

    const updateData = {
      first_name: proposedData.firstName || proposedData.first_name,
      last_name: proposedData.lastName || proposedData.last_name,
      role: proposedData.role,
      mobile: proposedData.mobile,
      email: normalizeEmail(proposedData.email),
      sin_number: proposedData.sin || proposedData.sin_number || null,
      wage_type: proposedWt,
      wage_rate: parseFloat(proposedData.wageRate || proposedData.wage_rate),
      monthly_allotted_days_off: monthlyAllotted,
      monthly_apply_attendance_salary: monthlyApplyAttendance,
      services: servicesText,
      updated_at: new Date().toISOString(),
    };
    if (nextTierLevel !== null) {
      updateData.tier_level = nextTierLevel;
    }

    if (typeof proposedData.expertiseTags !== "undefined") {
      updateData.expertise_tags = Array.isArray(proposedData.expertiseTags)
        ? proposedData.expertiseTags
        : [];
    }

    if (typeof proposedData.locationId !== "undefined" || typeof proposedData.location_id !== "undefined") {
      const lid = proposedData.locationId ?? proposedData.location_id;
      updateData.location_id = lid != null && String(lid).trim() ? String(lid).trim() : null;
    }

    if (typeof proposedData.isFranchiseStaff !== "undefined" || typeof proposedData.franchiseLocationId !== "undefined") {
      if (proposedData.isFranchiseStaff && proposedData.franchiseLocationId) {
        updateData.is_franchise_staff = true;
        updateData.franchise_location_id = String(proposedData.franchiseLocationId).trim();
      } else {
        updateData.is_franchise_staff = false;
        updateData.franchise_location_id = null;
      }
    }

    let passwordHashForSync = null;
    if (proposedData.password && String(proposedData.password).trim()) {
      passwordHashForSync = await hashPassword(String(proposedData.password).trim());
      updateData.password = passwordHashForSync;
    }

    const staffId =
      typeof approval.staff_id === "string" ? parseInt(approval.staff_id, 10) : approval.staff_id;
    const { data: updatedStaff, error: updateError } = await updateOne(
      "staff",
      updateData,
      "id = $1",
      [staffId]
    );

    if (updateError) {
      console.error("Error updating staff:", updateError);
      throw updateError;
    }

    try {
      await syncStaffAvailabilityColumn(staffId, {
        companyId: company_id,
        locationId: null,
      });
      const { data: refreshedAvail } = await queryMaybeOne(
        `SELECT availability FROM staff WHERE id = $1`,
        [staffId]
      );
      if (refreshedAvail?.availability != null) {
        updatedStaff.availability = refreshedAvail.availability;
      }
    } catch (availSyncErr) {
      console.warn("approveStaffUpdate: availability sync failed:", availSyncErr?.message || availSyncErr);
    }

    if (updatedStaff?.user_id) {
      const userPatch = {};
      if (typeof proposedData.isFranchiseStaff !== "undefined" || typeof proposedData.franchiseLocationId !== "undefined") {
        if (proposedData.isFranchiseStaff && proposedData.franchiseLocationId) {
          userPatch.is_franchise_staff = true;
          userPatch.franchise_location_id = String(proposedData.franchiseLocationId).trim();
        } else {
          userPatch.is_franchise_staff = false;
          userPatch.franchise_location_id = null;
        }
      }
      if (nextTierLevel !== null) {
        userPatch.tier_level = nextTierLevel;
      }
      if (updatedStaff.email) {
        userPatch.email = updatedStaff.email;
      }
      if (passwordHashForSync) {
        userPatch.password = passwordHashForSync;
      }
      if (Object.keys(userPatch).length > 0) {
        const { error: userUpdErr } = await update("users", userPatch, "id = $1", [updatedStaff.user_id]);
        if (userUpdErr) {
          console.error("Could not sync user row after staff approval:", userUpdErr);
          if (passwordHashForSync) {
            return res.status(500).json({
              success: false,
              message:
                "Staff was updated but login credentials could not be synced to the user account.",
              error: userUpdErr.message,
            });
          }
        } else {
          console.log(
            "approveStaffUpdate: user row synced for user_id:",
            updatedStaff.user_id,
            passwordHashForSync ? "(including password)" : ""
          );
        }
      }
    }

    if (passwordHashForSync && !updatedStaff?.user_id) {
      console.log(
        "approveStaffUpdate: staff has no user_id, syncing password by email:",
        updatedStaff?.email
      );
      const { error: loginPwdErr } = await syncUsersTablePassword({
        userId: null,
        email: updatedStaff?.email,
        passwordHash: passwordHashForSync,
      });
      if (loginPwdErr) {
        console.error("Could not sync login password after staff approval:", loginPwdErr);
        return res.status(500).json({
          success: false,
          message:
            "Staff was updated but login password could not be synced to the user account. Verify email matches the login user.",
          error: loginPwdErr.message,
        });
      }
    }

    const { error: statusError } = await update(
      "staff_approvals",
      {
        status: "approved",
        approved_by: userId,
        approved_by_name: approver?.name || "Unknown",
        approved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      "id = $1",
      [id]
    );

    if (statusError) {
      console.error("Error updating approval status:", statusError);
      throw statusError;
    }

    if (updatedStaff?.user_id) {
      try {
        await notificationHelper.notifyStaffProfileUpdatedFromSources({
          companyId: company_id,
          locationId: updatedStaff.location_id || null,
          staffUserId: updatedStaff.user_id,
          updatedByName: approver?.name || "Tier 1A",
          beforeSource: approval.original_data,
          afterSource: updateData,
          passwordChanged: !!passwordHashForSync,
        });
      } catch (notifErr) {
        console.warn("approveStaffUpdate: staff profile notification failed:", notifErr?.message || notifErr);
      }
    }

    try {
      const staffName =
        `${(updatedStaff?.first_name || approval.original_data?.first_name || "").trim()} ${(updatedStaff?.last_name || approval.original_data?.last_name || "").trim()}`.trim() ||
        "Staff";
      const changeLines = await notificationHelper.buildStaffProfileChangeLinesWithDisplayNames(
        approval.original_data,
        updateData,
        { companyId: company_id, useUpdateMerge: true, passwordChanged: !!passwordHashForSync }
      );
      const requesterName = approval.requested_by_name || "Unknown";

      if (changeLines.length > 0) {
        await insertStaffProfileActivityLog({
          userId,
          companyId: company_id,
          locationId: updatedStaff?.location_id || approval.original_data?.location_id || null,
          staffId: approval.staff_id,
          requesterTier: 11,
          action: "update_approved",
          updatedByName: approver?.name || "Tier 1A",
          staffName,
          changeLines,
          beforeSource: approval.original_data,
          afterSource: updateData,
        });

        await notificationHelper.notifyStaffDirectUpdateToOversightTiers({
          companyId: company_id,
          staffName,
          updatedByName: `${approver?.name || "Tier 1A"} (approved changes by ${requesterName})`,
          beforeSource: approval.original_data,
          afterSource: updateData,
          useUpdateMerge: true,
          passwordChanged: !!passwordHashForSync,
          targetTierLevels: [1, 11],
        });
      }
    } catch (auditErr) {
      console.warn("approveStaffUpdate: audit/oversight notification failed:", auditErr?.message || auditErr);
    }

    res.json({
      success: true,
      message: "Staff update approved and applied successfully",
      staff: updatedStaff,
    });
  } catch (err) {
    console.error("Error in approveStaffUpdate:", err);
    res.status(500).json({
      success: false,
      message: "Failed to approve staff update",
      error: err.message,
    });
  }
};

// @desc    Reject a staff update request
// @route   PUT /api/tier1a/staff-approvals/:id/reject
// @access  Tier 1a (Tier 11)
exports.rejectStaffUpdate = async (req, res) => {
  try {
    const { id: userId, company_id } = req.user;
    const { id } = req.params;
    const { rejectionReason } = req.body;

    const { data: approval, error: approvalError } = await queryOne(
      `SELECT * FROM staff_approvals WHERE id = $1 AND status = 'pending'`,
      [id]
    );

    if (approvalError || !approval) {
      return res.status(404).json({
        success: false,
        message: "Approval request not found or already processed",
      });
    }

    const staffId =
      typeof approval.staff_id === "string" ? parseInt(approval.staff_id, 10) : approval.staff_id;
    const { data: staff } = await queryOne(`SELECT company_id FROM staff WHERE id = $1`, [staffId]);

    if (!staff || staff.company_id !== company_id) {
      return res.status(403).json({
        success: false,
        message: "Unauthorized: Staff member does not belong to your company",
      });
    }

    const { data: approver } = await queryOne(`SELECT name FROM users WHERE id = $1`, [userId]);

    const { error: statusError } = await update(
      "staff_approvals",
      {
        status: "rejected",
        approved_by: userId,
        approved_by_name: approver?.name || "Unknown",
        approved_at: new Date().toISOString(),
        rejection_reason: rejectionReason || "No reason provided",
        updated_at: new Date().toISOString(),
      },
      "id = $1",
      [id]
    );

    if (statusError) {
      console.error("Error updating approval status:", statusError);
      throw statusError;
    }

    res.json({
      success: true,
      message: "Staff update request rejected",
    });
  } catch (err) {
    console.error("Error in rejectStaffUpdate:", err);
    res.status(500).json({
      success: false,
      message: "Failed to reject staff update",
      error: err.message,
    });
  }
};
