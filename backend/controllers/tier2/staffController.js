const { query, queryOne, updateOne } = require("../../utils/pg");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");
const { omitStaffPassword } = require("../../utils/omitStaffPassword");

exports.getAllStaff = async (req, res) => {
  try {
    const userCompanyId = req.user?.company_id || req.user?.companyId || null;
    const { role, status, search, location_id, active_only } = req.query;

    const parts = [];
    const params = [];
    if (userCompanyId) {
      params.push(userCompanyId);
      parts.push(`company_id = $${params.length}`);
    }
    if (location_id) {
      params.push(location_id);
      parts.push(`location_id = $${params.length}`);
    }
    if (role) {
      params.push(role);
      parts.push(`role = $${params.length}`);
    }
    if (status) {
      params.push(status);
      parts.push(`status = $${params.length}`);
    } else if (active_only === "true" || active_only === true) {
      parts.push("(status = 'active' OR status IS NULL)");
    }
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      params.push(`%${safeSearch}%`);
      const p = `$${params.length}`;
      parts.push(`(first_name ILIKE ${p} OR last_name ILIKE ${p} OR email ILIKE ${p})`);
    }

    const where = parts.length ? `WHERE ${parts.join(" AND ")}` : "";
    const { data: staffList, error } = await query(
      `SELECT * FROM staff ${where} ORDER BY first_name ASC`,
      params
    );

    if (error) throw error;

    const allTagIds = Array.from(
      new Set(
        (staffList || [])
          .flatMap((s) => (Array.isArray(s.expertise_tags) ? s.expertise_tags : []))
          .filter(Boolean)
      )
    );
    let idToExpertise = new Map();
    if (allTagIds.length > 0 && userCompanyId) {
      const { data: expertiseList, error: expError } = await query(
        `SELECT id, name, category, is_active, company_id FROM expertise
         WHERE id = ANY($1::int[]) AND company_id = $2`,
        [allTagIds, userCompanyId]
      );
      if (!expError && expertiseList) {
        idToExpertise = new Map(expertiseList.map((e) => [e.id, e]));
      }
    }

    const enriched = (staffList || []).map((s) => {
      const tags = Array.isArray(s.expertise_tags) ? s.expertise_tags : [];
      const names = tags.map((id) => idToExpertise.get(id)?.name).filter(Boolean);
      return omitStaffPassword({ ...s, expertise_names: names });
    });

    res.json({ success: true, count: enriched.length, staff: enriched });
  } catch (err) {
    console.error("Error in getAllStaff (Tier 2):", err);
    res.status(500).json({ success: false, message: "Failed to fetch staff", error: err.message });
  }
};

exports.getStaffById = async (req, res) => {
  try {
    const userCompanyId = req.user?.company_id || req.user?.companyId;
    const { id } = req.params;

    const parts = ["id = $1"];
    const params = [id];
    if (userCompanyId) {
      params.push(userCompanyId);
      parts.push(`company_id = $${params.length}`);
    }

    const { data, error } = await queryOne(
      `SELECT * FROM staff WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Staff member not found" });
    }

    const tl = data.tier_level;
    const staffPayload = omitStaffPassword(
      tl === 1 || tl === 2 || tl === 11
        ? {
            ...data,
            wage_type: null,
            wage_rate: null,
            monthly_allotted_days_off: null,
            monthly_apply_attendance_salary: null,
          }
        : data
    );

    res.json({ success: true, staff: staffPayload });
  } catch (err) {
    console.error("Error in getStaffById (Tier 2):", err);
    res.status(500).json({ success: false, message: "Failed to fetch staff member", error: err.message });
  }
};

exports.getStaffStats = async (req, res) => {
  try {
    const userCompanyId = req.user?.company_id || req.user?.companyId;
    const { location_id } = req.query;

    const parts = [];
    const params = [];
    if (userCompanyId) {
      params.push(userCompanyId);
      parts.push(`company_id = $${params.length}`);
    }
    if (location_id) {
      params.push(location_id);
      parts.push(`location_id = $${params.length}`);
    }

    const where = parts.length ? `WHERE ${parts.join(" AND ")}` : "";
    const { data, error } = await query(
      `SELECT role, status, tier_level FROM staff ${where}`,
      params
    );

    if (error) throw error;

    const rows = data || [];
    const stats = {
      total: rows.length,
      by_role: {},
      by_status: {
        active: rows.filter((s) => s.status === "active").length,
        inactive: rows.filter((s) => s.status === "inactive").length,
        on_leave: rows.filter((s) => s.status === "on_leave").length,
      },
      by_tier: {
        tier_1: rows.filter((s) => s.tier_level === 1).length,
        tier_2: rows.filter((s) => s.tier_level === 2).length,
        tier_3: rows.filter((s) => s.tier_level === 3).length,
        tier_4: rows.filter((s) => s.tier_level === 4).length,
        tier_5: rows.filter((s) => s.tier_level === 5).length,
      },
    };

    rows.forEach((staff) => {
      if (!stats.by_role[staff.role]) stats.by_role[staff.role] = 0;
      stats.by_role[staff.role]++;
    });

    res.json({ success: true, stats });
  } catch (err) {
    console.error("Error in getStaffStats (Tier 2):", err);
    res.status(500).json({ success: false, message: "Failed to fetch staff statistics", error: err.message });
  }
};

exports.updateStaffExpertise = async (req, res) => {
  try {
    const userCompanyId = req.user?.company_id || req.user?.companyId;
    const { id } = req.params;
    const { expertiseTags } = req.body;

    if (!Array.isArray(expertiseTags)) {
      return res.status(400).json({ success: false, message: "Expertise tags must be an array" });
    }

    const verifyParts = ["id = $1"];
    const verifyParams = [id];
    if (userCompanyId) {
      verifyParams.push(userCompanyId);
      verifyParts.push(`company_id = $${verifyParams.length}`);
    }

    const { data: existingStaff, error: fetchError } = await queryOne(
      `SELECT id, tier_level, first_name, last_name FROM staff WHERE ${verifyParts.join(" AND ")}`,
      verifyParams
    );

    if (fetchError || !existingStaff) {
      return res.status(404).json({ success: false, message: "Staff member not found or access denied" });
    }

    const updateParts = ["id = $1"];
    const updateParams = [id];
    if (userCompanyId) {
      updateParams.push(userCompanyId);
      updateParts.push(`company_id = $${updateParams.length}`);
    }

    const { data: updatedStaff, error: updateError } = await updateOne(
      "staff",
      { expertise_tags: expertiseTags, updated_at: new Date().toISOString() },
      updateParts.join(" AND "),
      updateParams
    );

    if (updateError) throw updateError;

    res.json({ success: true, message: "Staff expertise updated successfully", staff: updatedStaff });
  } catch (err) {
    console.error("Error in updateStaffExpertise (Tier 2):", err);
    res.status(500).json({ success: false, message: "Failed to update staff expertise", error: err.message });
  }
};
