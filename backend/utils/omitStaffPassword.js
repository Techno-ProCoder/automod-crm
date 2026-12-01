/** Remove password hash from staff API payloads (never expose to clients). */
function omitStaffPassword(row) {
  if (!row || typeof row !== "object") return row;
  const { password: _password, ...rest } = row;
  return rest;
}

function omitStaffPasswordFromList(rows) {
  return (rows || []).map(omitStaffPassword);
}

module.exports = { omitStaffPassword, omitStaffPasswordFromList };
