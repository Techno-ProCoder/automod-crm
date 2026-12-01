const { query, queryMaybeOne } = require("./pg");

function staffTierLevel(staff) {
  const n = Number(staff?.tier_level);
  return Number.isFinite(n) ? n : null;
}

async function resolveManagerLocationId(user, companyId) {
  const fromUser = user?.locationId || user?.location_id;
  if (fromUser) return fromUser;

  const { data } = await queryMaybeOne(
    `SELECT location_id FROM staff WHERE user_id = $1 AND company_id = $2`,
    [user.id, companyId]
  );

  return data?.location_id || null;
}

async function getStaffIdsForCompany(companyId, { tiers, minTier, locationId } = {}) {
  let sql = `SELECT id, tier_level, location_id FROM staff WHERE company_id = $1`;
  const params = [companyId];
  if (locationId) {
    sql += ` AND location_id = $2`;
    params.push(locationId);
  }

  const { data, error } = await query(sql, params);
  if (error) throw error;

  return (data || [])
    .filter((row) => {
      const tier = staffTierLevel(row);
      if (tier == null) return false;
      if (Array.isArray(tiers) && tiers.length > 0) return tiers.includes(tier);
      if (minTier != null) return tier >= minTier;
      return true;
    })
    .map((row) => row.id);
}

function filterTier2PendingRows(rows, { locationId, scopedToLocation } = {}) {
  return (rows || []).filter((row) => {
    if (row.confirmation_status !== "pending") return false;
    const tier = staffTierLevel(row.staff);
    if (tier == null || tier < 3 || tier > 5) return false;
    if (!scopedToLocation || !locationId) return true;
    const rowLocation = row.location_id || row.staff?.location_id;
    return !rowLocation || rowLocation === locationId;
  });
}

function filterTier3PendingRows(rows, locationId) {
  return (rows || []).filter((row) => {
    if (row.confirmation_status !== "pending") return false;
    const tier = staffTierLevel(row.staff);
    if (tier == null || tier < 4) return false;
    if (!locationId) return true;
    const staffLocation = row.staff?.location_id;
    const attendanceLocation = row.location_id;
    return (
      staffLocation === locationId ||
      attendanceLocation === locationId ||
      (!staffLocation && !attendanceLocation)
    );
  });
}

function canTier3ManageStaff(staff, locationId) {
  const tier = staffTierLevel(staff);
  if (tier == null || tier < 4) return false;
  if (!locationId) return true;
  return !staff?.location_id || staff.location_id === locationId;
}

const ATTENDANCE_WITH_STAFF_FROM = `
  FROM attendance a
  INNER JOIN staff s ON s.id = a.employee_id
  LEFT JOIN locations l ON l.id = a.location_id`;

const ATTENDANCE_WITH_STAFF_SELECT_SQL = `
  a.*,
  json_build_object(
    'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
    'role', s.role, 'tier_level', s.tier_level, 'location_id', s.location_id, 'user_id', s.user_id
  ) AS staff,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

module.exports = {
  staffTierLevel,
  resolveManagerLocationId,
  getStaffIdsForCompany,
  filterTier2PendingRows,
  filterTier3PendingRows,
  canTier3ManageStaff,
  ATTENDANCE_WITH_STAFF_FROM,
  ATTENDANCE_WITH_STAFF_SELECT_SQL,
};
