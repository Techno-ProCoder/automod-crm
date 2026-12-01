const { queryMaybeOne } = require("./pg");

/**
 * Human-readable primary location for a CRM user (assignee), for lead-match alerts.
 * Tries franchise_location_id on users, then staff.location_id.
 */
async function getAssigneeLocationLabel(companyId, assigneeUserId) {
  if (assigneeUserId == null) return null;

  const { data: user } = await queryMaybeOne(
    `SELECT franchise_location_id FROM users WHERE id = $1 AND company_id = $2`,
    [assigneeUserId, companyId]
  );

  if (user?.franchise_location_id) {
    const { data: loc } = await queryMaybeOne(
      `SELECT name, branch_code FROM locations WHERE id = $1 AND company_id = $2`,
      [user.franchise_location_id, companyId]
    );
    if (loc) {
      const label = [loc.name, loc.branch_code].filter(Boolean).join(" · ");
      return label || null;
    }
  }

  const { data: staffRow } = await queryMaybeOne(
    `SELECT s.location_id, l.name AS location_name, l.branch_code AS location_branch_code
     FROM staff s
     LEFT JOIN locations l ON l.id = s.location_id
     WHERE s.user_id = $1 AND s.company_id = $2
     LIMIT 1`,
    [assigneeUserId, companyId]
  );

  if (staffRow?.location_id) {
    const label = [staffRow.location_name, staffRow.location_branch_code].filter(Boolean).join(" · ");
    return label || null;
  }

  return null;
}

module.exports = { getAssigneeLocationLabel };
