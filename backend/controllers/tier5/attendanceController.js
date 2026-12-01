const { query } = require("../../utils/pg");
const { buildInTimeFilterSql } = require("../../utils/attendanceDayFilter");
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
      return res.status(400).json({
        success: false,
        message: "Staff record not found for this user",
      });
    }

    const timeFilter = buildInTimeFilterSql(req.query, 3);
    let sql = `SELECT ${ATTENDANCE_EMBED_SQL}
      FROM attendance a
      LEFT JOIN staff s ON s.id = a.employee_id
      LEFT JOIN locations l ON l.id = a.location_id
      WHERE a.company_id = $1 AND a.employee_id = $2 AND ${timeFilter.clause}`;
    const params = [companyId, staff.id, ...timeFilter.params];
    let idx = timeFilter.nextIndex;

    if (status) {
      sql += ` AND a.status = $${idx++}`;
      params.push(status);
    }
    sql += ` ORDER BY a.in_time DESC`;

    const { data, error } = await query(sql, params);

    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      attendance: data || [],
    });
  } catch (err) {
    console.error("Error in getOwnattendance:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch attendance records",
      error: err.message,
    });
  }
};

exports.getTodayAttendance = (req, res) => getTodayAttendanceTier345(req, res);

exports.markOwnAttendance = (req, res) => markOwnAttendanceTier345(req, res);

exports.getAttendanceSummary = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date } = req.query;

    const { staff, staffError } = await resolveStaffForAttendance(null, req);

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: "Staff record not found for this user",
      });
    }

    const staffId = staff.id;
    let sql = `SELECT * FROM attendance WHERE company_id = $1 AND employee_id = $2`;
    const params = [companyId, staffId];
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
    const summary = {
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
      pending_approval: list.filter((a) => a.confirmation_status === "pending").length,
      approved: list.filter((a) => a.confirmation_status === "approved").length,
      rejected: list.filter((a) => a.confirmation_status === "rejected").length,
    };

    res.json({
      success: true,
      summary,
    });
  } catch (err) {
    console.error("Error in getattendanceSummary:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch attendance summary",
      error: err.message,
    });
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
