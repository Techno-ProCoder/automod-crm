const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");

const LOCATION_BAYS_EMBED = `
  l.*,
  COALESCE(
    (SELECT json_agg(json_build_object(
      'id', b.id, 'name', b.name, 'bay_number', b.bay_number, 'is_active', b.is_active
    ) ORDER BY b.bay_number)
    FROM bays b WHERE b.location_id = l.id),
    '[]'::json
  ) AS bays`;

// @desc    Get user's location details only
// @route   GET /tier3/locations
// @access  Tier 3 (location-specific)
exports.getLocations = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { is_warehouse } = req.query;

    if (is_warehouse === "true") {
      const { data, error } = await query(
        `SELECT id, name, is_warehouse, is_active, address_json FROM locations
         WHERE company_id = $1 AND is_warehouse = true AND is_active = true
         ORDER BY name`,
        [companyId]
      );

      if (error) throw error;

      return res.json({
        success: true,
        locations: data || [],
        count: (data || []).length,
      });
    }

    const forCompanyBooking =
      req.query.for_company_booking === "true" || req.query.for_company_booking === "1";
    const forBranchTransfer =
      req.query.for_branch_transfer === "true" || req.query.for_branch_transfer === "1";

    // Company branch list (non-warehouse): used by booking + branch transfer To dropdown
    if (forCompanyBooking || forBranchTransfer) {
      const { data, error } = await query(
        `SELECT id, name, branch_code, is_active, is_warehouse, address_json, is_franchise FROM locations
         WHERE company_id = $1 AND is_active = true AND is_warehouse = false
         ORDER BY name`,
        [companyId]
      );

      if (error) throw error;

      return res.json({
        success: true,
        locations: data || [],
        count: (data || []).length,
      });
    }

    const { data, error } = await queryOne(
      `SELECT ${LOCATION_BAYS_EMBED} FROM locations l WHERE l.company_id = $1 AND l.id = $2`,
      [companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    res.json({
      success: true,
      locations: [data],
      count: 1,
    });
  } catch (error) {
    console.error("Error fetching location:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch location",
      error: error.message,
    });
  }
};

// @desc    Get single location by ID (location-restricted)
// @route   GET /tier3/locations/:id
// @access  Tier 3 (location-specific)
exports.getLocationById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    if (parseInt(id) !== locationId) {
      return res.status(403).json({
        success: false,
        message: "Access denied: You can only view your assigned location",
      });
    }

    const { data, error } = await queryOne(
      `SELECT l.*,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', b.id, 'name', b.name, 'bay_number', b.bay_number,
            'bay_capacity', b.bay_capacity, 'is_active', b.is_active
          ) ORDER BY b.bay_number)
          FROM bays b WHERE b.location_id = l.id),
          '[]'::json
        ) AS bays
       FROM locations l WHERE l.id = $1 AND l.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Error fetching location:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch location",
      error: error.message,
    });
  }
};

// @desc    Update location (location-restricted)
// @route   PUT /tier3/locations/:id
// @access  Tier 3 (location-specific)
exports.updateLocation = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const { id } = req.params;
    const { name, branch_code, address_json, time_zone, bays_count, is_active } = req.body;

    if (parseInt(id) !== locationId) {
      return res.status(403).json({
        success: false,
        message: "Access denied: You can only update your assigned location",
      });
    }

    const { data: oldData } = await queryOne(
      `SELECT * FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!oldData) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    if (branch_code && branch_code !== oldData.branch_code) {
      const { data: existing } = await queryMaybeOne(
        `SELECT id FROM locations WHERE company_id = $1 AND branch_code = $2 AND id != $3`,
        [companyId, branch_code, id]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Branch code already exists for this company",
        });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (branch_code !== undefined) updateData.branch_code = branch_code;
    if (address_json !== undefined) updateData.address_json = address_json;
    if (time_zone !== undefined) updateData.time_zone = time_zone;
    if (bays_count !== undefined) updateData.bays_count = bays_count;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await updateOne("locations", updateData, "id = $1 AND company_id = $2", [
      id,
      companyId,
    ]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: userId,
      company_id: companyId,
      location_id: id,
      activity_type: "UPDATE",
      module: "locations",
      action: "update",
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 3,
    });

    res.json({
      success: true,
      message: "Location updated successfully",
      data,
    });
  } catch (error) {
    console.error("Error updating location:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update location",
      error: error.message,
    });
  }
};

// @desc    Toggle location active status (location-restricted)
// @route   PATCH /tier3/locations/:id/toggle
// @access  Tier 3 (location-specific)
exports.toggleLocationStatus = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const { id } = req.params;

    if (parseInt(id) !== locationId) {
      return res.status(403).json({
        success: false,
        message: "Access denied: You can only modify your assigned location",
      });
    }

    const { data: location } = await queryOne(
      `SELECT is_active FROM locations WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (!location) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    const { data, error } = await updateOne(
      "locations",
      { is_active: !location.is_active },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: userId,
      company_id: companyId,
      location_id: id,
      activity_type: "UPDATE",
      module: "locations",
      action: "toggle_status",
      record_id: id,
      old_values: { is_active: location.is_active },
      new_values: { is_active: data.is_active },
      tier_level: 3,
    });

    res.json({
      success: true,
      message: `Location ${data.is_active ? "activated" : "deactivated"} successfully`,
      data,
    });
  } catch (error) {
    console.error("Error toggling location status:", error);
    res.status(500).json({
      success: false,
      message: "Failed to toggle location status",
      error: error.message,
    });
  }
};
