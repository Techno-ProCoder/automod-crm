const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");

async function tableCount(table, whereClause = "", params = []) {
  const { data } = await queryOne(
    `SELECT COUNT(*)::int AS count FROM ${table}${whereClause ? ` WHERE ${whereClause}` : ""}`,
    params
  );
  return data?.count || 0;
}

// @desc    Get all companies
// @route   GET /tier0/companies
// @access  Tier 0 only
exports.getAllCompanies = async (req, res) => {
  try {
    const { data: companies, error: companiesError } = await query(
      "SELECT * FROM companies ORDER BY created_at DESC"
    );

    if (companiesError) throw companiesError;

    const companiesWithCounts = await Promise.all(
      (companies || []).map(async (company) => {
        const [locationsCount, usersCount, staffCount] = await Promise.all([
          tableCount("locations", "company_id = $1", [company.id]),
          tableCount("users", "company_id = $1", [company.id]),
          tableCount("staff", "company_id = $1", [company.id]),
        ]);

        return {
          ...company,
          locations_count: locationsCount,
          users_count: usersCount,
          staff_count: staffCount,
        };
      })
    );

    res.json({
      success: true,
      data: companiesWithCounts || [],
      count: companiesWithCounts?.length || 0,
    });
  } catch (error) {
    console.error("Error fetching companies:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch companies",
      error: error.message,
    });
  }
};

// @desc    Get single company by ID
// @route   GET /tier0/companies/:id
// @access  Tier 0 only
exports.getCompanyById = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: company, error: companyError } = await queryOne(
      "SELECT * FROM companies WHERE id = $1",
      [id]
    );

    if (companyError) throw companyError;

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const [
      { data: locations },
      usersCount,
      staffCount,
      jobsCount,
      customersCount,
    ] = await Promise.all([
      query("SELECT * FROM locations WHERE company_id = $1", [id]),
      tableCount("users", "company_id = $1", [id]),
      tableCount("staff", "company_id = $1", [id]),
      tableCount("jobs", "company_id = $1", [id]),
      tableCount("customers", "company_id = $1", [id]),
    ]);

    res.json({
      success: true,
      data: {
        ...company,
        locations: locations || [],
        users_count: usersCount,
        staff_count: staffCount,
        jobs_count: jobsCount,
        customers_count: customersCount,
      },
    });
  } catch (error) {
    console.error("Error fetching company:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch company",
      error: error.message,
    });
  }
};

// @desc    Create new company
// @route   POST /tier0/companies
// @access  Tier 0 only
exports.createCompany = async (req, res) => {
  try {
    const { name, subdomain, country_code, currency, logo_url, is_active } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Company name is required",
      });
    }

    if (subdomain) {
      const { data: existing } = await queryMaybeOne(
        "SELECT id FROM companies WHERE subdomain = $1",
        [subdomain]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Subdomain already exists",
        });
      }
    }

    const { data, error } = await insert("companies", {
      name,
      subdomain,
      country_code,
      currency: currency || "INR",
      logo_url,
      is_active: is_active !== undefined ? is_active : true,
    });

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "CREATE",
      module: "companies",
      action: "create",
      record_id: data.id,
      new_values: data,
      tier_level: 0,
    });

    res.status(201).json({
      success: true,
      message: "Company created successfully",
      data,
    });
  } catch (error) {
    console.error("Error creating company:", error);

    let errorMessage = "Failed to create company";

    if (error.code === "23505") {
      if (error.constraint === "companies_subdomain_key") {
        errorMessage = "Subdomain already exists. Please choose a different subdomain.";
      } else {
        errorMessage = "A company with this information already exists.";
      }
    } else if (error.code === "23502") {
      errorMessage = "Required fields are missing. Please check your input.";
    } else if (error.code === "23503") {
      errorMessage = "Invalid reference data. Please check your input.";
    } else if (error.code === "42P10") {
      errorMessage = "Database constraint error. Please try again.";
    } else if (error.message) {
      errorMessage = error.message;
    }

    res.status(500).json({
      success: false,
      message: errorMessage,
      error: error.message,
      code: error.code,
    });
  }
};

// @desc    Update company
// @route   PUT /tier0/companies/:id
// @access  Tier 0 only
exports.updateCompany = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, subdomain, country_code, currency, logo_url, is_active } = req.body;

    const { data: oldData } = await queryOne("SELECT * FROM companies WHERE id = $1", [id]);

    if (!oldData) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    if (subdomain && subdomain !== oldData.subdomain) {
      const { data: existing } = await queryMaybeOne(
        "SELECT id FROM companies WHERE subdomain = $1 AND id != $2",
        [subdomain, id]
      );

      if (existing) {
        return res.status(400).json({
          success: false,
          message: "Subdomain already exists",
        });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (subdomain !== undefined) updateData.subdomain = subdomain;
    if (country_code !== undefined) updateData.country_code = country_code;
    if (currency !== undefined) updateData.currency = currency;
    if (logo_url !== undefined) updateData.logo_url = logo_url;
    if (is_active !== undefined) updateData.is_active = is_active;

    const { data, error } = await updateOne("companies", updateData, "id = $1", [id]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "UPDATE",
      module: "companies",
      action: "update",
      record_id: id,
      old_values: oldData,
      new_values: data,
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "Company updated successfully",
      data,
    });
  } catch (error) {
    console.error("Error updating company:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update company",
      error: error.message,
    });
  }
};

// @desc    Delete company
// @route   DELETE /tier0/companies/:id
// @access  Tier 0 only
exports.deleteCompany = async (req, res) => {
  try {
    const { id } = req.params;

    const { data: companyData } = await queryOne("SELECT * FROM companies WHERE id = $1", [id]);

    if (!companyData) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const { data: locations } = await query(
      "SELECT id FROM locations WHERE company_id = $1",
      [id]
    );

    if (locations && locations.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete company with existing locations. Please delete locations first.",
        locations_count: locations.length,
      });
    }

    const { error } = await remove("companies", "id = $1", [id]);

    if (error) throw error;

    await insert("user_activity_log", {
      user_id: req.user?.id,
      activity_type: "DELETE",
      module: "companies",
      action: "delete",
      record_id: id,
      old_values: companyData,
      tier_level: 0,
    });

    res.json({
      success: true,
      message: "Company deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting company:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete company",
      error: error.message,
    });
  }
};

// @desc    Get company statistics
// @route   GET /tier0/companies/:id/stats
// @access  Tier 0 only
exports.getCompanyStats = async (req, res) => {
  try {
    const { id } = req.params;

    const [locationsCount, usersCount, staffCount, jobsCount, customersCount] =
      await Promise.all([
        tableCount("locations", "company_id = $1", [id]),
        tableCount("users", "company_id = $1", [id]),
        tableCount("staff", "company_id = $1", [id]),
        tableCount("jobs", "company_id = $1", [id]),
        tableCount("customers", "company_id = $1", [id]),
      ]);

    res.json({
      success: true,
      data: {
        locations: locationsCount,
        users: usersCount,
        staff: staffCount,
        jobs: jobsCount,
        customers: customersCount,
      },
    });
  } catch (error) {
    console.error("Error fetching company stats:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch company statistics",
      error: error.message,
    });
  }
};
