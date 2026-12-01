const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../utils/pg");
const { hashPassword } = require("../utils/auth");
const { syncUsersTablePassword } = require("../utils/staffPasswordSync");
const { normalizeEmail } = require("../utils/emailNormalize");
const { appendSqlLocationScope } = require("../utils/franchiseScope");
const notificationHelper = require("../utils/notificationHelper");
const {
  normalizeWageType,
  parseMonthlyAllottedDaysOff,
  parseMonthlyApplyAttendanceSalary,
} = require("../utils/wageHelpers");
const {
  getActiveJobBusyEnrichment,
  enrichStaffRowWithJobAvailability,
  syncStaffAvailabilityColumn,
} = require("../utils/staffJobAvailability");
const {
  staffUpdateRequiresTier1AApproval,
  insertStaffProfileActivityLog,
} = require("../utils/staffProfileChangeSummary");
const { canManageStaffEmploymentStatus } = require("../utils/staffStatusAccess");
const { omitStaffPassword } = require("../utils/omitStaffPassword");
const { normalizePhoneDigits } = require("../utils/phoneNormalize");

/** Prefer staff.mobile; if empty (e.g. signup→tier0 assign left it blank), use users.phone as 10-digit local. */
function staffMobileFromUserPhone(phone) {
  const digits = normalizePhoneDigits(phone);
  if (!digits) return "";
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function stripWageFields(row) {
  return {
    ...row,
    wage_type: null,
    wage_rate: null,
    monthly_allotted_days_off: null,
    monthly_apply_attendance_salary: null,
  };
}

/** Tier 2 list API must not expose wage for Tier 1 / 1A / same-tier 2 (UI + defense in depth). */
function redactCompensationForTier2StaffListRow(row) {
  const tl = row.tier_level;
  if (tl === 1 || tl === 2 || tl === 11) {
    return stripWageFields(row);
  }
  return row;
}

/**
 * Tier 1 only (not 1A): redact wage for other Tier 1 / 1A staff (own record stays visible).
 */
function redactCompensationForTier1PeerStaffListRow(row, requesterUserId) {
  const tl = row.tier_level;
  if (tl !== 1 && tl !== 11) return row;
  if (
    requesterUserId != null &&
    row.user_id != null &&
    String(requesterUserId) === String(row.user_id)
  ) {
    return row;
  }
  return stripWageFields(row);
}

exports.getAllStaff = async (req, res) => {
  try {
    const userCompanyId = req.user?.company_id || null;
    const { status, active_only } = req.query;

    const staffParts = [];
    const staffParams = [];

    if (userCompanyId) {
      staffParams.push(userCompanyId);
      staffParts.push(`s.company_id = $${staffParams.length}`);
    }

    if (status) {
      staffParams.push(status);
      staffParts.push(`s.status = $${staffParams.length}`);
    } else if (active_only === "true" || active_only === true) {
      staffParts.push("(s.status = 'active' OR s.status IS NULL)");
    }

    appendSqlLocationScope(staffParts, staffParams, req.user, "location_id", "s");

    const staffWhere = staffParts.length ? `WHERE ${staffParts.join(" AND ")}` : "";
    const { data: staffList, error: staffError } = await query(
      `SELECT s.*, u.phone AS user_phone
       FROM staff s
       LEFT JOIN users u ON (
         (s.user_id IS NOT NULL AND u.id = s.user_id)
         OR (s.user_id IS NULL AND LOWER(u.email) = LOWER(s.email))
       )
       ${staffWhere}
       ORDER BY s.id DESC`,
      staffParams
    );
    if (staffError) throw staffError;

    // Collect all expertise tag IDs across staff
    const allTagIds = Array.from(
      new Set(
        (staffList || [])
          .flatMap(s => Array.isArray(s.expertise_tags) ? s.expertise_tags : [])
          .filter(Boolean)
      )
    );

    let idToExpertise = new Map();
    if (allTagIds.length > 0) {
      const expParts = [`id = ANY($1::uuid[])`];
      const expParams = [allTagIds];
      if (userCompanyId) {
        expParams.push(userCompanyId);
        expParts.push(`company_id = $${expParams.length}`);
      }
      const { data: expertiseList, error: expError } = await query(
        `SELECT id, name, category, is_active, company_id FROM expertise WHERE ${expParts.join(" AND ")}`,
        expParams
      );
      if (expError) throw expError;
      idToExpertise = new Map((expertiseList || []).map(e => [e.id, e]));
    }

    let jobBusyEnrichment = {
      busyStaffIds: new Set(),
      staffIdToJob: new Map(),
    };
    if (userCompanyId) {
      const scopeLocationId =
        req.user?.isScopedToLocation && req.user?.locationId ? req.user.locationId : null;
      try {
        jobBusyEnrichment = await getActiveJobBusyEnrichment({
          companyId: userCompanyId,
          locationId: scopeLocationId,
        });
      } catch (availErr) {
        console.warn("getAllStaff: job availability enrichment failed:", availErr?.message || availErr);
      }
    }

    const enriched = (staffList || []).map(s => {
      const tags = Array.isArray(s.expertise_tags) ? s.expertise_tags : [];
      const names = tags.map(id => idToExpertise.get(id)?.name).filter(Boolean);
      const { user_phone: userPhone, ...staffRow } = s;
      const mobile =
        String(staffRow.mobile || "").trim() ||
        staffMobileFromUserPhone(userPhone) ||
        "";
      return enrichStaffRowWithJobAvailability(
        omitStaffPassword({
          ...staffRow,
          mobile,
          expertise_names: names,
        }),
        jobBusyEnrichment.busyStaffIds,
        jobBusyEnrichment.staffIdToJob
      );
    });

    const requesterTier = req.user?.tier_level ?? req.user?.tierLevel;
    const requesterUserId = req.user?.id ?? req.user?.user_id ?? null;
    let payload = enriched;
    if (requesterTier === 2) {
      payload = enriched.map(redactCompensationForTier2StaffListRow);
    } else if (requesterTier === 1) {
      payload = enriched.map((row) =>
        redactCompensationForTier1PeerStaffListRow(row, requesterUserId)
      );
    }

    res.json(payload);
  } catch (err) {
    console.error("Error in getAllStaff:", err);
    res.status(500).json({
      error: "Failed to fetch staff",
      details: err.message
    });
  }
};

exports.createStaff = async (req, res) => {
  try {
    console.log("=== STARTING CREATE STAFF ===");
    console.log("Request body:", JSON.stringify(req.body, null, 2));
    console.log("User info:", req.user);

    const {
      firstName,
      lastName,
      role,
      mobile,
      email,
      sin,
      wageType = "Monthly",
      wageRate,
      monthlyAllottedDaysOff,
      monthlyApplyAttendanceSalary,
      password,
      services = [],
      expertiseTags = [],
      tierLevel,
      locationId,
      companyId,
      isFranchiseStaff,
      franchiseLocationId
    } = req.body;

    // Tier 7 (Command Station) only requires email; other tiers need all fields
    const isCommandStation = parseInt(tierLevel) === 7;
    const requesterTier = req.user?.tier_level ?? req.user?.tierLevel;
    const creatingTier = tierLevel != null && tierLevel !== "" ? parseInt(tierLevel, 10) : NaN;
    // Tier 2 cannot set wage for peer/above; Tier 1 cannot set wage for Tier 1/1A on create
    // (Tier 1A may set all wages)
    const allowMissingWageOnCreate =
      (Number(requesterTier) === 2 && [1, 2, 11].includes(creatingTier)) ||
      (Number(requesterTier) === 1 && [1, 11].includes(creatingTier));
    if (!isCommandStation) {
      if (
        !String(firstName || "").trim() ||
        !String(role || "").trim() ||
        !mobile ||
        !email ||
        (!wageRate && !allowMissingWageOnCreate)
      ) {
        return res.status(400).json({
          error: "All required fields must be filled: First Name, Role, Mobile, Email, and Wage Rate"
        });
      }
    } else {
      if (!email) {
        return res.status(400).json({
          error: "Email is required for Command Station accounts"
        });
      }
    }

    // Get company_id from request body or logged-in user
    const finalCompanyId = companyId || req.user?.company_id || req.user?.companyId || null;
    console.log("Final Company ID:", finalCompanyId, "from companyId:", companyId, "req.user.company_id:", req.user?.company_id);

    if (!finalCompanyId) {
      console.error("Company ID is missing! Request body companyId:", companyId, "User company_id:", req.user?.company_id);
      return res.status(400).json({
        error: "Company ID is required. Please ensure you are logged in with a company assignment."
      });
    }

    // Get tier_level from request body or default to 5 (Operations Staff)
    const finalTierLevel = tierLevel ? parseInt(tierLevel) : (req.user?.tier_level || 5);
    console.log("Final Tier Level:", finalTierLevel);

    const isTier1CompanyStaff = requesterTier === 1 || requesterTier === 11;

    // Validate tier level (1 = Company Admin for Tier 1 / 1A; 2–8 operational tiers)
    if (finalTierLevel === 1) {
      if (!isTier1CompanyStaff) {
        return res.status(400).json({
          error: "Only Tier 1 or Tier 1A can create Tier 1 company admin staff.",
        });
      }
    } else if (finalTierLevel < 2 || finalTierLevel > 8) {
      return res.status(400).json({
        error: "Tier level must be Tier 1 or between 2 and 8 for staff members.",
      });
    }

    const isOptionalLocationTier = finalTierLevel === 1 || finalTierLevel === 2;
    let finalLocationId;
    if (isOptionalLocationTier) {
      finalLocationId =
        locationId != null && String(locationId).trim() !== ""
          ? String(locationId).trim()
          : null;
    } else {
      finalLocationId =
        (locationId != null && String(locationId).trim() !== ""
          ? String(locationId).trim()
          : null) ||
        req.user?.location_id ||
        req.user?.locationId ||
        null;
      if (!finalLocationId) {
        return res.status(400).json({
          error: "Location is required for this tier level.",
        });
      }
    }
    console.log("Final Location ID:", finalLocationId);

    // Check if email already exists in staff
    console.log("Checking email uniqueness in staff...");
    const { data: emailCheck } = await query(
      `SELECT id FROM staff WHERE email = $1`,
      [normalizeEmail(email)]
    );

    if (emailCheck && emailCheck.length > 0) {
      return res.status(400).json({
        error: "Email already exists. Please use a different email address."
      });
    }

    // Check if user exists with this email, if not create one
    let existingUser = null;
    let staffPasswordHash = null;
    if (password && String(password).trim()) {
      staffPasswordHash = await hashPassword(String(password).trim());
    }

    const { data: userCheck, error: userCheckError } = await queryMaybeOne(
      `SELECT id, company_id, franchise_location_id AS location_id, tier_level FROM users WHERE email = $1`,
      [normalizeEmail(email)]
    );

    if (userCheckError) {
      console.error("Error checking for existing user:", userCheckError);
    }

    if (userCheck && userCheck.id) {
      existingUser = userCheck;
      console.log("User already exists:", existingUser.id);
      if (staffPasswordHash) {
        const { error: pwdSyncErr } = await updateOne(
          "users",
          { password: staffPasswordHash },
          "id = $1",
          [existingUser.id]
        );
        if (pwdSyncErr) {
          console.warn("Could not sync password to existing user row:", pwdSyncErr);
        }
      }
    } else {
      // Create new user first
      console.log("Creating new user...");
      console.log("User data - company_id:", finalCompanyId, "tier_level:", finalTierLevel, "(location_id will be set in staff table)");

      const userName = [firstName, lastName]
        .map((s) => (s || "").trim())
        .filter(Boolean)
        .join(" ") || "Staff";
      // Note: users table has franchise fields for franchise staff detection in auth middleware
      const userInsertData = {
        company_id: finalCompanyId,
        name: userName,
        email: normalizeEmail(email),
        tier_level: finalTierLevel,
        status: 'active',
        password: staffPasswordHash,
        created_by: req.user?.id || null
      };

      // Set franchise flags on user if creating franchise staff
      if (isFranchiseStaff && franchiseLocationId) {
        userInsertData.is_franchise_staff = true;
        userInsertData.franchise_location_id = franchiseLocationId;
      }

      const { data: newUser, error: userError } = await insert("users", userInsertData);

      if (userError) {
        console.error("Error creating user:", userError);
        // Check if it's a duplicate email error
        if (userError.code === '23505') {
          return res.status(400).json({
            error: "Email already exists in users table. Please use a different email address."
          });
        }
        throw userError;
      }

      existingUser = newUser;
      console.log("✅ User created with ID:", existingUser.id);
    }

    if (!existingUser || !existingUser.id) {
      return res.status(500).json({
        error: "Failed to get or create user. Please try again."
      });
    }

    // Insert staff member
    console.log("Inserting staff member...");
    console.log("Staff data - company_id:", finalCompanyId, "location_id:", finalLocationId, "tier_level:", finalTierLevel, "user_id:", existingUser.id);

    // Convert services array to text (services is TEXT in schema, not array)
    let servicesText = '';
    if (Array.isArray(services)) {
      servicesText = services.filter(s => s && s.trim().length > 0).join(', ');
    } else if (typeof services === 'string') {
      servicesText = services;
    }

    // Validate finalCompanyId one more time before insert
    if (!finalCompanyId) {
      console.error("CRITICAL: finalCompanyId is null before staff insert!");
      console.error("Request body companyId:", companyId);
      console.error("req.user.company_id:", req.user?.company_id);
      console.error("req.user.companyId:", req.user?.companyId);
      return res.status(500).json({
        error: "Company ID is missing. Cannot create staff without company assignment."
      });
    }

    // Ensure company_id is a valid UUID string
    const companyIdString = String(finalCompanyId).trim();
    if (!companyIdString || companyIdString === 'null' || companyIdString === 'undefined') {
      console.error("CRITICAL: Invalid company_id format:", finalCompanyId);
      return res.status(500).json({
        error: "Invalid Company ID format. Cannot create staff."
      });
    }

    const normalizedWt = normalizeWageType(wageType || "Monthly");
    const isMonthlyWage = normalizedWt.toLowerCase() === "monthly";
    const applyMonthlyAttendance =
      !allowMissingWageOnCreate &&
      isMonthlyWage &&
      parseMonthlyApplyAttendanceSalary(monthlyApplyAttendanceSalary);
    const wageRateNum =
      allowMissingWageOnCreate &&
      (wageRate === undefined || wageRate === null || String(wageRate).trim() === "")
        ? 0
        : parseFloat(wageRate);

    const staffInsertData = {
      user_id: existingUser.id, // Always link to user_id
      company_id: companyIdString, // Store company_id from tier1 user (ensured to be valid)
      location_id: finalLocationId || null,
      tier_level: finalTierLevel,
      first_name: firstName.trim(),
      last_name: (lastName || "").trim(),
      role: role.trim(),
      mobile: mobile.trim(),
      email: normalizeEmail(email),
      sin_number: sin ? sin.trim() : null,
      wage_type: normalizedWt,
      wage_rate: Number.isFinite(wageRateNum) ? wageRateNum : 0,
      monthly_allotted_days_off: applyMonthlyAttendance
        ? parseMonthlyAllottedDaysOff(monthlyAllottedDaysOff)
        : 0,
      monthly_apply_attendance_salary: applyMonthlyAttendance,
      status: "active", // Default status
      availability: "available", // Default availability
      password: staffPasswordHash,
      services: servicesText,
      expertise_tags: Array.isArray(expertiseTags) ? expertiseTags : [],
      created_by: req.user?.id || null, // Set created_by to the tier1 user creating the employee
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Set franchise fields on staff if creating franchise staff
    if (isFranchiseStaff && franchiseLocationId) {
      staffInsertData.is_franchise_staff = true;
      staffInsertData.franchise_location_id = franchiseLocationId;
    }

    console.log("Staff insert data:", JSON.stringify(staffInsertData, null, 2));

    const { data: newStaff, error: staffError } = await insert("staff", staffInsertData);

    if (staffError) {
      console.error("Error creating staff:", staffError);
      throw staffError;
    }
    console.log("✅ Staff member created with ID:", newStaff.id);

    // Note: staff_jobs table doesn't exist in current schema
    // Services are already stored in the staff.services column (array)
    // The staffInsertData already includes the services field

    console.log("✅ Staff creation completed successfully");

    // Return the created staff with services from the request
    const responseData = {
      ...newStaff,
      services: services || []
    };

    res.status(201).json(responseData);

  } catch (err) {
    console.error("❌ CREATE STAFF ERROR:", err);
    console.error("Error details:", {
      code: err.code,
      detail: err.detail,
      message: err.message
    });

    let errorMessage = "Failed to create staff member. Please try again.";

    if (err.code === "23505") { // Unique violation
      errorMessage = "Email already exists. Please use a different email address.";
    } else if (err.code === "23502") { // Not null violation
      errorMessage = "Missing required fields. Please check your input.";
    } else if (err.code === "22P02") { // Invalid input syntax
      errorMessage = "Invalid data format. Please check wage rate and other fields.";
    } else if (err.code === "23503") { // Foreign key violation
      errorMessage = "Invalid service reference. Please check the services.";
    }

    res.status(500).json({
      error: errorMessage,
      details: err.message,
      code: err.code
    });
    console.log("=== CREATE STAFF COMPLETED ===");
  }
};

exports.updateStaff = async (req, res) => {
  try {
    console.log("Starting updateStaff...");
    console.log("Staff ID:", req.params.id);
    console.log("User tier:", req.user?.tier_level);

    const { id } = req.params;
    const {
      firstName,
      lastName,
      role,
      mobile,
      email,
      sin,
      wageType = "Monthly",
      wageRate,
      monthlyAllottedDaysOff,
      monthlyApplyAttendanceSalary,
      password,
      services = [],
      expertiseTags = undefined,
      locationId,
      tierLevel,
      isFranchiseStaff,
      franchiseLocationId
    } = req.body;

    const parseStaffTierLevel = (tl) => {
      if (tl === undefined || tl === null || tl === "") return null;
      const n = typeof tl === "number" ? tl : parseInt(tl, 10);
      return Number.isFinite(n) ? n : null;
    };
    const parsedTier = parseStaffTierLevel(tierLevel);
    const requesterTier = req.user?.tier_level ?? req.user?.tierLevel;
    const isTier1CompanyStaff =
      requesterTier === 1 || requesterTier === 11;
    if (parsedTier !== null) {
      if (isTier1CompanyStaff) {
        const allowedTier1Page = [1, 2, 3, 4, 5, 6, 7, 8, 11].includes(parsedTier);
        if (!allowedTier1Page) {
          return res.status(400).json({
            error:
              "Tier level must be Tier 1, Tier 1A (11), or between 2 and 8.",
          });
        }
      } else if (parsedTier < 2 || parsedTier > 8) {
        return res.status(400).json({
          error: "Tier level must be between 2 and 8.",
        });
      }
    }

    // Tier 7 (Command Station) only requires email; other tiers need all fields
    const isCommandStation = parsedTier === 7;
    if (!isCommandStation) {
      if (!String(firstName || "").trim() || !String(role || "").trim() || !mobile || !email) {
        return res.status(400).json({
          error: "All required fields must be filled"
        });
      }
    } else {
      if (!email) {
        return res.status(400).json({
          error: "Email is required for Command Station accounts"
        });
      }
    }

    // Check if email exists for other staff members
    const { data: emailCheck } = await query(
      `SELECT id FROM staff WHERE email = $1 AND id != $2`,
      [normalizeEmail(email), id]
    );

    if (emailCheck && emailCheck.length > 0) {
      return res.status(400).json({
        error: "Email already exists. Please use a different email address."
      });
    }

    const currentParts = ["id = $1"];
    const currentParams = [id];

    if (req.user?.company_id) {
      currentParams.push(req.user.company_id);
      currentParts.push(`company_id = $${currentParams.length}`);
    }
    appendSqlLocationScope(currentParts, currentParams, req.user);

    const { data: currentStaff, error: staffFetchErr } = await queryOne(
      `SELECT * FROM staff WHERE ${currentParts.join(" AND ")}`,
      currentParams
    );

    if (staffFetchErr || !currentStaff) {
      return res.status(404).json({
        error: "Staff member not found",
      });
    }

    const effectiveTier =
      parsedTier !== null ? parsedTier : currentStaff.tier_level;
    const wageMissing =
      wageRate === undefined ||
      wageRate === null ||
      String(wageRate).trim() === "";
    const allowMissingWageForTier2Editor =
      (requesterTier === 2 &&
        (effectiveTier === 1 || effectiveTier === 2 || effectiveTier === 11)) ||
      (requesterTier === 1 &&
        (effectiveTier === 1 || effectiveTier === 11) &&
        !(
          req.user?.id != null &&
          currentStaff.user_id != null &&
          String(req.user.id) === String(currentStaff.user_id)
        ));
    const isCommandStationUpdate = effectiveTier === 7;

    if (!isCommandStationUpdate && !allowMissingWageForTier2Editor && wageMissing) {
      return res.status(400).json({
        error: "All required fields must be filled",
      });
    }

    const passwordChanged = !!(password && String(password).trim());
    const needsTier1AApproval =
      (requesterTier === 1 || requesterTier === 2) &&
      staffUpdateRequiresTier1AApproval(currentStaff, req.body, { passwordChanged });

    // Tier 1 / Tier 2: location & expertise apply immediately; other fields need Tier 1A approval
    if (needsTier1AApproval) {
      // Create approval request for tier 1a
      try {
        // Get requester info
        const { data: requester } = await queryOne(
          `SELECT name, tier_level FROM users WHERE id = $1`,
          [req.user.id]
        );

        const useServerCompensation = allowMissingWageForTier2Editor && wageMissing;

        const normalizedWt = useServerCompensation
          ? normalizeWageType(currentStaff.wage_type || "Monthly")
          : normalizeWageType(wageType);
        const isMonthlyWage = normalizedWt.toLowerCase() === "monthly";
        const applyMonthlyAttendance = useServerCompensation
          ? isMonthlyWage &&
            parseMonthlyApplyAttendanceSalary(
              currentStaff.monthly_apply_attendance_salary
            )
          : isMonthlyWage &&
            parseMonthlyApplyAttendanceSalary(monthlyApplyAttendanceSalary);

        const wageRateNum = useServerCompensation
          ? parseFloat(currentStaff.wage_rate)
          : parseFloat(wageRate);

        if (Number.isNaN(wageRateNum)) {
          return res.status(400).json({
            error: "Invalid or missing wage rate",
          });
        }

        // Prepare proposed data (include tier; Tier 1/2 cannot apply directly — Tier 1A approves)
        const proposedData = {
          firstName: firstName.trim(),
          lastName: (lastName || "").trim(),
          role: role.trim(),
          mobile: mobile.trim(),
          email: normalizeEmail(email),
          sin: sin ? sin.trim() : null,
          wageType: normalizedWt,
          wageRate: wageRateNum,
          monthlyAllottedDaysOff: applyMonthlyAttendance
            ? useServerCompensation
              ? parseMonthlyAllottedDaysOff(currentStaff.monthly_allotted_days_off)
              : parseMonthlyAllottedDaysOff(monthlyAllottedDaysOff)
            : 0,
          monthlyApplyAttendanceSalary: applyMonthlyAttendance,
          tierLevel:
            parsedTier !== null ? parsedTier : currentStaff.tier_level,
          services: Array.isArray(services) ? services.filter(s => s && s.trim().length > 0) : [],
          expertiseTags: typeof expertiseTags !== 'undefined' ? (Array.isArray(expertiseTags) ? expertiseTags : []) : undefined,
          password: password ? password.trim() : undefined,
          locationId: locationId != null && String(locationId).trim() ? String(locationId).trim() : null,
          isFranchiseStaff: !!isFranchiseStaff,
          franchiseLocationId: isFranchiseStaff && franchiseLocationId
            ? String(franchiseLocationId).trim()
            : null
        };

        // Create approval request
        // Convert staff_id to integer (staff.id is integer in schema)
        const staffIdInt = parseInt(id, 10);
        if (isNaN(staffIdInt)) {
          return res.status(400).json({
            error: "Invalid staff ID"
          });
        }

        const { data: approval, error: approvalError } = await insert("staff_approvals", {
          staff_id: staffIdInt,
          requested_by: req.user.id,
          requested_by_name: requester?.name || "Unknown",
          requested_by_tier: requesterTier,
          status: "pending",
          original_data: currentStaff,
          proposed_data: proposedData,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

        if (approvalError) {
          console.error('Error creating approval:', approvalError);
          throw approvalError;
        }

        const staffName = `${(currentStaff.first_name || '').trim()} ${(currentStaff.last_name || '').trim()}`.trim() || 'Staff';
        try {
          await notificationHelper.notifyStaffApprovalNeeded(
            req.user.company_id || req.user.companyId,
            staffName,
            requester?.name || 'Unknown',
            'Staff profile update'
          );
        } catch (notifErr) {
          console.warn('Staff approval notification failed:', notifErr);
        }

        try {
          const companyId = req.user.company_id || req.user.companyId || currentStaff.company_id;
          const approvalChangeLines =
            await notificationHelper.buildStaffProfileChangeLinesWithDisplayNames(
              currentStaff,
              proposedData,
              { companyId, useUpdateMerge: true, passwordChanged }
            );
          await insertStaffProfileActivityLog({
            userId: req.user.id,
            companyId: req.user.company_id || req.user.companyId || currentStaff.company_id,
            locationId: currentStaff.location_id || null,
            staffId: staffIdInt,
            requesterTier,
            action: "update_pending_approval",
            updatedByName: requester?.name || "Unknown",
            staffName,
            changeLines: approvalChangeLines,
            beforeSource: currentStaff,
            afterSource: proposedData,
          });
        } catch (logErr) {
          console.warn("Staff approval activity log failed:", logErr?.message || logErr);
        }

        return res.status(200).json({
          success: true,
          message: 'Staff update request submitted for approval. A Tier 1A approver will review your changes.',
          approval: approval,
          requiresApproval: true
        });
      } catch (err) {
        console.error("Error creating approval request:", err);
        return res.status(500).json({
          error: "Failed to create approval request. Please try again.",
          details: err.message
        });
      }
    }

    const directLocationExpertiseOnly =
      (requesterTier === 1 || requesterTier === 2) && !needsTier1AApproval;

    if (
      !isCommandStationUpdate &&
      !directLocationExpertiseOnly &&
      !allowMissingWageForTier2Editor &&
      (wageRate === undefined ||
        wageRate === null ||
        String(wageRate).trim() === "" ||
        Number.isNaN(parseFloat(wageRate)))
    ) {
      return res.status(400).json({
        error: "All required fields must be filled",
      });
    }

    // For tier 11 (tier1a) and other tiers, update directly
    let servicesText = "";
    let normalizedWt = normalizeWageType(wageType);
    let isMonthlyWage = normalizedWt.toLowerCase() === "monthly";
    let applyMonthlyAttendance =
      isMonthlyWage && parseMonthlyApplyAttendanceSalary(monthlyApplyAttendanceSalary);
    let updateData = { updated_at: new Date().toISOString() };
    let syncUserFranchise = false;
    let hashedPasswordForSync = null;

    if (directLocationExpertiseOnly) {
      if (Object.prototype.hasOwnProperty.call(req.body, "locationId")) {
        updateData.location_id =
          locationId != null && String(locationId).trim()
            ? String(locationId).trim()
            : null;
      }
      if (typeof expertiseTags !== "undefined") {
        updateData.expertise_tags = Array.isArray(expertiseTags) ? expertiseTags : [];
      }
      if (Object.prototype.hasOwnProperty.call(req.body, "isFranchiseStaff")) {
        syncUserFranchise = true;
        if (isFranchiseStaff && franchiseLocationId) {
          updateData.is_franchise_staff = true;
          updateData.franchise_location_id = String(franchiseLocationId).trim();
        } else {
          updateData.is_franchise_staff = false;
          updateData.franchise_location_id = null;
        }
      }
    } else {
      // Convert services array to text (services is TEXT in schema, not array)
      if (Array.isArray(services)) {
        servicesText = services.filter((s) => s && s.trim().length > 0).join(", ");
      } else if (typeof services === "string") {
        servicesText = services;
      }

      if (allowMissingWageForTier2Editor && wageMissing) {
        normalizedWt = normalizeWageType(currentStaff.wage_type || "Monthly");
        isMonthlyWage = normalizedWt.toLowerCase() === "monthly";
        applyMonthlyAttendance =
          isMonthlyWage &&
          parseMonthlyApplyAttendanceSalary(currentStaff.monthly_apply_attendance_salary);
      }

      updateData = {
        ...updateData,
        first_name: firstName.trim(),
        last_name: (lastName || "").trim(),
        role: role.trim(),
        mobile: mobile.trim(),
        email: normalizeEmail(email),
        sin_number: sin ? sin.trim() : null,
        wage_type: normalizedWt,
        wage_rate: allowMissingWageForTier2Editor && wageMissing
          ? parseFloat(currentStaff.wage_rate)
          : parseFloat(wageRate),
        monthly_allotted_days_off: applyMonthlyAttendance
          ? allowMissingWageForTier2Editor && wageMissing
            ? parseMonthlyAllottedDaysOff(currentStaff.monthly_allotted_days_off)
            : parseMonthlyAllottedDaysOff(monthlyAllottedDaysOff)
          : 0,
        monthly_apply_attendance_salary: applyMonthlyAttendance,
        services: servicesText,
      };
      if (parsedTier !== null) {
        updateData.tier_level = parsedTier;
      }
      if (typeof expertiseTags !== "undefined") {
        updateData.expertise_tags = Array.isArray(expertiseTags) ? expertiseTags : [];
      }

      if (Object.prototype.hasOwnProperty.call(req.body, "locationId")) {
        updateData.location_id =
          locationId != null && String(locationId).trim()
            ? String(locationId).trim()
            : null;
      }

      if (Object.prototype.hasOwnProperty.call(req.body, "isFranchiseStaff")) {
        syncUserFranchise = true;
        if (isFranchiseStaff && franchiseLocationId) {
          updateData.is_franchise_staff = true;
          updateData.franchise_location_id = String(franchiseLocationId).trim();
        } else {
          updateData.is_franchise_staff = false;
          updateData.franchise_location_id = null;
        }
      }

      if (passwordChanged) {
        hashedPasswordForSync = await hashPassword(String(password).trim());
        updateData.password = hashedPasswordForSync;
      }
    }

    const { data: staffData, error: staffError } = await updateOne(
      "staff",
      updateData,
      "id = $1",
      [id]
    );

    if (staffError) {
      throw staffError;
    }
    if (!staffData) {
      return res.status(404).json({ error: "Staff member not found" });
    }

    const availScopeLocation =
      req.user?.isScopedToLocation && req.user?.locationId ? req.user.locationId : null;
    try {
      await syncStaffAvailabilityColumn(id, {
        companyId: staffData.company_id,
        locationId: null,
      });
      const { data: refreshedAvail } = await queryMaybeOne(
        `SELECT availability FROM staff WHERE id = $1`,
        [id]
      );
      if (refreshedAvail?.availability != null) {
        staffData.availability = refreshedAvail.availability;
      }
    } catch (availSyncErr) {
      console.warn("updateStaff: availability sync failed:", availSyncErr?.message || availSyncErr);
    }

    if (staffData.user_id) {
      const userPatch = {};
      if (syncUserFranchise) {
        if (isFranchiseStaff && franchiseLocationId) {
          userPatch.is_franchise_staff = true;
          userPatch.franchise_location_id = String(franchiseLocationId).trim();
        } else {
          userPatch.is_franchise_staff = false;
          userPatch.franchise_location_id = null;
        }
      }
      if (parsedTier !== null) {
        userPatch.tier_level = parsedTier;
      }
      // Always sync email to users table so login works with the updated email
      if (!directLocationExpertiseOnly && staffData.email) {
        userPatch.email = staffData.email;
      }
      // Sync password directly in the same patch for atomicity
      if (hashedPasswordForSync) {
        userPatch.password = hashedPasswordForSync;
      }
      if (Object.keys(userPatch).length > 0) {
        const { error: userUpdErr } = await updateOne(
          "users",
          userPatch,
          "id = $1",
          [staffData.user_id]
        );
        if (userUpdErr) {
          console.error("Could not sync user row after staff update:", userUpdErr);
          if (hashedPasswordForSync) {
            return res.status(500).json({
              error:
                "Staff record updated but login credentials could not be synced. Check staff email matches the user account or try again.",
              details: userUpdErr.message,
            });
          }
        } else {
          console.log("updateStaff: user row synced successfully for user_id:", staffData.user_id,
            hashedPasswordForSync ? "(including password)" : "(no password change)");
        }
      }
    }

    // Fallback: if staff has no user_id, try syncing password via email lookup
    if (hashedPasswordForSync && !staffData.user_id) {
      console.log("updateStaff: staff has no user_id, syncing password by email:", staffData.email);
      const { error: loginPwdErr } = await syncUsersTablePassword({
        userId: null,
        email: staffData.email,
        passwordHash: hashedPasswordForSync,
      });
      if (loginPwdErr) {
        console.error("Could not sync login password to users table:", loginPwdErr);
        return res.status(500).json({
          error:
            "Staff record updated but login password could not be synced. Check staff email matches the user account or try again.",
          details: loginPwdErr.message,
        });
      }
    }

    if (requesterTier === 1 || requesterTier === 2 || requesterTier === 11) {
      try {
        const { data: editor } = await queryMaybeOne(
          `SELECT name FROM users WHERE id = $1`,
          [req.user.id]
        );
        const updatedByName = editor?.name || req.user.name || "Administrator";
        const staffName =
          `${(staffData.first_name || "").trim()} ${(staffData.last_name || "").trim()}`.trim() ||
          "Staff";
        const staffIdInt = parseInt(id, 10);
        const changeLines = await notificationHelper.buildStaffProfileChangeLinesWithDisplayNames(
          currentStaff,
          staffData,
          {
            companyId: staffData.company_id || req.user.company_id,
            useUpdateMerge: false,
            passwordChanged: !!hashedPasswordForSync,
          }
        );

        if (changeLines.length > 0) {
          await insertStaffProfileActivityLog({
            userId: req.user.id,
            companyId: staffData.company_id || req.user.company_id,
            locationId: staffData.location_id || currentStaff.location_id || null,
            staffId: Number.isFinite(staffIdInt) ? staffIdInt : staffData.id,
            requesterTier,
            action: directLocationExpertiseOnly ? "update_direct" : "update",
            updatedByName,
            staffName,
            changeLines,
            beforeSource: currentStaff,
            afterSource: staffData,
          });

          if (directLocationExpertiseOnly && (requesterTier === 1 || requesterTier === 2)) {
            await notificationHelper.notifyStaffDirectUpdateToOversightTiers({
              companyId: staffData.company_id || req.user.company_id,
              staffName,
              updatedByName,
              beforeSource: currentStaff,
              afterSource: staffData,
              useUpdateMerge: false,
              passwordChanged: !!hashedPasswordForSync,
              targetTierLevels: [1, 11],
            });
          } else if (requesterTier === 11) {
            await notificationHelper.notifyStaffDirectUpdateToOversightTiers({
              companyId: staffData.company_id || req.user.company_id,
              staffName,
              updatedByName,
              beforeSource: currentStaff,
              afterSource: staffData,
              useUpdateMerge: false,
              passwordChanged: !!hashedPasswordForSync,
              targetTierLevels: [1],
            });
          }

          if (staffData?.user_id) {
            await notificationHelper.notifyStaffProfileUpdatedFromSources({
              companyId: staffData.company_id || req.user.company_id,
              locationId: staffData.location_id || null,
              staffUserId: staffData.user_id,
              updatedByName,
              beforeSource: currentStaff,
              afterSource: staffData,
              useUpdateMerge: false,
              passwordChanged: !!hashedPasswordForSync,
            });
          }
        }
      } catch (notifErr) {
        console.warn("updateStaff: staff profile notification failed:", notifErr?.message || notifErr);
      }
    }

    // Return the updated staff data with services from the request
    let jobBusyEnrichment = { busyStaffIds: new Set(), staffIdToJob: new Map() };
    try {
      jobBusyEnrichment = await getActiveJobBusyEnrichment({
        companyId: staffData.company_id,
        locationId: availScopeLocation,
      });
    } catch (_) {
      /* ignore */
    }
    const responseData = enrichStaffRowWithJobAvailability(
      {
        ...staffData,
        services: services || [],
        ...(directLocationExpertiseOnly ? { directUpdate: true } : {}),
      },
      jobBusyEnrichment.busyStaffIds,
      jobBusyEnrichment.staffIdToJob
    );

    res.json(responseData);

  } catch (err) {
    console.error("Update staff error:", err);

    res.status(500).json({
      error: "Failed to update staff member. Please try again.",
      details: err.message
    });
  }
};

// 📌 Activate / deactivate staff (Tier 1, Tier 1A, Tier 2, Tier 3 — strictly lower-privilege tiers only, including 6/7/8)
exports.setStaffEmploymentStatus = async (req, res) => {
  try {
    const requesterTier = req.user?.tier_level ?? req.user?.tierLevel;
    const requesterUserId = req.user?.id;
    const requesterLocationId = req.user?.locationId ?? req.user?.location_id ?? null;
    const { id } = req.params;
    const { status } = req.body;

    if (![1, 2, 3, 11].includes(Number(requesterTier))) {
      return res.status(403).json({
        success: false,
        error: "You are not allowed to change staff employment status",
      });
    }

    const normalizedStatus = String(status || "").trim().toLowerCase();
    if (!["active", "inactive"].includes(normalizedStatus)) {
      return res.status(400).json({
        success: false,
        error: "Status must be active or inactive",
      });
    }

    const statusParts = ["id = $1"];
    const statusParams = [id];
    if (req.user?.company_id) {
      statusParams.push(req.user.company_id);
      statusParts.push(`company_id = $${statusParams.length}`);
    }
    appendSqlLocationScope(statusParts, statusParams, req.user);

    const { data: currentStaff, error: fetchErr } = await queryOne(
      `SELECT * FROM staff WHERE ${statusParts.join(" AND ")}`,
      statusParams
    );
    if (fetchErr || !currentStaff) {
      return res.status(404).json({
        success: false,
        error: "Staff member not found",
      });
    }

    const access = canManageStaffEmploymentStatus({
      requesterTier,
      requesterUserId,
      requesterLocationId,
      targetStaff: currentStaff,
    });
    if (!access.allowed) {
      return res.status(403).json({
        success: false,
        error: access.reason,
      });
    }

    const currentStatus = String(currentStaff.status || "active").toLowerCase();
    if (currentStatus === normalizedStatus) {
      return res.json({
        success: true,
        message:
          normalizedStatus === "active"
            ? "Staff member is already active"
            : "Staff member is already inactive",
        staff: currentStaff,
      });
    }

    const { data: updatedStaff, error: updateErr } = await updateOne(
      "staff",
      {
        status: normalizedStatus,
        updated_at: new Date().toISOString(),
      },
      "id = $1",
      [id]
    );

    if (updateErr) throw updateErr;

    if (updatedStaff.user_id) {
      const { error: userUpdErr } = await updateOne(
        "users",
        {
          status: normalizedStatus,
          updated_at: new Date().toISOString(),
        },
        "id = $1",
        [updatedStaff.user_id]
      );
      if (userUpdErr) {
        console.warn("setStaffEmploymentStatus: users sync failed:", userUpdErr);
      }
    }

    res.json({
      success: true,
      message:
        normalizedStatus === "inactive"
          ? "Staff member deactivated successfully"
          : "Staff member reactivated successfully",
      staff: updatedStaff,
    });
  } catch (err) {
    console.error("setStaffEmploymentStatus error:", err);
    res.status(500).json({
      success: false,
      error: "Failed to update staff employment status",
      details: err.message,
    });
  }
};

exports.deleteStaff = async (req, res) => {
  try {
    const { id } = req.params;
    console.log("Deleting staff member:", id);

    // Note: staff_jobs table doesn't exist in current schema
    // Services are stored in the staff.services column (array)

    const deleteParts = ["id = $1"];
    const deleteParams = [id];

    if (req.user?.company_id) {
      deleteParams.push(req.user.company_id);
      deleteParts.push(`company_id = $${deleteParams.length}`);
    }

    appendSqlLocationScope(deleteParts, deleteParams, req.user);

    const { data: deletedRows, error } = await remove(
      "staff",
      deleteParts.join(" AND "),
      deleteParams
    );

    const data = deletedRows?.[0];

    if (error) {
      throw error;
    }
    if (!data) {
      return res.status(404).json({ error: "Staff member not found" });
    }

    res.json({
      message: "Staff deleted successfully",
      staff: data
    });

  } catch (err) {
    console.error("Delete staff error:", err);
    res.status(500).json({
      error: "Failed to delete staff member.",
      details: err.message
    });
  }
};
