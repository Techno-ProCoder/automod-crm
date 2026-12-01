const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");
const { hashPassword } = require("../../utils/auth");
const { normalizeEmail } = require("../../utils/emailNormalize");
const { normalizePhoneDigits } = require("../../utils/phoneNormalize");

/**
 * Staff edit form expects a 10-digit local number.
 * Signup stores phone on users (often with +91 / formatting) — normalize for staff.mobile.
 */
function staffMobileFromUserPhone(phone) {
  const digits = normalizePhoneDigits(phone);
  if (!digits) return "";
  return digits.length > 10 ? digits.slice(-10) : digits;
}

const USER_LIST_SELECT = `
  SELECT u.*,
         json_build_object('id', c.id, 'name', c.name) AS company,
         json_build_object('tier_level', t.tier_level, 'tier_name', t.tier_name, 'tier_code', t.tier_code) AS tier
  FROM users u
  LEFT JOIN companies c ON c.id = u.company_id
  LEFT JOIN tiers t ON t.tier_level = u.tier_level`;

const STAFF_LIST_SELECT = `
  SELECT s.*,
         json_build_object('id', c.id, 'name', c.name) AS company,
         json_build_object('id', l.id, 'name', l.name) AS location,
         json_build_object('tier_level', t.tier_level, 'tier_name', t.tier_name, 'tier_code', t.tier_code) AS tier
  FROM staff s
  LEFT JOIN companies c ON c.id = s.company_id
  LEFT JOIN locations l ON l.id = s.location_id
  LEFT JOIN tiers t ON t.tier_level = s.tier_level`;

/** If location_id is set, fetch location and return whether it is a franchise (is_franchise = true). */
async function getLocationFranchiseFlag(locationId) {
  if (!locationId || locationId === "") return { isFranchise: false };
  const { data: loc } = await queryMaybeOne(
    "SELECT id, is_franchise FROM locations WHERE id = $1",
    [locationId]
  );
  return { isFranchise: loc?.is_franchise === true };
}

// @desc    Get all users (system-wide)
// @route   GET /tier0/users
// @access  Tier 0 only
exports.getAllUsers = async (req, res) => {
  try {
    const { company_id, tier_level, status } = req.query;

    const conditions = [];
    const params = [];
    let idx = 1;

    if (company_id) {
      conditions.push(`u.company_id = $${idx++}`);
      params.push(company_id);
    }
    if (tier_level !== undefined) {
      conditions.push(`u.tier_level = $${idx++}`);
      params.push(tier_level);
    }
    if (status) {
      conditions.push(`u.status = $${idx++}`);
      params.push(status);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { data, error } = await query(
      `${USER_LIST_SELECT} ${where} ORDER BY u.created_at DESC`,
      params
    );

    if (error) throw error;

    const usersWithLocations = await Promise.all(
      (data || []).map(async (user) => {
        try {
          const { data: staffData } = await queryMaybeOne(
            `SELECT s.location_id,
                    json_build_object('id', l.id, 'name', l.name) AS location
             FROM staff s
             LEFT JOIN locations l ON l.id = s.location_id
             WHERE s.email = $1`,
            [user.email]
          );

          return {
            ...user,
            location_id: staffData?.location_id || null,
            location: staffData?.location || null,
          };
        } catch (staffError) {
          return {
            ...user,
            location_id: null,
            location: null,
          };
        }
      })
    );

    res.json({
      success: true,
      data: usersWithLocations,
      count: usersWithLocations.length,
    });
  } catch (error) {
    console.error("Error fetching users:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch users",
      error: error.message,
    });
  }
};

// @desc    Get all staff (system-wide)
// @route   GET /tier0/staff
// @access  Tier 0 only
exports.getAllStaff = async (req, res) => {
  try {
    const { company_id, tier_level, location_id, status } = req.query;

    const conditions = [];
    const params = [];
    let idx = 1;

    if (company_id) {
      conditions.push(`s.company_id = $${idx++}`);
      params.push(company_id);
    }
    if (tier_level !== undefined) {
      conditions.push(`s.tier_level = $${idx++}`);
      params.push(tier_level);
    }
    if (location_id) {
      conditions.push(`s.location_id = $${idx++}`);
      params.push(location_id);
    }
    if (status) {
      conditions.push(`s.status = $${idx++}`);
      params.push(status);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { data, error } = await query(
      `${STAFF_LIST_SELECT} ${where} ORDER BY s.created_at DESC`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      data: data || [],
      count: data?.length || 0,
    });
  } catch (error) {
    console.error("Error fetching staff:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch staff",
      error: error.message,
    });
  }
};

// @desc    Get single user by ID
// @route   GET /tier0/users/:id
// @access  Tier 0 only
exports.getUserById = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT u.*,
              json_build_object('id', c.id, 'name', c.name, 'subdomain', c.subdomain,
                'country_code', c.country_code, 'currency', c.currency, 'logo_url', c.logo_url,
                'is_active', c.is_active, 'created_at', c.created_at) AS company,
              row_to_json(t.*) AS tier,
              json_build_object('id', cb.id, 'name', cb.name, 'email', cb.email) AS created_by_user
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       LEFT JOIN tiers t ON t.tier_level = u.tier_level
       LEFT JOIN users cb ON cb.id = u.created_by
       WHERE u.id = $1`,
      [id]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Error fetching user:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch user",
      error: error.message,
    });
  }
};

// @desc    Create new user
// @route   POST /tier0/users
// @access  Tier 0 only
exports.createUser = async (req, res) => {
  try {
    const { company_id, name, tier_level, status } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!company_id || !name || !email) {
      return res.status(400).json({
        success: false,
        message: "Company ID, name, and email are required",
      });
    }

    const allowedTiers = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 11]);
    if (tier_level !== undefined && !allowedTiers.has(tier_level)) {
      return res.status(400).json({
        success: false,
        message: "Invalid tier level. Allowed: 0-8 or 11 (Tier1A)",
      });
    }

    const { data: existing } = await queryMaybeOne(
      "SELECT id FROM users WHERE company_id = $1 AND email = $2",
      [company_id, email]
    );

    if (existing) {
      return res.status(400).json({
        success: false,
        message: "Email already exists for this company",
      });
    }

    const { data, error } = await insert("users", {
      company_id,
      name,
      email,
      tier_level: tier_level !== undefined ? tier_level : 5,
      status: status || "active",
      created_by: req.user?.id,
    });

    if (error) throw error;

    if (company_id && company_id !== null && company_id !== "") {
      const staffData = {
        user_id: data.id,
        company_id,
        first_name: data.name.split(" ")[0] || data.name,
        last_name: data.name.split(" ").slice(1).join(" ") || "",
        email: data.email,
        tier_level: data.tier_level,
        role: "Staff",
        mobile: staffMobileFromUserPhone(data.phone || req.body.phone),
        status: "active",
        availability: "available",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const { error: staffCreateError } = await insert("staff", staffData);

      if (staffCreateError) {
        console.error("Error creating staff record:", staffCreateError);
      } else {
        console.log("Staff record created for new user:", data.email);
      }
    }

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id,
      activity_type: "CREATE",
      module: "users",
      action: "create",
      record_id: data.id,
      new_values: data,
      tier_level: 0,
    });

    res.status(201).json({
      success: true,
      message: "User created successfully",
      data,
    });
  } catch (error) {
    console.error("Error creating user:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create user",
      error: error.message,
    });
  }
};

// @desc    Update user
// @route   PUT /tier0/users/:id
// @access  Tier 0 only
exports.updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, tier_level, status, company_id, location_id, tier_change_reason } = req.body;
    const email = req.body.email !== undefined ? normalizeEmail(req.body.email) : undefined;

    console.log("=== UPDATE USER REQUEST ===");
    console.log("User ID:", id);
    console.log("Request body:", req.body);
    console.log("Location ID received:", location_id);
    console.log("Location ID type:", typeof location_id);
    console.log("==========================");

    const { data: oldData } = await queryOne("SELECT * FROM users WHERE id = $1", [id]);

    if (!oldData) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const allowedTiers = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 11]);
    if (tier_level !== undefined && !allowedTiers.has(tier_level)) {
      return res.status(400).json({
        success: false,
        message: "Invalid tier level. Allowed: 0-8 or 11 (Tier1A)",
      });
    }

    if (email && email !== oldData.email) {
      const targetCompanyId = company_id || oldData.company_id;
      const { data: existing } = await queryMaybeOne(
        "SELECT id FROM users WHERE company_id = $1 AND email = $2 AND id != $3",
        [targetCompanyId, email, id]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Email already exists for this company",
        });
      }
    }

    if (company_id !== undefined && company_id !== null && company_id !== "") {
      const { data: company } = await queryMaybeOne(
        "SELECT id FROM companies WHERE id = $1",
        [company_id]
      );

      if (!company) {
        return res.status(400).json({
          success: false,
          message: "Company not found",
        });
      }
    }

    let isFranchiseLocation = false;
    if (location_id !== undefined && location_id !== null && location_id !== "") {
      const targetCompanyId = company_id || oldData.company_id;
      if (!targetCompanyId) {
        return res.status(400).json({
          success: false,
          message: "Location can only be assigned when user has a company",
        });
      }

      const { data: location } = await queryMaybeOne(
        "SELECT id, is_franchise FROM locations WHERE id = $1 AND company_id = $2",
        [location_id, targetCompanyId]
      );

      if (!location) {
        return res.status(400).json({
          success: false,
          message: "Location not found or does not belong to the specified company",
        });
      }
      isFranchiseLocation = location.is_franchise === true;
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (status !== undefined) updateData.status = status;
    if (company_id !== undefined) {
      updateData.company_id = company_id === "" ? null : company_id;
    }
    if (location_id !== undefined) {
      const effectiveLocId = location_id === "" || location_id === null ? null : location_id;
      updateData.is_franchise_staff = !!(effectiveLocId && isFranchiseLocation);
      updateData.franchise_location_id =
        effectiveLocId && isFranchiseLocation ? effectiveLocId : null;
    }

    if (tier_level !== undefined && tier_level !== oldData.tier_level) {
      updateData.tier_level = tier_level;
      updateData.last_tier_change = new Date().toISOString();
      if (tier_change_reason) {
        updateData.tier_change_reason = tier_change_reason;
      }
    }

    const { data, error } = await updateOne("users", updateData, "id = $1", [id]);

    if (error) throw error;

    const finalCompanyId =
      company_id !== undefined ? (company_id === "" ? null : company_id) : oldData.company_id;
    const finalTierLevel = tier_level !== undefined ? tier_level : oldData.tier_level;

    if (finalCompanyId && finalCompanyId !== null && finalCompanyId !== "") {
      const companyChanged = company_id !== undefined && company_id !== oldData.company_id;
      const tierChanged = tier_level !== undefined && tier_level !== oldData.tier_level;

      console.log("Ensuring staff record exists for user with company...");
      console.log("Company ID:", finalCompanyId);
      console.log("Tier Level:", finalTierLevel);
      console.log("Company changed:", companyChanged);
      console.log("Tier changed:", tierChanged);
      console.log("Location_id:", location_id);

      const { data: existingStaff } = await queryMaybeOne(
        "SELECT id, user_id, mobile FROM staff WHERE email = $1",
        [data.email]
      );

      if (existingStaff) {
        console.log("Found existing staff record:", existingStaff.id);
        const staffUpdateData = {
          company_id: finalCompanyId,
          tier_level: finalTierLevel,
          updated_at: new Date().toISOString(),
        };

        if (location_id !== undefined) {
          const effectiveLocId = location_id === "" || location_id === null ? null : location_id;
          staffUpdateData.location_id = effectiveLocId;
          staffUpdateData.is_franchise_staff = !!(effectiveLocId && isFranchiseLocation);
          staffUpdateData.franchise_location_id =
            effectiveLocId && isFranchiseLocation ? effectiveLocId : null;
          console.log(
            "Adding location_id to staff update:",
            staffUpdateData.location_id,
            "is_franchise:",
            isFranchiseLocation
          );
        }

        if (!existingStaff.user_id) {
          staffUpdateData.user_id = data.id;
          console.log("Adding missing user_id to staff record:", data.id);
        }

        // Backfill phone from users.phone when staff.mobile was left empty at assignment
        const backfillMobile = staffMobileFromUserPhone(data.phone || oldData.phone);
        if (backfillMobile && !String(existingStaff.mobile || "").trim()) {
          staffUpdateData.mobile = backfillMobile;
        }

        console.log("Updating staff record with:", staffUpdateData);
        await updateOne("staff", staffUpdateData, "email = $1", [data.email]);
      } else {
        console.log("Creating new staff record...");
        const staffData = {
          user_id: data.id,
          company_id: finalCompanyId,
          first_name: data.name.split(" ")[0] || data.name,
          last_name: data.name.split(" ").slice(1).join(" ") || "",
          email: data.email,
          tier_level: finalTierLevel,
          role: "Staff",
          mobile: staffMobileFromUserPhone(data.phone || oldData.phone),
          status: "active",
          availability: "available",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        if (location_id !== undefined && location_id !== null && location_id !== "") {
          staffData.location_id = location_id;
          staffData.is_franchise_staff = isFranchiseLocation;
          staffData.franchise_location_id = isFranchiseLocation ? location_id : null;
          console.log(
            "Adding location_id to new staff record:",
            location_id,
            "is_franchise:",
            isFranchiseLocation
          );
        }

        console.log("Creating staff record with:", staffData);
        const { error: staffCreateError } = await insert("staff", staffData);

        if (staffCreateError) {
          console.error("Error creating staff record:", staffCreateError);
        } else {
          console.log("Staff record created for user:", data.email);
        }
      }
    } else if (location_id !== undefined) {
      console.log("Location assignment changed, updating existing staff record...");
      console.log("New location_id:", location_id);

      const effectiveLocId = location_id === "" || location_id === null ? null : location_id;
      let locIsFranchise = false;
      if (effectiveLocId) {
        const { isFranchise } = await getLocationFranchiseFlag(effectiveLocId);
        locIsFranchise = isFranchise;
      }

      await updateOne(
        "users",
        {
          is_franchise_staff: !!(effectiveLocId && locIsFranchise),
          franchise_location_id: effectiveLocId && locIsFranchise ? effectiveLocId : null,
          updated_at: new Date().toISOString(),
        },
        "id = $1",
        [id]
      );

      const { data: existingStaff } = await queryMaybeOne(
        "SELECT id, user_id FROM staff WHERE email = $1",
        [data.email]
      );

      if (existingStaff) {
        console.log("Found existing staff record for location update:", existingStaff.id);
        const staffUpdateData = {
          location_id: effectiveLocId,
          is_franchise_staff: !!(effectiveLocId && locIsFranchise),
          franchise_location_id: effectiveLocId && locIsFranchise ? effectiveLocId : null,
          updated_at: new Date().toISOString(),
        };

        console.log("Updating staff record location with:", staffUpdateData);
        const { error: updateError } = await updateOne(
          "staff",
          staffUpdateData,
          "email = $1",
          [data.email]
        );

        if (updateError) {
          console.error("Error updating staff location:", updateError);
        } else {
          console.log("Staff location updated successfully");
        }
      } else {
        console.log("No existing staff record found for location update");
      }
    }

    const logData = {
      user_id: req.user?.id,
      company_id: data.company_id || oldData.company_id,
      activity_type: "UPDATE",
      module: "users",
      action: "update",
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 0,
      ip_address: req.ip || req.connection?.remoteAddress,
      user_agent: req.get("User-Agent"),
    };

    await insert("user_activity_log", logData);

    res.json({
      success: true,
      message: "User updated successfully",
      data,
    });
  } catch (error) {
    console.error("Error updating user:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update user",
      error: error.message,
    });
  }
};

// @desc    Delete user
// @route   DELETE /tier0/users/:id
// @access  Tier 0 only
exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: userData } = await queryOne("SELECT * FROM users WHERE id = $1", [id]);

    if (!userData) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (req.user?.id === parseInt(id, 10)) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete your own account",
      });
    }

    const { error } = await remove("users", "id = $1", [id]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: userData.company_id,
      activity_type: "DELETE",
      module: "users",
      action: "delete",
      record_id: id,
      old_values: userData,
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "User deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting user:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete user",
      error: error.message,
    });
  }
};

// @desc    Assign company and tier to user
// @route   PUT /tier0/users/:id/assign
// @access  Tier 0 only
exports.assignUserToCompany = async (req, res) => {
  try {
    const { id } = req.params;
    const { company_id, tier_level, location_id, role } = req.body;

    if (!company_id || tier_level === undefined) {
      return res.status(400).json({
        success: false,
        message: "Company ID and tier level are required",
      });
    }

    const allowedTiers = new Set([1, 2, 3, 4, 5, 6, 7, 8, 11]);
    if (!allowedTiers.has(tier_level)) {
      return res.status(400).json({
        success: false,
        message: "Invalid tier level. Allowed: 1-6 or 11 (Tier1A)",
      });
    }

    const { data: existingUser, error: userFetchError } = await queryOne(
      "SELECT * FROM users WHERE id = $1",
      [id]
    );

    if (userFetchError || !existingUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const { data: company } = await queryMaybeOne(
      "SELECT id, name FROM companies WHERE id = $1",
      [company_id]
    );

    if (!company) {
      return res.status(400).json({
        success: false,
        message: "Company not found",
      });
    }

    let isFranchiseLocation = false;
    if (location_id) {
      const { data: location } = await queryMaybeOne(
        "SELECT id, is_franchise FROM locations WHERE id = $1 AND company_id = $2",
        [location_id, company_id]
      );

      if (!location) {
        return res.status(400).json({
          success: false,
          message: "Location not found or does not belong to the specified company",
        });
      }
      isFranchiseLocation = location.is_franchise === true;
    }

    const userUpdatePayload = {
      company_id,
      tier_level,
      status: "active",
      updated_at: new Date().toISOString(),
    };
    if (location_id) {
      userUpdatePayload.is_franchise_staff = isFranchiseLocation;
      userUpdatePayload.franchise_location_id = isFranchiseLocation ? location_id : null;
    } else {
      userUpdatePayload.is_franchise_staff = false;
      userUpdatePayload.franchise_location_id = null;
    }

    const { data: updatedUser, error: userUpdateError } = await updateOne(
      "users",
      userUpdatePayload,
      "id = $1",
      [id]
    );

    if (userUpdateError) throw userUpdateError;

    const { data: existingStaff } = await queryMaybeOne(
      "SELECT * FROM staff WHERE email = $1",
      [existingUser.email]
    );

    if (existingStaff) {
      const staffUpdateData = {
        company_id,
        tier_level,
        status: "active",
        availability: "available",
        updated_at: new Date().toISOString(),
      };

      if (!existingStaff.user_id) {
        staffUpdateData.user_id = existingUser.id;
        console.log("Adding missing user_id to staff record:", existingUser.id);
      }

      if (location_id) {
        staffUpdateData.location_id = location_id;
        staffUpdateData.is_franchise_staff = isFranchiseLocation;
        staffUpdateData.franchise_location_id = isFranchiseLocation ? location_id : null;
      } else {
        staffUpdateData.is_franchise_staff = false;
        staffUpdateData.franchise_location_id = null;
      }

      if (role) {
        staffUpdateData.role = role;
      }

      // Backfill phone from users.phone when staff.mobile was left empty at assignment
      const backfillMobile = staffMobileFromUserPhone(existingUser.phone);
      if (backfillMobile && !String(existingStaff.mobile || "").trim()) {
        staffUpdateData.mobile = backfillMobile;
      }

      const { error: staffUpdateError } = await updateOne(
        "staff",
        staffUpdateData,
        "email = $1",
        [existingUser.email]
      );

      if (staffUpdateError) throw staffUpdateError;
    } else {
      const staffData = {
        user_id: existingUser.id,
        company_id,
        first_name: existingUser.name.split(" ")[0] || existingUser.name,
        last_name: existingUser.name.split(" ").slice(1).join(" ") || "",
        email: existingUser.email,
        tier_level,
        role: role || "Staff",
        mobile: staffMobileFromUserPhone(existingUser.phone),
        status: "active",
        availability: "available",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      if (location_id) {
        staffData.location_id = location_id;
        staffData.is_franchise_staff = isFranchiseLocation;
        staffData.franchise_location_id = isFranchiseLocation ? location_id : null;
      }

      const { error: staffCreateError } = await insert("staff", staffData);

      if (staffCreateError) {
        console.error("Error creating staff record:", staffCreateError);
      } else {
        console.log("Staff record created for user:", existingUser.email);
      }
    }

    let oldCompanyName = "Unassigned";
    if (existingUser.company_id) {
      const { data: oldCompany } = await queryMaybeOne(
        "SELECT name FROM companies WHERE id = $1",
        [existingUser.company_id]
      );
      oldCompanyName = oldCompany?.name || "Unassigned";
    }

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id,
      activity_type: "UPDATE",
      module: "user_assignment",
      action: "assign_company_tier",
      record_id: id,
      old_values: {
        company_id: existingUser.company_id,
        tier_level: existingUser.tier_level,
        company_name: oldCompanyName,
      },
      new_values: {
        company_id,
        company_name: company?.name,
        tier_level,
        assigned_by: req.user?.id,
        assigned_by_name: req.user?.name,
      },
      tier_level: 0,
      ip_address: req.ip || req.connection?.remoteAddress,
      user_agent: req.get("User-Agent"),
    });

    res.json({
      success: true,
      message: "User assigned to company successfully",
      data: updatedUser,
    });
  } catch (error) {
    console.error("Error assigning user to company:", error);
    res.status(500).json({
      success: false,
      message: "Failed to assign user to company",
      error: error.message,
    });
  }
};

// @desc    Get users pending assignment
// @route   GET /tier0/users/pending
// @access  Tier 0 only
exports.getPendingUsers = async (req, res) => {
  try {
    const { data, error } = await query(
      `SELECT id, name, email, tier_level, company_id, status, created_at
       FROM users
       WHERE status = 'pending_assignment'
       ORDER BY created_at DESC`
    );

    if (error) throw error;

    const usersWithDetails = await Promise.all(
      (data || []).map(async (user) => {
        const { data: staff } = await queryMaybeOne(
          "SELECT mobile, first_name, last_name FROM staff WHERE email = $1",
          [user.email]
        );

        return {
          ...user,
          mobile: staff?.mobile,
          firstName: staff?.first_name,
          lastName: staff?.last_name,
        };
      })
    );

    res.json({
      success: true,
      data: usersWithDetails,
      count: usersWithDetails.length,
    });
  } catch (error) {
    console.error("Error fetching pending users:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch pending users",
      error: error.message,
    });
  }
};

// @desc    Fix missing user_id in staff records
// @route   POST /tier0/users/fix-staff-user-ids
// @access  Tier 0 only
exports.fixStaffUserIds = async (req, res) => {
  try {
    console.log("Starting fix for missing user_id in staff records...");

    const { data: staffWithoutUserId, error: staffError } = await query(
      "SELECT id, email, first_name, last_name FROM staff WHERE user_id IS NULL"
    );

    if (staffError) throw staffError;

    console.log(`Found ${staffWithoutUserId?.length || 0} staff records without user_id`);

    let fixedCount = 0;
    let skippedCount = 0;

    for (const staff of staffWithoutUserId || []) {
      try {
        const { data: user } = await queryMaybeOne(
          "SELECT id FROM users WHERE email = $1",
          [staff.email]
        );

        if (user) {
          const { error: updateError } = await updateOne(
            "staff",
            { user_id: user.id },
            "id = $1",
            [staff.id]
          );

          if (updateError) {
            console.error(`Error updating staff ${staff.id}:`, updateError);
          } else {
            console.log(`✅ Fixed staff ${staff.id} (${staff.email}) -> user ${user.id}`);
            fixedCount++;
          }
        } else {
          console.log(`⚠️ No user found for staff ${staff.email}, skipping...`);
          skippedCount++;
        }
      } catch (error) {
        console.error(`Error processing staff ${staff.id}:`, error);
      }
    }

    res.json({
      success: true,
      message: "Staff user_id fix completed",
      data: {
        total_processed: staffWithoutUserId?.length || 0,
        fixed: fixedCount,
        skipped: skippedCount,
      },
    });
  } catch (error) {
    console.error("Error fixing staff user_ids:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fix staff user_ids",
      error: error.message,
    });
  }
};

// @desc    Change user password (superadmin — no current password required)
// @route   PUT /tier0/users/:id/change-password
// @access  Tier 0 only
exports.changeUserPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const { new_password, confirm_password } = req.body;

    if (!new_password || !confirm_password) {
      return res.status(400).json({
        success: false,
        message: "New password and confirmation are required",
      });
    }
    if (new_password !== confirm_password) {
      return res.status(400).json({
        success: false,
        message: "Passwords do not match",
      });
    }
    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long",
      });
    }

    const { data: user, error: userError } = await queryMaybeOne(
      "SELECT id, email, name, company_id FROM users WHERE id = $1",
      [id]
    );

    if (userError || !user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const passwordHash = await hashPassword(new_password);

    const { error: userUpdateError } = await updateOne(
      "users",
      { password: passwordHash },
      "id = $1",
      [id]
    );

    if (userUpdateError) throw userUpdateError;

    const { data: staffByUserId } = await query(
      "SELECT id FROM staff WHERE user_id = $1",
      [id]
    );

    let staffRecords = staffByUserId || [];
    if (!staffRecords.length && user.email) {
      const { data: staffByEmail } = await query(
        "SELECT id FROM staff WHERE email = $1",
        [user.email]
      );
      staffRecords = staffByEmail || [];
    }

    if (staffRecords.length) {
      for (const staff of staffRecords) {
        await updateOne(
          "staff",
          { password: passwordHash, updated_at: new Date().toISOString() },
          "id = $1",
          [staff.id]
        );
      }
    }

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: user.company_id,
      activity_type: "UPDATE",
      module: "users",
      action: "change_password",
      record_id: id,
      tier_level: 0,
      ip_address: req.ip || req.connection?.remoteAddress,
      user_agent: req.get("User-Agent"),
    });

    res.json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    console.error("Error changing user password:", error);
    res.status(500).json({
      success: false,
      message: "Failed to change password",
      error: error.message,
    });
  }
};

// @desc    Get user statistics by tier
// @route   GET /tier0/users/stats/by-tier
// @access  Tier 0 only
exports.getUserStatsByTier = async (req, res) => {
  try {
    const { data, error } = await query("SELECT tier_level, status, company_id FROM users");

    if (error) throw error;

    const stats = {
      total: data.length,
      by_tier: {},
      active: 0,
      inactive: 0,
    };

    for (let i = 0; i <= 6; i++) {
      stats.by_tier[i] = {
        total: 0,
        active: 0,
        inactive: 0,
      };
    }
    stats.by_tier[11] = { total: 0, active: 0, inactive: 0 };

    data.forEach((user) => {
      if (user.tier_level !== null) {
        if (!stats.by_tier[user.tier_level]) {
          stats.by_tier[user.tier_level] = { total: 0, active: 0, inactive: 0 };
        }
        stats.by_tier[user.tier_level].total++;
        if (user.status === "active") {
          stats.by_tier[user.tier_level].active++;
          stats.active++;
        } else {
          stats.by_tier[user.tier_level].inactive++;
          stats.inactive++;
        }
      }
    });

    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    console.error("Error fetching user stats:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch user statistics",
      error: error.message,
    });
  }
};
