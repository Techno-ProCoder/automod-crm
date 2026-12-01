const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");
const { mapVehicleForCustomerApi } = require("../../utils/mapCustomerVehicle");

exports.getAllCustomers = async (req, res) => {
  try {
    const companyId = req.user?.companyId ?? req.user?.company_id;
    const locationId = req.user?.locationId ?? req.user?.location_id;
    const { search, status, customer_type } = req.query;

    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company context required" });
    }

    const customerParts = ["company_id = $1"];
    const customerParams = [companyId];
    if (locationId) {
      customerParams.push(locationId);
      customerParts.push(`(location_id = $${customerParams.length} OR location_id IS NULL)`);
    }

    const { data: customers, error: customersError } = await query(
      `SELECT * FROM customers WHERE ${customerParts.join(" AND ")} ORDER BY created_at DESC`,
      customerParams
    );
    if (customersError) throw customersError;

    const jobParts = ["company_id = $1"];
    const jobParams = [companyId];
    if (locationId) {
      jobParams.push(locationId);
      jobParts.push(`location_id = $${jobParams.length}`);
    }

    const { data: jobs, error: jobsError } = await query(
      `SELECT id, job_code, human_code, status, pre_inspection, vehicle, created_at, updated_at, customer_id, location_id
       FROM jobs WHERE ${jobParts.join(" AND ")}`,
      jobParams
    );
    if (jobsError) throw jobsError;

    const { data: vehiclesData, error: vehiclesError } = await query(
      `SELECT * FROM vehicles WHERE company_id = $1`,
      [companyId]
    );
    const vehicles = !vehiclesError && vehiclesData ? vehiclesData : [];

    let filtered = customers || [];
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          (c.name || "").toLowerCase().includes(q) ||
          (c.email || "").toLowerCase().includes(q) ||
          (c.phone || "").toLowerCase().includes(q)
      );
    }
    if (status) filtered = filtered.filter((c) => c.status === status);
    if (customer_type) filtered = filtered.filter((c) => c.customer_type === customer_type);

    const customersWithJobsAndVehicles = filtered.map((customer) => {
      const customerJobs = (jobs || []).filter((j) => j.customer_id === customer.id);
      const customerVehicles = vehicles.filter((v) => v.customer_id === customer.id);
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
            : customerJobs.map((j) => ({
                plate: j.vehicle,
                model: j.vehicle,
                year: new Date().getFullYear(),
              })),
      };
    });

    res.json({
      success: true,
      count: customersWithJobsAndVehicles.length,
      customers: customersWithJobsAndVehicles,
    });
  } catch (err) {
    console.error("Error in getAllCustomers:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch customers",
      error: err.message,
    });
  }
};

exports.getCustomerById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT c.*,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', v.id, 'make', v.model, 'model', v.model, 'year', v.year,
            'license_plate', v.plate, 'vin', v.vin
          )) FROM vehicles v WHERE v.customer_id = c.id),
          '[]'::json
        ) AS vehicles,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', j.id, 'job_code', j.job_code, 'status', j.status,
            'location_id', j.location_id, 'created_at', j.created_at
          )) FROM jobs j WHERE j.customer_id = c.id AND j.location_id = $3),
          '[]'::json
        ) AS jobs
       FROM customers c WHERE c.id = $1 AND c.company_id = $2`,
      [id, companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    res.json({
      success: true,
      customer: data,
    });
  } catch (err) {
    console.error("Error in getCustomerById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch customer",
      error: err.message,
    });
  }
};

exports.createCustomer = async (req, res) => {
  try {
    const companyId = req.user?.companyId ?? req.user?.company_id;
    const locationId = req.user?.locationId ?? req.user?.location_id;
    const userId = req.user?.id;
    const customerData = req.body;

    const { data, error } = await insert("customers", {
      ...customerData,
      company_id: companyId,
      location_id: locationId || customerData.location_id || null,
      created_by: userId,
      status: customerData.status || "active",
    });

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: "Customer created successfully",
      customer: data,
    });
  } catch (err) {
    console.error("Error in createCustomer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create customer",
      error: err.message,
    });
  }
};

exports.updateCustomer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const { data, error } = await updateOne(
      "customers",
      { ...updates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Customer not found",
      });
    }

    res.json({
      success: true,
      message: "Customer updated successfully",
      customer: data,
    });
  } catch (err) {
    console.error("Error in updateCustomer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update customer",
      error: err.message,
    });
  }
};

exports.deleteCustomer = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id: rawId } = req.params;
    const id = parseInt(rawId);

    if (isNaN(id)) {
      return res.status(400).json({ success: false, message: "Invalid customer ID" });
    }

    const { error: jobsError } = await updateOne(
      "jobs",
      { customer_id: null },
      "customer_id = $1",
      [id]
    );
    if (jobsError) console.error("Warning: Could not nullify jobs:", jobsError);

    const { error: leadsError } = await updateOne(
      "leads",
      { contact_id: null },
      "contact_id = $1",
      [id]
    );
    if (leadsError) console.error("Warning: Could not nullify leads:", leadsError);

    const { error: followupsError } = await updateOne(
      "followups",
      { contact_id: null },
      "contact_id = $1",
      [id]
    );
    if (followupsError) console.error("Warning: Could not nullify followups:", followupsError);

    const { error: bookingsError } = await remove("bookings", "contact_id = $1", [id]);
    if (bookingsError) {
      console.error("Error deleting bookings:", bookingsError);
      throw new Error(`Dependency check failed: Could not clear bookings. ${bookingsError.message}`);
    }

    const { error: offersError } = await remove("customer_offers", "customer_id = $1", [id]);
    if (offersError) {
      console.error("Error deleting customer offers:", offersError);
      throw new Error(`Dependency check failed: Could not clear offers. ${offersError.message}`);
    }

    const { error: deleteError } = await remove("customers", "id = $1 AND company_id = $2", [
      id,
      companyId,
    ]);

    if (deleteError) {
      console.error("Error final delete:", deleteError);
      throw deleteError;
    }

    res.json({
      success: true,
      message: "Customer and related data cleaned up successfully",
    });
  } catch (err) {
    console.error("Error in deleteCustomer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete customer",
      error: err.message,
    });
  }
};

exports.getCustomerStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data: customers, error: customersError } = await query(
      `SELECT c.id, c.status, c.customer_type,
        COALESCE(
          (SELECT json_agg(json_build_object('id', j.id, 'location_id', j.location_id))
           FROM jobs j WHERE j.customer_id = c.id AND j.location_id = $2),
          '[]'::json
        ) AS jobs
       FROM customers c WHERE c.company_id = $1`,
      [companyId, locationId]
    );

    if (customersError) throw customersError;

    const withLocationJobs = (customers || []).filter(
      (c) => Array.isArray(c.jobs) && c.jobs.length > 0
    );

    const stats = {
      total: withLocationJobs.length,
      by_status: {
        active: withLocationJobs.filter((c) => c.status === "active").length,
        inactive: withLocationJobs.filter((c) => c.status === "inactive").length,
      },
      by_type: {
        individual: withLocationJobs.filter((c) => c.customer_type === "individual").length,
        business: withLocationJobs.filter((c) => c.customer_type === "business").length,
      },
    };

    res.json({
      success: true,
      stats,
    });
  } catch (err) {
    console.error("Error in getCustomerStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch customer statistics",
      error: err.message,
    });
  }
};
