const { query, queryOne, insert, update, updateOne, remove } = require("../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../utils/franchiseScope");
const {
  normalizeCreateVehicleStrings,
  normalizeVehicleUpdatePatch,
  normalizeVehicleType,
} = require("../utils/inputFieldLimits");
const { sanitizeSearchTerm } = require("../utils/sanitizeSearchTerm");

function vehicleSelectWithCustomer() {
  return `v.*, json_build_object('id', c.id, 'name', c.name, 'email', c.email, 'phone', c.phone) AS customers`;
}

function vehicleFromJoin() {
  return `FROM vehicles v LEFT JOIN customers c ON c.id = v.customer_id`;
}

// 📌 Get all vehicles for a company
exports.getAllVehicles = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const companyIdToUse = companyId || company_id;
    const { search, limit = 50 } = req.query;

    const parts = ["company_id = $1"];
    const params = [companyIdToUse];
    appendSqlLocationScope(parts, params, req.user);

    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      params.push(`%${safeSearch}%`);
      const p = `$${params.length}`;
      parts.push(`(plate ILIKE ${p} OR model ILIKE ${p} OR vin ILIKE ${p})`);
    }

    let sql = `SELECT * FROM vehicles WHERE ${parts.join(" AND ")} ORDER BY created_at DESC`;
    if (limit) {
      params.push(parseInt(limit, 10));
      sql += ` LIMIT $${params.length}`;
    }

    const { data: vehicles, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: (vehicles || []).length, vehicles: vehicles || [] });
  } catch (err) {
    console.error("Error in getAllVehicles:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vehicles", error: err.message });
  }
};

exports.searchVehiclesByPlate = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const companyIdToUse = companyId || company_id;
    const raw = req.query.q ?? req.query.query ?? req.query.plate;

    if (!raw || String(raw).trim().length < 2) {
      return res.status(400).json({ success: false, message: "Enter at least 2 characters to search" });
    }

    const term = sanitizeSearchTerm(raw).slice(0, 80);
    if (term.length < 2) {
      return res.status(400).json({ success: false, message: "Enter at least 2 characters to search" });
    }

    const searchTerm = `%${term}%`;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 15, 1), 50);

    const vehicleParts = ["v.company_id = $1"];
    const vehicleParams = [companyIdToUse];
    appendSqlLocationScope(vehicleParts, vehicleParams, req.user, "location_id", "v");
    vehicleParams.push(searchTerm);
    const sp = `$${vehicleParams.length}`;
    vehicleParts.push(`(v.plate ILIKE ${sp} OR v.model ILIKE ${sp} OR v.vin ILIKE ${sp})`);

    const { data: vehicleRows, error: vehicleError } = await query(
      `SELECT ${vehicleSelectWithCustomer()} ${vehicleFromJoin()}
       WHERE ${vehicleParts.join(" AND ")} LIMIT $${vehicleParams.length + 1}`,
      [...vehicleParams, limit]
    );
    if (vehicleError) throw vehicleError;

    const customerParts = ["company_id = $1"];
    const customerParams = [companyIdToUse];
    appendSqlLocationScope(customerParts, customerParams, req.user);
    customerParams.push(searchTerm);
    const cp = `$${customerParams.length}`;
    customerParts.push(`(name ILIKE ${cp} OR email ILIKE ${cp} OR phone ILIKE ${cp})`);

    const { data: customerRows, error: customerError } = await query(
      `SELECT id FROM customers WHERE ${customerParts.join(" AND ")} LIMIT 40`,
      customerParams
    );
    if (customerError) throw customerError;

    const byId = new Map();
    (vehicleRows || []).forEach((v) => { if (v?.id) byId.set(v.id, v); });

    const customerIds = (customerRows || []).map((c) => c.id).filter(Boolean);
    if (customerIds.length) {
      const byCustParts = ["v.company_id = $1", `v.customer_id = ANY($2::int[])`];
      const byCustParams = [companyIdToUse, customerIds];
      appendSqlLocationScope(byCustParts, byCustParams, req.user, "location_id", "v");

      const { data: fromCustomers, error: fromCustomersError } = await query(
        `SELECT ${vehicleSelectWithCustomer()} ${vehicleFromJoin()}
         WHERE ${byCustParts.join(" AND ")} LIMIT $${byCustParams.length + 1}`,
        [...byCustParams, limit * 2]
      );
      if (fromCustomersError) throw fromCustomersError;
      (fromCustomers || []).forEach((v) => { if (v?.id) byId.set(v.id, v); });
    }

    res.json({ success: true, count: byId.size, vehicles: Array.from(byId.values()).slice(0, limit) });
  } catch (err) {
    console.error("Error in searchVehiclesByPlate:", err);
    res.status(500).json({ success: false, message: "Failed to search vehicles", error: err.message });
  }
};

exports.getVehicleById = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const companyIdToUse = companyId || company_id;
    const { id } = req.params;

    const parts = ["id = $1", "company_id = $2"];
    const params = [id, companyIdToUse];
    appendSqlLocationScope(parts, params, req.user);

    const { data: vehicle, error } = await queryOne(
      `SELECT * FROM vehicles WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error || !vehicle) {
      return res.status(404).json({ success: false, message: "Vehicle not found" });
    }

    res.json({ success: true, vehicle });
  } catch (err) {
    console.error("Error in getVehicleById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch vehicle", error: err.message });
  }
};

exports.createVehicle = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const companyIdToUse = companyId || company_id;
    const {
      customer_id, location_id, model, year, plate, vin, color, odometer, vehicle_type,
    } = req.body;

    if (!customer_id || !model || !plate) {
      return res.status(400).json({ success: false, message: "Missing required fields: customer_id, model, plate" });
    }

    const vehicleTypeNorm = normalizeVehicleType(vehicle_type, { required: true });
    if (vehicleTypeNorm.error) {
      return res.status(400).json({ success: false, message: vehicleTypeNorm.error });
    }

    const normalizedStrings = normalizeCreateVehicleStrings({ model, plate, vin, color });
    if (normalizedStrings.error) {
      return res.status(400).json({ success: false, message: normalizedStrings.error });
    }

    const odoStr =
      odometer === undefined || odometer === null || odometer === ""
        ? ""
        : String(odometer).replace(/\D/g, "");
    if (odoStr.length > 10) {
      return res.status(400).json({ success: false, message: "Odometer must be at most 10 digits" });
    }

    const { data: existingVehicle } = await queryOne(
      "SELECT id FROM vehicles WHERE company_id = $1 AND plate = $2",
      [companyIdToUse, normalizedStrings.plate]
    );

    if (existingVehicle) {
      return res.status(400).json({ success: false, message: "Vehicle with this plate number already exists" });
    }

    let effectiveLocationId = location_id && location_id.trim() !== "" ? location_id : null;
    if (isFranchiseScoped(req.user)) {
      effectiveLocationId = req.user.locationId;
    }

    const { data: vehicle, error } = await insert("vehicles", {
      company_id: companyIdToUse,
      customer_id,
      location_id: effectiveLocationId,
      model: normalizedStrings.model,
      year: year || null,
      plate: normalizedStrings.plate,
      vin: normalizedStrings.vin,
      color: normalizedStrings.color,
      odometer: odoStr === "" ? null : odoStr,
      vehicle_type: vehicleTypeNorm.vehicle_type,
      created_at: new Date().toISOString(),
    });

    if (error) {
      console.error("Postgres insert error in createVehicle:", error);
      throw error;
    }

    res.status(201).json({ success: true, message: "Vehicle created successfully", vehicle });
  } catch (err) {
    console.error("Error in createVehicle:", err);
    const errorMessage = err.message || "Failed to create vehicle";
    const isDuplicate =
      err.code === "23505" ||
      errorMessage.toLowerCase().includes("duplicate") ||
      errorMessage.toLowerCase().includes("unique");
    res.status(isDuplicate ? 409 : 500).json({
      success: false,
      message: isDuplicate ? "A vehicle with this plate number already exists." : errorMessage,
      error: err,
    });
  }
};

exports.updateVehicle = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const companyIdToUse = companyId || company_id;
    const { id } = req.params;
    const updateData = normalizeVehicleUpdatePatch(req.body);
    if (updateData.error) {
      return res.status(400).json({ success: false, message: updateData.error });
    }

    delete updateData.company_id;
    delete updateData.created_at;
    delete updateData.id;

    if (updateData.odometer !== undefined && updateData.odometer !== null && String(updateData.odometer) !== "") {
      const odoStr = String(updateData.odometer).replace(/\D/g, "");
      if (odoStr.length > 10) {
        return res.status(400).json({ success: false, message: "Odometer must be at most 10 digits" });
      }
      updateData.odometer = odoStr;
    }

    updateData.updated_at = new Date().toISOString();

    const whereParts = ["id = $1", "company_id = $2"];
    const whereParams = [id, companyIdToUse];
    appendSqlLocationScope(whereParts, whereParams, req.user);
    const setKeys = Object.keys(updateData);
    const setClause = setKeys.map((k, i) => `${k} = $${i + 1}`).join(", ");
    const offset = setKeys.length;
    const sql = `UPDATE vehicles SET ${setClause} WHERE ${whereParts.map((p, i) => p.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + offset}`)).join(" AND ")} RETURNING *`;

    const { data: rows, error } = await query(sql, [...Object.values(updateData), ...whereParams]);
    const vehicle = rows?.[0];

    if (error) throw error;
    if (!vehicle) {
      return res.status(404).json({ success: false, message: "Vehicle not found" });
    }

    res.json({ success: true, message: "Vehicle updated successfully", vehicle });
  } catch (err) {
    console.error("Error in updateVehicle:", err);
    res.status(500).json({ success: false, message: "Failed to update vehicle", error: err.message });
  }
};

exports.deleteVehicle = async (req, res) => {
  try {
    const { companyId, company_id } = req.user;
    const companyIdToUse = companyId || company_id;
    const { id } = req.params;

    const whereParts = ["id = $1", "company_id = $2"];
    const params = [id, companyIdToUse];
    appendSqlLocationScope(whereParts, params, req.user);

    const { error } = await query(
      `DELETE FROM vehicles WHERE ${whereParts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    res.json({ success: true, message: "Vehicle deleted successfully" });
  } catch (err) {
    console.error("Error in deleteVehicle:", err);
    res.status(500).json({ success: false, message: "Failed to delete vehicle", error: err.message });
  }
};
