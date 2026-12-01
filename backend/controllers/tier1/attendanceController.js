const { query, queryOne, queryMaybeOne, insert, update, updateOne, remove, insertMany } = require("../../utils/pg");
const {
  computeMonthlySalaryWithAbsences,
  computeFlatMonthlySalary,
  daysInMonth,
} = require("../../utils/monthlySalaryHelper");
const {
  dayBoundsUTC,
  buildInTimeFilterSql,
  buildStatsFilterSql,
  getDuplicateCheckBounds,
  getTodayBounds,
} = require("../../utils/attendanceDayFilter");
const {
  normalizeLogs,
  resolveActorName,
  appendActionHistory,
  buildEditChanges,
} = require("../../utils/attendanceAuditHelper");
const {
  findBlockingLeaveForDay,
  isSelfAttendanceAction,
  buildManagerMarkLogs,
} = require("../../utils/attendanceLifecycleHelper");

const ATTENDANCE_EMBED_SQL = `
  a.*,
  json_build_object(
    'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
    'role', s.role, 'tier_level', s.tier_level, 'user_id', s.user_id
  ) AS staff,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const LATE_CHECKIN_EMBED_SQL = `
  lc.*,
  json_build_object(
    'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
    'role', s.role, 'tier_level', s.tier_level
  ) AS staff,
  json_build_object('id', loc.id, 'name', loc.name, 'branch_code', loc.branch_code) AS locations,
  json_build_object('id', att.id, 'in_time', att.in_time, 'status', att.status) AS attendance,
  json_build_object('id', ss.id, 'check_in_time', ss.check_in_time, 'schedule_date', ss.schedule_date) AS staff_schedules`;

function parseSalaryPeriodFromQuery(queryParams) {
  const { year, month, start_date, end_date } = queryParams;
  let periodStart;
  let periodEnd;
  let calendarDays;
  let y;
  let m;

  if (start_date && end_date) {
    periodStart = new Date(`${start_date}T00:00:00.000Z`);
    periodEnd = new Date(`${end_date}T23:59:59.999Z`);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      return { error: "Invalid start_date or end_date" };
    }
    y = periodStart.getUTCFullYear();
    m = periodStart.getUTCMonth() + 1;
    calendarDays = daysInMonth(y, m - 1);
  } else {
    y = parseInt(year, 10);
    m = parseInt(month, 10);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
      return { error: "Invalid year or month" };
    }
    calendarDays = daysInMonth(y, m - 1);
    periodStart = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
    periodEnd = new Date(Date.UTC(y, m - 1, calendarDays, 23, 59, 59, 999));
  }
  return { periodStart, periodEnd, y, m, calendarDays };
}

// 📌 Get all attendance records
exports.getAllAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, location_id, status } = req.query;

    const timeFilter = buildInTimeFilterSql(req.query, 2);
    const timeClause = timeFilter.clause.replace(/\bin_time\b/g, "a.in_time");
    let sql = `SELECT ${ATTENDANCE_EMBED_SQL}
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      LEFT JOIN locations l ON l.id = a.location_id
      WHERE a.company_id = $1 AND ${timeClause}`;
    const params = [companyId, ...timeFilter.params];
    let idx = timeFilter.nextIndex;

    if (req.user.isScopedToLocation && req.user.locationId) {
      sql += ` AND a.location_id = $${idx++}`;
      params.push(req.user.locationId);
    }
    if (staff_id) {
      sql += ` AND a.employee_id = $${idx++}`;
      params.push(staff_id);
    }
    if (location_id) {
      sql += ` AND a.location_id = $${idx++}`;
      params.push(location_id);
    }
    if (status) {
      sql += ` AND a.status = $${idx++}`;
      params.push(status);
    }
    sql += ` ORDER BY a.in_time DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: (data || []).length, attendance: data || [] });
  } catch (err) {
    console.error("Error in getAllAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance records", error: err.message });
  }
};

// 📌 Get today's attendance for current user
exports.getTodayAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const { start, end } = getTodayBounds(req.query);

    const { data, error } = await queryMaybeOne(
      `SELECT ${ATTENDANCE_EMBED_SQL}
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       LEFT JOIN locations l ON l.id = a.location_id
       WHERE a.company_id = $1 AND a.employee_id = $2 AND a.in_time >= $3 AND a.in_time <= $4`,
      [companyId, staff.id, start, end]
    );

    if (error) throw error;

    res.json({ success: true, todayRecord: data || null });
  } catch (err) {
    console.error("Error in getTodayAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch today's attendance", error: err.message });
  }
};

// 📌 Get attendance by ID
exports.getAttendanceById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${ATTENDANCE_EMBED_SQL}
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       LEFT JOIN locations l ON l.id = a.location_id
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    res.json({ success: true, attendance: data });
  } catch (err) {
    console.error("Error in getAttendanceById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance record", error: err.message });
  }
};

// 📌 Mark attendance
exports.markAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { staff_id, date, status, check_in_time, check_out_time, location_id, notes } = req.body;

    if (!staff_id || !date) {
      return res.status(400).json({ success: false, message: "staff_id and date are required" });
    }

    const bounds = getDuplicateCheckBounds(req.body);
    if (!bounds) {
      return res.status(400).json({ success: false, message: "Valid date is required" });
    }

    const blockingLeave = await findBlockingLeaveForDay(companyId, staff_id, bounds);
    if (blockingLeave) {
      return res.status(400).json({
        success: false,
        message: "This staff member is on leave/absentee for this date. Mark Attendance is disabled.",
      });
    }

    const { data: existing } = await queryMaybeOne(
      `SELECT id FROM attendance WHERE company_id = $1 AND employee_id = $2 AND in_time >= $3 AND in_time <= $4`,
      [companyId, staff_id, bounds.start, bounds.end]
    );

    if (existing) {
      return res.status(400).json({ success: false, message: "Attendance already marked for this staff on this date" });
    }

    const inTimeISO =
      req.body.in_time_iso ||
      (check_in_time
        ? new Date(`${date}T${check_in_time}:00`).toISOString()
        : new Date(`${date}T00:00:00`).toISOString());
    const outTimeISO =
      req.body.out_time_iso ||
      (check_out_time ? new Date(`${date}T${check_out_time}:00`).toISOString() : null);

    const { logs, actorName } = await buildManagerMarkLogs({ notes, userId, companyId });

    const insertPayload = {
      company_id: companyId,
      employee_id: staff_id,
      status: status || "present",
      in_time: inTimeISO,
      out_time: outTimeISO,
      location_id,
      logs,
      approved_by: userId,
      is_self_marked: false,
      confirmation_status: "approved",
    };
    if (req.body.local_in_time) insertPayload.local_in_time = req.body.local_in_time;
    if (req.body.local_out_time) insertPayload.local_out_time = req.body.local_out_time;

    const { data, error } = await insert("attendance", insertPayload);
    if (error) throw error;

    try {
      const notificationHelper = require("../../utils/notificationHelper");
      const { data: staffRow } = await queryMaybeOne(
        `SELECT first_name, last_name, user_id, location_id FROM staff WHERE id = $1 AND company_id = $2`,
        [staff_id, companyId]
      );
      const staffName = staffRow
        ? `${staffRow.first_name || ""} ${staffRow.last_name || ""}`.trim()
        : "Staff";
      await notificationHelper.notifyAttendanceMarkedByManager({
        companyId,
        locationId: location_id || staffRow?.location_id || null,
        employeeUserId: staffRow?.user_id,
        staffName,
        markerName: actorName,
        dateLabel: date,
        status: status || "present",
      });
    } catch (notifErr) {
      console.error("notifyAttendanceMarkedByManager (tier1):", notifErr);
    }

    res.status(201).json({ success: true, message: "Attendance marked successfully", attendance: data });
  } catch (err) {
    console.error("Error in markAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to mark attendance", error: err.message });
  }
};

// 📌 Update attendance
exports.updateAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const { data: existing, error: fetchError } = await queryOne(
      `SELECT * FROM attendance WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;
    if (!existing) {
      return res.status(404).json({ success: false, message: "Attendance record not found" });
    }

    const dbUpdates = {};
    if (updates.staff_id) dbUpdates.employee_id = updates.staff_id;
    if (updates.status) dbUpdates.status = updates.status;
    if (updates.check_in_time) dbUpdates.in_time = updates.check_in_time;
    if (updates.check_out_time) dbUpdates.out_time = updates.check_out_time;
    if (updates.location_id) dbUpdates.location_id = updates.location_id;
    if (updates.local_in_time) dbUpdates.local_in_time = updates.local_in_time;
    if (updates.local_out_time) dbUpdates.local_out_time = updates.local_out_time;

    const changes = buildEditChanges(existing, updates);
    const actorName = await resolveActorName(userId, companyId);
    let mergedLogs = normalizeLogs(existing.logs);
    if (updates.notes != null) {
      mergedLogs.notes = updates.notes;
    }
    if (Object.keys(changes).length > 0 || updates.notes != null) {
      mergedLogs = appendActionHistory(mergedLogs, {
        action: "edited",
        by_user_id: userId,
        by_name: actorName,
        changes,
        notes: updates.notes || "",
      });
    }
    dbUpdates.logs = mergedLogs;

    const { data, error } = await updateOne(
      "attendance",
      { ...dbUpdates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    res.json({ success: true, message: "Attendance updated successfully", attendance: data });
  } catch (err) {
    console.error("Error in updateAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to update attendance", error: err.message });
  }
};

// 📌 Delete attendance
exports.deleteAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { error } = await remove("attendance", "id = $1 AND company_id = $2", [id, companyId]);
    if (error) throw error;

    res.json({ success: true, message: "Attendance record deleted successfully" });
  } catch (err) {
    console.error("Error in deleteAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to delete attendance record", error: err.message });
  }
};

// 📌 Get attendance statistics
exports.getAttendanceStats = async (req, res) => {
  try {
    const { companyId } = req.user;

    const statsFilter = buildStatsFilterSql(req.query, 2);
    const timeClause = statsFilter.clause.replace(/\bin_time\b/g, "a.in_time");
    let sql = `SELECT a.*,
      json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'tier_level', s.tier_level) AS staff
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      WHERE a.company_id = $1 AND ${timeClause}`;
    const params = [companyId, ...statsFilter.params];
    let idx = statsFilter.nextIndex;

    if (req.user.isScopedToLocation && req.user.locationId) {
      sql += ` AND a.location_id = $${idx++}`;
      params.push(req.user.locationId);
    }

    const { data: attendanceData, error: attendanceError } = await query(sql, params);
    if (attendanceError) throw attendanceError;

    const { data: staffData, error: staffError } = await query(
      `SELECT id, tier_level FROM staff WHERE company_id = $1 AND tier_level IN (3, 4, 5)`,
      [companyId]
    );
    if (staffError) throw staffError;

    const totalStaff = (staffData || []).length;
    const presentCount = (attendanceData || []).filter((a) => a.status === "present").length;
    const absentCount = (attendanceData || []).filter((a) => a.status === "absent").length;
    const attendanceRate = totalStaff > 0 ? ((presentCount / totalStaff) * 100).toFixed(2) : "0.00";

    res.json({
      success: true,
      stats: {
        total_records: (attendanceData || []).length,
        by_status: {
          present: presentCount,
          absent: absentCount,
          late: (attendanceData || []).filter((a) => a.status === "late").length,
          on_leave: (attendanceData || []).filter((a) => a.status === "on_leave").length,
          half_day: (attendanceData || []).filter((a) => a.status === "half_day").length,
        },
        attendance_rate: attendanceRate,
        unique_staff: new Set((attendanceData || []).map((a) => a.employee_id)).size,
        total_staff: totalStaff,
      },
      stats_for_date: statsFilter.statsForDate,
    });
  } catch (err) {
    console.error("Error in getAttendanceStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance statistics", error: err.message });
  }
};

// 📌 Monthly salary preview
exports.getMonthlySalaryPreview = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, year, month } = req.query;

    if (!staff_id || year === undefined || month === undefined) {
      return res.status(400).json({ success: false, message: "staff_id, year, and month are required" });
    }

    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
      return res.status(400).json({ success: false, message: "Invalid year or month" });
    }

    let staffSql = `SELECT id, wage_type, wage_rate, monthly_allotted_days_off, monthly_apply_attendance_salary, first_name, last_name
      FROM staff WHERE id = $1 AND company_id = $2`;
    const staffParams = [staff_id, companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      staffParams.push(req.user.locationId);
      staffSql += ` AND location_id = $3`;
    }

    const { data: staff, error: staffErr } = await queryOne(staffSql, staffParams);
    if (staffErr || !staff) return res.status(404).json({ success: false, message: "Staff not found" });

    const wt = (staff.wage_type || "").toLowerCase();
    if (wt !== "monthly") {
      return res.json({
        success: true,
        applies_to_monthly_only: true,
        staff_id: staff.id,
        wage_type: staff.wage_type,
        message: "Salary deduction rules apply only to staff on Monthly wage.",
      });
    }

    const calendarDays = daysInMonth(y, m - 1);
    const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(y, m - 1, calendarDays, 23, 59, 59, 999));

    let attSql = `SELECT id, status, in_time FROM attendance
      WHERE company_id = $1 AND employee_id = $2 AND in_time >= $3 AND in_time <= $4`;
    const attParams = [companyId, staff_id, start.toISOString(), end.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      attParams.push(req.user.locationId);
      attSql += ` AND location_id = $5`;
    }

    const { data: attendanceRows, error: attErr } = await query(attSql, attParams);
    if (attErr) throw attErr;

    const absentDays = (attendanceRows || []).filter((a) => a.status === "absent").length;
    const monthlySalary = parseFloat(staff.wage_rate) || 0;
    const allotted = parseInt(staff.monthly_allotted_days_off, 10) || 0;
    const applyAttendance = staff.monthly_apply_attendance_salary !== false;

    const breakdown = applyAttendance
      ? computeMonthlySalaryWithAbsences({
          monthlySalary,
          allottedDaysOff: allotted,
          calendarDaysInMonth: calendarDays,
          absentDaysInMonth: absentDays,
        })
      : computeFlatMonthlySalary({
          monthlySalary,
          calendarDaysInMonth: calendarDays,
          absentDaysInMonth: absentDays,
        });

    res.json({
      success: true,
      staff: {
        id: staff.id,
        name: `${staff.first_name || ""} ${staff.last_name || ""}`.trim(),
        wage_type: staff.wage_type,
        monthly_allotted_days_off: applyAttendance ? allotted : 0,
        monthly_apply_attendance_salary: applyAttendance,
      },
      period: { year: y, month: m, calendar_days: calendarDays },
      ...breakdown,
    });
  } catch (err) {
    console.error("Error in getMonthlySalaryPreview:", err);
    res.status(500).json({ success: false, message: "Failed to compute monthly salary preview", error: err.message });
  }
};

// 📌 Get staff attendance summary
exports.getStaffAttendanceSummary = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, start_date, end_date } = req.query;

    if (!staff_id) return res.status(400).json({ success: false, message: "staff_id is required" });

    let sql = `SELECT * FROM attendance WHERE company_id = $1 AND employee_id = $2`;
    const params = [companyId, staff_id];
    let idx = 3;
    if (start_date) {
      sql += ` AND in_time >= $${idx++}`;
      params.push(new Date(start_date + "T00:00:00.000Z").toISOString());
    }
    if (end_date) {
      sql += ` AND in_time <= $${idx++}`;
      params.push(new Date(end_date + "T23:59:59.999Z").toISOString());
    }

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({
      success: true,
      summary: {
        staff_id,
        total_days: data.length,
        present: data.filter((a) => a.status === "present").length,
        absent: data.filter((a) => a.status === "absent").length,
        late: data.filter((a) => a.status === "late").length,
        on_leave: data.filter((a) => a.status === "on_leave").length,
        half_day: data.filter((a) => a.status === "half_day").length,
        attendance_rate:
          data.length > 0
            ? ((data.filter((a) => a.status === "present").length / data.length) * 100).toFixed(2)
            : 0,
      },
    });
  } catch (err) {
    console.error("Error in getStaffAttendanceSummary:", err);
    res.status(500).json({ success: false, message: "Failed to fetch staff attendance summary", error: err.message });
  }
};

// 📌 Get pending attendance for approval
exports.getPendingAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data, error } = await query(
      `SELECT ${ATTENDANCE_EMBED_SQL}
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       LEFT JOIN locations l ON l.id = a.location_id
       WHERE a.company_id = $1 AND a.confirmation_status = 'pending'
       ORDER BY a.in_time DESC NULLS LAST`,
      [companyId]
    );

    if (error) throw error;

    res.json({ success: true, count: (data || []).length, attendance: data || [] });
  } catch (err) {
    console.error("Error in getPendingAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch pending attendance", error: err.message });
  }
};

// 📌 Approve attendance
exports.approveAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { notes } = req.body;

    const { data: existing, error: fetchError } = await queryOne(
      `SELECT a.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
          'tier_level', s.tier_level, 'user_id', s.user_id, 'location_id', s.location_id
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;
    if (!existing) {
      return res.status(404).json({ success: false, message: "Attendance record not found" });
    }

    if (isSelfAttendanceAction(existing.staff?.user_id, userId)) {
      return res.status(403).json({
        success: false,
        message: "You cannot approve your own attendance. Ask another manager to review it.",
      });
    }

    const actorName = await resolveActorName(userId, companyId);
    let logs = normalizeLogs(existing.logs);
    if (notes) logs.approval_notes = notes;
    logs = appendActionHistory(logs, {
      action: "approved",
      by_user_id: userId,
      by_name: actorName,
      notes: notes || "",
    });

    const { data, error } = await updateOne(
      "attendance",
      {
        confirmation_status: "approved",
        approved_by: userId,
        logs,
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    try {
      const notificationHelper = require("../../utils/notificationHelper");
      const leaveReq =
        logs.leave_request === true || logs.leave_request === "true";
      const dateLabel = existing.in_time
        ? new Date(existing.in_time).toLocaleDateString("en-IN")
        : "";
      if (leaveReq) {
        await notificationHelper.notifyLeaveDecision({
          companyId,
          locationId: existing.location_id || existing.staff?.location_id || null,
          employeeUserId: existing.staff?.user_id,
          approved: true,
          approverName: actorName,
          dateLabel,
        });
      } else {
        await notificationHelper.notifyAttendanceApproved({
          companyId,
          locationId: existing.location_id || existing.staff?.location_id || null,
          employeeUserId: existing.staff?.user_id,
          approverName: actorName,
          dateLabel,
        });
      }
    } catch (notifErr) {
      console.error("notifyAttendanceApproved (tier1):", notifErr);
    }

    res.json({ success: true, message: "Attendance approved successfully", attendance: data });
  } catch (err) {
    console.error("Error in approveAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to approve attendance", error: err.message });
  }
};

// 📌 Reject attendance
exports.rejectAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { reason } = req.body;
    const reasonTrim = String(reason || "").trim();

    if (!reasonTrim) {
      return res.status(400).json({
        success: false,
        message: "Notes are required to reject attendance",
      });
    }

    const { data: existing, error: fetchError } = await queryOne(
      `SELECT a.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
          'tier_level', s.tier_level, 'user_id', s.user_id, 'location_id', s.location_id
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;
    if (!existing) {
      return res.status(404).json({ success: false, message: "Attendance record not found" });
    }

    if (isSelfAttendanceAction(existing.staff?.user_id, userId)) {
      return res.status(403).json({
        success: false,
        message: "You cannot reject your own attendance. Ask another manager to review it.",
      });
    }

    const actorName = await resolveActorName(userId, companyId);
    const previousStatus = existing.status || "present";
    let logs = normalizeLogs(existing.logs);
    logs.rejection_notes = reasonTrim;
    const rejectEntry = {
      action: "rejected",
      by_user_id: userId,
      by_name: actorName,
      notes: reasonTrim,
    };
    if (previousStatus !== "absent") {
      rejectEntry.changes = { status: { from: previousStatus, to: "absent" } };
    }
    logs = appendActionHistory(logs, rejectEntry);

    const { data, error } = await updateOne(
      "attendance",
      {
        confirmation_status: "rejected",
        status: "absent",
        approved_by: userId,
        edit_reason: reasonTrim,
        logs,
        updated_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    try {
      const notificationHelper = require("../../utils/notificationHelper");
      const leaveReq =
        logs.leave_request === true || logs.leave_request === "true";
      const dateLabel = existing.in_time
        ? new Date(existing.in_time).toLocaleDateString("en-IN")
        : "";
      if (leaveReq) {
        await notificationHelper.notifyLeaveDecision({
          companyId,
          locationId: existing.location_id || existing.staff?.location_id || null,
          employeeUserId: existing.staff?.user_id,
          approved: false,
          approverName: actorName,
          dateLabel,
        });
      } else {
        await notificationHelper.notifyAttendanceRejected({
          companyId,
          locationId: existing.location_id || existing.staff?.location_id || null,
          employeeUserId: existing.staff?.user_id,
          approverName: actorName,
          dateLabel,
          reason: reasonTrim,
        });
      }
    } catch (notifErr) {
      console.error("notifyAttendanceRejected (tier1):", notifErr);
    }

    res.json({ success: true, message: "Attendance rejected successfully", attendance: data });
  } catch (err) {
    console.error("Error in rejectAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to reject attendance", error: err.message });
  }
};

// 📌 Bulk approve attendance
exports.bulkApproveAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { attendance_ids } = req.body;

    if (!Array.isArray(attendance_ids) || attendance_ids.length === 0) {
      return res.status(400).json({ success: false, message: "attendance_ids array is required" });
    }

    const { data, error } = await update(
      "attendance",
      {
        confirmation_status: "approved",
        approved_by: userId,
        updated_at: new Date().toISOString(),
      },
      "company_id = $1 AND id = ANY($2::int[])",
      [companyId, attendance_ids]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: `${(data || []).length} attendance records approved successfully`,
      attendance: data || [],
    });
  } catch (err) {
    console.error("Error in bulkApproveAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to approve attendance records", error: err.message });
  }
};

// 📌 Bulk mark attendance
exports.bulkMarkAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { attendance_records } = req.body;

    if (!Array.isArray(attendance_records) || attendance_records.length === 0) {
      return res.status(400).json({ success: false, message: "attendance_records array is required" });
    }

    const records = attendance_records.map((record) => ({
      ...record,
      company_id: companyId,
      marked_by: userId,
      status: record.status || "present",
    }));

    const { data, error } = await insertMany("attendance", records);
    if (error) throw error;

    res.status(201).json({
      success: true,
      message: `${(data || []).length} attendance records marked successfully`,
      attendance: data || [],
    });
  } catch (err) {
    console.error("Error in bulkMarkAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to mark bulk attendance", error: err.message });
  }
};

// 📌 Mark own attendance (check in/out)
exports.markOwnAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { type, notes, local_time } = req.body;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: "Staff record not found for this user" });
    }

    const staffId = staff.id;
    const staffName = `${staff.first_name} ${staff.last_name}`;
    const { start, end } = getTodayBounds(req.body);

    const blockingLeave = await findBlockingLeaveForDay(companyId, staffId, { start, end });
    if (type === "check_in" && blockingLeave) {
      return res.status(400).json({
        success: false,
        message: "You are on leave/absentee today. Check-in is disabled.",
      });
    }

    const { data: existing } = await queryMaybeOne(
      `SELECT * FROM attendance WHERE company_id = $1 AND employee_id = $2 AND in_time >= $3 AND in_time <= $4`,
      [companyId, staffId, start, end]
    );

    const now = new Date();
    const nowISO = now.toISOString();
    const notificationHelper = require("../../utils/notificationHelper");

    if (existing) {
      const existingLeave =
        existing.status === "on_leave" ||
        (existing.logs &&
          (existing.logs.leave_request === true || existing.logs.leave_request === "true"));
      if (type === "check_in" && existingLeave) {
        return res.status(400).json({
          success: false,
          message: "You are on leave/absentee today. Check-in is disabled.",
        });
      }

      const updateData = {};
      if (type === "check_out") {
        updateData.out_time = nowISO;
        if (local_time) updateData.local_out_time = local_time;
      }
      if (type === "check_in" && local_time) {
        updateData.local_in_time = local_time;
      }
      if (notes) updateData.logs = { ...existing.logs, [type + "_notes"]: notes };

      const { data, error } = await updateOne("attendance", updateData, "id = $1", [existing.id]);
      if (error) throw error;

      try {
        if (type === "check_in") await notificationHelper.notifyClockIn(companyId, null, userId, staffName, nowISO);
        else if (type === "check_out") await notificationHelper.notifyClockOut(companyId, null, userId, staffName, nowISO);
      } catch (notifErr) {
        console.error("markOwnAttendance (tier1) notification:", notifErr);
      }

      res.json({
        success: true,
        message: `${type === "check_in" ? "Check-in" : "Check-out"} recorded successfully`,
        attendance: data,
      });
    } else {
      const insertPayload = {
        company_id: companyId,
        employee_id: staffId,
        location_id: req.user.isScopedToLocation && req.user.locationId ? req.user.locationId : null,
        status: "present",
        in_time: type === "check_in" ? nowISO : nowISO,
        out_time: type === "check_out" ? nowISO : null,
        logs: notes ? { [type + "_notes"]: notes } : null,
        is_self_marked: true,
        confirmation_status: "approved",
      };
      if (type === "check_in" && local_time) insertPayload.local_in_time = local_time;
      if (type === "check_out" && local_time) insertPayload.local_out_time = local_time;

      const { data, error } = await insert("attendance", insertPayload);
      if (error) throw error;

      try {
        if (type === "check_in") await notificationHelper.notifyClockIn(companyId, null, userId, staffName, nowISO);
        else if (type === "check_out") await notificationHelper.notifyClockOut(companyId, null, userId, staffName, nowISO);
      } catch (notifErr) {
        console.error("markOwnAttendance (tier1) notification:", notifErr);
      }

      res.json({
        success: true,
        message: `${type === "check_in" ? "Check-in" : "Check-out"} recorded successfully`,
        attendance: data,
      });
    }
  } catch (err) {
    console.error("Error in markOwnAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to record attendance", error: err.message });
  }
};

// 📌 Get late check-ins
exports.getLateCheckins = async (req, res) => {
  try {
    const { companyId } = req.user;
    let { start_date, end_date, staff_id, location_id } = req.query;

    if (req.user.isScopedToLocation && req.user.locationId) {
      location_id = req.user.locationId;
    }

    let sql = `SELECT ${LATE_CHECKIN_EMBED_SQL}
      FROM late_checkins lc
      LEFT JOIN staff s ON s.id = lc.staff_id
      LEFT JOIN locations loc ON loc.id = lc.location_id
      LEFT JOIN attendance att ON att.id = lc.attendance_id
      LEFT JOIN staff_schedules ss ON ss.id = lc.schedule_id
      WHERE lc.company_id = $1`;
    const params = [companyId];
    let idx = 2;

    if (start_date) {
      sql += ` AND lc.created_at >= $${idx++}`;
      params.push(new Date(start_date + "T00:00:00.000Z").toISOString());
    }
    if (end_date) {
      sql += ` AND lc.created_at <= $${idx++}`;
      params.push(new Date(end_date + "T23:59:59.999Z").toISOString());
    }
    if (staff_id) {
      sql += ` AND lc.staff_id = $${idx++}`;
      params.push(staff_id);
    }
    if (location_id) {
      sql += ` AND lc.location_id = $${idx++}`;
      params.push(location_id);
    }
    sql += ` ORDER BY lc.created_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: (data || []).length, late_checkins: data || [] });
  } catch (err) {
    console.error("Error in getLateCheckins:", err);
    res.status(500).json({ success: false, message: "Failed to fetch late check-ins", error: err.message });
  }
};

// 📌 Approve or excuse a late check-in for monthly counter (counted vs not counted)
exports.reviewLateCheckin = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    const userId = req.user.id || req.user.userId;
    if (!companyId) return res.status(400).json({ success: false, message: "Company ID not found for this user" });

    const id = parseInt(req.params.lateCheckinId, 10);
    const { decision } = req.body || {};
    if (!Number.isFinite(id) || !["count", "excuse"].includes(decision)) {
      return res.status(400).json({ success: false, message: "decision must be 'count' or 'excuse'" });
    }

    const { data: row, error: fetchErr } = await queryMaybeOne(
      `SELECT * FROM late_checkins WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (fetchErr) throw fetchErr;
    if (!row) return res.status(404).json({ success: false, message: "Late check-in not found" });

    if (req.user.isScopedToLocation && req.user.locationId) {
      if (String(row.location_id || "") !== String(req.user.locationId)) {
        return res.status(403).json({ success: false, message: "Not allowed for this location" });
      }
    }

    const status = row.late_count_status || "pending";
    if (status !== "pending") {
      return res.status(400).json({ success: false, message: "This late check-in has already been reviewed" });
    }

    const next = decision === "count" ? "counted" : "excused";
    const { data: updated, error: updErr } = await updateOne(
      "late_checkins",
      {
        late_count_status: next,
        late_count_reviewed_at: new Date().toISOString(),
        late_count_reviewed_by: userId,
      },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (updErr) throw updErr;

    res.json({
      success: true,
      message: next === "counted" ? "Late check-in counts toward monthly total" : "Late check-in excused (not counted)",
      late_checkin: updated,
    });
  } catch (err) {
    console.error("Error in reviewLateCheckin:", err);
    res.status(500).json({ success: false, message: "Failed to update late check-in", error: err.message });
  }
};

// 📌 Monthly absent + counted late check-ins per staff (calendar month in UTC)
exports.getMonthlyStaffCounters = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    if (!companyId) return res.status(400).json({ success: false, message: "Company ID not found for this user" });

    const now = new Date();
    let y = parseInt(req.query.year, 10);
    let m = parseInt(req.query.month, 10);
    if (!Number.isFinite(y)) y = now.getUTCFullYear();
    if (!Number.isFinite(m) || m < 1 || m > 12) m = now.getUTCMonth() + 1;

    const calendarDays = daysInMonth(y, m - 1);
    const periodStart = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0));
    const periodEnd = new Date(Date.UTC(y, m - 1, calendarDays, 23, 59, 59, 999));

    let attSql = `SELECT employee_id, status FROM attendance
      WHERE company_id = $1 AND in_time >= $2 AND in_time <= $3 LIMIT 20000`;
    const attParams = [companyId, periodStart.toISOString(), periodEnd.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      attParams.push(req.user.locationId);
      attSql = `SELECT employee_id, status FROM attendance
        WHERE company_id = $1 AND in_time >= $2 AND in_time <= $3 AND location_id = $4 LIMIT 20000`;
    }

    const { data: attRows, error: attErr } = await query(attSql, attParams);
    if (attErr) throw attErr;

    let lateSql = `SELECT staff_id FROM late_checkins
      WHERE company_id = $1 AND late_count_status = 'counted'
      AND actual_check_in_time >= $2 AND actual_check_in_time <= $3 LIMIT 20000`;
    const lateParams = [companyId, periodStart.toISOString(), periodEnd.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      lateParams.push(req.user.locationId);
      lateSql = `SELECT staff_id FROM late_checkins
        WHERE company_id = $1 AND late_count_status = 'counted'
        AND actual_check_in_time >= $2 AND actual_check_in_time <= $3 AND location_id = $4 LIMIT 20000`;
    }

    const { data: lateRows, error: lateErr } = await query(lateSql, lateParams);
    if (lateErr) throw lateErr;

    const by_staff_id = {};
    const ensure = (sid) => {
      const k = String(sid);
      if (!by_staff_id[k]) by_staff_id[k] = { absent: 0, late_counted: 0 };
      return by_staff_id[k];
    };

    for (const r of attRows || []) {
      if (r.status === "absent" && r.employee_id != null) ensure(r.employee_id).absent += 1;
    }
    for (const r of lateRows || []) {
      if (r.staff_id != null) ensure(r.staff_id).late_counted += 1;
    }

    res.json({
      success: true,
      period: { year: y, month: m, calendar_days: calendarDays },
      by_staff_id,
    });
  } catch (err) {
    console.error("Error in getMonthlyStaffCounters:", err);
    res.status(500).json({ success: false, message: "Failed to fetch monthly counters", error: err.message });
  }
};

// 📌 Get salary report
exports.getSalaryReport = async (req, res) => {
  try {
    const companyId = req.user.companyId || req.user.company_id;
    if (!companyId) return res.status(400).json({ success: false, message: "Company ID not found for this user" });

    const parsed = parseSalaryPeriodFromQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ success: false, message: parsed.error });
    }
    const { periodStart, periodEnd, calendarDays, y, m } = parsed;

    let staffSql = `SELECT id, user_id, first_name, last_name, role, wage_type, wage_rate, monthly_allotted_days_off,
      monthly_apply_attendance_salary, location_id, tier_level
      FROM staff WHERE company_id = $1 LIMIT 500`;
    const staffParams = [companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      staffParams.push(req.user.locationId);
      staffSql += ` AND location_id = $2`;
    }

    const { data: staffList, error: staffErr } = await query(staffSql, staffParams);
    if (staffErr) throw staffErr;

    let attSql = `SELECT id, employee_id, status, in_time FROM attendance
      WHERE company_id = $1 AND in_time >= $2 AND in_time <= $3 LIMIT 10000`;
    const attParams = [companyId, periodStart.toISOString(), periodEnd.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      attParams.push(req.user.locationId);
      attSql += ` AND location_id = $4`;
    }

    const { data: attendanceRows, error: attErr } = await query(attSql, attParams);
    if (attErr) throw attErr;

    let lateCountSql = `SELECT staff_id FROM late_checkins
      WHERE company_id = $1 AND late_count_status = 'counted'
      AND actual_check_in_time >= $2 AND actual_check_in_time <= $3 LIMIT 10000`;
    const lateCountParams = [companyId, periodStart.toISOString(), periodEnd.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      lateCountParams.push(req.user.locationId);
      lateCountSql += ` AND location_id = $4`;
    }

    const { data: lateCountRows, error: lateCountErr } = await query(lateCountSql, lateCountParams);
    if (lateCountErr) throw lateCountErr;

    const lateByStaff = {};
    for (const r of lateCountRows || []) {
      const k = String(r.staff_id);
      lateByStaff[k] = (lateByStaff[k] || 0) + 1;
    }

    const attendanceByEmployee = {};
    for (const row of attendanceRows || []) {
      const key = String(row.employee_id);
      if (!attendanceByEmployee[key]) attendanceByEmployee[key] = [];
      attendanceByEmployee[key].push(row);
    }

    const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

    const report = (staffList || []).map((s) => {
      const records = attendanceByEmployee[String(s.id)] || [];
      const absentDays = records.filter((r) => r.status === "absent").length;
      const presentDays = records.filter((r) => ["present", "late"].includes(r.status)).length;
      const leaveDays = records.filter((r) => r.status === "on_leave").length;
      const lateCheckinsCounted = lateByStaff[String(s.id)] || 0;

      const wt = (s.wage_type || "").toLowerCase();
      const wageRate = parseFloat(s.wage_rate) || 0;
      const allotted = parseInt(s.monthly_allotted_days_off, 10) || 0;
      const applyMonthlyAttendance = wt === "monthly" && s.monthly_apply_attendance_salary !== false;

      let salaryData;
      if (wt === "monthly") {
        const breakdown = applyMonthlyAttendance
          ? computeMonthlySalaryWithAbsences({
              monthlySalary: wageRate,
              allottedDaysOff: allotted,
              calendarDaysInMonth: calendarDays,
              absentDaysInMonth: absentDays,
            })
          : computeFlatMonthlySalary({
              monthlySalary: wageRate,
              calendarDaysInMonth: calendarDays,
              absentDaysInMonth: absentDays,
            });
        salaryData = { ...breakdown, wage_type: "Monthly" };
      } else {
        salaryData = {
          wage_type: "Per Day",
          per_day_rate: wageRate,
          days_worked: presentDays,
          present_days: presentDays,
          absent_days: absentDays,
          net_salary: round2(presentDays * wageRate),
        };
      }

      return {
        staff_id: s.id,
        user_id: s.user_id || null,
        name: `${s.first_name || ""} ${s.last_name || ""}`.trim(),
        role: s.role,
        tier_level: s.tier_level,
        wage_rate: wageRate,
        monthly_allotted_days_off: applyMonthlyAttendance ? allotted : 0,
        monthly_apply_attendance_salary: applyMonthlyAttendance,
        attendance_summary: {
          present: presentDays,
          absent: absentDays,
          on_leave: leaveDays,
          total_records: records.length,
          late_checkins_counted: lateCheckinsCounted,
        },
        salary: salaryData,
        attendance_records: records.map((r) => ({
          // pg returns timestamps as Date; coerce so string/Date both work
          date: r.in_time ? new Date(r.in_time).toISOString().split("T")[0] : null,
          status: r.status,
        })),
      };
    });

    // Tier 1 only (not 1A): redact peer Tier 1 / 1A salary amounts (own row stays visible)
    const requesterTier = req.user?.tier_level ?? req.user?.tierLevel;
    const requesterUserId = req.user?.id ?? req.user?.user_id ?? null;
    const redactPeer =
      Number(requesterTier) === 1
        ? (row) => {
            const tl = Number(row.tier_level);
            if (tl !== 1 && tl !== 11) return row;
            if (
              requesterUserId != null &&
              row.user_id != null &&
              String(requesterUserId) === String(row.user_id)
            ) {
              return row;
            }
            return {
              ...row,
              wage_rate: null,
              monthly_allotted_days_off: null,
              salary: {
                ...(row.salary || {}),
                wage_type: row.salary?.wage_type || "Monthly",
                per_day_rate: null,
                salary_deduction: null,
                gross_monthly_salary: null,
                net_salary: null,
                excess_absent_days: null,
                monthly_uses_attendance: row.salary?.monthly_uses_attendance,
                _confidential: true,
              },
            };
          }
        : (row) => row;

    res.json({
      success: true,
      period: { year: y, month: m, calendar_days: calendarDays },
      report: report.map(redactPeer),
    });
  } catch (err) {
    console.error("Error in getSalaryReport:", err);
    res.status(500).json({ success: false, message: "Failed to compute salary report", error: err.message });
  }
};

const {
  markOwnLeaveAbsentee,
  getOwnLeaveAbsentee,
  cancelOwnLeaveAbsentee,
} = require("../../utils/ownLeaveAbsentee");

exports.markOwnLeaveAbsentee = markOwnLeaveAbsentee;
exports.getOwnLeaveAbsentee = getOwnLeaveAbsentee;
exports.cancelOwnLeaveAbsentee = cancelOwnLeaveAbsentee;
