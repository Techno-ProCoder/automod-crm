/**
 * Self-service leave / absentee marking for all tiers.
 * Stores day portion (full / first_half / second_half) in attendance.logs.
 */
const { query, queryMaybeOne, insert, remove } = require("./pg");
const { getDuplicateCheckBounds, dayBoundsUTC } = require("./attendanceDayFilter");
const {
  resolveStaffForAttendance,
  fetchOpenAttendanceSession,
} = require("./tier345OwnAttendance");

const ATTENDANCE_WITH_EMBEDS_SQL = `
  SELECT
    a.*,
    json_build_object(
      'id', s.id,
      'first_name', s.first_name,
      'last_name', s.last_name,
      'role', s.role,
      'tier_level', s.tier_level
    ) AS staff,
    json_build_object(
      'id', l.id,
      'name', l.name,
      'branch_code', l.branch_code
    ) AS locations
  FROM attendance a
  LEFT JOIN staff s ON s.id = a.employee_id
  LEFT JOIN locations l ON l.id = a.location_id
`;

const VALID_CATEGORIES = new Set(["leave", "absentee"]);
const VALID_DURATIONS = new Set(["full", "half"]);
const VALID_HALVES = new Set(["first_half", "second_half"]);

function resolveConfirmationStatus(req) {
  const tier = Number(req.user?.tier_level ?? req.user?.tierLevel ?? 99);
  // Only company owner (Tier 1) auto-approves own leave.
  // Tier 1A (11), Tier 2, and below go pending for manager review.
  if (tier === 1) return "approved";
  return "pending";
}

function leaveDateLabel(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  try {
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function mapStatus(category, duration) {
  if (duration === "half") return "half_day";
  if (category === "absentee") return "absent";
  return "on_leave";
}

function resolveDayBounds(body) {
  const bounds = getDuplicateCheckBounds(body);
  if (bounds) return bounds;
  if (body?.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
    return dayBoundsUTC(body.date);
  }
  return null;
}

function midIso(startIso, endIso) {
  const a = new Date(startIso).getTime();
  const b = new Date(endIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return startIso;
  return new Date(Math.floor((a + b) / 2)).toISOString();
}

function portionTimes(bounds, dayPortion) {
  const mid = midIso(bounds.start, bounds.end);
  if (dayPortion === "first_half") {
    return { in_time: bounds.start, out_time: mid };
  }
  if (dayPortion === "second_half") {
    return { in_time: mid, out_time: bounds.end };
  }
  return { in_time: bounds.start, out_time: bounds.end };
}

/**
 * POST /leave — mark own leave or absentee (full / half day).
 * Body: { date, category: leave|absentee, duration: full|half, half_portion?: first_half|second_half, notes?, day_start?, day_end? }
 */
async function markOwnLeaveAbsentee(req, res) {
  try {
    const { companyId, id: userId } = req.user;
    const {
      date,
      category,
      duration,
      half_portion,
      notes,
      local_time,
    } = req.body || {};

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ success: false, message: "A valid date (YYYY-MM-DD) is required" });
    }
    if (!VALID_CATEGORIES.has(category)) {
      return res.status(400).json({
        success: false,
        message: "category must be 'leave' or 'absentee'",
      });
    }
    if (!VALID_DURATIONS.has(duration)) {
      return res.status(400).json({
        success: false,
        message: "duration must be 'full' or 'half'",
      });
    }

    let dayPortion = "full";
    if (duration === "half") {
      if (!VALID_HALVES.has(half_portion)) {
        return res.status(400).json({
          success: false,
          message: "half_portion must be 'first_half' or 'second_half' when duration is half",
        });
      }
      dayPortion = half_portion;
    }

    const notesTrim = (notes || "").toString().trim();
    if (notesTrim.length < 3) {
      return res.status(400).json({
        success: false,
        message: "Please provide a brief reason (at least 3 characters)",
      });
    }

    const { staff, staffError } = await resolveStaffForAttendance(null, req);
    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const bounds = resolveDayBounds(req.body);
    if (!bounds) {
      return res.status(400).json({ success: false, message: "Valid date bounds are required" });
    }

    const openRow = await fetchOpenAttendanceSession(null, companyId, staff.id);
    if (openRow) {
      return res.status(400).json({
        success: false,
        message: "You have an open check-in session. Please check out before marking leave or absentee.",
      });
    }

    const { data: existingRows, error: existingErr } = await query(
      `SELECT id, status, confirmation_status, logs, in_time, out_time
       FROM attendance
       WHERE company_id = $1 AND employee_id = $2
         AND in_time >= $3 AND in_time <= $4
       ORDER BY in_time ASC`,
      [companyId, staff.id, bounds.start, bounds.end]
    );
    if (existingErr) throw existingErr;

    const blocking = (existingRows || []).find((r) => {
      const leaveReq = r.logs && (r.logs.leave_request === true || r.logs.leave_request === "true");
      if (leaveReq) return true;
      if (["present", "late", "half_day", "on_leave", "absent"].includes(r.status)) return true;
      return false;
    });

    if (blocking) {
      const leaveReq =
        blocking.logs &&
        (blocking.logs.leave_request === true || blocking.logs.leave_request === "true");
      return res.status(400).json({
        success: false,
        message: leaveReq
          ? "You already have a leave/absentee marked for this date"
          : "Attendance is already recorded for this date. Contact your manager to update it.",
      });
    }

    const status = mapStatus(category, duration);
    const times = portionTimes(bounds, dayPortion);
    const locationId =
      req.user.locationId || req.user.location_id || staff.location_id || null;
    const confirmationStatus = resolveConfirmationStatus(req);

    const logs = {
      leave_request: true,
      leave_category: category,
      day_portion: dayPortion,
      notes: notesTrim,
      marked_at: new Date().toISOString(),
      marked_by_user_id: userId,
    };

    const insertPayload = {
      company_id: companyId,
      employee_id: staff.id,
      location_id: locationId,
      status,
      in_time: times.in_time,
      out_time: times.out_time,
      logs,
      is_self_marked: true,
      confirmation_status: confirmationStatus,
      approved_by: confirmationStatus === "approved" ? userId : null,
    };
    if (local_time) insertPayload.local_in_time = local_time;

    const { data, error } = await insert("attendance", insertPayload);
    if (error) throw error;

    const label =
      category === "absentee"
        ? duration === "half"
          ? "Half-day absentee"
          : "Absentee"
        : duration === "half"
          ? "Half-day leave"
          : "Leave";

    if (confirmationStatus === "pending") {
      try {
        const notificationHelper = require("./notificationHelper");
        const staffName = `${staff.first_name || ""} ${staff.last_name || ""}`.trim() || "Staff";
        await notificationHelper.notifyLeaveSubmitted({
          companyId,
          locationId,
          staffName,
          category,
          dateLabel: leaveDateLabel(date),
          excludeUserId: userId,
        });
      } catch (notifErr) {
        console.error("notifyLeaveSubmitted:", notifErr);
      }
    }

    res.status(201).json({
      success: true,
      message:
        confirmationStatus === "pending"
          ? `${label} submitted and pending approval`
          : `${label} marked successfully`,
      attendance: data,
    });
  } catch (err) {
    console.error("Error in markOwnLeaveAbsentee:", err);
    res.status(500).json({
      success: false,
      message: "Failed to mark leave/absentee",
      error: err.message,
    });
  }
}

/**
 * GET /leave — list own leave/absentee records.
 */
async function getOwnLeaveAbsentee(req, res) {
  try {
    const { companyId } = req.user;
    const { staff, staffError } = await resolveStaffForAttendance(null, req);
    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const { data, error } = await query(
      `${ATTENDANCE_WITH_EMBEDS_SQL}
       WHERE a.company_id = $1
         AND a.employee_id = $2
         AND (
           (a.logs IS NOT NULL AND (a.logs->>'leave_request') = 'true')
           OR a.status IN ('on_leave', 'half_day')
         )
       ORDER BY a.in_time DESC
       LIMIT 120`,
      [companyId, staff.id]
    );
    if (error) throw error;

    const records = (data || []).filter((r) => {
      if (r.logs && (r.logs.leave_request === true || r.logs.leave_request === "true")) return true;
      return r.status === "on_leave" || r.status === "half_day";
    });

    res.json({ success: true, count: records.length, records });
  } catch (err) {
    console.error("Error in getOwnLeaveAbsentee:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch leave records",
      error: err.message,
    });
  }
}

/**
 * DELETE /leave/:id — cancel own pending/future leave request.
 */
async function cancelOwnLeaveAbsentee(req, res) {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { staff, staffError } = await resolveStaffForAttendance(null, req);
    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const { data: row, error: fetchErr } = await queryMaybeOne(
      `SELECT * FROM attendance WHERE id = $1 AND company_id = $2 AND employee_id = $3`,
      [id, companyId, staff.id]
    );
    if (fetchErr) throw fetchErr;
    if (!row) {
      return res.status(404).json({ success: false, message: "Leave record not found" });
    }

    const isLeave =
      (row.logs && (row.logs.leave_request === true || row.logs.leave_request === "true")) ||
      row.status === "on_leave" ||
      row.status === "half_day" ||
      (row.status === "absent" && row.is_self_marked);
    if (!isLeave) {
      return res.status(400).json({ success: false, message: "This record cannot be cancelled as leave" });
    }

    if (row.confirmation_status === "rejected") {
      return res.status(400).json({ success: false, message: "Rejected leave cannot be cancelled" });
    }

    // Only allow cancel when still pending, or date is today/future
    const leaveDay = row.in_time ? new Date(row.in_time).toISOString().slice(0, 10) : null;
    const todayUtc = new Date().toISOString().slice(0, 10);
    const isPending = row.confirmation_status === "pending";
    if (!isPending && leaveDay && leaveDay < todayUtc) {
      return res.status(400).json({
        success: false,
        message: "Past approved leave cannot be cancelled. Contact your manager.",
      });
    }

    const { error } = await remove(
      "attendance",
      "id = $1 AND company_id = $2 AND employee_id = $3",
      [id, companyId, staff.id]
    );
    if (error) throw error;

    res.json({ success: true, message: "Leave/absentee cancelled" });
  } catch (err) {
    console.error("Error in cancelOwnLeaveAbsentee:", err);
    res.status(500).json({
      success: false,
      message: "Failed to cancel leave",
      error: err.message,
    });
  }
}

module.exports = {
  markOwnLeaveAbsentee,
  getOwnLeaveAbsentee,
  cancelOwnLeaveAbsentee,
};
