const { query, queryOne, queryMaybeOne, insert, updateOne, upsert } = require("../../utils/pg");
const XLSX = require("xlsx");
const { hashPassword } = require("../../utils/auth");
const { normalizeWageType, parseMonthlyAllottedDaysOff } = require("../../utils/wageHelpers");
const { normalizeEmail } = require("../../utils/emailNormalize");

const DEFAULT_PASSWORD = "Crm@1234";

// ─── Template column definitions ────────────────────────────────────────────
const TEMPLATES = {
  company: {
    sheetName: "Company",
    columns: [
      "name",
      "subdomain",
      "country_code",
      "currency",
    ],
    sampleRow: ["Acme Auto Detailing", "acme-auto", "US", "USD"],
  },
  locations: {
    sheetName: "Locations",
    columns: [
      "company_id",
      "name",
      "branch_code",
      "street_address",
      "city",
      "state",
      "zip_code",
      "country",
      "time_zone",
      "bays_count",
      "is_warehouse",
    ],
    sampleRow: [
      "(set when exporting — must match selected company)",
      "Downtown Store",
      "DT001",
      "123 Main St",
      "New York",
      "NY",
      "10001",
      "USA",
      "America/New_York",
      4,
      "no",
    ],
  },
  staff: {
    sheetName: "Staff",
    columns: [
      "first_name",
      "last_name",
      "email",
      "mobile",
      "role",
      "tier_level",
      "location_branch_code",
      "location_name",
      "wage_type",
      "wage_rate",
      "monthly_allotted_days_off",
      "sin_number",
    ],
    sampleRow: [
      "John",
      "Doe",
      "john.doe@acme.com",
      "+1234567890",
      "Detailer",
      5,
      "DT001",
      "Downtown Store",
      "Monthly",
      2000,
      5,
      "",
    ],
  },
  sku: {
    sheetName: "SKUs",
    columns: [
      "company_id",
      "code",
      "name",
      "brand",
      "category",
      "cost",
      "reorder_point",
      "consumption",
      "tax_rate",
      "discount_percent",
    ],
    sampleRow: [
      "(export fills)",
      "SKU-WAX-001",
      "Premium Car Wax",
      "ShineMax",
      "Wax",
      15.99,
      10,
      "absolute",
      0,
      0,
    ],
  },
  expertise: {
    sheetName: "Expertise",
    columns: [
      "company_id",
      "name",
      "description",
      "category",
      "location_branch_code",
    ],
    sampleRow: [
      "(export fills)",
      "Ceramic Coating",
      "Application of ceramic coating",
      "Coating",
      "DT001",
    ],
  },
  services: {
    sheetName: "Services",
    columns: [
      "name",
      "description",
      "category",
      "base_price",
      "duration_minutes",
      "location_branch_code",
      "location_name",
    ],
    sampleRow: [
      "Full Detail Wash",
      "Complete interior and exterior detail",
      "Wash",
      149.99,
      120,
      "DT001",
      "Downtown Store",
    ],
  },
};

// ─── Download Excel template ────────────────────────────────────────────────
exports.downloadTemplate = (req, res) => {
  try {
    const { type } = req.params;
    const template = TEMPLATES[type];

    if (!template) {
      return res.status(400).json({ error: `Unknown template type: ${type}` });
    }

    const wb = XLSX.utils.book_new();
    const data = [template.columns, template.sampleRow];
    const ws = XLSX.utils.aoa_to_sheet(data);

    const colWidths = template.columns.map((col) => ({
      wch: Math.max(col.length + 4, 20),
    }));
    ws["!cols"] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, template.sheetName);
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=onboarding_${type}_template.xlsx`
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.send(buf);
  } catch (err) {
    console.error("Template download error:", err);
    res.status(500).json({ error: "Failed to generate template" });
  }
};

// ─── Preview uploaded Excel file ────────────────────────────────────────────
exports.previewFile = (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const wb = XLSX.read(req.file.buffer, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });

    if (rows.length === 0) {
      return res.status(400).json({ error: "Excel file is empty" });
    }

    const headers = Object.keys(rows[0]);
    res.json({ headers, rows: rows.slice(0, 100), totalRows: rows.length });
  } catch (err) {
    console.error("Preview error:", err);
    res.status(500).json({ error: "Failed to parse Excel file" });
  }
};

// ─── Helper: parse Excel buffer → array of objects ──────────────────────────
function parseExcel(buffer) {
  const wb = XLSX.read(buffer, { type: "buffer" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { defval: "" });
}

// ─── Helper: validate required columns ──────────────────────────────────────
function validateColumns(rows, requiredCols, label) {
  if (!rows || rows.length === 0) return [];

  const actualCols = Object.keys(rows[0]).map((c) => c.trim().toLowerCase());
  const missing = requiredCols.filter(
    (c) => !actualCols.includes(c.toLowerCase())
  );

  if (missing.length > 0) {
    throw new Error(
      `${label} sheet is missing required columns: ${missing.join(", ")}`
    );
  }
  return rows;
}

// ─── Main onboarding process ────────────────────────────────────────────────
exports.processOnboarding = async (req, res) => {
  const results = {
    company: null,
    locations: [],
    expertise: [],
    services: [],
    skus: [],
    staff: [],
    errors: [],
  };

  try {
    const files = req.files || {};

    // Validate that at least company file is provided
    if (!files.company || files.company.length === 0) {
      return res
        .status(400)
        .json({ error: "Company Excel file is required for onboarding" });
    }

    // ── 1. Parse all uploaded files ──────────────────────────────────────
    let companyRows = [],
      locationRows = [],
      staffRows = [],
      skuRows = [],
      expertiseRows = [],
      serviceRows = [];

    if (files.company?.[0]) {
      companyRows = parseExcel(files.company[0].buffer);
      validateColumns(companyRows, ["name"], "Company");
    }
    if (files.locations?.[0]) {
      locationRows = parseExcel(files.locations[0].buffer);
      validateColumns(locationRows, ["name"], "Locations");
    }
    if (files.staff?.[0]) {
      staffRows = parseExcel(files.staff[0].buffer);
      validateColumns(
        staffRows,
        ["first_name", "last_name", "email"],
        "Staff"
      );
    }
    if (files.sku?.[0]) {
      skuRows = parseExcel(files.sku[0].buffer);
      validateColumns(skuRows, ["code", "name"], "SKU");
    }
    if (files.expertise?.[0]) {
      expertiseRows = parseExcel(files.expertise[0].buffer);
      validateColumns(expertiseRows, ["name"], "Expertise");
    }
    if (files.services?.[0]) {
      serviceRows = parseExcel(files.services[0].buffer);
      validateColumns(serviceRows, ["name"], "Services");
    }

    // ── 2. Create Company ────────────────────────────────────────────────
    if (companyRows.length === 0) {
      return res.status(400).json({ error: "Company file must have at least one row of data" });
    }

    const companyData = companyRows[0];

    // Check for existing company with same name or subdomain
    if (companyData.subdomain) {
      const { data: existingSub } = await queryMaybeOne(
        "SELECT id FROM companies WHERE subdomain = $1",
        [companyData.subdomain.toString().trim().toLowerCase()]
      );

      if (existingSub) {
        return res.status(400).json({
          error: `Company with subdomain "${companyData.subdomain}" already exists`,
        });
      }
    }

    const companyInsert = {
      name: companyData.name.toString().trim(),
      subdomain: companyData.subdomain
        ? companyData.subdomain.toString().trim().toLowerCase()
        : null,
      country_code: companyData.country_code
        ? companyData.country_code.toString().trim()
        : null,
      currency: companyData.currency
        ? companyData.currency.toString().trim()
        : "INR",
      is_active: true,
    };

    const { data: newCompany, error: companyError } = await insert("companies", companyInsert);

    if (companyError) {
      console.error("Company insert error:", companyError);
      return res.status(500).json({
        error: "Failed to create company",
        details: companyError.message,
      });
    }

    results.company = newCompany;
    const companyId = newCompany.id;

    // ── 3. Create Locations ──────────────────────────────────────────────
    const locationMap = {}; // branch_code → location id

    for (let i = 0; i < locationRows.length; i++) {
      const row = locationRows[i];
      try {
        const locInsert = {
          company_id: companyId,
          name: row.name.toString().trim(),
          branch_code: row.branch_code
            ? row.branch_code.toString().trim()
            : null,
          street_address: row.street_address
            ? row.street_address.toString().trim()
            : null,
          city: row.city ? row.city.toString().trim() : null,
          state: row.state ? row.state.toString().trim() : null,
          zip_code: row.zip_code ? row.zip_code.toString().trim() : null,
          country: row.country ? row.country.toString().trim() : "USA",
          time_zone: row.time_zone
            ? row.time_zone.toString().trim()
            : "Asia/Kolkata",
          bays_count: row.bays_count ? parseInt(row.bays_count) : 1,
          is_warehouse:
            row.is_warehouse &&
            row.is_warehouse.toString().toLowerCase() === "yes",
          is_active: true,
        };

        const { data: newLoc, error: locError } = await insert("locations", locInsert);

        if (locError) throw locError;

        results.locations.push(newLoc);
        if (newLoc.branch_code) {
          locationMap[newLoc.branch_code.toLowerCase()] = newLoc.id;
        }
        locationMap[newLoc.name.toLowerCase()] = newLoc.id;
      } catch (err) {
        results.errors.push(
          `Location row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
        );
      }
    }

    // ── 4. Create Expertise ──────────────────────────────────────────────
    for (let i = 0; i < expertiseRows.length; i++) {
      const row = expertiseRows[i];
      try {
        const expInsert = {
          company_id: companyId,
          name: row.name.toString().trim(),
          description: row.description
            ? row.description.toString().trim()
            : null,
          category: row.category ? row.category.toString().trim() : null,
          is_active: true,
          created_by: req.user?.id || null,
        };

        const { data: newExp, error: expError } = await insert("expertise", expInsert);

        if (expError) throw expError;
        results.expertise.push(newExp);
      } catch (err) {
        results.errors.push(
          `Expertise row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
        );
      }
    }

    // ── 5. Create Services ───────────────────────────────────────────────
    for (let i = 0; i < serviceRows.length; i++) {
      const row = serviceRows[i];
      try {
        let locationId = null;
        if (row.location_branch_code) {
          const code = row.location_branch_code.toString().trim().toLowerCase();
          locationId = locationMap[code] || null;
        }

        const svcInsert = {
          company_id: companyId,
          location_id: locationId,
          name: row.name.toString().trim(),
          description: row.description
            ? row.description.toString().trim()
            : null,
          category: row.category ? row.category.toString().trim() : null,
          base_price: row.base_price ? parseFloat(row.base_price) : 0,
          duration_minutes: row.duration_minutes
            ? parseInt(row.duration_minutes)
            : 60,
          is_active: true,
          created_by: req.user?.id || null,
        };

        const { data: newSvc, error: svcError } = await insert("services", svcInsert);

        if (svcError) throw svcError;
        results.services.push(newSvc);
      } catch (err) {
        results.errors.push(
          `Service row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
        );
      }
    }

    // ── 6. Create SKUs ───────────────────────────────────────────────────
    for (let i = 0; i < skuRows.length; i++) {
      const row = skuRows[i];
      try {
        const skuInsert = {
          company_id: companyId,
          code: row.code.toString().trim(),
          name: row.name.toString().trim(),
          brand: row.brand ? row.brand.toString().trim() : null,
          category: row.category ? row.category.toString().trim() : null,
          cost: row.cost ? parseFloat(row.cost) : null,
          reorder_point: row.reorder_point
            ? parseFloat(row.reorder_point)
            : null,
          consumption: row.consumption
            ? row.consumption.toString().trim().toLowerCase()
            : "absolute",
          tax_rate: row.tax_rate ? parseFloat(row.tax_rate) : 0,
          discount_percent: row.discount_percent
            ? parseFloat(row.discount_percent)
            : 0,
        };

        // Validate consumption value
        if (!["absolute", "partial"].includes(skuInsert.consumption)) {
          skuInsert.consumption = "absolute";
        }

        const { data: newSku, error: skuError } = await insert("skus", skuInsert);

        if (skuError) throw skuError;
        results.skus.push(newSku);
      } catch (err) {
        results.errors.push(
          `SKU row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
        );
      }
    }

    // ── 7. Create Staff (with users) ─────────────────────────────────────
    const hashedDefaultPassword = await hashPassword(DEFAULT_PASSWORD);

    for (let i = 0; i < staffRows.length; i++) {
      const row = staffRows[i];
      try {
        const email = normalizeEmail(row.email.toString());
        if (!email) {
          results.errors.push(`Staff row ${i + 2}: Email is required`);
          continue;
        }

        const firstName = row.first_name != null ? row.first_name.toString().trim() : "";
        const lastName =
          row.last_name != null && row.last_name !== ""
            ? row.last_name.toString().trim()
            : "";
        if (!firstName) {
          results.errors.push(`Staff row ${i + 2}: First name is required`);
          continue;
        }

        // Resolve location
        let locationId = null;
        if (row.location_branch_code) {
          const code = row.location_branch_code.toString().trim().toLowerCase();
          locationId = locationMap[code] || null;
          if (!locationId) {
            results.errors.push(
              `Staff row ${i + 2}: Location branch code "${row.location_branch_code}" not found. Staff will be created without location.`
            );
          }
        }

        const tierLevel = row.tier_level ? parseInt(row.tier_level) : 5;
        if (![2, 3, 4, 5, 6].includes(tierLevel)) {
          results.errors.push(
            `Staff row ${i + 2}: Invalid tier_level ${tierLevel}. Must be 2-6. Defaulting to 5.`
          );
        }
        const safeTierLevel = [2, 3, 4, 5, 6].includes(tierLevel) ? tierLevel : 5;

        // Check if email already exists
        const { data: existingStaff } = await queryMaybeOne(
          "SELECT id FROM staff WHERE email = $1",
          [email]
        );

        if (existingStaff) {
          results.errors.push(
            `Staff row ${i + 2}: Email "${email}" already exists. Skipped.`
          );
          continue;
        }

        // Check if user exists
        const { data: existingUser } = await queryMaybeOne(
          "SELECT id FROM users WHERE email = $1",
          [email]
        );

        let userId;
        if (existingUser) {
          userId = existingUser.id;
          // Update user with company and tier
          await updateOne(
            "users",
            {
              company_id: companyId,
              tier_level: safeTierLevel,
              password: hashedDefaultPassword,
              updated_at: new Date().toISOString(),
            },
            "id = $1",
            [userId]
          );
        } else {
          const userName = `${firstName} ${lastName}`;
          const { data: newUser, error: userError } = await insert("users", {
            company_id: companyId,
            name: userName,
            email: email,
            tier_level: safeTierLevel,
            status: "active",
            password: hashedDefaultPassword,
            created_by: req.user?.id || null,
          });

          if (userError) throw userError;
          userId = newUser.id;
        }

        // Create staff record
        const staffInsert = {
          user_id: userId,
          company_id: companyId,
          location_id: locationId,
          first_name: firstName,
          last_name: lastName,
          email: email,
          mobile: row.mobile ? row.mobile.toString().trim() : null,
          role: row.role ? row.role.toString().trim() : "Staff",
          tier_level: safeTierLevel,
          wage_type: normalizeWageType(
            row.wage_type ? row.wage_type.toString().trim() : "Per Day"
          ),
          wage_rate: row.wage_rate ? parseFloat(row.wage_rate) : 0,
          monthly_allotted_days_off: parseMonthlyAllottedDaysOff(
            row.monthly_allotted_days_off
          ),
          sin_number: row.sin_number
            ? row.sin_number.toString().trim()
            : null,
          password: DEFAULT_PASSWORD,
          status: "active",
          availability: "available",
          created_by: req.user?.id || null,
        };

        const { data: newStaff, error: staffError } = await insert("staff", staffInsert);

        if (staffError) throw staffError;
        results.staff.push(newStaff);
      } catch (err) {
        results.errors.push(
          `Staff row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
        );
      }
    }

    // ── 8. Create default tiers for the company ──────────────────────────
    try {
      const defaultTiers = [
        { tier_level: 0, tier_name: "Super Admin", tier_code: "T0" },
        { tier_level: 1, tier_name: "Company Admin", tier_code: "T1" },
        { tier_level: 2, tier_name: "Area Manager", tier_code: "T2" },
        { tier_level: 3, tier_name: "Store Manager", tier_code: "T3" },
        { tier_level: 4, tier_name: "Sales Rep", tier_code: "T4" },
        { tier_level: 5, tier_name: "Operations Staff", tier_code: "T5" },
        { tier_level: 6, tier_name: "Store Owner", tier_code: "T6" },
        { tier_level: 11, tier_name: "Tier 1A", tier_code: "T1A" },
      ];

      for (const tier of defaultTiers) {
        await upsert("tiers", { ...tier, company_id: companyId }, ["tier_level"]);
      }
    } catch (tierErr) {
      console.warn("Tier setup warning:", tierErr.message);
    }

    // ── 9. Build summary ─────────────────────────────────────────────────
    const summary = {
      success: true,
      company: {
        id: newCompany.id,
        name: newCompany.name,
      },
      counts: {
        locations: results.locations.length,
        expertise: results.expertise.length,
        services: results.services.length,
        skus: results.skus.length,
        staff: results.staff.length,
      },
      errors: results.errors,
      message: `Onboarding complete! Created company "${newCompany.name}" with ${results.locations.length} locations, ${results.expertise.length} expertise, ${results.services.length} services, ${results.skus.length} SKUs, and ${results.staff.length} staff members.`,
    };

    if (results.errors.length > 0) {
      summary.message += ` There were ${results.errors.length} warning(s)/error(s).`;
    }

    res.status(201).json(summary);
  } catch (err) {
    console.error("Onboarding error:", err);

    // If company was created but subsequent steps failed, include partial info
    if (results.company) {
      return res.status(500).json({
        error: "Onboarding partially failed",
        details: err.message,
        partialResults: {
          company: results.company,
          counts: {
            locations: results.locations.length,
            expertise: results.expertise.length,
            services: results.services.length,
            skus: results.skus.length,
            staff: results.staff.length,
          },
          errors: results.errors,
        },
      });
    }

    res.status(500).json({
      error: "Onboarding failed",
      details: err.message,
    });
  }
};

// ─── Get template info (for frontend) ───────────────────────────────────────
exports.getTemplateInfo = (req, res) => {
  const info = {};
  for (const [key, template] of Object.entries(TEMPLATES)) {
    info[key] = {
      sheetName: template.sheetName,
      columns: template.columns,
      sampleRow: template.sampleRow,
    };
  }
  res.json(info);
};

// ─── Helpers for step-wise onboarding & export ─────────────────────────────
async function buildLocationMapFromDb(companyId) {
  const { data: locs } = await query(
    "SELECT id, branch_code, name FROM locations WHERE company_id = $1",
    [companyId]
  );
  const locationMap = {};
  for (const loc of locs || []) {
    if (loc.branch_code)
      locationMap[String(loc.branch_code).trim().toLowerCase()] = loc.id;
    if (loc.name) locationMap[String(loc.name).trim().toLowerCase()] = loc.id;
  }
  return locationMap;
}

async function ensureDefaultTiersForCompany(companyId) {
  const defaultTiers = [
    { tier_level: 0, tier_name: "Super Admin", tier_code: "T0" },
    { tier_level: 1, tier_name: "Company Admin", tier_code: "T1" },
    { tier_level: 2, tier_name: "Area Manager", tier_code: "T2" },
    { tier_level: 3, tier_name: "Store Manager", tier_code: "T3" },
    { tier_level: 4, tier_name: "Sales Rep", tier_code: "T4" },
    { tier_level: 5, tier_name: "Operations Staff", tier_code: "T5" },
    { tier_level: 6, tier_name: "Store Owner", tier_code: "T6" },
    { tier_level: 11, tier_name: "Tier 1A", tier_code: "T1A" },
  ];
  for (const tier of defaultTiers) {
    await upsert("tiers", { ...tier, company_id: companyId }, ["tier_level"]);
  }
}

function assertCompanyIdMatch(row, companyId, label, rowIndex) {
  if (
    row.company_id === undefined ||
    row.company_id === null ||
    String(row.company_id).trim() === ""
  ) {
    return;
  }
  const f = String(row.company_id).trim();
  if (f !== String(companyId).trim()) {
    throw new Error(
      `${label} row ${rowIndex}: company_id "${f}" does not match selected company`
    );
  }
}

// ─── Create company only (modal / company tab) ───────────────────────────────
exports.processCompanyOnly = async (req, res) => {
  try {
    if (!req.file) {
      return res
        .status(400)
        .json({ error: "Company Excel file is required" });
    }
    const companyRows = parseExcel(req.file.buffer);
    validateColumns(companyRows, ["name"], "Company");
    if (companyRows.length === 0) {
      return res.status(400).json({ error: "Company file must have at least one row" });
    }

    const companyData = companyRows[0];
    if (companyData.subdomain) {
      const { data: existingSub } = await queryMaybeOne(
        "SELECT id FROM companies WHERE subdomain = $1",
        [companyData.subdomain.toString().trim().toLowerCase()]
      );
      if (existingSub) {
        return res.status(400).json({
          error: `Company with subdomain "${companyData.subdomain}" already exists`,
        });
      }
    }

    const companyInsert = {
      name: companyData.name.toString().trim(),
      subdomain: companyData.subdomain
        ? companyData.subdomain.toString().trim().toLowerCase()
        : null,
      country_code: companyData.country_code
        ? companyData.country_code.toString().trim()
        : null,
      currency: companyData.currency
        ? companyData.currency.toString().trim()
        : "INR",
      is_active: true,
    };

    const { data: newCompany, error: companyError } = await insert("companies", companyInsert);

    if (companyError) {
      console.error("Company insert error:", companyError);
      return res.status(500).json({
        error: "Failed to create company",
        details: companyError.message,
      });
    }

    try {
      await ensureDefaultTiersForCompany(newCompany.id);
    } catch (tierErr) {
      console.warn("Tier setup warning:", tierErr.message);
    }

    res.status(201).json({
      success: true,
      company: { id: newCompany.id, name: newCompany.name, subdomain: newCompany.subdomain },
      message: `Company "${newCompany.name}" created. Continue with Locations, Staff, and other tabs.`,
    });
  } catch (err) {
    console.error("processCompanyOnly error:", err);
    res.status(500).json({
      error: err.message || "Failed to create company",
    });
  }
};

// ─── Import one dataset for an existing company ────────────────────────────
exports.processOnboardingStep = async (req, res) => {
  const results = {
    locations: [],
    expertise: [],
    services: [],
    skus: [],
    staff: [],
    errors: [],
  };

  try {
    const companyId = req.body.companyId;
    const step = (req.body.step || "").toString().trim().toLowerCase();
    if (!companyId) {
      return res.status(400).json({ error: "companyId is required" });
    }
    const validSteps = ["locations", "staff", "sku", "expertise", "services"];
    if (!validSteps.includes(step)) {
      return res.status(400).json({
        error: `step must be one of: ${validSteps.join(", ")}`,
      });
    }
    if (!req.file) {
      return res.status(400).json({ error: "Excel file is required" });
    }

    const { data: companyRow, error: cErr } = await queryMaybeOne(
      "SELECT id, name FROM companies WHERE id = $1",
      [companyId]
    );
    if (cErr || !companyRow) {
      return res.status(404).json({ error: "Company not found" });
    }

    const rows = parseExcel(req.file.buffer);
    const hashedDefaultPassword = await hashPassword(DEFAULT_PASSWORD);

    if (step === "locations") {
      validateColumns(rows, ["name"], "Locations");
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          if (row.company_id) assertCompanyIdMatch(row, companyId, "Location", i + 2);
          const locInsert = {
            company_id: companyId,
            name: row.name.toString().trim(),
            branch_code: row.branch_code
              ? row.branch_code.toString().trim()
              : null,
            street_address: row.street_address
              ? row.street_address.toString().trim()
              : null,
            city: row.city ? row.city.toString().trim() : null,
            state: row.state ? row.state.toString().trim() : null,
            zip_code: row.zip_code ? row.zip_code.toString().trim() : null,
            country: row.country ? row.country.toString().trim() : "USA",
            time_zone: row.time_zone
              ? row.time_zone.toString().trim()
              : "Asia/Kolkata",
            bays_count: row.bays_count ? parseInt(row.bays_count, 10) : 1,
            is_warehouse:
              row.is_warehouse &&
              row.is_warehouse.toString().toLowerCase() === "yes",
            is_active: true,
          };
          const { data: newLoc, error: locError } = await insert("locations", locInsert);
          if (locError) throw locError;
          results.locations.push(newLoc);
        } catch (err) {
          results.errors.push(
            `Location row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
          );
        }
      }
    }

    if (step === "expertise") {
      validateColumns(rows, ["name"], "Expertise");
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          if (row.company_id) assertCompanyIdMatch(row, companyId, "Expertise", i + 2);
          const expInsert = {
            company_id: companyId,
            name: row.name.toString().trim(),
            description: row.description
              ? row.description.toString().trim()
              : null,
            category: row.category ? row.category.toString().trim() : null,
            is_active: true,
            created_by: req.user?.id || null,
          };
          const { data: newExp, error: expError } = await insert("expertise", expInsert);
          if (expError) throw expError;
          results.expertise.push(newExp);
        } catch (err) {
          results.errors.push(
            `Expertise row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
          );
        }
      }
    }

    let locationMap = await buildLocationMapFromDb(companyId);

    if (step === "services") {
      validateColumns(rows, ["name"], "Services");
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          let locationId = null;
          if (row.location_branch_code) {
            const code = row.location_branch_code.toString().trim().toLowerCase();
            locationId = locationMap[code] || null;
          }
          const svcInsert = {
            company_id: companyId,
            location_id: locationId,
            name: row.name.toString().trim(),
            description: row.description
              ? row.description.toString().trim()
              : null,
            category: row.category ? row.category.toString().trim() : null,
            base_price: row.base_price ? parseFloat(row.base_price) : 0,
            duration_minutes: row.duration_minutes
              ? parseInt(row.duration_minutes, 10)
              : 60,
            is_active: true,
            created_by: req.user?.id || null,
          };
          const { data: newSvc, error: svcError } = await insert("services", svcInsert);
          if (svcError) throw svcError;
          results.services.push(newSvc);
        } catch (err) {
          results.errors.push(
            `Service row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
          );
        }
      }
    }

    if (step === "sku") {
      validateColumns(rows, ["code", "name"], "SKU");
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          if (row.company_id) assertCompanyIdMatch(row, companyId, "SKU", i + 2);
          const skuInsert = {
            company_id: companyId,
            code: row.code.toString().trim(),
            name: row.name.toString().trim(),
            brand: row.brand ? row.brand.toString().trim() : null,
            category: row.category ? row.category.toString().trim() : null,
            cost: row.cost ? parseFloat(row.cost) : null,
            reorder_point: row.reorder_point
              ? parseFloat(row.reorder_point)
              : null,
            consumption: row.consumption
              ? row.consumption.toString().trim().toLowerCase()
              : "absolute",
            tax_rate: row.tax_rate ? parseFloat(row.tax_rate) : 0,
            discount_percent: row.discount_percent
              ? parseFloat(row.discount_percent)
              : 0,
          };
          if (!["absolute", "partial"].includes(skuInsert.consumption)) {
            skuInsert.consumption = "absolute";
          }
          const { data: newSku, error: skuError } = await insert("skus", skuInsert);
          if (skuError) throw skuError;
          results.skus.push(newSku);
        } catch (err) {
          results.errors.push(
            `SKU row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
          );
        }
      }
    }

    if (step === "staff") {
      validateColumns(rows, ["first_name", "last_name", "email"], "Staff");
      locationMap = await buildLocationMapFromDb(companyId);
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          const email = normalizeEmail(row.email.toString());
          if (!email) {
            results.errors.push(`Staff row ${i + 2}: Email is required`);
            continue;
          }
          const firstName = row.first_name != null ? row.first_name.toString().trim() : "";
          const lastName =
            row.last_name != null && row.last_name !== ""
              ? row.last_name.toString().trim()
              : "";
          if (!firstName) {
            results.errors.push(`Staff row ${i + 2}: First name is required`);
            continue;
          }
          let locationId = null;
          if (row.location_branch_code) {
            const code = row.location_branch_code.toString().trim().toLowerCase();
            locationId = locationMap[code] || null;
            if (!locationId) {
              results.errors.push(
                `Staff row ${i + 2}: Location branch code "${row.location_branch_code}" not found. Staff will be created without location.`
              );
            }
          }
          const tierLevel = row.tier_level ? parseInt(row.tier_level, 10) : 5;
          const safeTierLevel = [2, 3, 4, 5, 6].includes(tierLevel) ? tierLevel : 5;
          if (![2, 3, 4, 5, 6].includes(tierLevel)) {
            results.errors.push(
              `Staff row ${i + 2}: Invalid tier_level ${tierLevel}. Must be 2-6. Defaulting to 5.`
            );
          }
          const { data: existingStaff } = await queryMaybeOne(
            "SELECT id FROM staff WHERE email = $1",
            [email]
          );
          if (existingStaff) {
            results.errors.push(
              `Staff row ${i + 2}: Email "${email}" already exists. Skipped.`
            );
            continue;
          }
          const { data: existingUser } = await queryMaybeOne(
            "SELECT id FROM users WHERE email = $1",
            [email]
          );
          let userId;
          if (existingUser) {
            userId = existingUser.id;
            await updateOne(
              "users",
              {
                company_id: companyId,
                tier_level: safeTierLevel,
                password: hashedDefaultPassword,
                updated_at: new Date().toISOString(),
              },
              "id = $1",
              [userId]
            );
          } else {
            const userName = `${firstName} ${lastName}`;
            const { data: newUser, error: userError } = await insert("users", {
              company_id: companyId,
              name: userName,
              email,
              tier_level: safeTierLevel,
              status: "active",
              password: hashedDefaultPassword,
              created_by: req.user?.id || null,
            });
            if (userError) throw userError;
            userId = newUser.id;
          }
          const staffInsert = {
            user_id: userId,
            company_id: companyId,
            location_id: locationId,
            first_name: firstName,
            last_name: lastName,
            email,
            mobile: row.mobile ? row.mobile.toString().trim() : null,
            role: row.role ? row.role.toString().trim() : "Staff",
            tier_level: safeTierLevel,
            wage_type: normalizeWageType(
              row.wage_type ? row.wage_type.toString().trim() : "Per Day"
            ),
            wage_rate: row.wage_rate ? parseFloat(row.wage_rate) : 0,
            monthly_allotted_days_off: parseMonthlyAllottedDaysOff(
              row.monthly_allotted_days_off
            ),
            sin_number: row.sin_number
              ? row.sin_number.toString().trim()
              : null,
            password: DEFAULT_PASSWORD,
            status: "active",
            availability: "available",
            created_by: req.user?.id || null,
          };
          const { data: newStaff, error: staffError } = await insert("staff", staffInsert);
          if (staffError) throw staffError;
          results.staff.push(newStaff);
        } catch (err) {
          results.errors.push(
            `Staff row ${i + 2}: ${err.message || err.detail || "Unknown error"}`
          );
        }
      }
    }

    const counts = {
      locations: results.locations.length,
      expertise: results.expertise.length,
      services: results.services.length,
      skus: results.skus.length,
      staff: results.staff.length,
    };

    res.status(201).json({
      success: true,
      companyId,
      companyName: companyRow.name,
      step,
      counts,
      errors: results.errors,
      message: `Imported ${step} for "${companyRow.name}".`,
    });
  } catch (err) {
    console.error("processOnboardingStep error:", err);
    res.status(500).json({
      error: err.message || "Import failed",
    });
  }
};

function sendXlsx(res, filename, sheetName, columns, dataRows) {
  const wb = XLSX.utils.book_new();
  const data = [columns, ...dataRows];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws["!cols"] = columns.map((c) => ({ wch: Math.max(String(c).length + 2, 14) }));
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  res.setHeader(
    "Content-Disposition",
    `attachment; filename=${filename}`
  );
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  res.send(buf);
}

// ─── Export reference data for templates ─────────────────────────────────────
exports.exportOnboardingData = async (req, res) => {
  try {
    const type = (req.params.type || "").toLowerCase();
    const companyId = req.query.companyId;

    if (type === "companies") {
      const { data: companies, error } = await query(
        `SELECT id, name, subdomain, country_code, currency, is_active, created_at
         FROM companies ORDER BY created_at DESC`
      );
      if (error) throw error;
      const cols = [
        "id",
        "name",
        "subdomain",
        "country_code",
        "currency",
        "is_active",
        "created_at",
      ];
      const rows = (companies || []).map((c) =>
        cols.map((k) => (c[k] !== undefined && c[k] !== null ? c[k] : ""))
      );
      return sendXlsx(
        res,
        "onboarding_export_companies.xlsx",
        "Companies",
        cols,
        rows
      );
    }

    if (type === "locations") {
      const locParams = [];
      let locSql = `SELECT id, company_id, name, branch_code, city, state, country,
                           street_address, zip_code, time_zone, bays_count, is_warehouse
                    FROM locations`;
      if (companyId) {
        locSql += " WHERE company_id = $1";
        locParams.push(companyId);
      }
      locSql += " ORDER BY created_at DESC";
      const { data: locs, error } = await query(locSql, locParams);
      if (error) throw error;
      const cols = [
        "company_id",
        "name",
        "branch_code",
        "street_address",
        "city",
        "state",
        "zip_code",
        "country",
        "time_zone",
        "bays_count",
        "is_warehouse",
      ];
      const rows = (locs || []).map((r) =>
        cols.map((col) => {
          if (col === "company_id") return r.company_id || "";
          if (col === "is_warehouse") return r.is_warehouse ? "yes" : "no";
          const v = r[col];
          return v !== undefined && v !== null ? v : "";
        })
      );
      return sendXlsx(
        res,
        "onboarding_export_locations.xlsx",
        "Locations",
        cols,
        rows
      );
    }

    if (!companyId) {
      return res
        .status(400)
        .json({ error: "companyId query parameter is required for this export" });
    }

    if (type === "staff") {
      const { data: staffList, error } = await query(
        `SELECT s.first_name, s.last_name, s.email, s.mobile, s.role, s.tier_level,
                s.wage_type, s.wage_rate, s.monthly_allotted_days_off, s.sin_number, s.location_id,
                json_build_object('branch_code', l.branch_code, 'name', l.name) AS location
         FROM staff s
         LEFT JOIN locations l ON l.id = s.location_id
         WHERE s.company_id = $1`,
        [companyId]
      );
      if (error) throw error;
      const cols = TEMPLATES.staff.columns;
      const rows = (staffList || []).map((s) => {
        const loc = s.location;
        const branch = loc?.branch_code || "";
        const lname = loc?.name || "";
        return [
          s.first_name,
          s.last_name,
          s.email,
          s.mobile || "",
          s.role || "",
          s.tier_level,
          branch,
          lname,
          s.wage_type || "",
          s.wage_rate ?? "",
          s.monthly_allotted_days_off ?? "",
          s.sin_number || "",
        ];
      });
      return sendXlsx(
        res,
        "onboarding_export_staff.xlsx",
        "Staff",
        cols,
        rows
      );
    }

    if (type === "sku") {
      const { data: skus, error } = await query(
        "SELECT * FROM skus WHERE company_id = $1",
        [companyId]
      );
      if (error) throw error;
      const cols = TEMPLATES.sku.columns;
      const rows = (skus || []).map((r) =>
        cols.map((c) => {
          const v = r[c === "company_id" ? "company_id" : c];
          if (c === "company_id") return r.company_id || companyId;
          return v !== undefined && v !== null ? v : "";
        })
      );
      return sendXlsx(res, "onboarding_export_skus.xlsx", "SKUs", cols, rows);
    }

    if (type === "expertise") {
      const { data: exps, error } = await query(
        "SELECT * FROM expertise WHERE company_id = $1",
        [companyId]
      );
      if (error) throw error;
      const cols = TEMPLATES.expertise.columns;
      const rows = (exps || []).map((e) => [
        e.company_id || companyId,
        e.name,
        e.description || "",
        e.category || "",
        "",
      ]);
      return sendXlsx(
        res,
        "onboarding_export_expertise.xlsx",
        "Expertise",
        cols,
        rows
      );
    }

    if (type === "services") {
      const { data: svcs, error } = await query(
        `SELECT s.name, s.description, s.category, s.base_price, s.duration_minutes, s.location_id,
                json_build_object('branch_code', l.branch_code, 'name', l.name) AS location
         FROM services s
         LEFT JOIN locations l ON l.id = s.location_id
         WHERE s.company_id = $1`,
        [companyId]
      );
      if (error) throw error;
      const cols = TEMPLATES.services.columns;
      const rows = (svcs || []).map((s) => {
        const loc = s.location;
        return [
          s.name,
          s.description || "",
          s.category || "",
          s.base_price ?? "",
          s.duration_minutes ?? "",
          loc?.branch_code || "",
          loc?.name || "",
        ];
      });
      return sendXlsx(
        res,
        "onboarding_export_services.xlsx",
        "Services",
        cols,
        rows
      );
    }

    return res.status(400).json({ error: `Unknown export type: ${type}` });
  } catch (err) {
    console.error("exportOnboardingData error:", err);
    res.status(500).json({ error: "Export failed", details: err.message });
  }
};

// ─── List records for onboarding UI tables ───────────────────────────────────
exports.listOnboardingData = async (req, res) => {
  try {
    const type = (req.params.type || "").toLowerCase();
    const companyId = req.query.companyId;

    if (type === "sku" || type === "expertise" || type === "services") {
      if (!companyId) {
        return res
          .status(400)
          .json({ error: "companyId is required" });
      }
    }

    if (type === "sku") {
      const { data, error } = await query(
        `SELECT id, code, name, brand, category, cost, company_id
         FROM skus WHERE company_id = $1 ORDER BY name ASC`,
        [companyId]
      );
      if (error) throw error;
      return res.json({ success: true, data: data || [] });
    }

    if (type === "expertise") {
      const { data, error } = await query(
        `SELECT id, name, description, category, company_id
         FROM expertise WHERE company_id = $1 ORDER BY name ASC`,
        [companyId]
      );
      if (error) throw error;
      return res.json({ success: true, data: data || [] });
    }

    if (type === "services") {
      const { data, error } = await query(
        `SELECT id, name, category, base_price, duration_minutes, location_id, company_id
         FROM services WHERE company_id = $1 ORDER BY name ASC`,
        [companyId]
      );
      if (error) throw error;
      const locIds = [...new Set((data || []).map((s) => s.location_id).filter(Boolean))];
      let locById = {};
      if (locIds.length > 0) {
        const { data: locRows } = await query(
          "SELECT id, name, branch_code FROM locations WHERE id = ANY($1)",
          [locIds]
        );
        (locRows || []).forEach((l) => {
          locById[l.id] = l;
        });
      }
      const enriched = (data || []).map((s) => ({
        ...s,
        location: s.location_id ? locById[s.location_id] : null,
      }));
      return res.json({ success: true, data: enriched });
    }

    return res.status(400).json({ error: `Unknown list type: ${type}` });
  } catch (err) {
    console.error("listOnboardingData error:", err);
    res.status(500).json({ error: "Failed to list data", details: err.message });
  }
};
