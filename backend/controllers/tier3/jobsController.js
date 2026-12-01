const { query, queryOne, queryMaybeOne, insert, updateOne, remove } = require("../../utils/pg");
const {
  syncJobStepAssignmentsFromStages,
  sanitizeStagesForStorage,
} = require("../../utils/syncJobStepAssignments");
const {
  assertNoInactiveStaffInJobStages,
  filterActiveStaffIds,
} = require("../../utils/staffEmploymentStatus");

const JOB_LIST_SELECT = `
  j.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS customers,
  json_build_object('id', v.id, 'make', v.model, 'model', v.model, 'year', v.year, 'license_plate', v.plate) AS vehicles,
  json_build_object('id', b.id, 'name', b.name, 'bay_number', b.bay_number) AS bays,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations,
  json_build_object('id', st.id, 'first_name', st.first_name, 'last_name', st.last_name, 'role', st.role) AS staff`;

const JOB_LIST_FROM = `
  FROM jobs j
  LEFT JOIN customers c ON c.id = j.customer_id
  LEFT JOIN vehicles v ON v.id = j.vehicle_id
  LEFT JOIN bays b ON b.id = j.bay_id
  LEFT JOIN locations l ON l.id = j.location_id
  LEFT JOIN staff st ON st.id = j.staff_id`;

const JOB_DETAIL_SELECT = `
  j.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'address', c.address) AS customers,
  json_build_object('id', v.id, 'make', v.model, 'model', v.model, 'year', v.year, 'license_plate', v.plate, 'vin', v.vin) AS vehicles,
  json_build_object('id', b.id, 'name', b.name, 'bay_number', b.bay_number) AS bays,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations,
  json_build_object('id', st.id, 'first_name', st.first_name, 'last_name', st.last_name, 'role', st.role) AS staff,
  COALESCE(
    (SELECT json_agg(ji.*) FROM job_items ji WHERE ji.job_id = j.id),
    '[]'::json
  ) AS job_items`;

// 📌 Get all jobs for user's location only
exports.getAllJobs = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { status, priority, customer_id, bay_id, start_date, end_date } = req.query;

    let sql = `SELECT ${JOB_LIST_SELECT} ${JOB_LIST_FROM}
      WHERE j.company_id = $1 AND j.location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;

    if (status) { sql += ` AND j.status = $${idx++}`; params.push(status); }
    if (priority) { sql += ` AND j.priority = $${idx++}`; params.push(priority); }
    if (customer_id) { sql += ` AND j.customer_id = $${idx++}`; params.push(customer_id); }
    if (bay_id) { sql += ` AND j.bay_id = $${idx++}`; params.push(bay_id); }
    if (start_date) { sql += ` AND j.created_at >= $${idx++}`; params.push(start_date); }
    if (end_date) { sql += ` AND j.created_at <= $${idx++}`; params.push(end_date); }
    sql += ` ORDER BY j.created_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    res.json({
      success: true,
      count: (data || []).length,
      jobs: data || []
    });
  } catch (err) {
    console.error("Error in getAllJobs:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch jobs",
      error: err.message
    });
  }
};

// 📌 Get job by ID (location-restricted)
exports.getJobById = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${JOB_DETAIL_SELECT}
       FROM jobs j
       LEFT JOIN customers c ON c.id = j.customer_id
       LEFT JOIN vehicles v ON v.id = j.vehicle_id
       LEFT JOIN bays b ON b.id = j.bay_id
       LEFT JOIN locations l ON l.id = j.location_id
       LEFT JOIN staff st ON st.id = j.staff_id
       WHERE j.id = $1 AND j.company_id = $2 AND j.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    try {
      const {
        fetchStepAssignmentHistoryForJob,
        formatHistoryForApi,
      } = require('../../utils/jobEditStepAssignmentNotifications');
      const rawHist = await fetchStepAssignmentHistoryForJob(null, id);
      data.step_assignment_history = formatHistoryForApi(rawHist);
    } catch (histErr) {
      console.error('tier3 getJobById - step assignment history:', histErr);
      data.step_assignment_history = [];
    }

    res.json({
      success: true,
      job: data
    });
  } catch (err) {
    console.error("Error in getJobById:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch job",
      error: err.message
    });
  }
};

// 📌 Create new job (location-restricted)
exports.createJob = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const jobData = req.body;

    if (jobData.bay_id) {
      const { data: bay } = await queryOne(
        `SELECT id, location_id FROM bays WHERE id = $1 AND company_id = $2 AND location_id = $3`,
        [jobData.bay_id, companyId, locationId]
      );

      if (!bay) {
        return res.status(403).json({
          success: false,
          message: "Bay not found in your location"
        });
      }
    }

    const generateUniqueJobCode = async () => {
      const { data: existingJobs, error: queryError } = await query(
        `SELECT job_code FROM jobs
         WHERE company_id = $1 AND location_id = $2 AND job_code LIKE 'JOB-%'
         ORDER BY job_code DESC LIMIT 1`,
        [companyId, locationId]
      );

      let nextNumber = 1;
      if (!queryError && existingJobs && existingJobs.length > 0) {
        const lastJobCode = existingJobs[0].job_code;
        const match = lastJobCode.match(/^JOB-(\d+)$/);
        if (match) {
          nextNumber = parseInt(match[1], 10) + 1;
        }
      }

      return {
        job_code: `JOB-${String(nextNumber).padStart(6, '0')}`,
        seqNum: nextNumber
      };
    };

    let jobCodeInfo;
    if (!jobData.job_code) {
      try {
        jobCodeInfo = await generateUniqueJobCode();
        jobData.job_code = jobCodeInfo.job_code;
        console.log('Generated job_code for tier3:', jobData.job_code);
      } catch (err) {
        console.error('Error generating job code, using fallback:', err);
        const timestamp = Date.now();
        jobData.job_code = `JOB-${timestamp.toString().slice(-8).padStart(6, '0')}`;
      }
    }

    const MAX_RETRY_ATTEMPTS = 5;
    let jobDataResult = null;

    const { ensureCreationTimeInDetails } = require('../../utils/jobCreationTimer');
    const jobCreationTime = new Date().toISOString();
    jobData.details = ensureCreationTimeInDetails(jobData.details, jobCreationTime);

    try {
      if (Array.isArray(jobData.stages)) {
        await assertNoInactiveStaffInJobStages(companyId, jobData.stages);
      }
      if (Array.isArray(jobData.assigned_staff_ids)) {
        jobData.assigned_staff_ids = await filterActiveStaffIds(
          companyId,
          jobData.assigned_staff_ids
        );
      }
    } catch (validationErr) {
      if (validationErr.statusCode === 400) {
        return res.status(400).json({ success: false, message: validationErr.message });
      }
      throw validationErr;
    }

    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
      try {
        const { data, error } = await insert('jobs', {
          ...jobData,
          company_id: companyId,
          location_id: locationId,
          created_by: userId,
          status: jobData.status || 'pending'
        });

        if (error) throw error;
        jobDataResult = data;
        console.log(`✅ Tier3 job created successfully (attempt ${attempt}):`, data.id);
        break;
      } catch (insertError) {
        const errorCode = insertError.code || '';
        const errorMessage = insertError.message || '';
        const isDuplicateKeyError = errorCode === '23505' ||
          errorMessage.includes('duplicate key value violates unique constraint') ||
          errorMessage.includes('jobs_company_id_job_code_key');

        if (isDuplicateKeyError && attempt < MAX_RETRY_ATTEMPTS) {
          console.log(`⚠️  Duplicate job_code detected (attempt ${attempt}), generating new code...`);
          if (jobCodeInfo) {
            const newSeqNum = jobCodeInfo.seqNum + attempt;
            const newJobCode = `JOB-${String(newSeqNum).padStart(6, '0')}`;
            console.log(`Trying new job_code: ${newJobCode}`);
            jobData.job_code = newJobCode;
            jobCodeInfo.seqNum = newSeqNum;
            continue;
          } else {
            const timestamp = Date.now();
            const uniqueJobCode = `JOB-${timestamp.toString().slice(-8).padStart(6, '0')}`;
            console.log(`Using fallback unique job_code: ${uniqueJobCode}`);
            jobData.job_code = uniqueJobCode;
            continue;
          }
        } else {
          console.error(`Insert error (attempt ${attempt}):`, insertError);
          throw insertError;
        }
      }
    }

    if (!jobDataResult) {
      throw new Error('Failed to create job after maximum retry attempts');
    }

    res.status(201).json({
      success: true,
      message: "Job created successfully",
      job: jobDataResult
    });
  } catch (err) {
    console.error("Error in createJob:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create job",
      error: err.message
    });
  }
};

// 📌 Update job (location-restricted)
exports.updateJob = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;
    const updates = req.body;

    delete updates.location_id;

    const newStatus = (updates.status || '').toLowerCase();
    const isCompletingJob = newStatus === 'completed';
    let wasCompleted = false;
    if (isCompletingJob) {
      const { data: currentJob } = await queryOne(
        `SELECT status FROM jobs WHERE id = $1 AND company_id = $2 AND location_id = $3`,
        [id, companyId, locationId]
      );
      wasCompleted = (currentJob?.status || '').toLowerCase() === 'completed';
    }

    let previousStagesForNotify = null;
    if (Array.isArray(updates.stages)) {
      const { data: existingJob } = await queryMaybeOne(
        `SELECT stages FROM jobs WHERE id = $1 AND company_id = $2 AND location_id = $3`,
        [id, companyId, locationId]
      );
      previousStagesForNotify = existingJob?.stages;
      updates.stages = sanitizeStagesForStorage(updates.stages);
    }

    if (Array.isArray(updates.assigned_staff_ids)) {
      updates.assigned_staff_ids = updates.assigned_staff_ids
        .map((staffId) => {
          if (staffId === null || staffId === undefined) return null;
          const parsed = Number(String(staffId).trim());
          return Number.isInteger(parsed) ? parsed : null;
        })
        .filter((staffId) => staffId !== null);
    }

    try {
      if (Array.isArray(updates.stages)) {
        await assertNoInactiveStaffInJobStages(companyId, updates.stages);
      }
      if (Array.isArray(updates.assigned_staff_ids)) {
        updates.assigned_staff_ids = await filterActiveStaffIds(
          companyId,
          updates.assigned_staff_ids
        );
      }
    } catch (validationErr) {
      if (validationErr.statusCode === 400) {
        return res.status(400).json({ success: false, message: validationErr.message });
      }
      throw validationErr;
    }

    if (updates.bay_id) {
      const { data: bay } = await queryOne(
        `SELECT id, location_id FROM bays WHERE id = $1 AND company_id = $2 AND location_id = $3`,
        [updates.bay_id, companyId, locationId]
      );

      if (!bay) {
        return res.status(403).json({
          success: false,
          message: "Bay not found in your location"
        });
      }
    }

    const { data, error } = await updateOne(
      'jobs',
      { ...updates, updated_at: new Date().toISOString() },
      'id = $1 AND company_id = $2 AND location_id = $3',
      [id, companyId, locationId]
    );

    if (error) throw error;

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    if (isCompletingJob && !wasCompleted && companyId) {
      try {
        const { deductStockOnJobCompletion } = require('../../utils/stockDeductionHelper');
        await deductStockOnJobCompletion(companyId, parseInt(id, 10));
      } catch (deductErr) {
        console.error('Error deducting stock on job completion:', deductErr);
      }
    }

    if (Array.isArray(updates.stages) && data.location_id) {
      try {
        await syncJobStepAssignmentsFromStages({
          companyId,
          locationId: data.location_id,
          jobId: parseInt(id, 10),
          stages: updates.stages,
          services: data.services || updates.services || [],
          assignedByUserId: req.user.id || null,
        });
      } catch (stepSyncErr) {
        console.error('updateJob (tier3) - syncJobStepAssignmentsFromStages:', stepSyncErr);
      }

      const { notifyIfStagesStaffChanged } = require('../../utils/jobEditStepAssignmentNotifications');
      const jobCodeDisplay = data.job_code || data.human_code || `JOB-${data.id}`;
      notifyIfStagesStaffChanged({
        companyId,
        locationId: data.location_id,
        jobId: parseInt(id, 10),
        jobCode: jobCodeDisplay,
        oldStages: previousStagesForNotify,
        newStages: updates.stages,
        editorTierLevel: req.user.tierLevel,
        changedByUserId: req.user.id,
        changedByName: req.user.name || req.user.email || null,
      }).catch((e) => console.error('notifyIfStagesStaffChanged (tier3):', e));
    }

    res.json({
      success: true,
      message: "Job updated successfully",
      job: data
    });
  } catch (err) {
    console.error("Error in updateJob:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update job",
      error: err.message
    });
  }
};

// 📌 Delete job (location-restricted)
exports.deleteJob = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { id } = req.params;

    const { data, error } = await remove(
      'jobs',
      'id = $1 AND company_id = $2 AND location_id = $3',
      [id, companyId, locationId],
      '*'
    );

    if (error) throw error;
    if (!data || data.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    res.json({
      success: true,
      message: "Job deleted successfully"
    });
  } catch (err) {
    console.error("Error in deleteJob:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete job",
      error: err.message
    });
  }
};

// 📌 Get job statistics (location-restricted)
exports.getJobStats = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const { start_date, end_date } = req.query;

    let sql = `SELECT status, priority, total_amount FROM jobs
      WHERE company_id = $1 AND location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;

    if (start_date) { sql += ` AND created_at >= $${idx++}`; params.push(start_date); }
    if (end_date) { sql += ` AND created_at <= $${idx++}`; params.push(end_date); }

    const { data, error } = await query(sql, params);
    if (error) throw error;

    const rows = data || [];
    const stats = {
      total: rows.length,
      by_status: {
        pending: rows.filter(j => j.status === 'pending').length,
        in_progress: rows.filter(j => j.status === 'in_progress').length,
        completed: rows.filter(j => j.status === 'completed').length,
        cancelled: rows.filter(j => j.status === 'cancelled').length
      },
      by_priority: {
        low: rows.filter(j => j.priority === 'low').length,
        medium: rows.filter(j => j.priority === 'medium').length,
        high: rows.filter(j => j.priority === 'high').length,
        urgent: rows.filter(j => j.priority === 'urgent').length
      },
      total_revenue: rows.reduce((sum, job) => sum + (parseFloat(job.total_amount) || 0), 0)
    };

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getJobStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch job statistics",
      error: err.message
    });
  }
};
