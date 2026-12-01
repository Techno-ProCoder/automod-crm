const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");

async function tableCount(table, whereClause, params) {
  const { data } = await queryOne(
    `SELECT COUNT(*)::int AS count FROM ${table} WHERE ${whereClause}`,
    params
  );
  return data?.count || 0;
}

// @desc    Get all locations (across all companies)
// @route   GET /tier0/locations
// @access  Tier 0 only
exports.getAllLocations = async (req, res) => {
  try {
    const { company_id } = req.query;

    const conditions = [];
    const params = [];
    if (company_id) {
      conditions.push("l.company_id = $1");
      params.push(company_id);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const { data, error } = await query(
      `SELECT l.*,
              json_build_object('id', c.id, 'name', c.name, 'subdomain', c.subdomain) AS companies
       FROM locations l
       LEFT JOIN companies c ON c.id = l.company_id
       ${where}
       ORDER BY l.created_at DESC`,
      params
    );

    if (error) throw error;

    res.json({
      success: true,
      data: data || [],
      count: data?.length || 0,
    });
  } catch (error) {
    console.error("Error fetching locations:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch locations",
      error: error.message,
    });
  }
};

// @desc    Get single location by ID
// @route   GET /tier0/locations/:id
// @access  Tier 0 only
exports.getLocationById = async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT l.*,
              json_build_object('id', c.id, 'name', c.name, 'subdomain', c.subdomain,
                'country_code', c.country_code, 'currency', c.currency, 'logo_url', c.logo_url,
                'is_active', c.is_active, 'created_at', c.created_at) AS companies,
              COALESCE(
                (SELECT json_agg(b ORDER BY b.bay_number)
                 FROM bays b WHERE b.location_id = l.id),
                '[]'::json
              ) AS bays,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
                  'email', s.email, 'tier_level', s.tier_level, 'role', s.role
                ) ORDER BY s.first_name)
                 FROM staff s WHERE s.location_id = l.id),
                '[]'::json
              ) AS staff,
              json_build_object('count', (SELECT COUNT(*)::int FROM jobs j WHERE j.location_id = l.id)) AS jobs
       FROM locations l
       LEFT JOIN companies c ON c.id = l.company_id
       WHERE l.id = $1`,
      [id]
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

// @desc    Create new location
// @route   POST /tier0/locations
// @access  Tier 0 only
exports.createLocation = async (req, res) => {
  try {
    const {
      company_id,
      name,
      branch_code,
      street_address,
      city,
      state,
      zip_code,
      country,
      address_json,
      time_zone,
      bays_count,
      is_active,
    } = req.body;

    if (!company_id || !name) {
      return res.status(400).json({
        success: false,
        message: "Company ID and location name are required",
      });
    }

    const { data: company } = await queryMaybeOne(
      "SELECT id FROM companies WHERE id = $1",
      [company_id]
    );

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    if (branch_code) {
      const { data: existing } = await queryMaybeOne(
        "SELECT id FROM locations WHERE branch_code = $1",
        [branch_code]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Branch code already exists",
        });
      }
    }

    const { data, error } = await insert("locations", {
      company_id,
      name,
      branch_code,
      street_address,
      city,
      state,
      zip_code,
      country: country || "USA",
      address_json,
      time_zone: time_zone || "Asia/Kolkata",
      bays_count: bays_count || 1,
      is_active: is_active !== undefined ? is_active : true,
    });

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id,
      location_id: data.id,
      activity_type: "CREATE",
      module: "locations",
      action: "create",
      record_id: data.id,
      new_values: data,
      tier_level: 0,
    });

    res.status(201).json({
      success: true,
      message: "Location created successfully",
      data,
    });
  } catch (error) {
    console.error("Error creating location:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create location",
      error: error.message,
    });
  }
};

// @desc    Update location
// @route   PUT /tier0/locations/:id
// @access  Tier 0 only
exports.updateLocation = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      name,
      branch_code,
      street_address,
      city,
      state,
      zip_code,
      country,
      address_json,
      time_zone,
      bays_count,
      is_active,
    } = req.body;

    const { data: oldData } = await queryOne("SELECT * FROM locations WHERE id = $1", [id]);

    if (!oldData) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    if (branch_code && branch_code !== oldData.branch_code) {
      const { data: existing } = await queryMaybeOne(
        "SELECT id FROM locations WHERE branch_code = $1 AND id != $2",
        [branch_code, id]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Branch code already exists",
        });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (branch_code !== undefined) updateData.branch_code = branch_code;
    if (street_address !== undefined) updateData.street_address = street_address;
    if (city !== undefined) updateData.city = city;
    if (state !== undefined) updateData.state = state;
    if (zip_code !== undefined) updateData.zip_code = zip_code;
    if (country !== undefined) updateData.country = country;
    if (address_json !== undefined) updateData.address_json = address_json;
    if (time_zone !== undefined) updateData.time_zone = time_zone;
    if (bays_count !== undefined) updateData.bays_count = bays_count;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await updateOne("locations", updateData, "id = $1", [id]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: oldData.company_id,
      location_id: id,
      activity_type: "UPDATE",
      module: "locations",
      action: "update",
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 0,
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

// @desc    Delete location
// @route   DELETE /tier0/locations/:id
// @access  Tier 0 only
exports.deleteLocation = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: locationData } = await queryOne("SELECT * FROM locations WHERE id = $1", [id]);

    if (!locationData) {
      return res.status(404).json({
        success: false,
        message: "Location not found",
      });
    }

    const { data: bays } = await query("SELECT id FROM bays WHERE location_id = $1", [id]);

    if (bays && bays.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete location with existing bays. Please delete bays first.",
        bays_count: bays.length,
      });
    }

    const { error } = await remove("locations", "id = $1", [id]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      company_id: locationData.company_id,
      location_id: id,
      activity_type: "DELETE",
      module: "locations",
      action: "delete",
      record_id: id,
      old_values: locationData,
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "Location deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting location:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete location",
      error: error.message,
    });
  }
};

// @desc    Get location statistics
// @route   GET /tier0/locations/:id/stats
// @access  Tier 0 only
exports.getLocationStats = async (req, res) => {
  try {
    const { id } = req.params;

    const [baysCount, staffCount, jobsCount, customersCount] = await Promise.all([
      tableCount("bays", "location_id = $1", [id]),
      tableCount("staff", "location_id = $1", [id]),
      tableCount("jobs", "location_id = $1", [id]),
      tableCount("customers", "location_id = $1", [id]),
    ]);

    res.json({
      success: true,
      data: {
        bays: baysCount,
        staff: staffCount,
        jobs: jobsCount,
        customers: customersCount,
      },
    });
  } catch (error) {
    console.error("Error fetching location stats:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch location statistics",
      error: error.message,
    });
  }
};
