const { getTodayBounds } = require("./attendanceDayFilter");
const { normalizeEmail } = require("./emailNormalize");
const { query, queryOne, insert, update } = require("./pg");
const { findBlockingLeaveForDay } = require("./attendanceLifecycleHelper");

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

/**
 * Resolve staff row for tier 3–5 self-service attendance (user_id, then email fallback).
 */
async function resolveStaffForAttendance(_supabase, req) {
  const { companyId, id: userId, email } = req.user;

  let { data: staff, error: staffError } = await queryOne(
    `SELECT id, first_name, last_name, tier_level, location_id
     FROM staff WHERE user_id = $1 AND company_id = $2 LIMIT 1`,
    [userId, companyId]
  );

  if ((staffError || !staff) && email) {
    const fallback = await queryOne(
      `SELECT id, first_name, last_name, tier_level, location_id
       FROM staff WHERE email = $1 AND company_id = $2 LIMIT 1`,
      [normalizeEmail(email), companyId]
    );
    if (!fallback.error && fallback.data) {
      staff = fallback.data;
      staffError = null;
    }
  }

  return { staff, staffError };
}

async function fetchOpenAttendanceSession(_supabase, companyId, staffId) {
  const { data, error } = await queryOne(
    `SELECT * FROM attendance
     WHERE company_id = $1 AND employee_id = $2
       AND in_time IS NOT NULL AND out_time IS NULL
     ORDER BY in_time DESC
     LIMIT 1`,
    [companyId, staffId]
  );

  if (error) throw error;
  return data || null;
}

function sessionDurationSeconds(row) {
  if (!row?.in_time || !row?.out_time) return null;
  const a = new Date(row.in_time).getTime();
  const b = new Date(row.out_time).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.floor((b - a) / 1000);
}

function mapSessionsPayload(rows) {
  const list = rows || [];
  const sessions = list.map((r) => {
    const duration_seconds = sessionDurationSeconds(r);
    return { ...r, duration_seconds };
  });
  const totalWorkingSeconds = sessions.reduce((acc, s) => acc + (s.duration_seconds || 0), 0);
  const openSession =
    list.find((r) => r.in_time != null && r.out_time == null) ||
    null;
  return { sessions, totalWorkingSeconds, openSession };
}

/**
 * GET today: all sessions for local/UTC day window, ordered by check-in.
 */
async function getTodayAttendanceTier345(req, res, _supabase) {
  try {
    const { companyId } = req.user;

    const { staff, staffError } = await resolveStaffForAttendance(null, req);

    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const { start, end } = getTodayBounds(req.query);

    const { data, error } = await query(
      `${ATTENDANCE_WITH_EMBEDS_SQL}
       WHERE a.company_id = $1 AND a.employee_id = $2
         AND a.in_time >= $3 AND a.in_time <= $4
       ORDER BY a.in_time ASC`,
      [companyId, staff.id, start, end]
    );

    if (error) throw error;

    let rows = data || [];
    const openFromAnyDay = await fetchOpenAttendanceSession(null, companyId, staff.id);
    if (openFromAnyDay && !rows.some((r) => r.id === openFromAnyDay.id)) {
      rows = [openFromAnyDay, ...rows].sort(
        (a, b) => new Date(a.in_time).getTime() - new Date(b.in_time).getTime()
      );
    }

    const payload = mapSessionsPayload(rows);

    const firstIn = rows[0]?.in_time || null;
    const lastOut = rows.length
      ? [...rows].filter((r) => r.out_time).sort((a, b) => new Date(b.out_time) - new Date(a.out_time))[0]?.out_time || null
      : null;

    res.json({
      success: true,
      ...payload,
      todayRecord:
        rows.length === 0
          ? null
          : {
              in_time: firstIn,
              out_time: payload.openSession ? null : lastOut,
              _multiSession: true,
            },
    });
  } catch (err) {
    console.error("Error in getTodayAttendanceTier345:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch today's attendance",
      error: err.message,
    });
  }
}

function validateCheckoutBody(body) {
  const rating = body?.rating ?? body?.checkout_rating;
  const n = rating === undefined || rating === null || rating === "" ? NaN : Number(rating);
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    return { ok: false, message: "Please select a day rating from 1 to 5 stars before checking out." };
  }
  const note = (body?.rating_feedback ?? body?.why_low_rating ?? "").toString().trim();
  if (n < 4 && note.length < 3) {
    return {
      ok: false,
      message: "Ratings below 4 require a short comment before you can check out.",
    };
  }
  return { ok: true, rating: n, rating_feedback: n < 4 ? note : note || null };
}

/**
 * POST check-in / check-out for tier 3, 4, 5 self-service.
 */
async function markOwnAttendanceTier345(req, res, _supabase) {
  try {
    const { companyId, id: userId } = req.user;
    const { type, notes, local_time } = req.body;

    const { staff, staffError } = await resolveStaffForAttendance(null, req);

    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const staffId = staff.id;
    const staffName = `${staff.first_name} ${staff.last_name}`;
    const locationId = req.user.locationId || req.user.location_id || staff.location_id || null;

    const openRow = await fetchOpenAttendanceSession(null, companyId, staffId);

    const nowISO = new Date().toISOString();
    const notificationHelper = require("./notificationHelper");

    if (type === "check_in") {
      if (openRow) {
        return res.status(400).json({
          success: false,
          message: "You have an open session. Please check out before starting a new check-in.",
        });
      }

      const dayBounds = getTodayBounds(req.body);
      const blockingLeave = await findBlockingLeaveForDay(companyId, staffId, dayBounds);
      if (blockingLeave) {
        return res.status(400).json({
          success: false,
          message: "You are on leave/absentee today. Check-in is disabled.",
        });
      }

      const insertPayload = {
        company_id: companyId,
        employee_id: staffId,
        location_id: locationId,
        status: "present",
        in_time: nowISO,
        out_time: null,
        logs: notes ? { check_in_notes: notes } : null,
        is_self_marked: true,
        confirmation_status: "pending",
      };
      if (local_time) insertPayload.local_in_time = local_time;

      const { data, error } = await insert("attendance", insertPayload);

      if (error) throw error;

      try {
        await notificationHelper.notifyClockIn(companyId, locationId, userId, staffName, nowISO);
      } catch (clockInNotifErr) {
        console.error("notifyClockIn (tier345 check-in):", clockInNotifErr);
      }

      return res.json({
        success: true,
        message: "Check-in recorded successfully",
        attendance: data,
      });
    }

    if (type === "check_out") {
      const v = validateCheckoutBody(req.body);
      if (!v.ok) {
        return res.status(400).json({ success: false, message: v.message });
      }
      if (!openRow) {
        return res.status(400).json({
          success: false,
          message: "No active check-in found. Check in first.",
        });
      }

      const mergedLogs = { ...(openRow.logs || {}) };
      if (notes) mergedLogs.check_out_notes = notes;

      const checkoutUpdate = {
        out_time: nowISO,
        checkout_rating: v.rating,
        rating_feedback: v.rating_feedback,
        feedback_review_status: v.rating < 4 ? "pending" : null,
        feedback_progress_notes: null,
        logs: Object.keys(mergedLogs).length ? mergedLogs : null,
        updated_at: nowISO,
      };
      if (local_time) checkoutUpdate.local_out_time = local_time;

      const { data, error } = await update(
        "attendance",
        checkoutUpdate,
        "id = $1",
        [openRow.id]
      );

      if (error) throw error;

      try {
        await notificationHelper.notifyClockOut(companyId, locationId, userId, staffName, nowISO);
      } catch (clockOutNotifErr) {
        console.error("notifyClockOut (tier345 check-out):", clockOutNotifErr);
      }

      if (v.rating < 4) {
        try {
          await notificationHelper.notifyAttendanceLowDayRatingToTier12({
            companyId,
            locationId,
            staffName,
            staffTierLevel: staff.tier_level,
            rating: v.rating,
            ratingFeedback: v.rating_feedback || "",
          });
        } catch (lowRatingNotifErr) {
          console.error("notifyAttendanceLowDayRatingToTier12:", lowRatingNotifErr);
        }
      }

      return res.json({
        success: true,
        message: "Check-out recorded successfully",
        attendance: data,
      });
    }

    return res.status(400).json({ success: false, message: "Invalid attendance type" });
  } catch (err) {
    console.error("Error in markOwnAttendanceTier345:", err);
    res.status(500).json({ success: false, message: "Failed to mark attendance", error: err.message });
  }
}

/**
 * Reminder: needs check-in only when user has no sessions today (no rows with in_time in range).
 */
async function checkAndNotifyAttendanceTier345(req, res, _supabase) {
  try {
    const { companyId, locationId, id: userId, tierLevel } = req.user;
    if (![3, 4, 5].includes(tierLevel)) {
      return res.json({ success: true, needsAttendance: false, message: "Not applicable for this tier level" });
    }
    if (!companyId || !userId) {
      return res.status(400).json({ success: false, message: "Missing required user information" });
    }

    const { staff, staffError } = await resolveStaffForAttendance(null, req);

    if (staffError || !staff) {
      return res.json({
        success: true,
        needsAttendance: false,
        hasCheckedIn: false,
        message: "Staff record not found for this user",
      });
    }

    const { start, end } = getTodayBounds(req.query);

    const openSession = await fetchOpenAttendanceSession(null, companyId, staff.id);
    if (openSession) {
      return res.json({
        success: true,
        needsAttendance: false,
        hasCheckedIn: true,
        message: "Active attendance session in progress",
      });
    }

    const { data: anyToday } = await query(
      `SELECT id FROM attendance
       WHERE company_id = $1 AND employee_id = $2
         AND in_time >= $3 AND in_time <= $4
       LIMIT 1`,
      [companyId, staff.id, start, end]
    );

    if (anyToday && anyToday.length > 0) {
      return res.json({
        success: true,
        needsAttendance: false,
        hasCheckedIn: true,
        message: "Attendance already marked for today",
      });
    }

    let notificationCreated = false;
    if (locationId) {
      try {
        const notificationHelper = require("./notificationHelper");
        const result = await notificationHelper.createNotification({
          companyId,
          locationId,
          userId,
          targetTierLevels: null,
          type: notificationHelper.NOTIFICATION_TYPES.STAFF_ATTENDANCE,
          message: `⚠️ You haven't marked your attendance today. Please check in now!`,
          severity: notificationHelper.SEVERITY.HIGH,
          actionLink: `/tier${tierLevel || 3}/attendance`,
        });
        notificationCreated = result?.success || false;
      } catch (notifError) {
        console.error("Error creating attendance notification:", notifError);
      }
    }

    res.json({
      success: true,
      needsAttendance: true,
      hasCheckedIn: false,
      notificationCreated,
      message: "Please mark your attendance for today",
    });
  } catch (err) {
    console.error("Error in checkAndNotifyAttendanceTier345:", err);
    res.status(500).json({ success: false, message: "Failed to check attendance status", error: err.message });
  }
}

module.exports = {
  getTodayAttendanceTier345,
  markOwnAttendanceTier345,
  checkAndNotifyAttendanceTier345,
  resolveStaffForAttendance,
  fetchOpenAttendanceSession,
  mapSessionsPayload,
  sessionDurationSeconds,
};
