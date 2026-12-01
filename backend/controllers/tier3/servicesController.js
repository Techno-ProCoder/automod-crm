const { query, queryOne, insert, insertMany, updateOne, remove } = require("../../utils/pg");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");

const SERVICE_EMBED = `
  s.*,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const STEPS_SELECT = `
  ss.id, ss.step_name, ss.step_order, ss.step_type, ss.expertise_id,
  ss.estimated_duration_minutes, ss.is_required, ss.description,
  json_build_object('id', e.id, 'name', e.name, 'category', e.category) AS expertise`;

function fallbackStepsFromJsonb(service) {
  if (!service.steps || !Array.isArray(service.steps)) return [];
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

async function fetchServiceSteps(serviceId, includeExpertise = true) {
  const cols = includeExpertise ? STEPS_SELECT : `ss.id, ss.step_name, ss.step_order, ss.step_type, ss.expertise_id, ss.estimated_duration_minutes, ss.is_required, ss.description`;
  const { data } = await query(
    `SELECT ${cols}
     FROM service_steps ss
     ${includeExpertise ? "LEFT JOIN expertise e ON e.id = ss.expertise_id" : ""}
     WHERE ss.service_id = $1
     ORDER BY ss.step_order`,
    [serviceId]
  );
  return data || [];
}

function normalizeInputSteps(steps) {
  return (steps || []).map((step) => {
    if (typeof step === "string") return { name: step, expertise_id: null, step_type: "work" };
    if (typeof step === "object" && step.name) {
      return {
        name: step.name,
        expertise_id: step.expertise_id || null,
        step_type: step.step_type || "work",
      };
    }
    return { name: "", expertise_id: null, step_type: "work" };
  });
}

exports.getAllServices = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { category, status, search, location_specific } = req.query;

    const parts = ["s.company_id = $1"];
    const params = [companyId];
    let idx = 2;

    if (location_specific === "true" && locationId) {
      parts.push(`(s.location_id = $${idx++} OR s.location_id IS NULL)`);
      params.push(locationId);
    }
    if (category) {
      parts.push(`s.category = $${idx++}`);
      params.push(category);
    }
    if (status) {
      parts.push(`s.status = $${idx++}`);
      params.push(status);
    }
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      parts.push(`(s.name ILIKE $${idx} OR s.description ILIKE $${idx})`);
      params.push(`%${safeSearch}%`);
      idx++;
    }

    const { data, error } = await query(
      `SELECT ${SERVICE_EMBED}
       FROM services s
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE ${parts.join(" AND ")}
       ORDER BY s.name ASC`,
      params
    );

    if (error) throw error;

    const servicesWithSteps = await Promise.all(
      (data || []).map(async (service) => {
        let finalSteps = await fetchServiceSteps(service.id);
        if (finalSteps.length === 0) finalSteps = fallbackStepsFromJsonb(service);
        return { ...service, steps: finalSteps };
      })
    );

    res.json({
      success: true,
      count: servicesWithSteps.length,
      services: servicesWithSteps,
    });
  } catch (err) {
    console.error("Error in getAllServices:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch services",
      error: err.message,
    });
  }
};

exports.getServiceById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${SERVICE_EMBED}
       FROM services s
       LEFT JOIN locations l ON l.id = s.location_id
       WHERE s.id = $1 AND s.company_id = $2 AND s.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    let finalSteps = await fetchServiceSteps(data.id);
    if (finalSteps.length === 0) finalSteps = fallbackStepsFromJsonb(data);

    res.json({
      success: true,
      service: { ...data, steps: finalSteps },
    });
  } catch (err) {
    console.error("Error in getServiceById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch service",
      error: err.message,
    });
  }
};

exports.createService = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const { steps, ...serviceData } = req.body;

    const { v4: uuidv4 } = await import("uuid");
    const serviceId = uuidv4();

    const { data, error } = await insert("services", {
      id: serviceId,
      ...serviceData,
      company_id: companyId,
      location_id: locationId,
      created_by: userId,
      is_active: serviceData.is_active !== undefined ? serviceData.is_active : true,
      image_required: serviceData.image_required === true,
    });

    if (error) throw error;

    if (steps && Array.isArray(steps) && steps.length > 0) {
      const normalizedSteps = normalizeInputSteps(steps);
      const stepsData = normalizedSteps.map((step, index) => ({
        company_id: companyId,
        service_id: serviceId,
        step_name: step.name,
        step_order: index + 1,
        step_type: step.step_type || "work",
        expertise_id: step.expertise_id || null,
        created_by: userId,
      }));

      const { error: stepsError } = await insertMany("service_steps", stepsData);
      if (stepsError) {
        console.error("Error creating service steps:", stepsError);
        await remove("services", "id = $1", [serviceId]);
        throw stepsError;
      }
    }

    const serviceSteps = await fetchServiceSteps(serviceId, false);

    res.status(201).json({
      success: true,
      message: "Service created successfully",
      service: { ...data, steps: serviceSteps },
    });
  } catch (err) {
    console.error("Error in createService:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create service",
      error: err.message,
    });
  }
};

exports.updateService = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const { id } = req.params;
    const { steps, ...updates } = req.body;

    delete updates.location_id;
    if (updates.image_required !== undefined) {
      updates.image_required = updates.image_required === true;
    }

    const { data: serviceCheck } = await queryOne(
      `SELECT id FROM services WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, companyId, locationId]
    );

    if (!serviceCheck) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    if (steps !== undefined) {
      if (!Array.isArray(steps)) {
        return res.status(400).json({ success: false, message: "Steps must be an array" });
      }

      await remove("service_steps", "service_id = $1", [id]);

      const normalizedSteps = normalizeInputSteps(steps);
      if (normalizedSteps.length > 0) {
        const stepsData = normalizedSteps.map((step, index) => ({
          company_id: companyId,
          service_id: id,
          step_name: step.name,
          step_order: index + 1,
          step_type: step.step_type || "work",
          expertise_id: step.expertise_id || null,
          created_by: userId,
        }));

        const { error: stepsError } = await insertMany("service_steps", stepsData);
        if (stepsError) {
          console.error("Error updating service steps:", stepsError);
          throw stepsError;
        }
      }
    }

    let service;
    if (Object.keys(updates).length > 0) {
      const { data, error } = await updateOne(
        "services",
        { ...updates, updated_at: new Date().toISOString() },
        "id = $1 AND company_id = $2 AND location_id = $3",
        [id, companyId, locationId]
      );
      if (error) throw error;
      service = data;
    } else {
      const { data: fetchedService } = await queryOne(`SELECT * FROM services WHERE id = $1`, [id]);
      service = fetchedService;
    }

    if (!service) {
      return res.status(404).json({ success: false, message: "Service not found" });
    }

    const serviceSteps = await fetchServiceSteps(id, false);

    res.json({
      success: true,
      message: "Service updated successfully",
      service: { ...service, steps: serviceSteps },
    });
  } catch (err) {
    console.error("Error in updateService:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update service",
      error: err.message,
    });
  }
};

exports.deleteService = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { error } = await remove(
      "services",
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;

    res.json({ success: true, message: "Service deleted successfully" });
  } catch (err) {
    console.error("Error in deleteService:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete service",
      error: err.message,
    });
  }
};

exports.getServiceStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data, error } = await query(
      `SELECT category, is_active AS status, base_price AS price FROM services
       WHERE company_id = $1 AND location_id = $2`,
      [companyId, locationId]
    );

    if (error) throw error;

    const stats = {
      total: data.length,
      by_category: {},
      by_status: {
        active: data.filter((s) => s.status === "active").length,
        inactive: data.filter((s) => s.status === "inactive").length,
      },
      total_value: data.reduce((sum, service) => sum + (parseFloat(service.price) || 0), 0),
    };

    data.forEach((service) => {
      if (!stats.by_category[service.category]) stats.by_category[service.category] = 0;
      stats.by_category[service.category]++;
    });

    res.json({ success: true, stats });
  } catch (err) {
    console.error("Error in getServiceStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch service statistics",
      error: err.message,
    });
  }
};
