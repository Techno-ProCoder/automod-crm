const { query, queryOne, insert, updateOne, remove } = require("../../utils/pg");

const getExpertise = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { category, active_only } = req.query;

    let sql = `SELECT * FROM expertise WHERE company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (category) {
      sql += ` AND category = $${idx++}`;
      params.push(category);
    }
    if (active_only === "true" || active_only === true) {
      sql += ` AND is_active = true`;
    }
    sql += ` ORDER BY category, name`;

    const { data: expertise, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, expertise: expertise || [], count: expertise?.length || 0 });
  } catch (error) {
    console.error("Error fetching expertise:", error);
    res.status(500).json({ success: false, message: "Failed to fetch expertise", error: error.message });
  }
};

const getExpertiseById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: expertise, error } = await queryOne(
      `SELECT * FROM expertise WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (error || !expertise) {
      return res.status(404).json({ success: false, message: "Expertise not found" });
    }

    res.json({ success: true, expertise });
  } catch (error) {
    console.error("Error fetching expertise:", error);
    res.status(500).json({ success: false, message: "Failed to fetch expertise", error: error.message });
  }
};

const createExpertise = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { name, description, category, is_active = true } = req.body;

    if (!name) {
      return res.status(400).json({ success: false, message: "Name is required" });
    }

    const { data: existing } = await queryOne(
      `SELECT id FROM expertise WHERE company_id = $1 AND name = $2`,
      [companyId, name]
    );
    if (existing) {
      return res.status(400).json({ success: false, message: "An expertise with this name already exists" });
    }

    const { v4: uuidv4 } = await import("uuid");

    const { data: expertise, error } = await insert("expertise", {
      id: uuidv4(),
      company_id: companyId,
      name,
      description,
      category,
      is_active,
      created_by: userId && userId !== "" && !isNaN(userId) ? parseInt(userId, 10) : null,
    });
    if (error) throw error;

    res.status(201).json({ success: true, message: "Expertise created successfully", expertise });
  } catch (error) {
    console.error("Error creating expertise:", error);
    res.status(500).json({ success: false, message: "Failed to create expertise", error: error.message });
  }
};

const updateExpertise = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const { name, description, category, is_active } = req.body;

    const { data: expertiseCheck } = await queryOne(
      `SELECT id FROM expertise WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!expertiseCheck) {
      return res.status(404).json({ success: false, message: "Expertise not found" });
    }

    if (name) {
      const { data: duplicate } = await queryOne(
        `SELECT id FROM expertise WHERE company_id = $1 AND name = $2 AND id != $3`,
        [companyId, name, id]
      );
      if (duplicate) {
        return res.status(400).json({ success: false, message: "An expertise with this name already exists" });
      }
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (category !== undefined) updateData.category = category;
    if (is_active !== undefined) updateData.is_active = is_active;
    updateData.updated_at = new Date().toISOString();

    if (Object.keys(updateData).length === 1) {
      return res.status(400).json({ success: false, message: "No fields to update" });
    }

    const { data: expertise, error } = await updateOne(
      "expertise",
      updateData,
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    res.json({ success: true, message: "Expertise updated successfully", expertise });
  } catch (error) {
    console.error("Error updating expertise:", error);
    res.status(500).json({ success: false, message: "Failed to update expertise", error: error.message });
  }
};

const deleteExpertise = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data: expertiseCheck } = await queryOne(
      `SELECT id, name FROM expertise WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );
    if (!expertiseCheck) {
      return res.status(404).json({ success: false, message: "Expertise not found" });
    }

    const { data: staffCheck } = await query(
      `SELECT id, first_name, last_name FROM staff
       WHERE company_id = $1 AND expertise_tags @> ARRAY[$2::text]
       LIMIT 5`,
      [companyId, id]
    );

    if (staffCheck && staffCheck.length > 0) {
      const staffNames = staffCheck.map((s) => `${s.first_name} ${s.last_name}`).join(", ");
      return res.status(400).json({
        success: false,
        message: `Cannot delete expertise "${expertiseCheck.name}" as it is assigned to ${staffCheck.length} staff member(s): ${staffNames}. Please remove it from staff first.`,
      });
    }

    const { error } = await remove("expertise", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Expertise deleted successfully" });
  } catch (error) {
    console.error("Error deleting expertise:", error);
    res.status(500).json({ success: false, message: "Failed to delete expertise", error: error.message });
  }
};

const getExpertiseCategories = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: categories, error } = await query(
      `SELECT DISTINCT category FROM expertise
       WHERE company_id = $1 AND is_active = true AND category IS NOT NULL
       ORDER BY category`,
      [companyId]
    );
    if (error) throw error;

    const uniqueCategories = (categories || []).map((item) => item.category);

    res.json({ success: true, categories: uniqueCategories });
  } catch (error) {
    console.error("Error fetching expertise categories:", error);
    res.status(500).json({ success: false, message: "Failed to fetch expertise categories", error: error.message });
  }
};

module.exports = {
  getExpertise,
  getExpertiseById,
  createExpertise,
  updateExpertise,
  deleteExpertise,
  getExpertiseCategories,
};
