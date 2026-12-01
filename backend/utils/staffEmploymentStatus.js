const { query } = require("./pg");

function isStaffEmploymentInactive(staff) {
  const status = String(staff?.status || "active").toLowerCase();
  return status === "inactive" || status === "deactivated";
}

function normalizeStaffId(value) {
  if (value === null || value === undefined) return null;
  const parsed = Number(String(value).trim());
  return Number.isInteger(parsed) ? parsed : null;
}

/**
 * Load active staff ids for a company (optionally scoped to a set of ids).
 * Returns a Set of numeric staff ids that are active.
 */
async function getActiveStaffIdSet(companyId, staffIds = null) {
  let sql = `SELECT id, status FROM staff WHERE company_id = $1`;
  const params = [companyId];

  if (Array.isArray(staffIds) && staffIds.length > 0) {
    sql += ` AND id = ANY($2)`;
    params.push(staffIds);
  }

  const { data, error } = await query(sql, params);
  if (error) throw error;

  const active = new Set();
  (data || []).forEach((row) => {
    if (!isStaffEmploymentInactive(row)) {
      active.add(Number(row.id));
    }
  });
  return active;
}

/**
 * Reject job payloads that assign inactive staff to individual steps.
 * Group assignments (group_*) are allowed; inactive members are filtered from assigned_staff_ids separately.
 */
async function assertNoInactiveStaffInJobStages(companyId, stages) {
  if (!Array.isArray(stages) || stages.length === 0) return;

  const numericIds = [];
  stages.forEach((stage) => {
    const raw = stage?.staffId;
    if (raw == null || raw === "") return;
    if (typeof raw === "string" && raw.startsWith("group_")) return;
    const id = normalizeStaffId(raw);
    if (id != null) numericIds.push(id);
  });

  if (numericIds.length === 0) return;

  const unique = [...new Set(numericIds)];
  const activeSet = await getActiveStaffIdSet(companyId, unique);
  const inactive = unique.filter((id) => !activeSet.has(id));
  if (inactive.length > 0) {
    const err = new Error("Inactive staff cannot be assigned to job steps");
    err.statusCode = 400;
    err.inactiveStaffIds = inactive;
    throw err;
  }
}

/** Drop inactive staff ids from assigned_staff_ids while preserving order. */
async function filterActiveStaffIds(companyId, staffIds) {
  if (!Array.isArray(staffIds) || staffIds.length === 0) return [];

  const normalized = staffIds
    .map(normalizeStaffId)
    .filter((id) => id != null);
  if (normalized.length === 0) return [];

  const activeSet = await getActiveStaffIdSet(companyId, [...new Set(normalized)]);
  return normalized.filter((id) => activeSet.has(id));
}

module.exports = {
  isStaffEmploymentInactive,
  normalizeStaffId,
  getActiveStaffIdSet,
  assertNoInactiveStaffInJobStages,
  filterActiveStaffIds,
};
