function normalizeWageType(wt) {
  if (!wt) return "Monthly";
  const s = String(wt).trim().toLowerCase();
  if (s === "hourly" || s === "hour") return "Per Day";
  if (s === "per day" || s === "perday" || s === "per_day") return "Per Day";
  if (s === "monthly") return "Monthly";
  return String(wt).trim();
}

function parseMonthlyAllottedDaysOff(v) {
  if (v === undefined || v === null || v === "") return 0;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Monthly wage: whether absences/allotted days affect pay. Default true when omitted (legacy API). */
function parseMonthlyApplyAttendanceSalary(v) {
  if (v === undefined || v === null || v === "") return true;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "false" || s === "0" || s === "no" || s === "off") return false;
    if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
  }
  return Boolean(v);
}

module.exports = {
  normalizeWageType,
  parseMonthlyAllottedDaysOff,
  parseMonthlyApplyAttendanceSalary,
};
