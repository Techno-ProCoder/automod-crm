const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");
const {
  dayBoundsUTC,
  buildInTimeFilterSql,
  buildStatsFilterSql,
  getDuplicateCheckBounds,
} = require("../../utils/attendanceDayFilter");
const {
  getTodayAttendanceTier345,
  markOwnAttendanceTier345,
  checkAndNotifyAttendanceTier345,
} = require("../../utils/tier345OwnAttendance");
const {
  normalizeLogs,
  resolveActorName,
  appendActionHistory,
  buildEditChanges,
} = require("../../utils/attendanceAuditHelper");
const {
  resolveManagerLocationId,
  getStaffIdsForCompany,
  filterTier3PendingRows,
  canTier3ManageStaff,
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

exports.getAllAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, status, confirmation_status } = req.query;
    const locationId = await resolveManagerLocationId(req.user, companyId);

    const staffIds = await getStaffIdsForCompany(companyId, { locationId });
    if (staffIds.length === 0) {
      return res.json({ success: true, count: 0, attendance: [] });
    }

    const timeFilter = buildInTimeFilterSql(req.query, 3);
    const timeClause = timeFilter.clause.replace(/\bin_time\b/g, "a.in_time");
    let sql = `SELECT ${ATTENDANCE_EMBED_SQL}
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      LEFT JOIN locations l ON l.id = a.location_id
      WHERE a.company_id = $1 AND a.employee_id = ANY($2::int[]) AND ${timeClause}`;
    const params = [companyId, staffIds, ...timeFilter.params];
    let idx = timeFilter.nextIndex;

    if (staff_id) {
      sql += ` AND a.employee_id = $${idx++}`;
      params.push(staff_id);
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

exports.getPendingAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const locationId = await resolveManagerLocationId(req.user, companyId);

    const { data, error } = await query(
      `SELECT ${ATTENDANCE_WITH_STAFF_SELECT_SQL}
       ${ATTENDANCE_WITH_STAFF_FROM}
       WHERE a.company_id = $1 AND a.confirmation_status = 'pending'
       ORDER BY a.in_time DESC NULLS LAST`,
      [companyId]
    );

    if (error) throw error;

    const attendance = filterTier3PendingRows(data, locationId);

    res.json({ success: true, count: attendance.length, attendance });
  } catch (err) {
    console.error("Error in getPendingAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch pending attendance", error: err.message });
  }
};

exports.getTodayAttendance = (req, res) => getTodayAttendanceTier345(req, res);

exports.getAttendanceById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${ATTENDANCE_EMBED_SQL}
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       LEFT JOIN locations l ON l.id = a.location_id
       WHERE a.id = $1 AND a.company_id = $2 AND a.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    res.json({ success: true, attendance: data });
  } catch (err) {
    console.error("Error in getAttendanceById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance record", error: err.message });
  }
};

exports.markAttendance = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { staff_id, date, status, check_in_time, check_out_time, notes } = req.body;

    if (!staff_id || !date) {
      return res.status(400).json({ success: false, message: "staff_id and date are required" });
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
      `SELECT id FROM attendance
       WHERE company_id = $1 AND employee_id = $2 AND in_time >= $3 AND in_time <= $4`,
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

    const { logs, actorName } = await buildManagerMarkLogs({
      notes,
      userId,
      companyId,
      action: "marked",
    });

    const insertPayload = {
      company_id: companyId,
      employee_id: staff_id,
      location_id: locationId,
      status: status || "present",
      in_time: inTimeISO,
      out_time: outTimeISO,
      logs,
      approved_by: userId,
      is_self_marked: false,
      confirmation_status: "pending",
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
        locationId: locationId || staffRow?.location_id || null,
        employeeUserId: staffRow?.user_id,
        staffName,
        markerName: actorName,
        dateLabel: date,
        status: status || "present",
      });
    } catch (notifErr) {
      console.error("notifyAttendanceMarkedByManager (tier3):", notifErr);
    }

    res.status(201).json({
      success: true,
      message: "Attendance marked successfully and sent for approval",
      attendance: data,
    });
  } catch (err) {
    console.error("Error in markAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to mark attendance", error: err.message });
  }
};

exports.approveAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { notes } = req.body;
    const locationId = await resolveManagerLocationId(req.user, companyId);

    const { data: attendance } = await queryOne(
      `SELECT a.*,
        json_build_object(
          'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
          'role', s.role, 'tier_level', s.tier_level, 'location_id', s.location_id, 'user_id', s.user_id
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );

    if (!attendance) return res.status(404).json({ success: false, message: "Attendance record not found" });
    if (!canTier3ManageStaff(attendance.staff, locationId)) {
      return res.status(403).json({
        success: false,
        message: "You can only approve attendance from Tier 4 and 5 staff at your location",
      });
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
      console.error("notifyAttendanceApproved (tier3):", notifErr);
    }

    res.json({ success: true, message: "Attendance approved successfully", attendance: data });
  } catch (err) {
    console.error("Error in approveAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to approve attendance", error: err.message });
  }
};

exports.rejectAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { reason } = req.body;
    const reasonTrim = String(reason || "").trim();
    const locationId = await resolveManagerLocationId(req.user, companyId);

    if (!reasonTrim) {
      return res.status(400).json({
        success: false,
        message: "Notes are required to reject attendance",
      });
    }

    const { data: existing, error: fetchError } = await queryOne(
      `SELECT a.*,
        json_build_object(
          'tier_level', s.tier_level, 'location_id', s.location_id, 'user_id', s.user_id
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.id = $1 AND a.company_id = $2`,
      [id, companyId]
    );

    if (fetchError) throw fetchError;
    if (!existing || !canTier3ManageStaff(existing.staff, locationId)) {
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
      console.error("notifyAttendanceRejected (tier3):", notifErr);
    }

    res.json({ success: true, message: "Attendance rejected successfully", attendance: data });
  } catch (err) {
    console.error("Error in rejectAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to reject attendance", error: err.message });
  }
};

exports.markOwnAttendance = (req, res) => markOwnAttendanceTier345(req, res);

exports.getAttendanceStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const statsFilter = buildStatsFilterSql(req.query, 3);
    const timeClause = statsFilter.clause.replace(/\bin_time\b/g, "a.in_time");

    const { data, error } = await query(
      `SELECT a.*,
        json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.company_id = $1 AND a.location_id = $2 AND ${timeClause}`,
      [companyId, locationId, ...statsFilter.params]
    );

    if (error) throw error;

    const dataList = data || [];
    res.json({
      success: true,
      stats: {
        total_records: dataList.length,
        by_status: {
          present: dataList.filter((a) => a.status === "present").length,
          absent: dataList.filter((a) => a.status === "absent").length,
          late: dataList.filter((a) => a.status === "late").length,
          on_leave: dataList.filter((a) => a.status === "on_leave").length,
          half_day: dataList.filter((a) => a.status === "half_day").length,
        },
        by_confirmation: {
          pending: dataList.filter((a) => a.confirmation_status === "pending").length,
          approved: dataList.filter((a) => a.confirmation_status === "approved").length,
          rejected: dataList.filter((a) => a.confirmation_status === "rejected").length,
        },
        attendance_rate:
          dataList.length > 0
            ? ((dataList.filter((a) => a.status === "present").length / dataList.length) * 100).toFixed(2)
            : 0,
        unique_staff: new Set(dataList.map((a) => a.employee_id)).size,
      },
      stats_for_date: statsFilter.statsForDate,
    });
  } catch (err) {
    console.error("Error in getAttendanceStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance statistics", error: err.message });
  }
};

exports.updateAttendance = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const { data: existing, error: fetchError } = await queryOne(
      `SELECT * FROM attendance WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, companyId, locationId]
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
    dbUpdates.updated_at = new Date().toISOString();

    const { data, error } = await updateOne(
      "attendance",
      dbUpdates,
      "id = $1 AND company_id = $2 AND location_id = $3",
      [id, companyId, locationId]
    );

    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Attendance record not found" });

    res.json({ success: true, message: "Attendance updated successfully", attendance: data });
  } catch (err) {
    console.error("Error in updateAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to update attendance", error: err.message });
  }
};

exports.checkAndNotifyAttendance = (req, res) => checkAndNotifyAttendanceTier345(req, res);

const {
  markOwnLeaveAbsentee,
  getOwnLeaveAbsentee,
  cancelOwnLeaveAbsentee,
} = require("../../utils/ownLeaveAbsentee");

exports.markOwnLeaveAbsentee = markOwnLeaveAbsentee;
exports.getOwnLeaveAbsentee = getOwnLeaveAbsentee;
exports.cancelOwnLeaveAbsentee = cancelOwnLeaveAbsentee;
