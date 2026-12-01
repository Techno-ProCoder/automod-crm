const { query, queryOne, queryMaybeOne, insert, updateOne, update, remove } = require("../../utils/pg");
const {
  dayBoundsUTC,
  buildInTimeFilterSql,
  getDuplicateCheckBounds,
  getTodayBounds,
} = require("../../utils/attendanceDayFilter");
const { daysInMonth } = require("../../utils/monthlySalaryHelper");
const {
  normalizeLogs,
  resolveActorName,
  appendActionHistory,
  buildEditChanges,
} = require("../../utils/attendanceAuditHelper");
const {
  filterTier2PendingRows,
  ATTENDANCE_WITH_STAFF_FROM,
  ATTENDANCE_WITH_STAFF_SELECT_SQL,
} = require("../../utils/attendancePendingHelper");
const {
  findBlockingLeaveForDay,
  isSelfAttendanceAction,
  buildManagerMarkLogs,
} = require("../../utils/attendanceLifecycleHelper");

const ATTENDANCE_EMBED_SQL = `
  a.*,
  json_build_object(
    'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
    'role', s.role, 'tier_level', s.tier_level, 'location_id', s.location_id, 'user_id', s.user_id
  ) AS staff,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

function buildStatsFilterSql(params = {}, startIndex = 1) {
  const { day_start, day_end, date } = params;
  let idx = startIndex;
  const sqlParams = [];

  if (day_start && day_end) {
    return {
      clause: `a.in_time >= $${idx++} AND a.in_time <= $${idx++}`,
      params: [day_start, day_end],
      nextIndex: idx,
      statsForDate: date || null,
    };
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const b = dayBoundsUTC(date);
    return {
      clause: `a.in_time >= $${idx++} AND a.in_time <= $${idx++}`,
      params: [b.start, b.end],
      nextIndex: idx,
      statsForDate: date,
    };
  }
  const today = new Date().toISOString().split("T")[0];
  const b = dayBoundsUTC(today);
  return {
    clause: `a.in_time >= $${idx++} AND a.in_time <= $${idx++}`,
    params: [b.start, b.end],
    nextIndex: idx,
    statsForDate: today,
  };
}

// 📌 Get all attendance records (Tier 2 sees Tier 3, 4, 5)
exports.getAllAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, location_id, status, confirmation_status } = req.query;

    const { data: allStaff, error: staffError } = await query(
      `SELECT id, tier_level, location_id FROM staff WHERE company_id = $1`,
      [companyId]
    );
    if (staffError) throw staffError;

    const lowerTierStaffIds = (allStaff || [])
      .filter((s) => {
        const tier = Number(s.tier_level);
        return tier >= 3 && tier <= 5;
      })
      .map((s) => s.id);

    if (lowerTierStaffIds.length === 0) {
      return res.json({ success: true, count: 0, attendance: [] });
    }

    const timeFilter = buildInTimeFilterSql(req.query, 3);
    const timeClause = timeFilter.clause.replace(/\bin_time\b/g, "a.in_time");
    let sql = `SELECT ${ATTENDANCE_EMBED_SQL}
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      LEFT JOIN locations l ON l.id = a.location_id
      WHERE a.company_id = $1 AND a.employee_id = ANY($2::int[]) AND ${timeClause}`;
    const params = [companyId, lowerTierStaffIds, ...timeFilter.params];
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
    if (confirmation_status) {
      sql += ` AND a.confirmation_status = $${idx++}`;
      params.push(confirmation_status);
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

// 📌 Get pending attendance for approval (Tier 2 approves Tier 3, 4, 5)
exports.getPendingAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const locationId = req.user.locationId || req.user.location_id || null;
    const scopedToLocation = !!(req.user.isScopedToLocation && locationId);

    const { data, error } = await query(
      `SELECT ${ATTENDANCE_WITH_STAFF_SELECT_SQL}
       ${ATTENDANCE_WITH_STAFF_FROM}
       WHERE a.company_id = $1 AND a.confirmation_status = 'pending'
       ORDER BY a.in_time DESC NULLS LAST`,
      [companyId]
    );

    if (error) throw error;

    const attendance = filterTier2PendingRows(data, { locationId, scopedToLocation });

    res.json({ success: true, count: attendance.length, attendance });
  } catch (err) {
    console.error("Error in getPendingAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch pending attendance", error: err.message });
  }
};

// 📌 Get today's attendance for current user
exports.getTodayAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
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

    const { data: lowerTierStaff, error: staffError } = await query(
      `SELECT id FROM staff WHERE company_id = $1 AND tier_level IN (3, 4, 5)`,
      [companyId]
    );
    if (staffError) throw staffError;

    const lowerTierStaffIds = (lowerTierStaff || []).map((s) => s.id);
    if (lowerTierStaffIds.length === 0) {
      return res.status(404).json({ success: false, message: "Attendance record not found" });
    }

    const { data, error } = await queryOne(
      `SELECT ${ATTENDANCE_EMBED_SQL}
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       LEFT JOIN locations l ON l.id = a.location_id
       WHERE a.id = $1 AND a.company_id = $2 AND a.employee_id = ANY($3::int[])`,
      [id, companyId, lowerTierStaffIds]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    res.json({ success: true, attendance: data });
  } catch (err) {
    console.error("Error in getAttendanceById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance record", error: err.message });
  }
};

// 📌 Mark attendance (Tier 2 marks for Tier 3, 4, 5)
exports.markAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { staff_id, date, status, check_in_time, check_out_time, location_id, notes } = req.body;

    if (!staff_id || !date) {
      return res.status(400).json({ success: false, message: "staff_id and date are required" });
    }

    const { data: staff, error: staffError } = await queryOne(
      `SELECT tier_level, first_name, last_name, user_id, location_id FROM staff WHERE id = $1 AND company_id = $2`,
      [staff_id, companyId]
    );

    if (staffError || !staff) return res.status(400).json({ success: false, message: "Staff record not found" });
    if (![3, 4, 5].includes(staff.tier_level)) {
      return res.status(403).json({ success: false, message: "You can only mark attendance for Tier 3, 4, and 5 staff" });
    }

    const bounds = getDuplicateCheckBounds(req.body);
    if (!bounds) return res.status(400).json({ success: false, message: "Valid date is required" });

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
      const staffName = `${staff.first_name || ""} ${staff.last_name || ""}`.trim() || "Staff";
      await notificationHelper.notifyAttendanceMarkedByManager({
        companyId,
        locationId: location_id || staff.location_id || null,
        employeeUserId: staff.user_id,
        staffName,
        markerName: actorName,
        dateLabel: date,
        status: status || "present",
      });
    } catch (notifErr) {
      console.error("notifyAttendanceMarkedByManager (tier2):", notifErr);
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
    if (updates.notes != null) mergedLogs.notes = updates.notes;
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

    const staffParts = ["company_id = $1", "tier_level IN (3, 4, 5)"];
    const staffParams = [companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      staffParams.push(req.user.locationId);
      staffParts.push(`location_id = $${staffParams.length}`);
    }
    const { data: lowerTierStaff, error: staffError } = await query(
      `SELECT id, tier_level FROM staff WHERE ${staffParts.join(" AND ")}`,
      staffParams
    );
    if (staffError) throw staffError;

    const lowerTierStaffIds = (lowerTierStaff || []).map((s) => s.id);
    const totalStaff = lowerTierStaff.length;

    if (lowerTierStaffIds.length > 0) {
      const statsFilter = buildStatsFilterSql(req.query, 3);
      let sql = `SELECT a.*,
        json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'tier_level', s.tier_level) AS staff
        FROM attendance a
        LEFT JOIN staff s ON s.id = a.employee_id
        WHERE a.company_id = $1 AND a.employee_id = ANY($2::int[]) AND ${statsFilter.clause.replace(/\bin_time\b/g, "a.in_time")}`;
      const params = [companyId, lowerTierStaffIds, ...statsFilter.params];
      let idx = statsFilter.nextIndex;

      if (req.user.isScopedToLocation && req.user.locationId) {
        sql += ` AND a.location_id = $${idx++}`;
        params.push(req.user.locationId);
      }

      const { data, error: attendanceError } = await query(sql, params);
      if (attendanceError) throw attendanceError;
      const attendanceData = data || [];

      const presentCount = attendanceData.filter((a) => a.status === "present").length;
      const absentCount = attendanceData.filter((a) => a.status === "absent").length;
      const attendanceRate = totalStaff > 0 ? ((presentCount / totalStaff) * 100).toFixed(2) : "0.00";

      return res.json({
        success: true,
        stats: {
          total_records: attendanceData.length,
          by_status: {
            present: presentCount,
            absent: absentCount,
            late: attendanceData.filter((a) => a.status === "late").length,
            on_leave: attendanceData.filter((a) => a.status === "on_leave").length,
            half_day: attendanceData.filter((a) => a.status === "half_day").length,
          },
          by_confirmation: {
            pending: attendanceData.filter((a) => a.confirmation_status === "pending").length,
            approved: attendanceData.filter((a) => a.confirmation_status === "approved").length,
            rejected: attendanceData.filter((a) => a.confirmation_status === "rejected").length,
          },
          attendance_rate: attendanceRate,
          unique_staff: new Set(attendanceData.map((a) => a.employee_id)).size,
          total_staff: totalStaff,
        },
        stats_for_date: statsFilter.statsForDate,
      });
    }

    res.json({
      success: true,
      stats: {
        total_records: 0,
        by_status: { present: 0, absent: 0, late: 0, on_leave: 0, half_day: 0 },
        by_confirmation: { pending: 0, approved: 0, rejected: 0 },
        attendance_rate: "0.00",
        unique_staff: 0,
        total_staff: totalStaff,
      },
      stats_for_date: null,
    });
  } catch (err) {
    console.error("Error in getAttendanceStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance statistics", error: err.message });
  }
};

// 📌 Get staff attendance summary
exports.getStaffAttendanceSummary = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, start_date, end_date } = req.query;

    if (!staff_id) return res.status(400).json({ success: false, message: "staff_id is required" });

    const { data: staff, error: staffError } = await queryOne(
      `SELECT tier_level FROM staff WHERE id = $1 AND company_id = $2`,
      [staff_id, companyId]
    );
    if (staffError || !staff) return res.status(400).json({ success: false, message: "Staff record not found" });
    if (![3, 4, 5].includes(staff.tier_level)) {
      return res.status(403).json({ success: false, message: "You can only view attendance for Tier 3, 4, and 5 staff" });
    }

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

    const list = data || [];
    res.json({
      success: true,
      summary: {
        staff_id,
        total_days: list.length,
        present: list.filter((a) => a.status === "present").length,
        absent: list.filter((a) => a.status === "absent").length,
        late: list.filter((a) => a.status === "late").length,
        on_leave: list.filter((a) => a.status === "on_leave").length,
        half_day: list.filter((a) => a.status === "half_day").length,
        attendance_rate:
          list.length > 0
            ? ((list.filter((a) => a.status === "present").length / list.length) * 100).toFixed(2)
            : 0,
      },
    });
  } catch (err) {
    console.error("Error in getStaffAttendanceSummary:", err);
    res.status(500).json({ success: false, message: "Failed to fetch staff attendance summary", error: err.message });
  }
};

// 📌 Approve attendance (Tier 2 approves Tier 3, 4, 5)
exports.approveAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { notes } = req.body;

    const { data: attendance } = await queryOne(
      `SELECT a.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
          'role', s.role, 'tier_level', s.tier_level, 'user_id', s.user_id, 'location_id', s.location_id
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );

    if (!attendance) return res.status(404).json({ success: false, message: "Attendance record not found" });
    if (attendance.staff && ![3, 4, 5].includes(attendance.staff.tier_level)) {
      return res.status(403).json({ success: false, message: "You can only approve attendance from Tier 3, 4, and 5 staff" });
    }
    if (isSelfAttendanceAction(attendance.staff?.user_id, userId)) {
      return res.status(403).json({
        success: false,
        message: "You cannot approve your own attendance. Ask another manager to review it.",
      });
    }

    const actorName = await resolveActorName(userId, companyId);
    let logs = normalizeLogs(attendance.logs);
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

    try {
      const notificationHelper = require("../../utils/notificationHelper");
      const leaveReq = logs.leave_request === true || logs.leave_request === "true";
      const dateLabel = attendance.in_time
        ? new Date(attendance.in_time).toLocaleDateString("en-IN")
        : "";
      if (leaveReq) {
        await notificationHelper.notifyLeaveDecision({
          companyId,
          locationId: attendance.location_id || attendance.staff?.location_id || null,
          employeeUserId: attendance.staff?.user_id,
          approved: true,
          approverName: actorName,
          dateLabel,
        });
      } else {
        await notificationHelper.notifyAttendanceApproved({
          companyId,
          locationId: attendance.location_id || attendance.staff?.location_id || null,
          employeeUserId: attendance.staff?.user_id,
          approverName: actorName,
          dateLabel,
        });
      }
    } catch (notifErr) {
      console.error("notifyAttendanceApproved (tier2):", notifErr);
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
      const leaveReq = logs.leave_request === true || logs.leave_request === "true";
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
      console.error("notifyAttendanceRejected (tier2):", notifErr);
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

// 📌 Mark own attendance (check in/out)
exports.markOwnAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const type = req.body.type || req.body.status;
    const { notes, location_id, local_time } = req.body;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) return res.status(400).json({ success: false, message: "Staff record not found for this user" });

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
        if (type === "check_in") await notificationHelper.notifyClockIn(companyId, location_id, userId, staffName, nowISO);
        else if (type === "check_out") await notificationHelper.notifyClockOut(companyId, location_id, userId, staffName, nowISO);
      } catch (notifErr) {
        console.error("markOwnAttendance (tier2) notification:", notifErr);
      }

      res.json({ success: true, message: `${type === "check_in" ? "Check-in" : "Check-out"} recorded successfully`, attendance: data });
    } else {
      const insertPayload = {
        company_id: companyId,
        employee_id: staffId,
        location_id: location_id,
        status: "present",
        in_time: nowISO,
        out_time: type === "check_out" ? nowISO : null,
        logs: notes ? { [type + "_notes"]: notes } : null,
        is_self_marked: true,
        confirmation_status: "pending",
      };
      if (type === "check_in" && local_time) insertPayload.local_in_time = local_time;
      if (type === "check_out" && local_time) insertPayload.local_out_time = local_time;

      const { data, error } = await insert("attendance", insertPayload);
      if (error) throw error;

      try {
        if (type === "check_in") await notificationHelper.notifyClockIn(companyId, location_id, userId, staffName, nowISO);
        else if (type === "check_out") await notificationHelper.notifyClockOut(companyId, location_id, userId, staffName, nowISO);
      } catch (notifErr) {
        console.error("markOwnAttendance (tier2) notification:", notifErr);
      }

      res.json({ success: true, message: `${type === "check_in" ? "Check-in" : "Check-out"} recorded successfully`, attendance: data });
    }
  } catch (err) {
    console.error("Error in markOwnAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to mark attendance", error: err.message });
  }
};

// 📌 Check if user needs attendance reminder
exports.checkAndNotifyAttendance = async (req, res) => {
  try {
    const { companyId, locationId, id: userId, tierLevel } = req.user;
    if (![2, 3, 4, 5].includes(tierLevel)) {
      return res.json({ success: true, needsAttendance: false, message: "Not applicable for this tier level" });
    }
    if (!companyId || !userId) return res.status(400).json({ success: false, message: "Missing required user information" });

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.json({ success: true, needsAttendance: false, hasCheckedIn: false, message: "Staff record not found for this user" });
    }

    const today = new Date().toISOString().split("T")[0];
    const { start, end } = dayBoundsUTC(today);

    const { data: existingAttendance } = await queryMaybeOne(
      `SELECT id, status FROM attendance WHERE company_id = $1 AND employee_id = $2 AND in_time >= $3 AND in_time <= $4`,
      [companyId, staff.id, start, end]
    );

    if (existingAttendance) {
      return res.json({ success: true, needsAttendance: false, hasCheckedIn: true, message: "Attendance already marked for today" });
    }

    let notificationCreated = false;
    if (locationId) {
      try {
        const notificationHelper = require("../../utils/notificationHelper");
        const result = await notificationHelper.createNotification({
          companyId,
          locationId,
          userId,
          targetTierLevels: null,
          type: notificationHelper.NOTIFICATION_TYPES.STAFF_ATTENDANCE,
          message: `⚠️ You haven't marked your attendance today. Please check in now!`,
          severity: notificationHelper.SEVERITY.HIGH,
          actionLink: `/tier${tierLevel || 2}/attendance`,
        });
        notificationCreated = result?.success || false;
      } catch (notifError) {
        console.error("Error creating attendance notification:", notifError);
      }
    }

    res.json({ success: true, needsAttendance: true, hasCheckedIn: false, notificationCreated, message: "Please mark your attendance for today" });
  } catch (err) {
    console.error("Error in checkAndNotifyAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to check attendance status", error: err.message });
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

    let sql = `SELECT lc.*,
      json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role, 'tier_level', s.tier_level) AS staff,
      json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations,
      json_build_object('id', att.id, 'in_time', att.in_time, 'status', att.status) AS attendance,
      json_build_object('id', ss.id, 'check_in_time', ss.check_in_time, 'schedule_date', ss.schedule_date) AS staff_schedules
      FROM late_checkins lc
      LEFT JOIN staff s ON s.id = lc.staff_id
      LEFT JOIN locations l ON l.id = lc.location_id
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
    console.error("Error in reviewLateCheckin (tier2):", err);
    res.status(500).json({ success: false, message: "Failed to update late check-in", error: err.message });
  }
};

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

    let staffSql = `SELECT id FROM staff WHERE company_id = $1 AND tier_level IN (3, 4, 5)`;
    const staffParams = [companyId];
    if (req.user.isScopedToLocation && req.user.locationId) {
      staffParams.push(req.user.locationId);
      staffSql += ` AND location_id = $${staffParams.length}`;
    }
    staffSql += ` LIMIT 2000`;

    const { data: staffRows, error: staffErr } = await query(staffSql, staffParams);
    if (staffErr) throw staffErr;
    const staffIds = (staffRows || []).map((s) => s.id);
    if (staffIds.length === 0) {
      return res.json({
        success: true,
        period: { year: y, month: m, calendar_days: calendarDays },
        by_staff_id: {},
      });
    }

    let attSql = `SELECT employee_id, status FROM attendance WHERE company_id = $1 AND employee_id = ANY($2::int[])
      AND in_time >= $3 AND in_time <= $4 LIMIT 20000`;
    const attParams = [companyId, staffIds, periodStart.toISOString(), periodEnd.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      attSql = `SELECT employee_id, status FROM attendance WHERE company_id = $1 AND employee_id = ANY($2::int[])
        AND in_time >= $3 AND in_time <= $4 AND location_id = $5 LIMIT 20000`;
      attParams.push(req.user.locationId);
    }

    const { data: attRows, error: attErr } = await query(attSql, attParams);
    if (attErr) throw attErr;

    let lateSql = `SELECT staff_id FROM late_checkins WHERE company_id = $1 AND late_count_status = 'counted'
      AND staff_id = ANY($2::int[]) AND actual_check_in_time >= $3 AND actual_check_in_time <= $4 LIMIT 20000`;
    const lateParams = [companyId, staffIds, periodStart.toISOString(), periodEnd.toISOString()];
    if (req.user.isScopedToLocation && req.user.locationId) {
      lateSql = `SELECT staff_id FROM late_checkins WHERE company_id = $1 AND late_count_status = 'counted'
        AND staff_id = ANY($2::int[]) AND actual_check_in_time >= $3 AND actual_check_in_time <= $4 AND location_id = $5 LIMIT 20000`;
      lateParams.push(req.user.locationId);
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
    console.error("Error in getMonthlyStaffCounters (tier2):", err);
    res.status(500).json({ success: false, message: "Failed to fetch monthly counters", error: err.message });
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
