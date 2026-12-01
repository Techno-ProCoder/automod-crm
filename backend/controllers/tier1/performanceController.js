const { query, queryOne, insert, updateOne } = require("../../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");
const { fetchUpsellMetrics } = require("../../utils/upsellMetrics");

exports.getPerformanceStats = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { start_date, end_date, location_id } = req.query;

    let jobsSql = `SELECT id, status, created_at, completed_at, assigned_staff_ids, location_id
      FROM jobs WHERE company_id = $1`;
    const jobsParams = [companyId];
    const jobParts = [];
    appendSqlLocationScope(jobParts, jobsParams, req.user);
    if (start_date) {
      jobsParams.push(start_date);
      jobParts.push(`created_at >= $${jobsParams.length}`);
    }
    if (end_date) {
      jobsParams.push(end_date);
      jobParts.push(`created_at <= $${jobsParams.length}`);
    }
    if (location_id && !isFranchiseScoped(req.user)) {
      jobsParams.push(location_id);
      jobParts.push(`location_id = $${jobsParams.length}`);
    }
    if (jobParts.length) jobsSql += ` AND ${jobParts.join(" AND ")}`;

    const { data: jobs, error: jobsError } = await query(jobsSql, jobsParams);
    if (jobsError) throw jobsError;

    let evalSql = `SELECT e.*,
      json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name) AS staff,
      json_build_object('id', j.id, 'job_title', COALESCE(j.job_code, j.human_code)) AS jobs
      FROM evaluation e
      LEFT JOIN staff s ON s.id = e.employee_id
      LEFT JOIN jobs j ON j.id = e.job_id
      WHERE e.company_id = $1`;
    const evalParams = [companyId];
    const evalParts = [];
    appendSqlLocationScope(evalParts, evalParams, req.user, "location_id", "e");
    if (evalParts.length) evalSql += ` AND ${evalParts.join(" AND ")}`;

    const { data: evaluations, error: evalError } = await query(evalSql, evalParams);
    if (evalError) throw evalError;

    const completedJobs = (jobs || []).filter((job) => job.status === "completed");
    const totalJobs = (jobs || []).length;
    const avgJobTime = completedJobs.length > 0
      ? completedJobs.reduce((sum, job) => {
          if (job.completed_at && job.created_at) {
            const duration = new Date(job.completed_at) - new Date(job.created_at);
            return sum + duration / (1000 * 60);
          }
          return sum;
        }, 0) / completedJobs.length
      : 0;

    const allStaffIds = new Set();
    completedJobs.forEach((job) => {
      if (job.assigned_staff_ids && Array.isArray(job.assigned_staff_ids)) {
        job.assigned_staff_ids.forEach((staffId) => allStaffIds.add(staffId));
      }
    });

    const staffIdArr = Array.from(allStaffIds);
    const { data: staffData, error: staffError } = staffIdArr.length
      ? await query(
          `SELECT id, first_name, last_name, tier_level FROM staff
           WHERE id = ANY($1::int[]) AND company_id = $2`,
          [staffIdArr, companyId]
        )
      : { data: [], error: null };
    if (staffError) throw staffError;

    const staffMap = {};
    (staffData || []).forEach((staff) => { staffMap[staff.id] = staff; });

    const staffStats = {};
    completedJobs.forEach((job) => {
      if (job.assigned_staff_ids && Array.isArray(job.assigned_staff_ids)) {
        job.assigned_staff_ids.forEach((staffId) => {
          if (staffMap[staffId]) {
            if (!staffStats[staffId]) {
              staffStats[staffId] = {
                staff_id: staffId,
                name: `${staffMap[staffId].first_name} ${staffMap[staffId].last_name}`,
                tier_level: staffMap[staffId].tier_level,
                jobs_completed: 0,
                total_time: 0,
                avg_quality_score: 0,
                evaluations: [],
              };
            }
            staffStats[staffId].jobs_completed += 1;
            if (job.completed_at && job.created_at) {
              const duration = new Date(job.completed_at) - new Date(job.created_at);
              staffStats[staffId].total_time += duration / (1000 * 60);
            }
          }
        });
      }
    });

    (evaluations || []).forEach((evalRow) => {
      if (staffStats[evalRow.employee_id]) {
        staffStats[evalRow.employee_id].evaluations.push(evalRow);
        const scores = [
          evalRow.work_performance, evalRow.work_quality, evalRow.skills, evalRow.knowledge,
          evalRow.attendance, evalRow.punctuality, evalRow.honesty, evalRow.initiative, evalRow.attitude,
        ].filter((score) => score > 0);
        if (scores.length > 0) {
          staffStats[evalRow.employee_id].avg_quality_score = scores.reduce((sum, score) => sum + score, 0) / scores.length;
        }
      }
    });

    Object.values(staffStats).forEach((staff) => {
      staff.avg_job_time = staff.jobs_completed > 0 ? (staff.total_time / staff.jobs_completed).toFixed(1) : 0;
      staff.quality_percentage = (staff.avg_quality_score * 20).toFixed(1);
    });

    const leaderboard = Object.values(staffStats)
      .sort((a, b) => {
        if (b.jobs_completed !== a.jobs_completed) return b.jobs_completed - a.jobs_completed;
        return parseFloat(b.quality_percentage) - parseFloat(a.quality_percentage);
      })
      .slice(0, 10);

    const stats = {
      total_jobs: totalJobs,
      completed_jobs: completedJobs.length,
      completion_rate: totalJobs > 0 ? ((completedJobs.length / totalJobs) * 100).toFixed(1) : 0,
      avg_job_time: avgJobTime.toFixed(1),
      ideal_job_time: 40,
      reimage_rate: 8,
      quality_score: leaderboard.length > 0
        ? (leaderboard.reduce((sum, staff) => sum + parseFloat(staff.quality_percentage), 0) / leaderboard.length).toFixed(1)
        : 0,
    };

    let invoiceLocationId = null;
    if (isFranchiseScoped(req.user)) invoiceLocationId = req.user.locationId;
    else if (location_id) invoiceLocationId = location_id;

    let upsell_metrics = { upsell_total_lines: 0, upsell_total_revenue: 0, upsell_by_staff: [] };
    try {
      upsell_metrics = await fetchUpsellMetrics(null, req, {
        startDate: start_date,
        endDate: end_date,
        locationId: invoiceLocationId,
      });
    } catch (e) {
      console.error("upsell_metrics (non-fatal):", e.message);
    }

    res.json({ success: true, stats, leaderboard, upsell_metrics });
  } catch (err) {
    console.error("Error in getPerformanceStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch performance statistics", error: err.message });
  }
};

exports.getJobsForEvaluation = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status = "completed" } = req.query;

    const { data: jobs, error } = await query(
      `SELECT id, COALESCE(job_code, human_code) AS job_title, status, created_at, completed_at, assigned_staff_ids
       FROM jobs WHERE company_id = $1 AND status = $2
       ORDER BY completed_at DESC`,
      [companyId, status]
    );
    if (error) throw error;

    const allStaffIds = new Set();
    (jobs || []).forEach((job) => {
      if (job.assigned_staff_ids && Array.isArray(job.assigned_staff_ids)) {
        job.assigned_staff_ids.forEach((staffId) => allStaffIds.add(staffId));
      }
    });

    const staffIdArr = Array.from(allStaffIds);
    const { data: staffData, error: staffError } = staffIdArr.length
      ? await query(
          `SELECT id, first_name, last_name FROM staff WHERE id = ANY($1::int[]) AND company_id = $2`,
          [staffIdArr, companyId]
        )
      : { data: [], error: null };
    if (staffError) throw staffError;

    const staffMap = {};
    (staffData || []).forEach((staff) => { staffMap[staff.id] = staff; });

    const jobIds = (jobs || []).map((job) => job.id);
    const { data: evaluations, error: evalError } = jobIds.length
      ? await query(
          `SELECT * FROM evaluation WHERE job_id = ANY($1::int[]) AND company_id = $2`,
          [jobIds, companyId]
        )
      : { data: [], error: null };
    if (evalError) throw evalError;

    const evaluationMap = {};
    (evaluations || []).forEach((evalRow) => { evaluationMap[evalRow.job_id] = evalRow; });

    const jobsWithEvaluation = (jobs || []).map((job) => {
      const staffInfo = job.assigned_staff_ids && Array.isArray(job.assigned_staff_ids)
        ? job.assigned_staff_ids.map((staffId) => staffMap[staffId]).filter(Boolean)
        : [];
      return {
        ...job,
        employee: job.assigned_staff_ids && job.assigned_staff_ids.length > 0 ? job.assigned_staff_ids[0] : null,
        staff_names: staffInfo.map((s) => `${s.first_name} ${s.last_name}`).join(", "),
        has_evaluation: !!evaluationMap[job.id],
        evaluation: evaluationMap[job.id] || null,
      };
    });

    res.json({ success: true, jobs: jobsWithEvaluation });
  } catch (err) {
    console.error("Error in getJobsForEvaluation:", err);
    res.status(500).json({ success: false, message: "Failed to fetch jobs for evaluation", error: err.message });
  }
};

exports.submitEvaluation = async (req, res) => {
  try {
    const { companyId, id: evaluatorId } = req.user;
    const { job_id, staff_id, evaluation_data } = req.body;

    if (!job_id || !staff_id || !evaluation_data) {
      return res.status(400).json({ success: false, message: "Missing required fields: job_id, staff_id, evaluation_data" });
    }

    const { data: existingEval } = await queryOne(
      `SELECT id FROM evaluation WHERE job_id = $1 AND employee_id = $2`,
      [job_id, staff_id]
    );

    const evaluationPayload = {
      company_id: companyId,
      job_id,
      employee_id: staff_id,
      reviewed_by: evaluatorId,
      work_performance: evaluation_data.workPerformance || 0,
      work_quality: evaluation_data.workQuality || 0,
      skills: evaluation_data.skills || 0,
      knowledge: evaluation_data.knowledge || 0,
      attendance: evaluation_data.attendance || 0,
      punctuality: evaluation_data.punctuality || 0,
      honesty: evaluation_data.honesty || 0,
      initiative: evaluation_data.initiative || 0,
      attitude: evaluation_data.attitude || 0,
      creativity: evaluation_data.creativity || 0,
      dependability: evaluation_data.dependability || 0,
      productivity: evaluation_data.productivity || 0,
      managerial_skills: evaluation_data.managerialSkills || 0,
      interpersonal_skills: evaluation_data.interpersonalSkills || 0,
      communication_skills: evaluation_data.communicationSkills || 0,
      ability_to_lead: evaluation_data.abilityToLead || 0,
      ability_to_follow: evaluation_data.abilityToFollow || 0,
      ability_to_work_in_groups: evaluation_data.abilityToWorkInGroups || 0,
      ability_to_learn: evaluation_data.abilityToSetGoals || 0,
      ability_to_multitask: evaluation_data.abilityToMultitask || 0,
      ability_to_work_on_deadline: evaluation_data.abilityToWorkOnDeadline || 0,
      reviewer_comments: evaluation_data.reviewerComments || "",
      employee_comments: evaluation_data.employeeComments || "",
      evaluation_date: new Date().toISOString().split("T")[0],
    };

    let result;
    if (existingEval) {
      const { data, error } = await updateOne("evaluation", evaluationPayload, "id = $1", [existingEval.id]);
      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await insert("evaluation", evaluationPayload);
      if (error) throw error;
      result = data;
    }

    res.json({ success: true, message: "Performance evaluation submitted successfully", evaluation: result });
  } catch (err) {
    console.error("Error in submitEvaluation:", err);
    res.status(500).json({ success: false, message: "Failed to submit evaluation", error: err.message });
  }
};

exports.getStaffPerformance = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { staff_id, start_date, end_date } = req.query;

    if (!staff_id) {
      return res.status(400).json({ success: false, message: "staff_id is required" });
    }

    let sql = `SELECT e.*,
      json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name) AS staff,
      json_build_object('id', j.id, 'job_title', j.job_title, 'created_at', j.created_at) AS jobs
      FROM evaluation e
      LEFT JOIN staff s ON s.id = e.employee_id
      LEFT JOIN jobs j ON j.id = e.job_id
      WHERE e.company_id = $1 AND e.employee_id = $2`;
    const params = [companyId, staff_id];
    let idx = 3;
    if (start_date) {
      sql += ` AND e.created_at >= $${idx++}`;
      params.push(start_date);
    }
    if (end_date) {
      sql += ` AND e.created_at <= $${idx++}`;
      params.push(end_date);
    }
    sql += ` ORDER BY e.created_at DESC`;

    const { data: evaluations, error } = await query(sql, params);
    if (error) throw error;

    const scoreFields = [
      "work_performance", "work_quality", "skills", "knowledge",
      "attendance", "punctuality", "honesty",
      "initiative", "attitude", "creativity", "dependability",
      "productivity", "managerial_skills", "interpersonal_skills",
      "communication_skills", "ability_to_lead", "ability_to_follow",
      "ability_to_work_in_groups", "ability_to_learn",
      "ability_to_multitask", "ability_to_work_on_deadline",
    ];

    const avgScores = {};
    scoreFields.forEach((field) => {
      const scores = (evaluations || []).map((evalRow) => evalRow[field]).filter((score) => score > 0);
      avgScores[field] = scores.length > 0
        ? (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2)
        : 0;
    });

    const overallScores = (evaluations || []).map((evalRow) => {
      const scores = scoreFields.map((field) => evalRow[field]).filter((score) => score > 0);
      return scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
    });

    const overallAverage = overallScores.length > 0
      ? (overallScores.reduce((sum, score) => sum + score, 0) / overallScores.length).toFixed(2)
      : 0;

    res.json({
      success: true,
      staff_performance: {
        evaluations,
        average_scores: avgScores,
        overall_average: overallAverage,
        total_evaluations: (evaluations || []).length,
      },
    });
  } catch (err) {
    console.error("Error in getStaffPerformance:", err);
    res.status(500).json({ success: false, message: "Failed to fetch staff performance", error: err.message });
  }
};
