const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../utils/franchiseScope");
const notificationHelper = require("../utils/notificationHelper");
const { mapVehicleForCustomerApi } = require("../utils/mapCustomerVehicle");
const { validateCustomerStrings } = require("../utils/inputFieldLimits");
const { sanitizeSearchTerm } = require("../utils/sanitizeSearchTerm");

function appendCustomerLocationScope(parts, params, user) {
  const tierLevel = user?.tier_level ?? user?.tierLevel;
  const locationScoped =
    isFranchiseScoped(user) || (user?.locationId && [3, 4, 5].includes(Number(tierLevel)));

  if (!locationScoped || !user?.locationId) return locationScoped;

  if ([3, 4, 5].includes(Number(tierLevel))) {
    params.push(user.locationId);
    parts.push(`(location_id = $${params.length} OR location_id IS NULL)`);
  } else {
    appendSqlLocationScope(parts, params, user);
  }
  return locationScoped;
}

// ✅ Get all customers with their jobs & vehicles
exports.getAllCustomers = async (req, res) => {
  try {
    const customerParts = [];
    const customerParams = [];

    if (req.user?.company_id) {
      customerParams.push(req.user.company_id);
      customerParts.push(`company_id = $${customerParams.length}`);
    }

    const locationScoped = appendCustomerLocationScope(customerParts, customerParams, req.user);

    const customerWhere = customerParts.length ? `WHERE ${customerParts.join(" AND ")}` : "";
    const { data: customers, error: customersError } = await query(
      `SELECT * FROM customers ${customerWhere} ORDER BY created_at DESC`,
      customerParams
    );

    if (customersError) throw customersError;

    const jobParts = [];
    const jobParams = [];

    if (req.user?.company_id) {
      jobParams.push(req.user.company_id);
      jobParts.push(`company_id = $${jobParams.length}`);
    }

    if (locationScoped && req.user?.locationId) {
      jobParams.push(req.user.locationId);
      jobParts.push(`location_id = $${jobParams.length}`);
    } else {
      appendSqlLocationScope(jobParts, jobParams, req.user);
    }

    const jobWhere = jobParts.length ? `WHERE ${jobParts.join(" AND ")}` : "";
    const { data: jobs, error: jobsError } = await query(
      `SELECT id, job_code, human_code, status, pre_inspection, vehicle, created_at, updated_at, customer_id, location_id
       FROM jobs ${jobWhere}`,
      jobParams
    );

    if (jobsError) throw jobsError;

    let vehicles = [];
    try {
      const vehicleParts = [];
      const vehicleParams = [];

      if (req.user?.company_id) {
        vehicleParams.push(req.user.company_id);
        vehicleParts.push(`company_id = $${vehicleParams.length}`);
      }

      appendSqlLocationScope(vehicleParts, vehicleParams, req.user);

      const vehicleWhere = vehicleParts.length ? `WHERE ${vehicleParts.join(" AND ")}` : "";
      const { data: vehiclesData, error: vehiclesError } = await query(
        `SELECT * FROM vehicles ${vehicleWhere}`,
        vehicleParams
      );

      if (!vehiclesError && vehiclesData) {
        vehicles = vehiclesData;
      }
    } catch (err) {
      console.log("Vehicles table not accessible or doesn't exist:", err.message);
    }

    const customersWithJobsAndVehicles = customers.map((customer) => {
      const customerJobs = jobs.filter((job) => job.customer_id === customer.id);
      const customerVehicles = vehicles.filter((vehicle) => vehicle.customer_id === customer.id);

      return {
        id: customer.id,
        customer_id: customer.id,
        name: customer.name,
        customer_name: customer.name,
        phone: customer.phone,
        email: customer.email,
        behaviour: customer.behavior || customer.behaviour,
        created_at: customer.created_at,
        updated_at: customer.updated_at,
        customer_created_at: customer.created_at,
        jobs: customerJobs.map((job) => ({
          job_id: job.job_code || job.human_code || `JOB-${job.id}`,
          status: job.status,
          pre_inspection: job.pre_inspection,
          created_at: job.created_at,
          updated_at: job.updated_at,
          vehicle: job.vehicle,
        })),
        vehicles:
          customerVehicles.length > 0
            ? customerVehicles.map(mapVehicleForCustomerApi)
            : customerJobs
                .map((job) => ({
                  plate: job.vehicle,
                  model: job.vehicle,
                  year: new Date().getFullYear(),
                }))
                .filter((v, i, self) => i === self.findIndex((t) => t.plate === v.plate)),
      };
    });

    res.json(customersWithJobsAndVehicles);
  } catch (err) {
    console.error("Error (getAllCustomers):", err);
    res.status(500).json({ error: err.message });
  }
};

// ✅ Get one customer with their jobs & vehicles
exports.getCustomerById = async (req, res) => {
  try {
    const { id } = req.params;

    const parts = ["id = $1"];
    const params = [id];

    if (req.user?.company_id) {
      params.push(req.user.company_id);
      parts.push(`company_id = $${params.length}`);
    }

    if (isFranchiseScoped(req.user)) {
      appendSqlLocationScope(parts, params, req.user);
    }

    const { data: customer, error: customerError } = await queryOne(
      `SELECT * FROM customers WHERE ${parts.join(" AND ")}`,
      params
    );

    if (customerError || !customer) {
      return res.status(404).json({ error: "Customer not found" });
    }

    const { data: jobs, error: jobsError } = await query(
      `SELECT id, job_code, human_code, status, pre_inspection, vehicle, created_at, updated_at
       FROM jobs WHERE customer_id = $1`,
      [id]
    );

    if (jobsError) throw jobsError;

    let vehicles = [];
    try {
      const { data: vehiclesData, error: vehiclesError } = await query(
        `SELECT * FROM vehicles WHERE customer_id = $1`,
        [id]
      );

      if (!vehiclesError && vehiclesData) {
        vehicles = vehiclesData;
      } else if (vehiclesError) {
        console.log("Error fetching vehicles by customer_id:", vehiclesError.message);

        const vehiclePlates = jobs.map((job) => job.vehicle).filter(Boolean);
        if (vehiclePlates.length > 0) {
          const { data: vehiclesByPlate, error: vehiclesByPlateError } = await query(
            `SELECT * FROM vehicles WHERE plate = ANY($1::text[])`,
            [vehiclePlates]
          );

          if (!vehiclesByPlateError && vehiclesByPlate) {
            vehicles = vehiclesByPlate;
          }
        }
      }
    } catch (err) {
      console.log("Vehicles table not accessible or doesn't exist:", err.message);
    }

    const result = {
      id: customer.id,
      customer_id: customer.id,
      name: customer.name,
      customer_name: customer.name,
      mobile: customer.mobile,
      email: customer.email,
      phone: customer.phone,
      behaviour: customer.behavior || customer.behaviour,
      created_at: customer.created_at,
      updated_at: customer.updated_at,
      customer_created_at: customer.created_at,
      jobs: jobs.map((job) => ({
        job_id: job.job_code || job.human_code || `JOB-${job.id}`,
        status: job.status,
        pre_inspection: job.pre_inspection,
        created_at: job.created_at,
        updated_at: job.updated_at,
        vehicle: job.vehicle,
      })),
      vehicles:
        vehicles.length > 0
          ? vehicles.map(mapVehicleForCustomerApi)
          : jobs
              .map((job) => ({
                plate: job.vehicle,
                model: job.vehicle,
                year: new Date().getFullYear(),
              }))
              .filter((v, i, self) => i === self.findIndex((t) => t.plate === v.plate)),
    };

    res.json(result);
  } catch (err) {
    console.error("Error (getCustomerById):", err);
    res.status(500).json({ error: err.message });
  }
};

// ✅ Create customer
exports.createCustomer = async (req, res) => {
  try {
    console.log("createCustomer - req.user:", req.user);
    console.log("createCustomer - req.body:", req.body);

    const { name, phone, email, behaviour, address, mobile, tag } = req.body;
    const { company_id } = req.user;

    console.log("createCustomer - company_id:", company_id);

    const phoneNumber = mobile || phone;

    if (!name || !phoneNumber) {
      return res.status(400).json({ error: "Customer name and phone are required" });
    }

    const fieldCheck = validateCustomerStrings({
      name,
      phone: phoneNumber,
      email,
      address: req.body.address,
    });
    if (fieldCheck.error) {
      return res.status(400).json({ error: fieldCheck.error });
    }

    if (!company_id) {
      return res.status(400).json({ error: "Company ID is required" });
    }

    let effectiveLocationId = req.body.location_id || null;
    const tierLevel = req.user?.tier_level ?? req.user?.tierLevel;
    if (isFranchiseScoped(req.user)) {
      effectiveLocationId = req.user.locationId;
    } else if (req.user?.locationId && [3, 4, 5].includes(Number(tierLevel))) {
      effectiveLocationId = req.user.locationId;
    }

    const insertData = {
      name,
      phone: phoneNumber,
      email: email || null,
      behavior: behaviour || null,
      tag: tag || null,
      address: address || null,
      company_id,
      location_id: effectiveLocationId,
      created_by: req.user?.id || null,
    };

    const { data, error } = await insert("customers", insertData);
    if (error) throw error;

    try {
      const { company_id: cid, location_id, name: staffName, tierLevel: tl } = req.user;
      console.log("Creating customer notification for:", data.name, "by", staffName);
      await notificationHelper.notifyNewCustomer(cid, location_id, data.name, staffName, tl);
    } catch (notifyErr) {
      console.error("Error sending new customer notification:", notifyErr);
    }

    res.json(data);
  } catch (err) {
    console.error("Error (createCustomer):", err);
    res.status(500).json({ error: err.message });
  }
};

// ✅ Search customers by name, email, or phone
exports.searchCustomers = async (req, res) => {
  try {
    const { q } = req.query;

    if (!q || q.length < 2) {
      return res.json({ success: true, customers: [] });
    }

    const safe = sanitizeSearchTerm(q).toLowerCase();
    if (!safe) {
      return res.json({ success: true, customers: [] });
    }
    const searchTerm = `%${safe}%`;

    const parts = [];
    const params = [searchTerm, searchTerm, searchTerm];
    parts.push(`(name ILIKE $1 OR email ILIKE $2 OR phone ILIKE $3)`);

    if (req.user?.company_id) {
      params.push(req.user.company_id);
      parts.push(`company_id = $${params.length}`);
    }

    if (isFranchiseScoped(req.user)) {
      appendSqlLocationScope(parts, params, req.user);
    }

    const { data: customers, error } = await query(
      `SELECT id, name, email, phone FROM customers WHERE ${parts.join(" AND ")} LIMIT 10`,
      params
    );

    if (error) throw error;

    res.json({ success: true, customers: customers || [] });
  } catch (err) {
    console.error("Error (searchCustomers):", err);
    res.status(500).json({ error: err.message });
  }
};

// ✅ Update customer
exports.updateCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, email, behaviour, tag, address } = req.body;

    const fieldCheck = validateCustomerStrings({ name, phone, email, address });
    if (fieldCheck.error) {
      return res.status(400).json({ error: fieldCheck.error });
    }

    const updateData = {
      name,
      phone,
      email: email || null,
      behavior: behaviour || null,
      tag: tag || null,
      address: address || null,
      updated_at: new Date().toISOString(),
    };

    const parts = ["id = $1"];
    const params = [id];

    if (req.user?.company_id) {
      params.push(req.user.company_id);
      parts.push(`company_id = $${params.length}`);
    }

    if (isFranchiseScoped(req.user)) {
      appendSqlLocationScope(parts, params, req.user);
    }

    const setClause = Object.keys(updateData)
      .map((k, i) => `${k} = $${params.length + i + 1}`)
      .join(", ");
    const allParams = [...params, ...Object.values(updateData)];

    const { data: rows, error } = await query(
      `UPDATE customers SET ${setClause} WHERE ${parts.join(" AND ")} RETURNING *`,
      allParams
    );

    if (error) throw error;
    const data = rows?.[0];
    if (!data) {
      return res.status(404).json({ error: "Customer not found" });
    }

    try {
      const { company_id, location_id, name: staffName, tierLevel } = req.user;
      console.log("Updating customer notification for:", data.name, "by", staffName);
      await notificationHelper.notifyCustomerUpdated(company_id, location_id, data.name, staffName, tierLevel);
    } catch (notifyErr) {
      console.error("Error sending customer update notification:", notifyErr);
    }

    res.json(data);
  } catch (err) {
    console.error("Error (updateCustomer):", err);
    res.status(500).json({ error: err.message });
  }
};

// ✅ Delete customer
exports.deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    console.log(`Attempting to delete customer: ${id}`);

    const { error: jobsDeleteError } = await remove("jobs", "customer_id = $1", [id]);
    if (jobsDeleteError) {
      console.error("Error deleting associated jobs:", jobsDeleteError);
    }

    const { error: vehiclesDeleteError } = await remove("vehicles", "customer_id = $1", [id]);
    if (vehiclesDeleteError) {
      console.error("Error deleting associated vehicles:", vehiclesDeleteError);
    }

    const { error: invoicesDeleteError } = await remove("invoices", "customer_id = $1", [id]);
    if (invoicesDeleteError) {
      console.error("Error deleting associated invoices:", invoicesDeleteError);
    }

    const { error: reviewsDeleteError } = await remove("customer_reviews", "customer_id = $1", [id]);
    if (reviewsDeleteError) {
      console.error("Error deleting associated reviews:", reviewsDeleteError);
    }

    const { error: bookingsDeleteError } = await remove("bookings", "contact_id = $1", [id]);
    if (bookingsDeleteError) {
      console.error("Error deleting associated bookings:", bookingsDeleteError);
    }

    const parts = ["id = $1"];
    const params = [id];

    if (req.user?.company_id) {
      params.push(req.user.company_id);
      parts.push(`company_id = $${params.length}`);
    }

    if (isFranchiseScoped(req.user)) {
      appendSqlLocationScope(parts, params, req.user);
    }

    const { data: deletedRows, error } = await remove(
      "customers",
      parts.join(" AND "),
      params
    );

    if (error) throw error;
    const data = deletedRows?.[0];
    if (!data) {
      return res.status(404).json({ error: "Customer not found" });
    }

    res.json({
      message: "Customer and all associated data deleted successfully",
      customer: data,
    });
  } catch (err) {
    console.error("Error (deleteCustomer):", err);
    res.status(500).json({ error: err.message });
  }
};
