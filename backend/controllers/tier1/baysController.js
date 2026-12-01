const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { isFranchiseScoped } = require("../../utils/franchiseScope");

exports.getBaysByLocation = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { locationId } = req.params;

    if (isFranchiseScoped(req.user) && locationId !== req.user.locationId) {
      return res.status(403).json({
        success: false,
        message: "Access denied. You can only view bays for your franchise location.",
      });
    }

    const { data: location } = await queryOne(
      `SELECT id FROM locations WHERE id = $1 AND company_id = $2`,
      [locationId, companyId]
    );
    if (!location) {
      return res.status(404).json({ success: false, message: "Location not found" });
    }

    const { data, error } = await query(
      `SELECT * FROM bays WHERE location_id = $1 AND company_id = $2 ORDER BY bay_number ASC`,
      [locationId, companyId]
    );
    if (error) throw error;

    res.json({ success: true, bays: data || [], count: data?.length || 0 });
  } catch (error) {
    console.error("Error fetching bays:", error);
    res.status(500).json({ success: false, message: "Failed to fetch bays", error: error.message });
  }
};

exports.getBayById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT b.*,
              json_build_object('id', l.id, 'name', l.name) AS locations
       FROM bays b
       LEFT JOIN locations l ON l.id = b.location_id
       WHERE b.id = $1 AND b.company_id = $2`,
      [id, companyId]
    );
    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Bay not found" });
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error("Error fetching bay:", error);
    res.status(500).json({ success: false, message: "Failed to fetch bay", error: error.message });
  }
};

exports.createBay = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { locationId } = req.params;
    const { name, bay_number, bay_capacity, is_active } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, message: "Bay name is required" });
    }

    const { data: location } = await queryOne(
      `SELECT id, name FROM locations WHERE id = $1 AND company_id = $2`,
      [locationId, companyId]
    );
    if (!location) {
      return res.status(404).json({ success: false, message: "Location not found" });
    }

    if (bay_number) {
      const { data: existing } = await queryOne(
        `SELECT id FROM bays WHERE location_id = $1 AND bay_number = $2`,
        [locationId, bay_number]
      );
      if (existing) {
        return res.status(400).json({ success: false, message: "Bay number already exists for this location" });
      }
    }

    const { data, error } = await insert("bays", {
      company_id: companyId,
      location_id: locationId,
      name,
      bay_number: bay_number || null,
      bay_capacity: bay_capacity || 1,
      is_active: is_active !== undefined ? is_active : true,
    });
    if (error) throw error;

    await insert("user_activity_log", {
      user_id: userId,
      company_id: companyId,
      location_id: locationId,
      activity_type: "CREATE",
      module: "bays",
      action: "create",
      record_id: data.id,
      new_values: data,
      tier_level: 1,
    });

    res.status(201).json({ success: true, message: "Bay created successfully", data });
  } catch (error) {
    console.error("Error creating bay:", error);
    res.status(500).json({ success: false, message: "Failed to create bay", error: error.message });
  }
};

exports.updateBay = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { name, bay_number, bay_capacity, is_active } = req.body;

    const { data: oldData } = await queryOne(
      `SELECT * FROM bays WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!oldData) {
      return res.status(404).json({ success: false, message: "Bay not found" });
    }

    if (bay_number && bay_number !== oldData.bay_number) {
      const { data: existing } = await queryOne(
        `SELECT id FROM bays WHERE location_id = $1 AND bay_number = $2 AND id != $3`,
        [oldData.location_id, bay_number, id]
      );
      if (existing) {
        return res.status(400).json({ success: false, message: "Bay number already exists for this location" });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (bay_number !== undefined) updateData.bay_number = bay_number;
    if (bay_capacity !== undefined) updateData.bay_capacity = bay_capacity;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await updateOne("bays", updateData, "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    await insert("user_activity_log", {
      user_id: userId,
      company_id: companyId,
      location_id: oldData.location_id,
      activity_type: "UPDATE",
      module: "bays",
      action: "update",
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 1,
    });

    res.json({ success: true, message: "Bay updated successfully", data });
  } catch (error) {
    console.error("Error updating bay:", error);
    res.status(500).json({ success: false, message: "Failed to update bay", error: error.message });
  }
};

exports.deleteBay = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;

    const { data: bayData } = await queryOne(
      `SELECT * FROM bays WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!bayData) {
      return res.status(404).json({ success: false, message: "Bay not found" });
    }

    const { data: jobs } = await query(
      `SELECT id FROM jobs WHERE bay_id = $1 AND status = ANY($2::text[])`,
      [id, ["pending", "in_progress", "waiting"]]
    );
    if (jobs && jobs.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete bay with active jobs. Please complete or reassign jobs first.",
        jobs_count: jobs.length,
      });
    }

    const { error } = await remove("bays", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    await insert("user_activity_log", {
      user_id: userId,
      company_id: companyId,
      location_id: bayData.location_id,
      activity_type: "DELETE",
      module: "bays",
      action: "delete",
      record_id: id,
      old_values: bayData,
      tier_level: 1,
    });

    res.json({ success: true, message: "Bay deleted successfully" });
  } catch (error) {
    console.error("Error deleting bay:", error);
    res.status(500).json({ success: false, message: "Failed to delete bay", error: error.message });
  }
};

exports.toggleBayStatus = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: bay } = await queryOne(
      `SELECT is_active FROM bays WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!bay) {
      return res.status(404).json({ success: false, message: "Bay not found" });
    }

    const { data, error } = await updateOne(
      "bays",
      { is_active: !bay.is_active },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    res.json({
      success: true,
      message: `Bay ${data.is_active ? "activated" : "deactivated"} successfully`,
      data,
    });
  } catch (error) {
    console.error("Error toggling bay status:", error);
    res.status(500).json({ success: false, message: "Failed to toggle bay status", error: error.message });
  }
};
