const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { normalizeVehicleType } = require("../../utils/inputFieldLimits");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");

const VEHICLE_JOBS_SUBQUERY = `
  COALESCE(
    (SELECT json_agg(json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'location_id', j.location_id))
     FROM jobs j WHERE j.vehicle_id = v.id AND j.location_id = $2),
    '[]'::json
  ) AS jobs`;

exports.getAllVehicles = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { make, model, year, search } = req.query;

    let sql = `SELECT v.*,
      json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS customers,
      ${VEHICLE_JOBS_SUBQUERY}
      FROM vehicles v
      LEFT JOIN customers c ON c.id = v.customer_id
      WHERE v.company_id = $1
        AND EXISTS (SELECT 1 FROM jobs j WHERE j.vehicle_id = v.id AND j.location_id = $2)`;
    const params = [companyId, locationId];
    let idx = 3;

    if (make) { sql += ` AND v.model = $${idx++}`; params.push(make); }
    if (model) { sql += ` AND v.model = $${idx++}`; params.push(model); }
    if (year) { sql += ` AND v.year = $${idx++}`; params.push(year); }
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      sql += ` AND (v.model ILIKE $${idx} OR v.plate ILIKE $${idx})`;
      params.push(`%${safeSearch}%`);
      idx++;
    }
    sql += ` ORDER BY v.model ASC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: (data || []).length, vehicles: data || [] });
  } catch (err) {
    console.error("Error in getAllVehicles:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vehicles", error: err.message });
  }
};

exports.getVehicleById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT v.*,
        json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'address', c.address) AS customers,
        COALESCE(
          (SELECT json_agg(json_build_object('id', j.id, 'job_code', j.job_code, 'status', j.status, 'location_id', j.location_id, 'created_at', j.created_at))
           FROM jobs j WHERE j.vehicle_id = v.id AND j.location_id = $3),
          '[]'::json
        ) AS jobs
       FROM vehicles v
       LEFT JOIN customers c ON c.id = v.customer_id
       WHERE v.id = $1 AND v.company_id = $2
         AND EXISTS (SELECT 1 FROM jobs j WHERE j.vehicle_id = v.id AND j.location_id = $3)`,
      [id, companyId, locationId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Vehicle not found" });
    }

    res.json({ success: true, vehicle: data });
  } catch (err) {
    console.error("Error in getVehicleById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vehicle", error: err.message });
  }
};

exports.createVehicle = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const vehicleData = { ...req.body };

    const vehicleTypeNorm = normalizeVehicleType(vehicleData.vehicle_type, { required: true });
    if (vehicleTypeNorm.error) {
      return res.status(400).json({ success: false, message: vehicleTypeNorm.error });
    }
    vehicleData.vehicle_type = vehicleTypeNorm.vehicle_type;

    const { data, error } = await insert("vehicles", {
      ...vehicleData,
      company_id: companyId,
      created_by: userId
    });

    if (error) throw error;

    res.status(201).json({ success: true, message: "Vehicle created successfully", vehicle: data });
  } catch (err) {
    console.error("Error in createVehicle:", err);
    res.status(500).json({ success: false, message: "Failed to create vehicle", error: err.message });
  }
};

exports.updateVehicle = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await updateOne(
      "vehicles",
      { ...updates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Vehicle not found" });
    }

    res.json({ success: true, message: "Vehicle updated successfully", vehicle: data });
  } catch (err) {
    console.error("Error in updateVehicle:", err);
    res.status(500).json({ success: false, message: "Failed to update vehicle", error: err.message });
  }
};

exports.deleteVehicle = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("vehicles", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Vehicle deleted successfully" });
  } catch (err) {
    console.error("Error in deleteVehicle:", err);
    res.status(500).json({ success: false, message: "Failed to delete vehicle", error: err.message });
  }
};

exports.getVehicleStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data: vehicles, error: vehiclesError } = await query(
      `SELECT v.id, v.model AS make, v.model, v.year
       FROM vehicles v
       WHERE v.company_id = $1
         AND EXISTS (SELECT 1 FROM jobs j WHERE j.vehicle_id = v.id AND j.location_id = $2)`,
      [companyId, locationId]
    );

    if (vehiclesError) throw vehiclesError;

    const stats = { total: (vehicles || []).length, by_make: {}, by_year: {} };

    (vehicles || []).forEach(vehicle => {
      if (!stats.by_make[vehicle.make]) stats.by_make[vehicle.make] = 0;
      stats.by_make[vehicle.make]++;
      if (!stats.by_year[vehicle.year]) stats.by_year[vehicle.year] = 0;
      stats.by_year[vehicle.year]++;
    });

    res.json({ success: true, stats });
  } catch (err) {
    console.error("Error in getVehicleStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vehicle statistics", error: err.message });
  }
};
