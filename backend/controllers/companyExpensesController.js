const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../utils/pg");
const {
  saveCompressedBill,
  removeBillFiles,
  pipeBillToResponse,
  safeUnlink,
} = require("../utils/expenseBillStorage");

const TIER3 = 3;

const EXPENSE_SELECT = `
  ce.*,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const EXPENSE_FROM = `
  FROM company_expenses ce
  LEFT JOIN locations l ON l.id = ce.location_id`;

async function locationBelongsToCompany(companyId, locationId) {
  if (!locationId) return false;
  const { data, error } = await queryMaybeOne(
    `SELECT id FROM locations WHERE company_id = $1 AND id = $2`,
    [companyId, locationId]
  );
  return !error && !!data;
}

function effectiveTier(req) {
  const t = req.user.tierLevel ?? req.user.tier_level;
  return t === 11 ? 1 : t;
}

/** Tier 3 (and franchise-scoped tier 1/2): single location only. */
function mustUseUserLocation(req) {
  if (effectiveTier(req) === TIER3) return true;
  return !!(req.user.isScopedToLocation && req.user.locationId);
}

function resolvedLocationIdForWrite(req, bodyLocationId) {
  if (mustUseUserLocation(req)) {
    return req.user.locationId || req.user.location_id;
  }
  return bodyLocationId || null;
}

exports.list = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { location_id: queryLocation, start_date, end_date } = req.query;

    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company ID required" });
    }

    const parts = ["ce.company_id = $1"];
    const params = [companyId];
    let idx = 2;

    if (mustUseUserLocation(req)) {
      const loc = req.user.locationId || req.user.location_id;
      if (!loc) {
        return res.status(400).json({
          success: false,
          message: "Location is not assigned to your account. Contact an administrator.",
        });
      }
      parts.push(`ce.location_id = $${idx++}`);
      params.push(loc);
    } else if (queryLocation) {
      const ok = await locationBelongsToCompany(companyId, queryLocation);
      if (!ok) {
        return res.status(400).json({ success: false, message: "Invalid location" });
      }
      parts.push(`ce.location_id = $${idx++}`);
      params.push(queryLocation);
    }

    if (start_date) {
      parts.push(`ce.expense_date >= $${idx++}`);
      params.push(start_date);
    }
    if (end_date) {
      parts.push(`ce.expense_date <= $${idx++}`);
      params.push(end_date);
    }

    const { data, error } = await query(
      `SELECT ${EXPENSE_SELECT} ${EXPENSE_FROM}
       WHERE ${parts.join(" AND ")}
       ORDER BY ce.expense_date DESC, ce.created_at DESC`,
      params
    );
    if (error) throw error;

    return res.json({ success: true, expenses: data || [] });
  } catch (e) {
    console.error("companyExpenses list:", e);
    return res.status(500).json({ success: false, message: e.message || "Failed to load expenses" });
  }
};

exports.create = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const userId = req.user.userId || req.user.id;
    const body = req.body || {};
    const {
      title,
      description,
      category,
      amount,
      expense_date,
      payment_method,
      location_id: bodyLocationId,
    } = body;

    if (!companyId) {
      return res.status(400).json({ success: false, message: "Company ID required" });
    }
    if (!title || String(title).trim() === "") {
      return res.status(400).json({ success: false, message: "Title is required" });
    }
    const amt = parseFloat(amount);
    if (Number.isNaN(amt) || amt < 0) {
      return res.status(400).json({ success: false, message: "Valid amount is required" });
    }
    if (!expense_date) {
      return res.status(400).json({ success: false, message: "Expense date is required" });
    }

    const locationId = resolvedLocationIdForWrite(req, bodyLocationId);
    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: mustUseUserLocation(req)
          ? "Your account has no location assigned."
          : "location_id is required",
      });
    }

    if (effectiveTier(req) === TIER3 && bodyLocationId && bodyLocationId !== locationId) {
      return res.status(403).json({
        success: false,
        message: "You can only record expenses for your assigned location.",
      });
    }

    const ok = await locationBelongsToCompany(companyId, locationId);
    if (!ok) {
      return res.status(400).json({ success: false, message: "Invalid location for this company" });
    }

    const row = {
      company_id: companyId,
      location_id: locationId,
      title: String(title).trim(),
      description: description ? String(description).trim() : null,
      category: category ? String(category).trim() : null,
      amount: amt,
      expense_date,
      payment_method: payment_method ? String(payment_method).trim() : null,
      created_by: userId,
      updated_by: userId,
    };

    const { data, error } = await insert("company_expenses", row);
    if (error) throw error;

    const { data: withLocation, error: fetchErr } = await queryOne(
      `SELECT ${EXPENSE_SELECT} ${EXPENSE_FROM} WHERE ce.id = $1`,
      [data.id]
    );
    if (fetchErr) throw fetchErr;

    return res.status(201).json({ success: true, expense: withLocation || data });
  } catch (e) {
    console.error("companyExpenses create:", e);
    return res.status(500).json({ success: false, message: e.message || "Failed to create expense" });
  }
};

exports.update = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const userId = req.user.userId || req.user.id;
    const { id } = req.params;
    const body = req.body || {};

    const { data: existing, error: fetchErr } = await queryMaybeOne(
      `SELECT * FROM company_expenses WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return res.status(404).json({ success: false, message: "Expense not found" });
    }

    const userLoc = req.user.locationId || req.user.location_id;
    if (effectiveTier(req) === TIER3) {
      if (!userLoc || existing.location_id !== userLoc) {
        return res.status(403).json({ success: false, message: "Not allowed to modify this expense" });
      }
    } else if (req.user.isScopedToLocation && req.user.locationId) {
      if (existing.location_id !== req.user.locationId) {
        return res.status(403).json({ success: false, message: "Not allowed to modify this expense" });
      }
    }

    const updates = {
      updated_by: userId,
      updated_at: new Date().toISOString(),
    };

    if (body.title !== undefined) updates.title = String(body.title).trim();
    if (body.description !== undefined) updates.description = body.description ? String(body.description).trim() : null;
    if (body.category !== undefined) updates.category = body.category ? String(body.category).trim() : null;
    if (body.amount !== undefined) {
      const amt = parseFloat(body.amount);
      if (Number.isNaN(amt) || amt < 0) {
        return res.status(400).json({ success: false, message: "Valid amount is required" });
      }
      updates.amount = amt;
    }
    if (body.expense_date !== undefined) updates.expense_date = body.expense_date;
    if (body.payment_method !== undefined) {
      updates.payment_method = body.payment_method ? String(body.payment_method).trim() : null;
    }

    if (body.location_id !== undefined && !mustUseUserLocation(req)) {
      const newLoc = body.location_id;
      const ok = await locationBelongsToCompany(companyId, newLoc);
      if (!ok) {
        return res.status(400).json({ success: false, message: "Invalid location" });
      }
      updates.location_id = newLoc;
    }

    if (!updates.title && body.title !== undefined && String(body.title).trim() === "") {
      return res.status(400).json({ success: false, message: "Title cannot be empty" });
    }

    const { error } = await updateOne(
      "company_expenses",
      updates,
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    const { data, error: selectErr } = await queryOne(
      `SELECT ${EXPENSE_SELECT} ${EXPENSE_FROM} WHERE ce.id = $1 AND ce.company_id = $2`,
      [id, companyId]
    );
    if (selectErr) throw selectErr;

    return res.json({ success: true, expense: data });
  } catch (e) {
    console.error("companyExpenses update:", e);
    return res.status(500).json({ success: false, message: e.message || "Failed to update expense" });
  }
};

exports.remove = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { id } = req.params;

    const { data: existing, error: fetchErr } = await queryMaybeOne(
      `SELECT * FROM company_expenses WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchErr) throw fetchErr;
    if (!existing) {
      return res.status(404).json({ success: false, message: "Expense not found" });
    }

    const userLoc = req.user.locationId || req.user.location_id;
    if (effectiveTier(req) === TIER3) {
      if (!userLoc || existing.location_id !== userLoc) {
        return res.status(403).json({ success: false, message: "Not allowed to delete this expense" });
      }
    } else if (req.user.isScopedToLocation && req.user.locationId) {
      if (existing.location_id !== req.user.locationId) {
        return res.status(403).json({ success: false, message: "Not allowed to delete this expense" });
      }
    }

    removeBillFiles(existing);

    const { error } = await remove(
      "company_expenses",
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    return res.json({ success: true });
  } catch (e) {
    console.error("companyExpenses remove:", e);
    return res.status(500).json({ success: false, message: e.message || "Failed to delete expense" });
  }
};

async function assertCanAccessExpenseRow(req, row) {
  if (!row) return { ok: false, status: 404, message: "Expense not found" };
  const userLoc = req.user.locationId || req.user.location_id;
  if (effectiveTier(req) === TIER3) {
    if (!userLoc || row.location_id !== userLoc) {
      return { ok: false, status: 403, message: "Not allowed to access this expense" };
    }
  } else if (req.user.isScopedToLocation && req.user.locationId) {
    if (row.location_id !== req.user.locationId) {
      return { ok: false, status: 403, message: "Not allowed to access this expense" };
    }
  }
  return { ok: true };
}

exports.uploadBill = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const userId = req.user.userId || req.user.id;
    const { id } = req.params;

    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded (field name: bill)" });
    }

    const { data: existing, error: fetchErr } = await queryMaybeOne(
      `SELECT * FROM company_expenses WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchErr) throw fetchErr;
    const access = await assertCanAccessExpenseRow(req, existing);
    if (!access.ok) {
      safeUnlink(req.file.path);
      return res.status(access.status).json({ success: false, message: access.message });
    }

    removeBillFiles(existing);

    let meta;
    try {
      meta = await saveCompressedBill(
        req.file.path,
        req.file.originalname,
        req.file.mimetype,
        companyId,
        id
      );
    } catch (procErr) {
      safeUnlink(req.file.path);
      return res.status(400).json({ success: false, message: procErr.message || "Unsupported or invalid file" });
    }

    safeUnlink(req.file.path);

    const { error } = await updateOne(
      "company_expenses",
      {
        bill_file_name: meta.storedFileName,
        bill_original_name: req.file.originalname,
        bill_file_path: meta.absolutePath,
        bill_file_size: meta.size,
        bill_mime_type: meta.mimeType,
        bill_storage_format: meta.storageFormat,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;

    const { data, error: selectErr } = await queryOne(
      `SELECT ${EXPENSE_SELECT} ${EXPENSE_FROM} WHERE ce.id = $1 AND ce.company_id = $2`,
      [id, companyId]
    );
    if (selectErr) throw selectErr;

    return res.json({ success: true, expense: data });
  } catch (e) {
    console.error("companyExpenses uploadBill:", e);
    if (req.file?.path) safeUnlink(req.file.path);
    return res.status(500).json({ success: false, message: e.message || "Failed to upload bill" });
  }
};

exports.downloadBill = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const { id } = req.params;

    const { data: row, error } = await queryMaybeOne(
      `SELECT * FROM company_expenses WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;
    const access = await assertCanAccessExpenseRow(req, row);
    if (!access.ok) {
      return res.status(access.status).json({ success: false, message: access.message });
    }
    if (!row.bill_file_path) {
      return res.status(404).json({ success: false, message: "No bill attached to this expense" });
    }

    pipeBillToResponse(row, res);
  } catch (e) {
    console.error("companyExpenses downloadBill:", e);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, message: e.message || "Failed to download bill" });
    }
  }
};
