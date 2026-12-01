const { query, queryOne, queryMaybeOne, insert, insertMany, updateOne, remove, rpc } = require("../../utils/pg");

const TIER_PERM_SELECT = `
  SELECT tp.*,
         json_build_object('id', c.id, 'name', c.name, 'subdomain', c.subdomain) AS company
  FROM tier_permissions tp
  LEFT JOIN companies c ON c.id = tp.company_id`;

// @desc    Get all tier permissions (optionally filtered by company and/or tier)
// @route   GET /tier0/tier-permissions
// @access  Tier 0 only
exports.getAllTierPermissions = async (req, res) => {
  try {
    const { company_id, tier_level } = req.query;

    const conditions = [];
    const params = [];
    let idx = 1;

    if (company_id) {
      conditions.push(`tp.company_id = $${idx++}`);
      params.push(company_id);
    }
    if (tier_level !== undefined) {
      conditions.push(`tp.tier_level = $${idx++}`);
      params.push(tier_level);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const { data, error } = await query(
      `${TIER_PERM_SELECT} ${where}
       ORDER BY tp.tier_level ASC, tp.module ASC`,
      params
    );

    if (error) throw error;

    const grouped = {};
    data?.forEach((permission) => {
      const companyKey = permission.company_id || "GLOBAL_TIER0";
      const companyName = permission.company?.name || "Global (Tier 0)";

      if (!grouped[companyKey]) {
        grouped[companyKey] = {
          company_id: permission.company_id,
          company_name: companyName,
          tiers: {},
        };
      }

      const tierKey = `tier_${permission.tier_level}`;
      if (!grouped[companyKey].tiers[tierKey]) {
        grouped[companyKey].tiers[tierKey] = {
          tier_level: permission.tier_level,
          tier_name: `Tier ${permission.tier_level}`,
          permissions: [],
        };
      }

      grouped[companyKey].tiers[tierKey].permissions.push(permission);
    });

    res.json({
      success: true,
      data: data || [],
      grouped,
      count: data?.length || 0,
    });
  } catch (error) {
    console.error("Error fetching tier permissions:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch tier permissions",
      error: error.message,
    });
  }
};

// @desc    Get permissions for a specific company and tier
// @route   GET /tier0/tier-permissions/company/:companyId/tier/:tierLevel
// @access  Tier 0 only
exports.getCompanyTierPermissions = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.params;

    if (tierLevel < 0 || tierLevel > 6) {
      return res.status(400).json({
        success: false,
        message: "Invalid tier level. Must be between 0 and 6",
      });
    }

    const conditions = ["tp.tier_level = $1"];
    const params = [tierLevel];

    if (tierLevel === "0" || tierLevel === 0) {
      conditions.push("tp.company_id IS NULL");
    } else {
      conditions.push("tp.company_id = $2");
      params.push(companyId);
    }

    const where = `WHERE ${conditions.join(" AND ")}`;
    const fetchSql = `${TIER_PERM_SELECT} ${where} ORDER BY tp.module ASC`;

    const { data, error } = await query(fetchSql, params);

    if (error) throw error;

    console.log(`Found ${data?.length || 0} permissions for company ${companyId}, tier ${tierLevel}`);

    if (!data || data.length === 0) {
      console.log("No permissions found, attempting to create defaults...");
      try {
        const { error: createError } = await rpc("create_default_tier_permissions", {
          p_company_id: companyId,
        });

        if (createError) {
          console.error("Error creating default permissions:", createError);
        } else {
          const { data: newData, error: fetchError } = await query(fetchSql, params);
          if (!fetchError && newData) {
            console.log(`Created and found ${newData.length} default permissions`);
            return res.json({
              success: true,
              data: newData,
              count: newData.length,
            });
          }
        }
      } catch (createError) {
        console.error("Error in create_default_tier_permissions:", createError);
      }
    }

    res.json({
      success: true,
      data: data || [],
      count: data?.length || 0,
    });
  } catch (error) {
    console.error("Error fetching company tier permissions:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch company tier permissions",
      error: error.message,
    });
  }
};

// @desc    Get single tier permission by ID
// @route   GET /tier0/tier-permissions/:id
// @access  Tier 0 only
exports.getTierPermissionById = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await queryOne(
      `${TIER_PERM_SELECT} WHERE tp.id = $1`,
      [id]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Tier permission not found",
      });
    }

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Error fetching tier permission:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch tier permission",
      error: error.message,
    });
  }
};

// @desc    Update tier permission
// @route   PUT /tier0/tier-permissions/:id
// @access  Tier 0 only
exports.updateTierPermission = async (req, res) => {
  try {
    const { id } = req.params;
    const { can_create, can_read, can_update, can_delete, additional_restrictions } = req.body;

    const { data: oldData } = await queryOne(
      "SELECT * FROM tier_permissions WHERE id = $1",
      [id]
    );

    if (!oldData) {
      return res.status(404).json({
        success: false,
        message: "Tier permission not found",
      });
    }

    if (oldData.tier_level === 0) {
      return res.status(403).json({
        success: false,
        message: "Tier 0 global permissions cannot be modified. They are system-defined.",
      });
    }

    const updateData = {};
    if (can_create !== undefined) updateData.can_create = can_create;
    if (can_read !== undefined) updateData.can_read = can_read;
    if (can_update !== undefined) updateData.can_update = can_update;
    if (can_delete !== undefined) updateData.can_delete = can_delete;
    if (additional_restrictions !== undefined) updateData.additional_restrictions = additional_restrictions;

    const { data, error } = await updateOne("tier_permissions", updateData, "id = $1", [id]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: oldData.company_id,
      activity_type: "UPDATE",
      module: "tier_permissions",
      action: "update",
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "Tier permission updated successfully",
      data,
    });
  } catch (error) {
    console.error("Error updating tier permission:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update tier permission",
      error: error.message,
    });
  }
};

// @desc    Bulk update tier permissions for a company tier
// @route   PUT /tier0/tier-permissions/company/:companyId/tier/:tierLevel/bulk
// @access  Tier 0 only
exports.bulkUpdateTierPermissions = async (req, res) => {
  try {
    const { companyId, tierLevel } = req.params;
    const { permissions } = req.body;

    if (!Array.isArray(permissions) || permissions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Permissions array is required",
      });
    }

    const tierNum = parseInt(tierLevel, 10);
    if (tierNum < 1 || tierNum > 5) {
      return res.status(400).json({
        success: false,
        message: "Can only bulk update tiers 1-5. Tier 0 is global and cannot be modified.",
      });
    }

    const updates = [];
    const errors = [];

    for (const perm of permissions) {
      try {
        const { data: existing } = await queryMaybeOne(
          `SELECT id FROM tier_permissions
           WHERE tier_level = $1 AND company_id = $2 AND module = $3`,
          [tierNum, companyId, perm.module]
        );

        if (existing) {
          const updateData = {
            can_create: perm.can_create,
            can_read: perm.can_read,
            can_update: perm.can_update,
            can_delete: perm.can_delete,
            additional_restrictions: perm.additional_restrictions || {},
          };

          const { data, error } = await updateOne(
            "tier_permissions",
            updateData,
            "id = $1",
            [existing.id]
          );

          if (error) throw error;
          updates.push(data);
        }
      } catch (error) {
        errors.push({
          module: perm.module,
          error: error.message,
        });
      }
    }

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: companyId,
      activity_type: "BULK_UPDATE",
      module: "tier_permissions",
      action: "bulk_update",
      new_values: { tier_level: tierNum, updated_count: updates.length, errors },
      tier_level: 0,
    });

    res.json({
      success: true,
      message: `Bulk update completed. ${updates.length} permissions updated.`,
      data: {
        updated: updates,
        errors: errors.length > 0 ? errors : undefined,
        total: permissions.length,
        successful: updates.length,
        failed: errors.length,
      },
    });
  } catch (error) {
    console.error("Error bulk updating tier permissions:", error);
    res.status(500).json({
      success: false,
      message: "Failed to bulk update tier permissions",
      error: error.message,
    });
  }
};

// @desc    Reset company tier permissions to defaults
// @route   POST /tier0/tier-permissions/company/:companyId/reset
// @access  Tier 0 only
exports.resetCompanyPermissions = async (req, res) => {
  try {
    const { companyId } = req.params;

    const { data: company, error: companyError } = await queryMaybeOne(
      "SELECT id, name FROM companies WHERE id = $1",
      [companyId]
    );

    if (companyError || !company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const { error: deleteError } = await remove(
      "tier_permissions",
      "company_id = $1 AND tier_level >= 1 AND tier_level <= 5",
      [companyId]
    );

    if (deleteError) throw deleteError;

    const { error: createError } = await rpc("create_default_tier_permissions", {
      p_company_id: companyId,
    });

    if (createError) throw createError;

    const { data: newPermissions } = await query(
      "SELECT * FROM tier_permissions WHERE company_id = $1 ORDER BY tier_level ASC",
      [companyId]
    );

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: companyId,
      activity_type: "RESET",
      module: "tier_permissions",
      action: "reset_to_defaults",
      new_values: { company_name: company.name, permissions_count: newPermissions?.length },
      tier_level: 0,
    });

    res.json({
      success: true,
      message: `Tier permissions reset to defaults for company: ${company.name}`,
      data: newPermissions,
    });
  } catch (error) {
    console.error("Error resetting company permissions:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reset company permissions",
      error: error.message,
    });
  }
};

// @desc    Clone tier permissions from one company to another
// @route   POST /tier0/tier-permissions/clone
// @access  Tier 0 only
exports.cloneTierPermissions = async (req, res) => {
  try {
    const { source_company_id, target_company_id } = req.body;

    if (!source_company_id || !target_company_id) {
      return res.status(400).json({
        success: false,
        message: "Both source_company_id and target_company_id are required",
      });
    }

    if (source_company_id === target_company_id) {
      return res.status(400).json({
        success: false,
        message: "Source and target companies must be different",
      });
    }

    const { data: companies } = await query(
      "SELECT id, name FROM companies WHERE id = ANY($1)",
      [[source_company_id, target_company_id]]
    );

    if (!companies || companies.length !== 2) {
      return res.status(404).json({
        success: false,
        message: "One or both companies not found",
      });
    }

    const sourceCompany = companies.find((c) => c.id === source_company_id);
    const targetCompany = companies.find((c) => c.id === target_company_id);

    const { data: sourcePermissions, error: fetchError } = await query(
      `SELECT tier_level, module, can_create, can_read, can_update, can_delete, additional_restrictions
       FROM tier_permissions
       WHERE company_id = $1 AND tier_level >= 1 AND tier_level <= 5`,
      [source_company_id]
    );

    if (fetchError) throw fetchError;

    if (!sourcePermissions || sourcePermissions.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No permissions found in source company",
      });
    }

    const { error: deleteError } = await remove(
      "tier_permissions",
      "company_id = $1 AND tier_level >= 1 AND tier_level <= 5",
      [target_company_id]
    );

    if (deleteError) throw deleteError;

    const permissionsToInsert = sourcePermissions.map((perm) => ({
      ...perm,
      company_id: target_company_id,
    }));

    const { data: newPermissions, error: insertError } = await insertMany(
      "tier_permissions",
      permissionsToInsert
    );

    if (insertError) throw insertError;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "CLONE",
      module: "tier_permissions",
      action: "clone_permissions",
      new_values: {
        source_company: sourceCompany.name,
        target_company: targetCompany.name,
        permissions_cloned: newPermissions?.length,
      },
      tier_level: 0,
    });

    res.json({
      success: true,
      message: `Cloned ${newPermissions?.length} permissions from ${sourceCompany.name} to ${targetCompany.name}`,
      data: {
        source_company: sourceCompany,
        target_company: targetCompany,
        permissions: newPermissions,
      },
    });
  } catch (error) {
    console.error("Error cloning tier permissions:", error);
    res.status(500).json({
      success: false,
      message: "Failed to clone tier permissions",
      error: error.message,
    });
  }
};

// @desc    Get available modules for tier permissions
// @route   GET /tier0/tier-permissions/modules
// @access  Tier 0 only
exports.getAvailableModules = async (req, res) => {
  try {
    const { data, error } = await query(
      "SELECT DISTINCT module FROM tier_permissions WHERE tier_level = 0 ORDER BY module"
    );

    if (error) throw error;

    const modules = (data || []).map((item) => item.module);

    res.json({
      success: true,
      data: modules,
      count: modules.length,
    });
  } catch (error) {
    console.error("Error fetching available modules:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch available modules",
      error: error.message,
    });
  }
};

module.exports = exports;
