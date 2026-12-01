const { query, queryOne, updateOne } = require("../../utils/pg");
const { buildInTimeFilterSql, buildStatsFilterSql } = require("../../utils/attendanceDayFilter");
const {
  getTodayAttendanceTier345,
  markOwnAttendanceTier345,
  checkAndNotifyAttendanceTier345,
  resolveStaffForAttendance,
} = require("../../utils/tier345OwnAttendance");

const ATTENDANCE_EMBED_SQL = `
  a.*,
  json_build_object(
    'id', s.id, 'first_name', s.first_name, 'last_name', s.last_name,
    'role', s.role, 'tier_level', s.tier_level
  ) AS staff,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

exports.getOwnAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status } = req.query;

    const { staff, staffError } = await resolveStaffForAttendance(null, req);
    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: 'Staff record not found for this user' });
    }

    const timeFilter = buildInTimeFilterSql(req.query, 3);
    let sql = `SELECT ${ATTENDANCE_EMBED_SQL}
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      LEFT JOIN locations l ON l.id = a.location_id
      WHERE a.company_id = $1 AND a.employee_id = $2 AND ${timeFilter.clause}`;
    const params = [companyId, staff.id, ...timeFilter.params];
    let idx = timeFilter.nextIndex;

    if (status) { sql += ` AND a.status = $${idx++}`; params.push(status); }
    sql += ` ORDER BY a.in_time DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({ success: true, count: (data || []).length, attendance: data || [] });
  } catch (err) {
    console.error("Error in getOwnAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance records", error: err.message });
  }
};

exports.getTodayAttendance = (req, res) => getTodayAttendanceTier345(req, res);
exports.markOwnAttendance = (req, res) => markOwnAttendanceTier345(req, res);

exports.getAllAttendance = async (req, res) => {
  try {
    const { staff_id, location_id, status } = req.query;
    const targetCompanyId = req.user.companyId;
    const targetLocationId = location_id || req.user.locationId;

    const { data: currentStaff, error: currentStaffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [req.user.id, targetCompanyId]
    );
    if (currentStaffError || !currentStaff) {
      return res.status(400).json({ success: false, message: 'Staff record not found for this user' });
    }
    const currentUserStaffId = currentStaff.id;

    let staffSql = `SELECT id, first_name, last_name, role, status, location_id, tier_level
      FROM staff WHERE company_id = $1 AND status = 'active'
        AND (id = $2 OR tier_level = 5)`;
    const staffParams = [targetCompanyId, currentUserStaffId];
    let sidx = 3;
    if (targetLocationId) { staffSql += ` AND location_id = $${sidx++}`; staffParams.push(targetLocationId); }
    if (staff_id) { staffSql += ` AND id = $${sidx++}`; staffParams.push(staff_id); }
    staffSql += ` ORDER BY first_name ASC`;

    const { data: allStaff, error: allStaffError } = await query(staffSql, staffParams);
    if (allStaffError) throw allStaffError;

    const staffIds = (allStaff || []).map(s => s.id);
    if (staffIds.length === 0) {
      return res.status(200).json({ success: true, attendance: [] });
    }

    const timeFilter = buildInTimeFilterSql(req.query, 3);
    let sql = `SELECT ${ATTENDANCE_EMBED_SQL}
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      LEFT JOIN locations l ON l.id = a.location_id
      WHERE a.company_id = $1 AND a.employee_id = ANY($2::int[]) AND ${timeFilter.clause}`;
    const params = [targetCompanyId, staffIds, ...timeFilter.params];
    let idx = timeFilter.nextIndex;

    if (targetLocationId) { sql += ` AND a.location_id = $${idx++}`; params.push(targetLocationId); }
    if (status) { sql += ` AND a.status = $${idx++}`; params.push(status); }
    sql += ` ORDER BY a.in_time DESC`;

    const { data: attendanceRecords, error } = await query(sql, params);
    if (error) throw error;

    res.status(200).json({ success: true, attendance: attendanceRecords || [] });
  } catch (err) {
    console.error("Error in getAllAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance records", error: err.message });
  }
};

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
    res.status(500).json({ success: false, message: "Failed to fetch pending attendance records", error: err.message });
  }
};

exports.getAttendanceStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { location_id } = req.query;
    const targetLocationId = location_id || locationId;

    const { data: currentStaff } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [req.user.id, companyId]
    );
    const currentUserStaffId = currentStaff?.id;

    let staffSql = `SELECT id, tier_level FROM staff WHERE company_id = $1 AND status = 'active'`;
    const staffParams = [companyId];
    if (targetLocationId) { staffSql += ` AND location_id = $2`; staffParams.push(targetLocationId); }

    const { data: staffList, error: staffErr } = await query(staffSql, staffParams);
    if (staffErr) throw staffErr;

    const allowedStaffIds = (staffList || [])
      .filter(s => s.id === currentUserStaffId || s.tier_level === 5)
      .map(s => s.id);

    if (allowedStaffIds.length === 0) {
      return res.json({
        success: true,
        stats: { total_records: 0, by_status: { present: 0, absent: 0, late: 0, on_leave: 0, half_day: 0 }, attendance_rate: 0, unique_staff: 0 }
      });
    }

    const statsFilter = buildStatsFilterSql(req.query, 3);
    let sql = `SELECT * FROM attendance
      WHERE company_id = $1 AND employee_id = ANY($2::int[]) AND ${statsFilter.clause}`;
    const params = [companyId, allowedStaffIds, ...statsFilter.params];
    let idx = statsFilter.nextIndex;
    if (targetLocationId) { sql += ` AND location_id = $${idx++}`; params.push(targetLocationId); }

    const { data, error } = await query(sql, params);
    if (error) throw error;

    const dataList = data || [];
    res.json({
      success: true,
      stats: {
        total_records: dataList.length,
        by_status: {
          present: dataList.filter(a => a.status === 'present').length,
          absent: dataList.filter(a => a.status === 'absent').length,
          late: dataList.filter(a => a.status === 'late').length,
          on_leave: dataList.filter(a => a.status === 'on_leave').length,
          half_day: dataList.filter(a => a.status === 'half_day').length
        },
        attendance_rate: dataList.length > 0 ? ((dataList.filter(a => a.status === 'present').length / dataList.length) * 100).toFixed(2) : 0,
        unique_staff: [...new Set(dataList.map(a => a.employee_id))].length
      },
      stats_for_date: statsFilter.statsForDate,
    });
  } catch (err) {
    console.error("Error in getAttendanceStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance statistics", error: err.message });
  }
};

exports.approveAttendance = async (req, res) => {
  try {
    const { companyId, id: userId } = req.user;
    const { id } = req.params;
    const { notes } = req.body;

    const { data, error } = await updateOne(
      "attendance",
      { confirmation_status: 'approved', approved_by: userId, logs: notes ? { approval_notes: notes } : null, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;
    res.json({ success: true, message: 'Attendance approved successfully', attendance: data });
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

    const { data, error } = await updateOne(
      "attendance",
      { confirmation_status: 'rejected', approved_by: userId, edit_reason: reason, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;
    res.json({ success: true, message: 'Attendance rejected successfully', attendance: data });
  } catch (err) {
    console.error("Error in rejectAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to reject attendance", error: err.message });
  }
};

exports.updateAttendance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    const dbUpdates = {};
    if (updates.staff_id) dbUpdates.employee_id = updates.staff_id;
    if (updates.status) dbUpdates.status = updates.status;
    if (updates.check_in_time) dbUpdates.in_time = updates.check_in_time;
    if (updates.check_out_time) dbUpdates.out_time = updates.check_out_time;
    if (updates.location_id) dbUpdates.location_id = updates.location_id;
    if (updates.notes) dbUpdates.logs = { notes: updates.notes };
    if (updates.local_in_time) dbUpdates.local_in_time = updates.local_in_time;
    if (updates.local_out_time) dbUpdates.local_out_time = updates.local_out_time;

    const { data, error } = await updateOne(
      "attendance",
      { ...dbUpdates, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );
    if (error) throw error;
    res.json({ success: true, message: 'Attendance updated successfully', attendance: data });
  } catch (err) {
    console.error("Error in updateAttendance:", err);
    res.status(500).json({ success: false, message: "Failed to update attendance", error: err.message });
  }
};

exports.getAttendanceSummary = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date } = req.query;

    const { staff, staffError } = await resolveStaffForAttendance(null, req);
    if (staffError || !staff) return res.status(400).json({ success: false, message: 'Staff record not found for this user' });

    let sql = `SELECT * FROM attendance WHERE company_id = $1 AND employee_id = $2`;
    const params = [companyId, staff.id];
    let idx = 3;
    if (start_date) { sql += ` AND in_time >= $${idx++}`; params.push(new Date(start_date + 'T00:00:00.000Z').toISOString()); }
    if (end_date) { sql += ` AND in_time <= $${idx++}`; params.push(new Date(end_date + 'T23:59:59.999Z').toISOString()); }

    const { data, error } = await query(sql, params);
    if (error) throw error;

    const list = data || [];
    res.json({
      success: true,
      summary: {
        total_days: list.length,
        present: list.filter(a => a.status === 'present').length,
        absent: list.filter(a => a.status === 'absent').length,
        late: list.filter(a => a.status === 'late').length,
        on_leave: list.filter(a => a.status === 'on_leave').length,
        half_day: list.filter(a => a.status === 'half_day').length,
        attendance_rate: list.length > 0 ? ((list.filter(a => a.status === 'present').length / list.length) * 100).toFixed(2) : 0,
        pending_approval: list.filter(a => a.confirmation_status === 'pending').length,
        approved: list.filter(a => a.confirmation_status === 'approved').length,
        rejected: list.filter(a => a.confirmation_status === 'rejected').length
      }
    });
  } catch (err) {
    console.error("Error in getAttendanceSummary:", err);
    res.status(500).json({ success: false, message: "Failed to fetch attendance summary", error: err.message });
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
