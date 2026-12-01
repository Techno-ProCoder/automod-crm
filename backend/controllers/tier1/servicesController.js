const { query, queryOne, insert, insertMany, updateOne, remove } = require("../../utils/pg");
const { isFranchiseScoped } = require("../../utils/franchiseScope");

const SERVICE_STEPS_SQL = `
  SELECT ss.id, ss.step_name, ss.step_order, ss.step_type, ss.expertise_id,
         ss.estimated_duration_minutes, ss.is_required, ss.description,
         json_build_object('id', e.id, 'name', e.name, 'category', e.category) AS expertise
  FROM service_steps ss
  LEFT JOIN expertise e ON e.id = ss.expertise_id
  WHERE ss.service_id = $1
  ORDER BY ss.step_order`;

function normalizeLegacySteps(service) {
  if (!service?.steps || !Array.isArray(service.steps)) return [];
  return service.steps
    .map((step, index) => {
      if (typeof step === "string") {
        return { id: null, step_name: step, step_order: index + 1, step_type: "work", expertise_id: null };
      }
      if (typeof step === "object") {
        return {
          id: null,
          step_name: step.name || step.step_name || "Unnamed Step",
          step_order: index + 1,
          step_type: step.step_type || "work",
          expertise_id: step.expertise_id || null,
        };
      }
      return null;
    })
    .filter(Boolean);
}

async function fetchServiceSteps(serviceId, service) {
  const { data: steps } = await query(SERVICE_STEPS_SQL, [serviceId]);
  if (steps?.length) return steps;
  return normalizeLegacySteps(service);
}

const getServices = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id, category, active_only = true } = req.query;

    let sql = `SELECT s.*, l.name AS location_name, json_build_object('name', l.name) AS locations
      FROM services s LEFT JOIN locations l ON l.id = s.location_id
      WHERE s.company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (isFranchiseScoped(req.user)) {
      // Franchise staff: own location + company-wide services
      sql += ` AND (s.location_id = $${idx++} OR s.location_id IS NULL)`;
      params.push(req.user.locationId);
    } else if (location_id === "null") {
      // Explicit company-wide filter
      sql += ` AND s.location_id IS NULL`;
    } else if (location_id) {
      // Specific location only — do not include unassigned/company-wide rows
      sql += ` AND s.location_id = $${idx++}`;
      params.push(location_id);
    }
    if (category) {
      sql += ` AND s.category = $${idx++}`;
      params.push(category);
    }
    if (active_only === "true") {
      sql += ` AND s.is_active = true`;
    }
    sql += ` ORDER BY s.category, s.name`;

    const { data: services, error } = await query(sql, params);
    if (error) throw error;

    const servicesWithSteps = await Promise.all(
      (services || []).map(async (service) => ({
        ...service,
        steps: await fetchServiceSteps(service.id, service),
      }))
    );

    res.json({ success: true, services: servicesWithSteps, count: servicesWithSteps.length });
  } catch (error) {
    console.error("Error fetching services:", error);
    res.status(500).json({ success: false, message: "Failed to fetch services", error: error.message });
  }
};

const getServiceById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: service, error } = await queryOne(
      `SELECT s.*, json_build_object('name', l.name) AS locations
       FROM services s LEFT JOIN locations l ON l.id = s.location_id
       WHERE s.id = $1 AND s.company_id = $2`,
      [id, companyId]
    );
    if (error || !service) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    res.json({ success: true, service: { ...service, steps: await fetchServiceSteps(service.id, service) } });
  } catch (error) {
    console.error("Error fetching service:", error);
    res.status(500).json({ success: false, message: "Failed to fetch service", error: error.message });
  }
};

const createService = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const {
      name, description, category, base_price = 0, duration_minutes,
      location_id = null, is_active = true, image_required = false, steps = [],
    } = req.body;

    if (!name || !category) {
      return res.status(400).json({ success: false, message: "Name and category are required" });
    }
    if (duration_minutes === null || duration_minutes === undefined || duration_minutes === "") {
      return res.status(400).json({ success: false, message: "Duration is required" });
    }
    const parsedDuration = parseInt(duration_minutes, 10);
    if (isNaN(parsedDuration) || parsedDuration < 1) {
      return res.status(400).json({ success: false, message: "Duration must be a positive number of minutes" });
    }
    if (!Array.isArray(steps) || steps.length === 0) {
      return res.status(400).json({ success: false, message: "At least one workflow step is required" });
    }

    const normalizedSteps = steps.map((step, index) => {
      if (typeof step === "string") return { name: step, expertise_id: null, step_type: "work" };
      if (typeof step === "object" && step.name) {
        return { name: step.name, expertise_id: step.expertise_id || null, step_type: step.step_type || "work" };
      }
      throw new Error(`Invalid step format at index ${index}`);
    });

    if (location_id && location_id.trim() !== "") {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(location_id)) {
        return res.status(400).json({ success: false, message: "Invalid location ID format" });
      }
      const { data: locationCheck } = await queryOne(
        `SELECT id FROM locations WHERE id = $1 AND company_id = $2`,
        [location_id, companyId]
      );
      if (!locationCheck) {
        return res.status(400).json({ success: false, message: "Invalid location ID" });
      }
    }

    const { v4: uuidv4 } = await import("uuid");
    let parsedBasePrice = 0;
    if (base_price !== null && base_price !== "" && base_price !== undefined) {
      const parsed = parseFloat(base_price);
      parsedBasePrice = isNaN(parsed) ? 0 : parsed;
    }

    const serviceId = uuidv4();
    const { data: service, error } = await insert("services", {
      id: serviceId,
      company_id: companyId,
      location_id: location_id && location_id.trim() !== "" ? location_id : null,
      name,
      description,
      category,
      base_price: parsedBasePrice,
      duration_minutes: parsedDuration,
      is_active,
      image_required: image_required === true,
      created_by: userId && userId !== "" && !isNaN(userId) ? parseInt(userId, 10) : null,
    });
    if (error) throw error;

    const stepsRows = normalizedSteps.map((step, index) => ({
      company_id: companyId,
      service_id: serviceId,
      step_name: step.name,
      step_order: index + 1,
      step_type: step.step_type || "work",
      expertise_id: step.expertise_id || null,
      created_by: userId && userId !== "" && !isNaN(userId) ? parseInt(userId, 10) : null,
    }));

    const { error: stepsError } = await insertMany("service_steps", stepsRows);
    if (stepsError) {
      await remove("services", "id = $1", [serviceId]);
      throw stepsError;
    }

    const { data: completeService } = await queryOne(
      `SELECT s.*, json_build_object('name', l.name) AS locations
       FROM services s LEFT JOIN locations l ON l.id = s.location_id WHERE s.id = $1`,
      [serviceId]
    );
    const finalSteps = await fetchServiceSteps(serviceId, completeService);

    res.status(201).json({
      success: true,
      message: "Service created successfully",
      service: { ...completeService, steps: finalSteps },
    });
  } catch (error) {
    console.error("Error creating service:", error);
    res.status(500).json({ success: false, message: "Failed to create service", error: error.message });
  }
};

const updateService = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { name, description, category, base_price, duration_minutes, location_id, is_active, image_required, steps } = req.body;

    const { data: serviceCheck } = await queryOne(
      `SELECT id FROM services WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!serviceCheck) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    if (location_id && location_id.trim() !== "") {
      const { data: locationCheck } = await queryOne(
        `SELECT id FROM locations WHERE id = $1 AND company_id = $2`,
        [location_id, companyId]
      );
      if (!locationCheck) {
        return res.status(400).json({ success: false, message: "Invalid location ID" });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (category !== undefined) updateData.category = category;
    if (base_price !== undefined) {
      if (base_price === null || base_price === "" || base_price === undefined) updateData.base_price = 0;
      else {
        const parsed = parseFloat(base_price);
        updateData.base_price = isNaN(parsed) ? 0 : parsed;
      }
    }
    if (duration_minutes !== undefined) {
      if (duration_minutes === null || duration_minutes === "" || duration_minutes === undefined) {
        return res.status(400).json({ success: false, message: "Duration is required" });
      }
      const parsed = parseInt(duration_minutes, 10);
      if (isNaN(parsed) || parsed < 1) {
        return res.status(400).json({ success: false, message: "Duration must be a positive number of minutes" });
      }
      updateData.duration_minutes = parsed;
    }
    if (location_id !== undefined) updateData.location_id = location_id && location_id.trim() !== "" ? location_id : null;
    if (is_active !== undefined) updateData.is_active = is_active;
    if (image_required !== undefined) updateData.image_required = image_required === true;

    if (steps !== undefined) {
      if (!Array.isArray(steps)) {
        return res.status(400).json({ success: false, message: "Steps must be an array" });
      }
      const normalizedSteps = steps.map((step, index) => {
        if (typeof step === "string") return { name: step, expertise_id: null, step_type: "work" };
        if (typeof step === "object" && step.name) {
          return { name: step.name, expertise_id: step.expertise_id || null, step_type: step.step_type || "work" };
        }
        throw new Error(`Invalid step format at index ${index}`);
      });

      await remove("service_steps", "service_id = $1", [id]);
      if (normalizedSteps.length > 0) {
        const stepsRows = normalizedSteps.map((step, index) => ({
          company_id: companyId,
          service_id: id,
          step_name: step.name,
          step_order: index + 1,
          step_type: step.step_type || "work",
          expertise_id: step.expertise_id || null,
          created_by: userId && userId !== "" && !isNaN(userId) ? parseInt(userId, 10) : null,
        }));
        const { error: stepsError } = await insertMany("service_steps", stepsRows);
        if (stepsError) throw stepsError;
      }
    }

    if (Object.keys(updateData).length === 0 && steps === undefined) {
      return res.status(400).json({ success: false, message: "No fields to update" });
    }

    let service;
    if (Object.keys(updateData).length > 0) {
      const { data: updatedService, error } = await updateOne("services", updateData, "id = $1 AND company_id = $2", [id, companyId]);
      if (error) throw error;
      service = updatedService;
    } else {
      const { data: fetchedService } = await queryOne(`SELECT * FROM services WHERE id = $1`, [id]);
      service = fetchedService;
    }

    const serviceSteps = await fetchServiceSteps(id, service);
    res.json({ success: true, message: "Service updated successfully", service: { ...service, steps: serviceSteps } });
  } catch (error) {
    console.error("Error updating service:", error);
    res.status(500).json({ success: false, message: "Failed to update service", error: error.message });
  }
};

const deleteService = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: serviceCheck } = await queryOne(
      `SELECT id FROM services WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!serviceCheck) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    const { data: bookingCheck } = await query(
      `SELECT id FROM bookings WHERE services @> ARRAY[$1::uuid] LIMIT 1`,
      [id]
    );
    if (bookingCheck?.length) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete service that is being used in bookings. Deactivate it instead.",
      });
    }

    const { error } = await remove("services", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Service deleted successfully" });
  } catch (error) {
    console.error("Error deleting service:", error);
    res.status(500).json({ success: false, message: "Failed to delete service", error: error.message });
  }
};

const getServiceCategories = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { data: categories, error } = await query(
      `SELECT DISTINCT category FROM services
       WHERE company_id = $1 AND category IS NOT NULL AND category <> ''
       ORDER BY category`,
      [companyId]
    );
    if (error) throw error;

    res.json({ success: true, categories: (categories || []).map((item) => item.category) });
  } catch (error) {
    console.error("Error fetching service categories:", error);
    res.status(500).json({ success: false, message: "Failed to fetch service categories", error: error.message });
  }
};

const getServiceStats = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { data: services, error } = await query(
      `SELECT is_active, base_price, duration_minutes, category FROM services WHERE company_id = $1`,
      [companyId]
    );
    if (error) throw error;

    const totalServices = services.length;
    const activeServices = services.filter((s) => s.is_active).length;
    const stats = {
      total_services: totalServices,
      active_services: activeServices,
      inactive_services: totalServices - activeServices,
      total_categories: new Set(services.map((s) => s.category)).size,
      avg_price: parseFloat((services.reduce((sum, s) => sum + (s.base_price || 0), 0) / totalServices || 0).toFixed(2)),
      avg_duration: parseFloat((services.reduce((sum, s) => sum + (s.duration_minutes || 0), 0) / totalServices || 0).toFixed(2)),
    };

    res.json({ success: true, stats });
  } catch (error) {
    console.error("Error fetching service stats:", error);
    res.status(500).json({ success: false, message: "Failed to fetch service statistics", error: error.message });
  }
};

module.exports = {
  getServices,
  getServiceById,
  createService,
  updateService,
  deleteService,
  getServiceCategories,
  getServiceStats,
};
