const { query, queryOne } = require("../../utils/pg");
const { fetchUpsellMetrics } = require("../../utils/upsellMetrics");

// 📌 Get performance data for user's location only
exports.getPerformance = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { staff_id, start_date, end_date } = req.query;

    const startDate = start_date || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const endDate = end_date || new Date().toISOString();

    const parts = ["s.company_id = $1", "s.location_id = $2"];
    const params = [companyId, locationId];
    if (staff_id) {
      params.push(staff_id);
      parts.push(`s.id = $${params.length}`);
    }

    const { data: staff, error } = await query(
      `SELECT s.id, s.first_name, s.last_name, s.role,
        COALESCE(
          (SELECT json_agg(json_build_object(
            'id', j.id, 'status', j.status, 'total_amount', j.total_amount, 'created_at', j.created_at
          ))
          FROM jobs j
          WHERE j.staff_id = s.id AND j.company_id = s.company_id AND j.location_id = s.location_id),
          '[]'::json
        ) AS jobs,
        COALESCE(
            (SELECT json_agg(json_build_object('id', a.id, 'status', a.status, 'date', a.in_time))
          FROM attendance a
          WHERE a.employee_id = s.id AND a.company_id = s.company_id),
          '[]'::json
        ) AS attendance
       FROM staff s
       WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const performanceData = (staff || []).map((member) => {
      const jobs = member.jobs || [];
      const attendance = member.attendance || [];

      const recentJobs = jobs.filter(
        (job) =>
          new Date(job.created_at) >= new Date(startDate) &&
          new Date(job.created_at) <= new Date(endDate)
      );

      const recentAttendance = attendance.filter(
        (att) =>
          new Date(att.date) >= new Date(startDate) &&
          new Date(att.date) <= new Date(endDate)
      );

      return {
        staff_id: member.id,
        name: `${member.first_name} ${member.last_name}`,
        role: member.role,
        jobs_completed: recentJobs.filter((job) => job.status === "completed").length,
        total_jobs: recentJobs.length,
        total_revenue: recentJobs.reduce((sum, job) => sum + (parseFloat(job.total_amount) || 0), 0),
        attendance_rate:
          recentAttendance.length > 0
            ? (
                (recentAttendance.filter((att) => att.status === "present").length /
                  recentAttendance.length) *
                100
              ).toFixed(2)
            : 0,
        performance_score: calculatePerformanceScore(recentJobs, recentAttendance),
      };
    });

    let upsell_metrics = {
      upsell_total_lines: 0,
      upsell_total_revenue: 0,
      upsell_by_staff: [],
    };
    try {
      upsell_metrics = await fetchUpsellMetrics(null, req, {
        startDate,
        endDate,
        locationId,
      });
    } catch (e) {
      console.error("tier3 upsell_metrics:", e.message);
    }

    res.json({
      success: true,
      performance: performanceData,
      upsell_metrics,
    });
  } catch (err) {
    console.error("Error in getPerformance:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch performance data",
      error: err.message,
    });
  }
};

// 📌 Get staff performance summary (location-restricted)
exports.getStaffPerformance = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { staff_id, start_date, end_date } = req.query;

    if (!staff_id) {
      return res.status(400).json({
        success: false,
        message: "staff_id is required",
      });
    }

    const { data: staff } = await queryOne(
      `SELECT id, location_id FROM staff
       WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [staff_id, companyId, locationId]
    );

    if (!staff) {
      return res.status(403).json({
        success: false,
        message: "Staff member not found in your location",
      });
    }

    const startDate = start_date || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const endDate = end_date || new Date().toISOString();

    const { data: jobs, error: jobsError } = await query(
      `SELECT status, total_amount, created_at FROM jobs
       WHERE company_id = $1 AND staff_id = $2 AND location_id = $3
         AND created_at >= $4 AND created_at <= $5`,
      [companyId, staff_id, locationId, startDate, endDate]
    );

    if (jobsError) throw jobsError;

    const { data: attendance, error: attendanceError } = await query(
      `SELECT status, in_time AS date FROM attendance
       WHERE company_id = $1 AND employee_id = $2 AND location_id = $3
         AND in_time >= $4 AND in_time <= $5`,
      [companyId, staff_id, locationId, startDate, endDate]
    );

    if (attendanceError) throw attendanceError;

    const summary = {
      staff_id,
      period: { start_date: startDate, end_date: endDate },
      jobs: {
        total: jobs.length,
        completed: jobs.filter((job) => job.status === "completed").length,
        pending: jobs.filter((job) => job.status === "pending").length,
        total_revenue: jobs.reduce((sum, job) => sum + (parseFloat(job.total_amount) || 0), 0),
      },
      attendance: {
        total_days: attendance.length,
        present: attendance.filter((att) => att.status === "present").length,
        absent: attendance.filter((att) => att.status === "absent").length,
        attendance_rate:
          attendance.length > 0
            ? (
                (attendance.filter((att) => att.status === "present").length / attendance.length) *
                100
              ).toFixed(2)
            : 0,
      },
      performance_score: calculatePerformanceScore(jobs, attendance),
    };

    res.json({
      success: true,
      summary,
    });
  } catch (err) {
    console.error("Error in getStaffPerformance:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch staff performance",
      error: err.message,
    });
  }
};

function calculatePerformanceScore(jobs, attendance) {
  const jobScore =
    jobs.length > 0
      ? (jobs.filter((job) => job.status === "completed").length / jobs.length) * 50
      : 0;

  const attendanceScore =
    attendance.length > 0
      ? (attendance.filter((att) => att.status === "present").length / attendance.length) * 50
      : 0;

  return Math.round(jobScore + attendanceScore);
}
