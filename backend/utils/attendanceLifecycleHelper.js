/**
 * Shared guards / helpers for attendance mark / approve / leave flows.
 */
const { queryMaybeOne } = require("./pg");
const { normalizeLogs, appendActionHistory, resolveActorName } = require("./attendanceAuditHelper");

function isLeaveBlockingRecord(row) {
  if (!row) return false;
  if (row.confirmation_status === "rejected") return false;
  const logs = normalizeLogs(row.logs);
  const leaveReq = logs.leave_request === true || logs.leave_request === "true";
  if (leaveReq) {
    // Half-day leave still allows working the other half — do not fully block.
    if (row.status === "half_day" || logs.day_portion === "first_half" || logs.day_portion === "second_half") {
      return false;
    }
    return true;
  }
  if (row.status === "on_leave") return true;
  return false;
}

/**
 * Find a full-day leave/absentee that should block check-in / mark attendance.
 */
async function findBlockingLeaveForDay(companyId, employeeId, bounds) {
  if (!companyId || !employeeId || !bounds?.start || !bounds?.end) return null;

  const { data, error } = await queryMaybeOne(
    `SELECT id, status, confirmation_status, logs, in_time, out_time
     FROM attendance
     WHERE company_id = $1 AND employee_id = $2
       AND in_time >= $3 AND in_time <= $4
       AND (
         status = 'on_leave'
         OR (logs IS NOT NULL AND (logs->>'leave_request') = 'true')
       )
     ORDER BY in_time ASC
     LIMIT 1`,
    [companyId, employeeId, bounds.start, bounds.end]
  );
  if (error) throw error;
  if (!data || !isLeaveBlockingRecord(data)) return null;
  return data;
}

function isSelfAttendanceAction(employeeUserId, actorUserId) {
  if (employeeUserId == null || actorUserId == null) return false;
  return String(employeeUserId) === String(actorUserId);
}

async function buildManagerMarkLogs({
  notes,
  userId,
  companyId,
  existingLogs = null,
  action = "approved",
}) {
  const actorName = await resolveActorName(userId, companyId);
  let logs = normalizeLogs(existingLogs);
  if (notes) logs.notes = notes;
  logs = appendActionHistory(logs, {
    // Manager mark that auto-approves should audit as approved so "By:" shows in activity.
    action,
    by_user_id: userId,
    by_name: actorName,
    notes: notes || "",
  });
  return { logs, actorName };
}

async function getEmployeeUserId(employeeId, companyId) {
  if (!employeeId) return null;
  const { data } = await queryMaybeOne(
    `SELECT user_id FROM staff WHERE id = $1 AND company_id = $2`,
    [employeeId, companyId]
  );
  return data?.user_id ?? null;
}

module.exports = {
  isLeaveBlockingRecord,
  findBlockingLeaveForDay,
  isSelfAttendanceAction,
  buildManagerMarkLogs,
  getEmployeeUserId,
};
