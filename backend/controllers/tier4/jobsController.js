const { query, queryOne, queryMaybeOne, insert, insertMany, update, updateOne, remove } = require("../../utils/pg");

const JOB_EMBED_SELECT = `
  j.*,
  json_build_object('phone', c.phone, 'email', c.email) AS customers`;

const JOB_EMBED_FROM = `
  FROM jobs j
  LEFT JOIN customers c ON c.id = j.customer_id`;

const JOB_EMBED_SELECT_FULL = `
  j.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'address', c.address) AS customers,
  json_build_object('id', b.id, 'name', b.name, 'bay_number', b.bay_number) AS bays,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const JOB_EMBED_FROM_FULL = `
  FROM jobs j
  LEFT JOIN customers c ON c.id = j.customer_id
  LEFT JOIN bays b ON b.id = j.bay_id
  LEFT JOIN locations l ON l.id = j.location_id`;

const {
  findServiceStepStageStaffId,
  findStageForServiceStep,
  staffIdsEqual,
  isStaffAssignedToStageStaffId,
  isReceivedStepName,
  canStaffStartJob,
  mergeAssignmentIntoStepMap,
  pickBestStepAssignment,
  deriveWorkStepStatus,
  isAssignmentCompleted,
  isAssignmentInProgress,
  assertServiceWorkAllowed,
  assertPostJobWorkAllowed,
  assertJobNotWaiting,
  isRecheckStepName,
  isStaffTaggedOnJob,
} = require("../../utils/jobStageStepHelpers");
const { getGroupMembersForDisplay } = require("../../utils/staffGroupMembership");

// 📌 Get jobs assigned to current user only
exports.getMyAssignedJobs = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { status, priority } = req.query;

    // Get the staff ID for this user
    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    console.log('Tier4 - Looking for jobs assigned to staff ID:', staffId);

    // Query all jobs for this location, then filter client-side
    // Note: assigned_staff_ids is a JSONB array of staff IDs
    let sql = `SELECT ${JOB_EMBED_SELECT_FULL} ${JOB_EMBED_FROM_FULL}
      WHERE j.company_id = $1 AND j.location_id = $2`;
    let params = [companyId, locationId];
    let idx = 3;

    // Apply status filter at database level
    if (status) { sql += ` AND j.status = $${idx++}`; params.push(status); }
    if (priority) { sql += ` AND j.priority = $${idx++}`; params.push(priority); }

    sql += ` ORDER BY j.created_at DESC`;
    const { data, error } = await query(sql, params);
    if (error) throw error;

    // Return only jobs where this staff member is tagged (assigned_staff_ids or stage assignee)
    const taggedChecks = await Promise.all(
      (data || []).map(async (job) => ({
        job,
        tagged: await isStaffTaggedOnJob(job, staffId, null),
      }))
    );
    const filteredJobs = taggedChecks.filter((row) => row.tagged).map((row) => row.job);

    const jobs = await Promise.all(
      filteredJobs.map(async (job) => {
        const { healJobStartedFromStages } = require('../../utils/jobStatusLifecycle');
        const healed = await healJobStartedFromStages(job, { companyId });
        const statusLower = String(healed.status || '').toLowerCase().replace(/\s+/g, '_');
        const awaitingStart =
          statusLower === 'pending' || statusLower === 'not_started' || !statusLower;
        const receivingAssignee = await canStaffStartJob(healed.stages, staffId, null);
        return {
          ...healed,
          can_start_job: awaitingStart && receivingAssignee,
        };
      })
    );

    console.log(`Tier4 - Returning ${jobs.length} assigned jobs for staff ${staffId} at location ${locationId}`);

    res.json({
      success: true,
      count: jobs.length,
      jobs: jobs
    });
  } catch (err) {
    console.error("Error in getMyAssignedJobs:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch assigned jobs",
      error: err.message
    });
  }
};

// 📌 Get job by ID (only if staff is tagged on the job)
exports.getJobById = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    // Get job details
    const { data, error } = await queryOne(
      `SELECT ${JOB_EMBED_SELECT_FULL} ${JOB_EMBED_FROM_FULL}
       WHERE j.id = $1 AND j.company_id = $2 AND j.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) {
      if (error.code === 'PGRST116') {
        return res.status(404).json({
          success: false,
          message: "Job not found"
        });
      }
      throw error;
    }

    if (!data) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const isTagged = await isStaffTaggedOnJob(data, staffId, null);
    if (!isTagged) {
      return res.status(403).json({
        success: false,
        message: "Job not assigned to you"
      });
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

// 📌 Update job status (only for assigned jobs)
exports.updateJobStatus = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;
    const { status, notes } = req.body;

    // Get the staff ID for this user
    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    // Verify job is assigned to this user
    const { data: job } = await queryOne(
      `SELECT id, status, assigned_staff_ids, stages, details, created_at, job_code, human_code, vehicle, location_id
       FROM jobs WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, companyId, locationId]
    );

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    // Validate status transition
    // Normalize job status to lowercase for comparison
    const currentStatus = (job.status || '').toLowerCase();
    const newStatus = (status || '').toLowerCase();

    const isStartingJob =
      newStatus === 'in_progress' &&
      (currentStatus === 'pending' || currentStatus === 'not_started' || currentStatus === 'waiting' || currentStatus === 'on_hold');

    if (isStartingJob) {
      const canStart = await canStaffStartJob(job.stages, staffId, null);
      if (!canStart) {
        return res.status(403).json({
          success: false,
          message: 'Only the staff assigned to the Receiving step can start this job',
        });
      }
    } else {
      const isTagged = await isStaffTaggedOnJob(job, staffId, null);

      if (!isTagged) {
        return res.status(403).json({
          success: false,
          message: "Job not assigned to you"
        });
      }
    }

    const validTransitions = {
      'pending': ['in_progress'],
      'not_started': ['in_progress'],
      'waiting': ['in_progress'], // Between-step waiting → resume / start a step
      'in_progress': ['completed', 'on_hold', 'waiting'],
      'on_hold': ['in_progress'],
      'completed': [] // No transitions from completed
    };

    if (!validTransitions[currentStatus]?.includes(newStatus)) {
      console.error(`Invalid status transition: ${currentStatus} -> ${newStatus}`);
      console.error('Current job status:', job.status);
      console.error('Requested status:', status);
      return res.status(400).json({
        success: false,
        message: `Invalid status transition from ${job.status} to ${status}. Allowed transitions: ${validTransitions[currentStatus]?.join(', ') || 'none'}`
      });
    }

    const updateData = {
      status,
      updated_at: new Date().toISOString()
    };

    if (notes) {
      updateData.worker_notes = notes;
    }

    // If status is changing to in_progress, store job_start_time and creation→start wait
    if (newStatus === 'in_progress' && currentStatus !== 'in_progress') {
      const { applyStartTimeToDetails } = require('../../utils/jobCreationTimer');
      const jobStartTime = new Date().toISOString();
      updateData.details = applyStartTimeToDetails(job.details, jobStartTime, job);

      // Also start the "Received" stage if it exists
      if (job.stages && Array.isArray(job.stages)) {
        const stages = [...job.stages];
        const receivedIndex = stages.findIndex(s => s && (s.name || '').toUpperCase().startsWith('RECEIVED'));

        if (receivedIndex !== -1) {
          stages[receivedIndex] = {
            ...stages[receivedIndex],
            status: 'In Progress'
          };
          updateData.stages = stages;
        }
      }
    }

    const { data, error } = await updateOne(
      'jobs',
      updateData,
      'id = $1 AND company_id = $2 AND location_id = $3',
      [id, companyId, locationId]
    );

    if (error) throw error;

    // Deduct stock for absolute-consumption SKU items when job is marked completed
    if (newStatus === 'completed') {
      try {
        const { deductStockOnJobCompletion } = require('../../utils/stockDeductionHelper');
        await deductStockOnJobCompletion(companyId, parseInt(id, 10));
      } catch (deductErr) {
        console.error('Error deducting stock on job completion:', deductErr);
      }
    }

    if (newStatus === 'in_progress' && currentStatus !== 'in_progress') {
      try {
        const notificationHelper = require('../../utils/notificationHelper');
        const staffName =
          [req.user?.first_name, req.user?.last_name].filter(Boolean).join(' ').trim() ||
          req.user?.name ||
          req.user?.email ||
          'Staff';
        await notificationHelper.notifyJobStarted(
          companyId,
          locationId,
          job.job_code || job.human_code || `Job #${id}`,
          staffName,
          id,
          job.vehicle
        );
      } catch (notifyErr) {
        console.error('tier4 updateJobStatus - notifyJobStarted:', notifyErr);
      }
    }

    res.json({
      success: true,
      message: "Job status updated successfully",
      job: data
    });
  } catch (err) {
    console.error("Error in updateJobStatus:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update job status",
      error: err.message
    });
  }
};

// 📌 Accept job assignment
exports.acceptJob = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;

    // Get the staff ID for this user
    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    // Verify job is assigned to this user
    const { data: job } = await queryOne(
      `SELECT id, status, assigned_staff_ids, stages, details, created_at
       FROM jobs WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, companyId, locationId]
    );

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    // Direct assignee or group member on any stage
    const isTagged = await isStaffTaggedOnJob(job, staffId, null);

    if (!isTagged) {
      return res.status(403).json({
        success: false,
        message: "Job not assigned to you"
      });
    }

    // Check if job is awaiting start (not started / legacy pending)
    const acceptStatus = String(job.status || '').toLowerCase().replace(/\s+/g, '_');
    if (acceptStatus !== 'pending' && acceptStatus !== 'not_started' && acceptStatus !== 'waiting') {
      return res.status(400).json({
        success: false,
        message: "Job is not in not_started/pending status"
      });
    }

    const jobStartTime = new Date().toISOString();
    const { applyStartTimeToDetails } = require('../../utils/jobCreationTimer');
    const { data, error } = await updateOne(
      'jobs',
      {
        status: 'in_progress',
        accepted_at: jobStartTime,
        updated_at: jobStartTime,
        details: applyStartTimeToDetails(job.details, jobStartTime, job),
      },
      'id = $1 AND company_id = $2 AND location_id = $3',
      [id, companyId, locationId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Job accepted successfully",
      job: data
    });
  } catch (err) {
    console.error("Error in acceptJob:", err);
    res.status(500).json({
      success: false,
      message: "Failed to accept job",
      error: err.message
    });
  }
};

// 📌 Get job statistics for current user
exports.getMyJobStats = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { start_date, end_date } = req.query;

    // Get the staff ID for this user
    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    let statsSql = `SELECT id, status, assigned_staff_ids, stages, created_at FROM jobs
      WHERE company_id = $1 AND location_id = $2`;
    const statsParams = [companyId, locationId];
    let statsIdx = 3;
    if (start_date) { statsSql += ` AND created_at >= $${statsIdx++}`; statsParams.push(start_date); }
    if (end_date) { statsSql += ` AND created_at <= $${statsIdx++}`; statsParams.push(end_date); }
    statsSql += ` ORDER BY created_at DESC`;
    const { data, error } = await query(statsSql, statsParams);
    if (error) throw error;

    const taggedChecks = await Promise.all(
      (data || []).map(async (job) => ({
        job,
        tagged: await isStaffTaggedOnJob(job, staffId, null),
      }))
    );
    const assignedJobs = taggedChecks.filter((row) => row.tagged).map((row) => row.job);

    // If no jobs found, return empty stats
    if (assignedJobs.length === 0) {
      return res.json({
        success: true,
        stats: {
          total: 0,
          by_status: {
            pending: 0,
            waiting: 0,
            in_progress: 0,
            completed: 0,
            on_hold: 0,
            cancelled: 0
          },
          completion_rate: 0
        }
      });
    }

    const stats = {
      total: assignedJobs.length,
      by_status: {
        pending: assignedJobs.filter(j => j.status === 'pending' || j.status === 'not_started').length,
        waiting: assignedJobs.filter(j => j.status === 'waiting').length,
        not_started: assignedJobs.filter(j => {
          const s = String(j.status || '').toLowerCase().replace(/\s+/g, '_');
          return s === 'not_started' || s === 'pending';
        }).length,
        in_progress: assignedJobs.filter(j => j.status === 'in_progress').length,
        completed: assignedJobs.filter(j => j.status === 'completed').length,
        on_hold: assignedJobs.filter(j => j.status === 'on_hold').length,
        cancelled: assignedJobs.filter(j => j.status === 'cancelled').length
      },
      completion_rate: assignedJobs.length > 0
        ? ((assignedJobs.filter(j => j.status === 'completed').length / assignedJobs.length) * 100).toFixed(2)
        : 0
    };

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getMyJobStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch job statistics",
      error: err.message
    });
  }
};

// Copy the getJobWithServicesAndSteps, getJobSummary, startStepTimer, endStepTimer, updateStageStatus, and completeJob functions from tier5
// These are identical implementations for tier4

// 📌 Get detailed job info with services and steps
exports.getJobWithServicesAndSteps = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { id } = req.params;

    console.log('getJobWithServicesAndSteps - Request:', { userId, jobId: id, companyId, locationId });

    // Get the staff ID for this user
    let { data: staffResults, error: staffError } = await query(
      `SELECT id, first_name, last_name, expertise_tags FROM staff
       WHERE user_id = $1 AND company_id = $2 LIMIT 1`,
      [userId, companyId]
    );
    let staff = staffResults?.[0];
    if (!staff) {
      const { data: staffFallback, error: staffErrorFallback } = await query(
        `SELECT id, first_name, last_name, expertise_tags FROM staff WHERE user_id = $1 LIMIT 1`,
        [userId]
      );
      staff = staffFallback?.[0];
      if (!staff) staffError = staffErrorFallback;
    }

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user',
        error: staffError?.message
      });
    }

    const staffId = staff.id;

    // Get job with full details
    const { data: job, error } = await queryOne(
      `SELECT ${JOB_EMBED_SELECT_FULL} ${JOB_EMBED_FROM_FULL}
       WHERE j.id = $1 AND j.company_id = $2 AND j.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) {
      if (error.code === 'PGRST116') {
        return res.status(404).json({
          success: false,
          message: "Job not found"
        });
      }
      throw error;
    }

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const isTagged = await isStaffTaggedOnJob(job, staffId, null);
    if (!isTagged) {
      return res.status(403).json({
        success: false,
        message: "Job not assigned to you"
      });
    }

    {
      const { healJobStartedFromStages } = require('../../utils/jobStatusLifecycle');
      const healed = await healJobStartedFromStages(job, { companyId });
      if (healed) {
        job.status = healed.status;
        if (healed.details != null) job.details = healed.details;
      }
    }

    // Get all services for this job
    const serviceIds = job.services || [];
    let services = [];

    if (Array.isArray(serviceIds) && serviceIds.length > 0) {
      const svcPh = serviceIds.map((_, i) => `$${i + 2}`).join(', ');
      const { data: servicesData, error: servicesError } = await query(
        `SELECT id, name, description, category, image_required FROM services
         WHERE id IN (${svcPh}) AND company_id = $1`,
        [companyId, ...serviceIds]
      );

      if (servicesError) {
        console.error('getJobWithServicesAndSteps - Error fetching services:', servicesError);
      } else if (servicesData) {
        services = servicesData;
      }
    }

    const stages = Array.isArray(job.stages) ? job.stages : [];

    // Fetch job step assignments
    const { data: jobStepAssignments, error: assignmentsError } = await query(
      `SELECT id, service_step_id, assigned_staff_id, status, step_order, started_at, completed_at, duration_minutes
       FROM job_step_assignments WHERE job_id = $1`,
      [id]
    );

    const assignments = !assignmentsError && jobStepAssignments ? jobStepAssignments : [];
    const assignmentsByStepId = new Map();
    assignments.forEach((assignment) => mergeAssignmentIntoStepMap(assignmentsByStepId, assignment));

    // Enhance services with step information
    const enhancedServices = await Promise.all(
      services.map(async (service) => {
        const { data: serviceSteps, error: stepsError } = await query(
      `SELECT ss.id, ss.step_name, ss.step_order, ss.step_type, ss.expertise_id,
              ss.estimated_duration_minutes, ss.is_required, ss.description,
              json_build_object('id', e.id, 'name', e.name, 'category', e.category) AS expertise
       FROM service_steps ss
       LEFT JOIN expertise e ON e.id = ss.expertise_id
       WHERE ss.service_id = $1
       ORDER BY ss.step_order`,
      [service.id]
    );

        const steps = !stepsError && serviceSteps ? serviceSteps : [];

        const enhancedSteps = await Promise.all(
          steps.map(async (step, stepIdx) => {
            const assignment = assignmentsByStepId.get(step.id);
            // jobs.stages is the canonical assignee; assignment row may reflect who started the timer
            const stageStaffId = findServiceStepStageStaffId(stages, service.name, step.step_name);
            const effectiveStaffId = stageStaffId || assignment?.assigned_staff_id;

            let assignedStaff = null;
            let assignedGroups = [];

            if (effectiveStaffId && typeof effectiveStaffId === 'string' && effectiveStaffId.startsWith('group_')) {
              const groupId = effectiveStaffId.replace('group_', '');
              let groupData = null;
              let groupError = null;

              try {
                let result = await queryOne(
      `SELECT id, name, description, company_id, location_id FROM staff_groups WHERE id = $1`,
      [groupId]
    );

                groupData = result.data;
                groupError = result.error;

                if (groupError && companyId) {
                  const companyResult = await queryOne(
      `SELECT id, name, description, company_id, location_id FROM staff_groups WHERE id = $1 AND company_id = $2`,
      [groupId, companyId]
    );
                  if (!companyResult.error && companyResult.data) {
                    groupData = companyResult.data;
                    groupError = null;
                  }
                }

                if (groupData) {
                  let groupMembers = [];
                  try {
                    const { data: membersData, error: membersError } = await query(
      `SELECT sgm.staff_id,
              json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name) AS staff
       FROM staff_group_members sgm
       LEFT JOIN staff s ON s.id = sgm.staff_id
       WHERE sgm.group_id = $1
       ORDER BY sgm.added_at ASC`,
      [groupData.id]
    );

                    if (!membersError && membersData) {
                      groupMembers = membersData.map(m => ({
                        id: m.staff_id,
                        staff_id: m.staff_id,
                        name: m.staff ? `${m.staff.first_name || ''} ${m.staff.last_name || ''}`.trim() : `Staff ${m.staff_id}`
                      }));
                    }
                  } catch (membersFetchError) {
                    console.error('Error fetching members for group:', membersFetchError);
                  }

                  assignedGroups = [{
                    id: groupData.id,
                    group_id: groupData.id,
                    group_name: groupData.name || 'Unknown Group',
                    description: groupData.description || null,
                    members: groupMembers
                  }];
                }
              } catch (groupFetchError) {
                console.error('Exception fetching group:', groupFetchError);
              }
            } else if (effectiveStaffId) {
              try {
                const staffIdNum = typeof effectiveStaffId === 'string' ? parseInt(effectiveStaffId) : effectiveStaffId;
                const { data: staffData, error: staffFetchError } = await queryOne(
      `SELECT id, first_name, last_name, user_id FROM staff WHERE id = $1`,
      [staffIdNum]
    );

                if (staffData && !staffFetchError) {
                  assignedStaff = {
                    id: staffData.id,
                    name: `${staffData.first_name || ''} ${staffData.last_name || ''}`.trim() || 'Unknown Staff',
                    first_name: staffData.first_name,
                    last_name: staffData.last_name
                  };
                }
              } catch (staffError) {
                console.error('Exception fetching staff:', staffError);
              }
            }

            // Check if current staff is assigned to this step
            // 1. Direct staff assignment (handle both string and number types)
            let isAssignedToCurrentStaff = false;
            if (effectiveStaffId && !String(effectiveStaffId).startsWith('group_')) {
              isAssignedToCurrentStaff = staffIdsEqual(effectiveStaffId, staffId);
            }

            // 2. Check if current staff is a member of any assigned groups
            if (!isAssignedToCurrentStaff && assignedGroups.length > 0) {
              try {
                const groupIds = assignedGroups.map(g => g.group_id);
                const grpPh = groupIds.map((_, i) => `$${i + 2}`).join(', ');
    const { data: groupMemberships, error: membershipError } = await query(
      `SELECT group_id FROM staff_group_members WHERE staff_id = $1 AND group_id IN (${grpPh})`,
      [staffId, ...groupIds]
    );

                if (!membershipError && groupMemberships && groupMemberships.length > 0) {
                  isAssignedToCurrentStaff = true;
                }
              } catch (membershipCheckError) {
                console.log('Error checking group membership:', membershipCheckError);
              }
            }

            let timing = null;
            if (assignment) {
              timing = {
                started_at: assignment.started_at || null,
                completed_at: assignment.completed_at || null,
                duration_minutes: assignment.duration_minutes || null,
                staff_id: assignment.assigned_staff_id || null
              };
            }

            return {
              id: step.id,
              name: step.step_name,
              step_name: step.step_name,
              step_order: step.step_order,
              step_index: stepIdx,
              step_type: step.step_type || 'work',
              expertise_id: step.expertise_id,
              estimated_duration_minutes: step.estimated_duration_minutes,
              is_required: step.is_required,
              description: step.description,
              expertise: step.expertise,
              service_id: service.id,
              service_name: service.name,
              is_assigned_to_current_staff: isAssignedToCurrentStaff,
              assigned_staff: assignedStaff,
              assigned_groups: assignedGroups,
              assignment: assignment ? {
                id: assignment.id,
                assigned_staff_id: assignment.assigned_staff_id || stageStaffId,
                assigned_staff: assignedStaff,
                assigned_groups: assignedGroups,
                status: assignment.status,
                step_order: assignment.step_order
              } : (stageStaffId ? {
                id: null,
                assigned_staff_id: stageStaffId,
                assigned_staff: assignedStaff,
                assigned_groups: assignedGroups,
                status: 'assigned',
                step_order: stepIdx
              } : null),
              status: deriveWorkStepStatus(assignment),
              timing: timing
            };
          })
        );

        return {
          id: service.id,
          name: service.name,
          description: service.description,
          category: service.category,
          image_required: service.image_required === true,
          steps: enhancedSteps
        };
      })
    );

    // Group services by category
    const servicesByCategory = {};
    enhancedServices.forEach(service => {
      const category = service.category || 'Other';
      if (!servicesByCategory[category]) {
        servicesByCategory[category] = [];
      }
      servicesByCategory[category].push(service);
    });

    const categoryOrder = ['Pre-Job Steps', 'Pre-job', 'pre-job', 'Recheck Steps', 'Recheck', 'recheck', 'Re-Image Steps', 're-image', 'Other'];
    const sortedCategories = Object.keys(servicesByCategory).sort((a, b) => {
      const aIndex = categoryOrder.indexOf(a);
      const bIndex = categoryOrder.indexOf(b);
      return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
    });

    // Extract pre-job, recheck, and reimage steps from stages
    const preJobSteps = [];
    const recheckSteps = [];
    const reimageSteps = [];

    const isPreJobStep = (name) => {
      const n = (name || '').toUpperCase();
      return n.startsWith('RECEIVED') || n.startsWith('INSPECTION');
    };

    const isRecheckStep = (name) => {
      const n = (name || '').toUpperCase();
      return n.startsWith('READY FOR PICKUP') || n.startsWith('PICKUP') || n.includes('PAYMENT');
    };

    const isReimageStep = (name) => {
      const n = (name || '').toUpperCase();
      return n.startsWith('RE-IMAGE') || n.startsWith('REIMAGE');
    };

    await Promise.all(stages.map(async (stage, index) => {
      if (!stage || typeof stage !== 'object') return;

      const stageName = stage.name || '';
      const stageStaffId = stage.staffId || null;
      const stageStatus = stage.status || 'Waiting';

      let assignedStaff = null;
      let assignedGroups = [];

      if (stageStaffId) {
        if (typeof stageStaffId === 'string' && stageStaffId.startsWith('group_')) {
          const groupId = stageStaffId.replace('group_', '');
          let groupData = null;
          let groupError = null;

          try {
            let result = await queryOne(
      `SELECT id, name, description, company_id, location_id FROM staff_groups WHERE id = $1`,
      [groupId]
    );

            groupData = result.data;
            groupError = result.error;

            if (groupError && companyId) {
              const companyResult = await queryOne(
      `SELECT id, name, description, company_id, location_id FROM staff_groups WHERE id = $1 AND company_id = $2`,
      [groupId, companyId]
    );
              if (!companyResult.error && companyResult.data) {
                groupData = companyResult.data;
                groupError = null;
              }
            }

            if (groupData) {
              let groupMembers = [];
              try {
                const { data: membersData, error: membersError } = await query(
      `SELECT sgm.staff_id,
              json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name) AS staff
       FROM staff_group_members sgm
       LEFT JOIN staff s ON s.id = sgm.staff_id
       WHERE sgm.group_id = $1
       ORDER BY sgm.added_at ASC`,
      [groupData.id]
    );

                if (!membersError && membersData) {
                  groupMembers = membersData.map(m => ({
                    id: m.staff_id,
                    staff_id: m.staff_id,
                    name: m.staff ? `${m.staff.first_name || ''} ${m.staff.last_name || ''}`.trim() : `Staff ${m.staff_id}`
                  }));
                }
              } catch (membersFetchError) {
                console.error('Error fetching members for group:', membersFetchError);
              }

              assignedGroups = [{
                id: groupData.id,
                group_id: groupData.id,
                group_name: groupData.name || 'Unknown Group',
                description: groupData.description || null,
                members: groupMembers
              }];
            }
          } catch (groupFetchError) {
            console.error('Exception fetching group for stage:', groupFetchError);
          }
        } else {
          try {
            const staffIdNum = typeof stageStaffId === 'string' ? parseInt(stageStaffId) : stageStaffId;
            const { data: staffData, error: staffFetchError } = await queryOne(
              `SELECT id, first_name, last_name FROM staff WHERE id = $1`,
              [staffIdNum]
            );

            if (staffData && !staffFetchError) {
              assignedStaff = {
                id: staffData.id,
                name: `${staffData.first_name || ''} ${staffData.last_name || ''}`.trim() || 'Unknown Staff',
                first_name: staffData.first_name,
                last_name: staffData.last_name
              };
            }
          } catch (staffFetchError) {
            console.log('Error fetching staff for stage:', staffFetchError);
          }
        }
      }

      let isAssignedToCurrentStaff = assignedStaff?.id === staffId;

      if (!isAssignedToCurrentStaff && assignedGroups.length > 0) {
        try {
          const groupIds = assignedGroups.map(g => g.group_id);
          const grpPh = groupIds.map((_, i) => `$${i + 2}`).join(', ');
    const { data: groupMemberships, error: membershipError } = await query(
      `SELECT group_id FROM staff_group_members WHERE staff_id = $1 AND group_id IN (${grpPh})`,
      [staffId, ...groupIds]
    );

          if (!membershipError && groupMemberships && groupMemberships.length > 0) {
            isAssignedToCurrentStaff = true;
          }
        } catch (membershipCheckError) {
          console.log('Error checking group membership for stage:', membershipCheckError);
        }
      }

      const { buildStageTimingFromStageRow } = require('../../utils/jobStageStepHelpers');
      let assignmentTiming = null;
      try {
        const { data: stageAssignments } = await query(
          `SELECT started_at, completed_at, duration_minutes, assigned_staff_id
           FROM job_step_assignments WHERE job_id = $1 AND step_order = $2 LIMIT 1`,
          [id, index]
        );

        if (stageAssignments && stageAssignments.length > 0) {
          assignmentTiming = stageAssignments[0];
        }
      } catch (timingError) {
        console.log('Note: Could not fetch timing for stage:', timingError);
      }

      const timing = buildStageTimingFromStageRow(stage, assignmentTiming);

      const stageData = {
        id: `stage-${index}`,
        name: stageName,
        step_name: stageName,
        step_order: index,
        step_index: index,
        status: stageStatus,
        is_assigned_to_current_staff: isAssignedToCurrentStaff,
        assigned_staff: assignedStaff,
        assigned_groups: assignedGroups,
        timing: timing,
        stage_index: index
      };

      if (isPreJobStep(stageName)) {
        preJobSteps.push(stageData);
      } else if (isRecheckStep(stageName)) {
        recheckSteps.push(stageData);
      } else if (isReimageStep(stageName)) {
        reimageSteps.push(stageData);
      }
    }));

    preJobSteps.sort((a, b) => a.stage_index - b.stage_index);
    recheckSteps.sort((a, b) => a.stage_index - b.stage_index);
    reimageSteps.sort((a, b) => a.stage_index - b.stage_index);

    // Fetch vehicle information
    let vehicleData = {
      plate_number: null,
      registration_number: null,
      make: null,
      model: null,
      year: null,
      color: null
    };

    try {
      if (job.booking_id) {
        const { data: booking, error: bookingError } = await queryOne(
          `SELECT vehicle_id FROM bookings WHERE id = $1 AND company_id = $2`,
          [job.booking_id, companyId]
        );

        if (!bookingError && booking && booking.vehicle_id) {
          const { data: vehicle, error: vehicleError } = await queryOne(
            `SELECT plate, model, year, color, make FROM vehicles WHERE id = $1 AND company_id = $2`,
            [booking.vehicle_id, companyId]
          );

          if (!vehicleError && vehicle) {
            vehicleData = {
              plate_number: vehicle.plate || null,
              registration_number: vehicle.plate || null,
              make: vehicle.make || null,
              model: vehicle.model || null,
              year: vehicle.year || null,
              color: vehicle.color || null
            };
          }
        }
      }

      if (!vehicleData.plate_number && !vehicleData.registration_number && job.customer_id) {
        const { data: vehicles, error: vehiclesError } = await query(
          `SELECT plate, model, year, color, make FROM vehicles
           WHERE customer_id = $1 AND company_id = $2
           ORDER BY created_at DESC LIMIT 1`,
          [job.customer_id, companyId]
        );

        if (!vehiclesError && vehicles && vehicles.length > 0) {
          const vehicle = vehicles[0];
          vehicleData = {
            plate_number: vehicle.plate || null,
            registration_number: vehicle.plate || null,
            make: vehicle.make || null,
            model: vehicle.model || null,
            year: vehicle.year || null,
            color: vehicle.color || null
          };
        }
      }

      // Method 3: Parse vehicle string if available (e.g., "Honda Civic (POI-098 - 2025)")
      if ((!vehicleData.plate_number || !vehicleData.make) && job.vehicle) {
        const vehicleString = job.vehicle.trim();
        if (vehicleString) {
          // Try to parse format like "Make Model (Plate - Year)" or "Make Model (Plate)"
          // Example: "Honda Civic (POI-098 - 2025)" or "Toyota Camry (ABC-123)"
          const match = vehicleString.match(/^(.+?)\s*\(([^)]+)\)$/);
          if (match) {
            const makeModel = match[1].trim();
            const plateYearPart = match[2].trim();

            // Split make and model (first word is make, rest is model)
            const makeModelParts = makeModel.split(' ');
            if (makeModelParts.length >= 1) {
              vehicleData.make = vehicleData.make || makeModelParts[0] || null;
              vehicleData.model = vehicleData.model || (makeModelParts.length > 1 ? makeModelParts.slice(1).join(' ') : null);
            }

            // Parse plate and year from "(POI-098 - 2025)" or "(POI-098)"
            if (plateYearPart.includes(' - ')) {
              const [plate, year] = plateYearPart.split(' - ');
              vehicleData.plate_number = vehicleData.plate_number || plate.trim() || null;
              vehicleData.registration_number = vehicleData.registration_number || plate.trim() || null;
              vehicleData.year = vehicleData.year || (year ? parseInt(year.trim()) || year.trim() : null);
            } else {
              vehicleData.plate_number = vehicleData.plate_number || plateYearPart || null;
              vehicleData.registration_number = vehicleData.registration_number || plateYearPart || null;
            }
          } else {
            // Fallback: use the whole string as plate number
            vehicleData.registration_number = vehicleData.registration_number || vehicleString;
            vehicleData.plate_number = vehicleData.plate_number || vehicleString;
          }
        }
      }
    } catch (vehicleFetchError) {
      console.error('Error fetching vehicle:', vehicleFetchError);
    }

    const notificationHelper = require('../../utils/notificationHelper');
    const [preJobImageCheck, postJobImageCheck, receivingImageCheck] = await Promise.all([
      notificationHelper.checkPreJobImages(job.id, companyId),
      notificationHelper.checkPostJobImages(job.id, companyId),
      notificationHelper.checkReceivingImages(job.id, companyId),
    ]);
    const requiresStageImages = services.some((s) => s.image_required === true);

    res.json({
      success: true,
      job: {
        ...job,
        services: enhancedServices,
        services_by_category: servicesByCategory,
        category_order: sortedCategories,
        pre_job_steps: preJobSteps,
        recheck_steps: recheckSteps,
        reimage_steps: reimageSteps,
        stages: stages,
        vehicles: vehicleData,
        requires_stage_images: requiresStageImages,
        has_pre_job_images: preJobImageCheck.hasImages,
        pre_job_image_count: preJobImageCheck.count || 0,
        has_receiving_images: receivingImageCheck.hasImages,
        receiving_image_count: receivingImageCheck.count || 0,
        has_post_job_images: postJobImageCheck.hasImages,
        post_job_image_count: postJobImageCheck.count || 0,
        current_staff: {
          id: staffId,
          name: `${staff.first_name} ${staff.last_name}`,
          first_name: staff.first_name,
          last_name: staff.last_name
        },
        all_step_assignments: assignments
      }
    });
  } catch (err) {
    console.error("Error in getJobWithServicesAndSteps:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch job details",
      error: err.message
    });
  }
};

// 📌 Get job summary with total time spent
exports.getJobSummary = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId } = req.params;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    // Get job to access stages array
    const { data: job, error: jobError } = await queryOne(
      `SELECT id, stages, services, details, status, updated_at, created_at, assigned_staff_ids
       FROM jobs WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [jobId, companyId, locationId]
    );

    if (jobError) {
      if (jobError.code === 'PGRST116') {
        return res.status(404).json({
          success: false,
          message: 'Job not found'
        });
      }
      throw jobError;
    }

    const isTagged = await isStaffTaggedOnJob(job, staff.id, null);
    if (!isTagged) {
      return res.status(403).json({
        success: false,
        message: 'Job not assigned to you'
      });
    }

    const stages = Array.isArray(job.stages) ? job.stages : [];
    const notificationHelper = require('../../utils/notificationHelper');
    const { stageCountsAsIncompleteWithoutImages, jobRequiresMandatoryImages } = require('../../utils/jobStageStepHelpers');
    const [preJobImageCheck, postJobImageCheck, receivingImageCheck, imagesRequired] = await Promise.all([
      notificationHelper.checkPreJobImages(jobId, companyId),
      notificationHelper.checkPostJobImages(jobId, companyId),
      notificationHelper.checkReceivingImages(jobId, companyId),
      jobRequiresMandatoryImages(null, jobId, companyId),
    ]);
    const hasPreJobImages = preJobImageCheck.hasImages;
    const hasPostJobImages = postJobImageCheck.hasImages;
    const hasReceivingImages = receivingImageCheck.hasImages;

    // Get all service step assignments (assignments with service_step_id) - count unique service steps
    const { data: serviceStepAssignments, error: serviceAssignmentsError } = await query(
      `SELECT id, service_step_id, started_at, completed_at, duration_minutes, status
       FROM job_step_assignments WHERE job_id = $1 AND service_step_id IS NOT NULL`,
      [jobId]
    );

    if (serviceAssignmentsError) {
      throw serviceAssignmentsError;
    }

    // Count unique service steps (by service_step_id)
    const uniqueServiceSteps = new Map();
    (serviceStepAssignments || []).forEach(a => {
      if (a.service_step_id) {
        const existing = uniqueServiceSteps.get(a.service_step_id);
        // Prefer completed assignments, or most recent
        if (!existing || (a.completed_at && !existing.completed_at)) {
          uniqueServiceSteps.set(a.service_step_id, a);
        }
      }
    });

    // Count service steps
    let totalSteps = uniqueServiceSteps.size;
    let completedSteps = Array.from(uniqueServiceSteps.values())
      .filter(a => a.completed_at || a.status === 'completed').length;
    let totalDurationMinutes = Array.from(uniqueServiceSteps.values())
      .filter(a => a.completed_at || a.status === 'completed')
      .reduce((sum, a) => sum + (a.duration_minutes || 0), 0);

    // Also count stages (pre-job, recheck, reimage steps) from job.stages array
    // IMPORTANT: Only count non-service stages to avoid double counting!
    // Service steps (containing " — ") are already counted from job_step_assignments above.
    if (stages.length > 0) {
      // Helper functions to identify stage types
      const isPreJobStep = (name) => {
        const n = (name || '').toUpperCase();
        return n.startsWith('RECEIVED') || n.startsWith('INSPECTION');
      };

      const isRecheckStep = (name) => {
        const n = (name || '').toUpperCase();
        return n.startsWith('READY FOR PICKUP') || n.startsWith('PICKUP') || n.includes('PAYMENT');
      };

      const isReimageStep = (name) => {
        const n = (name || '').toUpperCase();
        return n.startsWith('RE-IMAGE') || n.startsWith('REIMAGE');
      };

      // Check if a stage is a non-service stage (pre-job, recheck, or reimage)
      const isNonServiceStage = (name) => {
        return isPreJobStep(name) || isRecheckStep(name) || isReimageStep(name);
      };

      // Get all stage assignments (for timing data) - those without service_step_id
      const { data: stageAssignments, error: stageAssignmentsError } = await query(
        `SELECT id, step_order, started_at, completed_at, duration_minutes, status
         FROM job_step_assignments WHERE job_id = $1 AND service_step_id IS NULL`,
        [jobId]
      );

      // Build a map of stage assignments by step_order for timing data
      const stageAssignmentsByOrder = {};
      if (!stageAssignmentsError && stageAssignments) {
        stageAssignments.forEach(assignment => {
          if (assignment.step_order !== null && assignment.step_order !== undefined) {
            stageAssignmentsByOrder[assignment.step_order] = assignment;
          }
        });
      }

      stages.forEach((stage, index) => {
        if (stage && stage.name) {
          // Only count non-service stages (pre-job, recheck, reimage)
          // Service steps are already counted from job_step_assignments above
          if (!isNonServiceStage(stage.name)) {
            return; // Skip service steps - they're already counted
          }

          // Re-image is optional: never required for Complete Job / timeline totals
          if (isReimageStep(stage.name)) {
            return;
          }

          const assignment = stageAssignmentsByOrder[index];
          let isCompletedFromStage = stage.status === 'Completed' || stage.status === 'Done';
          const isCompletedFromAssignment = assignment && (assignment.completed_at || assignment.status === 'completed');

          // Mandatory media steps do not count as complete until images are uploaded
          if (
            isCompletedFromStage &&
            stageCountsAsIncompleteWithoutImages(stage.name, hasPreJobImages, hasPostJobImages, hasReceivingImages, imagesRequired)
          ) {
            isCompletedFromStage = false;
          }

          // Count the stage as a step
          totalSteps += 1;

          if (isCompletedFromStage || isCompletedFromAssignment) {
            completedSteps += 1;
            // Add duration from assignment if available
            if (assignment && assignment.duration_minutes) {
              totalDurationMinutes += assignment.duration_minutes;
            }
          }
        }
      });
    }

    let buffer_time_minutes = 0;
    try {
      const {
        computeJobServiceStepBuffer,
        wallMinutesFromDetails,
      } = require("../../utils/jobInterStepBuffer");
      const { bufferMinutesTotal } = await computeJobServiceStepBuffer(null,
        jobId,
        job.services || [],
        { now: new Date() }
      );
      buffer_time_minutes = bufferMinutesTotal || 0;
      const details =
        typeof job.details === "string"
          ? (() => {
              try {
                return JSON.parse(job.details);
              } catch {
                return {};
              }
            })()
          : job.details || {};
      const statusLc = (job.status || "").toLowerCase();
      const endDate =
        statusLc === "completed" && details.completed_at
          ? new Date(details.completed_at)
          : new Date();
      const wall = wallMinutesFromDetails(job, endDate);
      if (wall != null) {
        totalDurationMinutes = Math.max(0, wall - buffer_time_minutes);
      }
    } catch (bufErr) {
      console.error("getJobSummary buffer calc:", bufErr);
    }

    const { getCreationToStartMinutes } = require('../../utils/jobCreationTimer');
    const creation_to_start_minutes = getCreationToStartMinutes(job);

    res.json({
      success: true,
      summary: {
        total_steps: totalSteps,
        completed_steps: completedSteps,
        pending_steps: Math.max(0, totalSteps - completedSteps),
        total_duration_minutes: totalDurationMinutes,
        total_duration_hours: (totalDurationMinutes / 60).toFixed(2),
        buffer_time_minutes,
        creation_to_start_minutes
      }
    });
  } catch (err) {
    console.error("Error in getJobSummary:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch job summary",
      error: err.message
    });
  }
};

// 📌 Start step timer
exports.startStepTimer = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId, stepName, serviceName, stepIndex, isStage, isBulkOperation } = req.body;

    console.log('startStepTimer - Request received:', { jobId, stepName, serviceName, stepIndex, isStage });

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }
    const staffId = staff.id;

    // Verify job access
    const { data: job, error: jobFetchError } = await queryOne(
      `SELECT id, assigned_staff_ids, location_id, job_code, stages, status, details, created_at, services
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const isAdmin = req.user.tier_level === 1;
    const isJobAssigned = await isStaffTaggedOnJob(job, staffId, null);

    const tierLevel = Number(req.user.tier_level);
    const tier45LocationOk =
      (tierLevel === 4 || tierLevel === 5 || tierLevel === 8) &&
      locationId &&
      String(job.location_id) === String(locationId);

    let serviceId = null;
    if (serviceName) {
      const { data: service, error: serviceError } = await queryMaybeOne(
        `SELECT id FROM services WHERE name = $1 AND company_id = $2`,
        [serviceName, companyId]
      );

      if (!serviceError && service) {
        serviceId = service.id;
      }
    }

    let serviceStepId = null;
    if (serviceId && stepName) {
      const { data: serviceStep, error: stepError } = await queryMaybeOne(
        `SELECT id FROM service_steps WHERE service_id = $1 AND step_name = $2`,
        [serviceId, stepName]
      );

      if (!stepError && serviceStep) {
        serviceStepId = serviceStep.id;
      }
    }

    let existingAssignment = null;

    if (serviceStepId) {
      const { data: assignmentsForStep, error: assignmentError } = await query(
        `SELECT id, started_at, completed_at, status, assigned_staff_id
         FROM job_step_assignments WHERE job_id = $1 AND service_step_id = $2`,
        [jobId, serviceStepId]
      );

      if (!assignmentError && assignmentsForStep?.length) {
        existingAssignment = pickBestStepAssignment(assignmentsForStep);
      }
    }

    // ============================================
    // STEP-LEVEL PERMISSION CHECK
    // ============================================
    // If user is not an Admin, they MUST be assigned to this specific step
    if (!isAdmin) {
      let isStepAssignedToMe = false;

      // 1. Check if directly assigned in job_step_assignments
      if (existingAssignment?.assigned_staff_id != null && staffIdsEqual(existingAssignment.assigned_staff_id, staffId)) {
        isStepAssignedToMe = true;
      }

      // 2. Check if assigned via group
      if (!isStepAssignedToMe) {
        let stepGroupIds = [];
        if (existingAssignment?.id) {
          const { data: groupAssignments } = await query(
            `SELECT staff_group_id FROM job_step_group_assignments WHERE job_step_assignment_id = $1`,
            [existingAssignment.id]
          );

          if (groupAssignments?.length > 0) {
            stepGroupIds = groupAssignments.map(g => g.staff_group_id);
          }
        }

        if (stepGroupIds.length > 0) {
          const grpPh = stepGroupIds.map((_, i) => `$${i + 2}`).join(", ");
          const { data: membership } = await query(
            `SELECT group_id FROM staff_group_members WHERE staff_id = $1 AND group_id IN (${grpPh}) LIMIT 1`,
            [staffId, ...stepGroupIds]
          );

          if (membership?.length > 0) {
            isStepAssignedToMe = true;
          }
        }
      }

      // 3. Check stages array (pre-job, service steps, recheck, etc.)
      if (!isStepAssignedToMe) {
        const stages = Array.isArray(job.stages) ? job.stages : null;
        if (stages) {
          let stage = null;
          if (isStage) {
            const stageIdx = stepIndex !== undefined ? stepIndex : stages.findIndex((s) => s && s.name === stepName);
            stage = stages[stageIdx];
          } else if (serviceName && stepName) {
            stage = findStageForServiceStep(stages, serviceName, stepName);
          }
          if (stage?.staffId) {
            isStepAssignedToMe = await isStaffAssignedToStageStaffId(staffId, stage.staffId, null);
          }
        }
      }

      if (!isStepAssignedToMe && !isJobAssigned && !tier45LocationOk) {
        return res.status(403).json({
          success: false,
          message: "You are not assigned to this step"
        });
      }
    }

    // ============================================
    // WAITING STATUS GATE (blocks ALL step types)
    // ============================================
    const waitingBlockMsg = assertJobNotWaiting(job);
    if (waitingBlockMsg) {
      return res.status(400).json({ success: false, message: waitingBlockMsg });
    }

    // ============================================
    // SERVICE WORK SEQUENCING GATE
    // ============================================
    // Block service steps until job is in_progress AND all pre-job steps are completed
    const isServiceWorkStep = !!serviceStepId && !isStage;
    if (isServiceWorkStep) {
      // Heal jobs where Tier 1 completed pre-job stages but left status as not_started
      const { healJobStartedFromStages } = require('../../utils/jobStatusLifecycle');
      const healed = await healJobStartedFromStages(job, { companyId });
      if (healed) {
        job.status = healed.status;
        if (healed.details != null) job.details = healed.details;
      }
      const blockMsg = assertServiceWorkAllowed(job);
      if (blockMsg) {
        return res.status(400).json({ success: false, message: blockMsg });
      }
    }

    // Block post-job (recheck) steps until all service steps are completed
    const isRecheckStageStep = isStage && isRecheckStepName(stepName);
    if (isRecheckStageStep) {
      const blockMsg = await assertPostJobWorkAllowed(jobId, null, job);
      if (blockMsg) {
        return res.status(400).json({ success: false, message: blockMsg });
      }
    }

    // ============================================
    // SYNC ASSIGNED_STAFF_IDS
    // ============================================
    // Add current staff to job.assigned_staff_ids if not already there
    const currentAssignedIds = Array.isArray(job.assigned_staff_ids) ? job.assigned_staff_ids : [];
    if (!currentAssignedIds.includes(staffId)) {
      console.log(`tier4 - startStepTimer - Adding staff ${staffId} to job ${jobId} assigned_staff_ids`);
      const newAssignedIds = [...currentAssignedIds, staffId];
      await update('jobs', { assigned_staff_ids: newAssignedIds }, 'id = $1', [jobId]);
    }

    // ============================================
    // AUTO-START JOB STATUS
    // ============================================
    // Auto-start job only when Receiving assignee starts the Receiving step (not from later steps).
    const jobStatus = String(job.status || '').toLowerCase().replace(/\s+/g, '_');
    const isReceivingStepStart = isStage && isReceivedStepName(stepName);
    if (
      (jobStatus === 'pending' || jobStatus === 'waiting' || jobStatus === 'not_started') &&
      isReceivingStepStart &&
      (await canStaffStartJob(job.stages, staffId, null))
    ) {
      const jobStartTime = new Date().toISOString();
      const autoStartUpdate = { status: 'in_progress', updated_at: jobStartTime };

      let currentDetails = {};
      if (job.details) {
        try {
          currentDetails = typeof job.details === 'string' ? JSON.parse(job.details) : (job.details || {});
        } catch (_) { currentDetails = {}; }
      }
      const { applyStartTimeToDetails } = require('../../utils/jobCreationTimer');
      autoStartUpdate.details = applyStartTimeToDetails(currentDetails, jobStartTime, job);

      await update('jobs', autoStartUpdate, 'id = $1 AND company_id = $2', [jobId, companyId]);

      job.status = 'in_progress';
      job.details = autoStartUpdate.details;
      console.log(`tier4 - startStepTimer - Auto-started job ${jobId} (was ${jobStatus})`);
    } else if (jobStatus === 'waiting') {
      // Between-step waiting: starting a step moves job back to in_progress
      const { syncJobOperationalStatus } = require('../../utils/jobStatusLifecycle');
      await syncJobOperationalStatus(null, {
        jobId,
        companyId,
        job,
        stages: job.stages,
        forceActiveStep: true,
      });
      job.status = 'in_progress';
    }

    if (existingAssignment) {
      if (isAssignmentCompleted(existingAssignment)) {
        return res.json({
          success: true,
          message: "Step already completed",
          skipped: true,
          timing: {
            started_at: existingAssignment.started_at,
            completed_at: existingAssignment.completed_at,
            status: 'completed',
          },
        });
      }

      if (isAssignmentInProgress(existingAssignment)) {
        return res.json({
          success: true,
          message: "Step already in progress",
          skipped: true,
          timing: {
            started_at: existingAssignment.started_at,
            status: 'in_progress',
          },
        });
      }

      const wasNotStarted = !existingAssignment.started_at;
      const updateData = {
        updated_at: new Date().toISOString()
      };

      const stageAssignee = findServiceStepStageStaffId(job.stages, serviceName, stepName);
      const prevAssignee = existingAssignment.assigned_staff_id;
      const canonicalAssignee = stageAssignee || prevAssignee;
      const shouldPreserveAssignee =
        tier45LocationOk &&
        canonicalAssignee &&
        !staffIdsEqual(canonicalAssignee, staffId);

      if (!shouldPreserveAssignee && (!prevAssignee || !staffIdsEqual(prevAssignee, staffId))) {
        updateData.assigned_staff_id = staffId;
      }

      if (!existingAssignment.started_at) {
        updateData.started_at = new Date().toISOString();
      }

      if (existingAssignment.status !== 'in_progress' && existingAssignment.status !== 'completed') {
        updateData.status = 'in_progress';
      }

      const { data, error } = await updateOne(
        'job_step_assignments',
        updateData,
        'id = $1',
        [existingAssignment.id]
      );

      if (error) throw error;

      if (wasNotStarted && serviceStepId && !isStage && !isBulkOperation) {
        try {
          const notificationHelper = require('../../utils/notificationHelper');
          await notificationHelper.notifyAssigneesStepTimerStartedByLead({
            companyId,
            locationId,
            jobId,
            jobCode: job.job_code,
            stepName,
            serviceName,
            starterStaffId: staffId,
            starterUserId: userId,
            jobStepAssignmentId: data.id,
          });
        } catch (notifyErr) {
          console.error('startStepTimer - notifyAssigneesStepTimerStartedByLead:', notifyErr);
        }
      }

      // ============================================
      // SCHEDULE MID SERVICE INSPECTION (50% Task Pending Notification)
      // ============================================
      // Only for real service steps (not stages without service_step_id)
      if (serviceId && serviceStepId && updateData.started_at) {
        try {
          const notificationHelper = require('../../utils/notificationHelper');

          // Get service duration (ideal time)
          const { data: serviceData, error: serviceError } = await queryOne(
            `SELECT duration_minutes FROM services WHERE id = $1`,
            [serviceId]
          );

          // Always schedule mid-inspection; helper applies 30-min default when duration is not configured
          const scheduleResult = await notificationHelper.scheduleMidServiceInspection({
            companyId: companyId,
            locationId: job.location_id,
            jobId: jobId,
            serviceId: serviceId,
            serviceName: serviceName || 'Service',
            idealDurationMinutes: serviceData?.duration_minutes || null,
            serviceStartedAt: data.started_at,
            inspectorUserId: null,
            inspectorTier: null,
          });

          if (scheduleResult.success && !scheduleResult.skipped && !scheduleResult.exists) {
            console.log(`startStepTimer - MID inspection scheduled for ${serviceName} in job ${jobId}`);
          }
        } catch (midInspectionError) {
          console.error('startStepTimer - Error scheduling MID inspection:', midInspectionError);
        }
      }

      return res.json({
        success: true,
        message: "Step timer started",
        timing: {
          started_at: data.started_at,
          status: data.status
        }
      });
    }

    let assignmentToUpdate = null;
    if (serviceStepId) {
      const { data: existingAssignmentAnyStaff } = await query(
        `SELECT id, assigned_staff_id, started_at, completed_at, status
         FROM job_step_assignments WHERE job_id = $1 AND service_step_id = $2`,
        [jobId, serviceStepId]
      );

      if (existingAssignmentAnyStaff?.length) {
        assignmentToUpdate = pickBestStepAssignment(existingAssignmentAnyStaff);
      }
    }

    const assignmentData = {
      company_id: companyId,
      location_id: job.location_id,
      job_id: jobId,
      service_step_id: serviceStepId,
      assigned_staff_id: staffId,
      step_order: stepIndex || 0,
      status: 'in_progress',
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    let assignmentResult;
    if (assignmentToUpdate) {
      if (isAssignmentCompleted(assignmentToUpdate)) {
        return res.json({
          success: true,
          message: "Step already completed",
          skipped: true,
          timing: {
            started_at: assignmentToUpdate.started_at,
            completed_at: assignmentToUpdate.completed_at,
            status: 'completed',
          },
        });
      }

      if (isAssignmentInProgress(assignmentToUpdate)) {
        return res.json({
          success: true,
          message: "Step already in progress",
          skipped: true,
          timing: {
            started_at: assignmentToUpdate.started_at,
            status: 'in_progress',
          },
        });
      }

      const wasNotStarted2 = !assignmentToUpdate.started_at;
      const upd2 = {
        status: 'in_progress',
        updated_at: new Date().toISOString(),
      };
      if (!assignmentToUpdate.started_at) {
        upd2.started_at = new Date().toISOString();
      }
      const prevA2 = assignmentToUpdate.assigned_staff_id;
      const stageAssignee2 = findServiceStepStageStaffId(job.stages, serviceName, stepName);
      const canonicalAssignee2 = stageAssignee2 || prevA2;
      const preserve2 =
        tier45LocationOk &&
        canonicalAssignee2 &&
        !staffIdsEqual(canonicalAssignee2, staffId);
      if (!preserve2 && (!prevA2 || !staffIdsEqual(prevA2, staffId))) {
        upd2.assigned_staff_id = staffId;
      }

      const { data, error } = await updateOne(
        'job_step_assignments',
        upd2,
        'id = $1',
        [assignmentToUpdate.id]
      );

      if (error) throw error;
      assignmentResult = data;

      if (wasNotStarted2 && serviceStepId && !isStage && !isBulkOperation) {
        try {
          const notificationHelper = require('../../utils/notificationHelper');
          await notificationHelper.notifyAssigneesStepTimerStartedByLead({
            companyId,
            locationId,
            jobId,
            jobCode: job.job_code,
            stepName,
            serviceName,
            starterStaffId: staffId,
            starterUserId: userId,
            jobStepAssignmentId: data.id,
          });
        } catch (notifyErr) {
          console.error('startStepTimer - notifyAssigneesStepTimerStartedByLead:', notifyErr);
        }
      }
    } else {
      if (!serviceStepId) {
        // For stages without service_step_id (pre-job, recheck, reimage),
        // update the job's stages array directly
        console.log('startStepTimer - Handling stage step without serviceStepId, updating job.stages directly');

        // Fetch current job with stages
        const { data: currentJob, error: jobError } = await queryOne(
          `SELECT stages FROM jobs WHERE id = $1 AND company_id = $2`,
          [jobId, companyId]
        );

        if (jobError || !currentJob) {
          return res.status(404).json({
            success: false,
            message: "Job not found for stage update"
          });
        }

        let stages = Array.isArray(currentJob.stages) ? [...currentJob.stages] : [];

        // Find the stage by stepIndex or stepName
        let stageIdx = stepIndex;
        if (stageIdx === undefined || stageIdx === null || stageIdx < 0 || stageIdx >= stages.length) {
          // Try to find by name
          stageIdx = stages.findIndex(s => s && s.name === stepName);
        }

        if (stageIdx >= 0 && stageIdx < stages.length) {
          const { applyStageStatusTiming } = require('../../utils/jobStageStepHelpers');
          const nowIso = new Date().toISOString();
          stages[stageIdx] = applyStageStatusTiming(
            { ...stages[stageIdx], status: 'In Progress' },
            'In Progress',
            nowIso
          );

          const { error: updateError } = await update(
            'jobs',
            {
              stages,
              status: 'in_progress',
              updated_at: new Date().toISOString()
            },
            'id = $1 AND company_id = $2',
            [jobId, companyId]
          );

          if (updateError) {
            console.error('startStepTimer - Error updating job stages:', updateError);
            throw updateError;
          }

          console.log('startStepTimer - Stage updated to In Progress:', stepName, 'at index:', stageIdx);

          return res.json({
            success: true,
            message: "Stage step started",
            timing: {
              started_at: stages[stageIdx].started_at || nowIso,
              status: 'in_progress'
            }
          });
        } else {
          return res.status(404).json({
            success: false,
            message: "Stage step not found in job stages",
            debug: {
              stepName,
              stepIndex,
              stagesCount: stages.length
            }
          });
        }
      }
      const { data, error } = await insert('job_step_assignments', {
          ...assignmentData,
          created_at: new Date().toISOString()
        });
      if (error) throw error;
      assignmentResult = data;

      if (serviceStepId && !isStage && !isBulkOperation) {
        try {
          const notificationHelper = require('../../utils/notificationHelper');
          await notificationHelper.notifyAssigneesStepTimerStartedByLead({
            companyId,
            locationId,
            jobId,
            jobCode: job.job_code,
            stepName,
            serviceName,
            starterStaffId: staffId,
            starterUserId: userId,
            jobStepAssignmentId: data.id,
          });
        } catch (notifyErr) {
          console.error('startStepTimer - notifyAssigneesStepTimerStartedByLead:', notifyErr);
        }
      }
    }

    // ============================================
    // SCHEDULE MID SERVICE INSPECTION (50% Task Pending Notification)
    // ============================================
    // Only for real service steps (not stages without service_step_id)
    if (serviceId && serviceStepId) {
      try {
        const notificationHelper = require('../../utils/notificationHelper');

        // Get service duration (ideal time)
        const { data: serviceData, error: serviceError } = await queryOne(
          `SELECT duration_minutes FROM services WHERE id = $1`,
          [serviceId]
        );

        // Always schedule mid-inspection; helper applies 30-min default when duration is not configured
        const scheduleResult = await notificationHelper.scheduleMidServiceInspection({
          companyId: companyId,
          locationId: job.location_id,
          jobId: jobId,
          serviceId: serviceId,
          serviceName: serviceName || 'Service',
          idealDurationMinutes: serviceData?.duration_minutes || null,
          serviceStartedAt: assignmentResult.started_at,
          inspectorUserId: null,
          inspectorTier: null,
        });

        if (scheduleResult.success && !scheduleResult.skipped && !scheduleResult.exists) {
          console.log(`startStepTimer - MID inspection scheduled for ${serviceName} in job ${jobId}`);
        }
      } catch (midInspectionError) {
        console.error('startStepTimer - Error scheduling MID inspection:', midInspectionError);
      }
    }

    return res.json({
      success: true,
      message: "Step timer started",
      timing: {
        started_at: assignmentResult.started_at,
        status: assignmentResult.status
      }
    });
  } catch (err) {
    console.error("Error in startStepTimer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to start step timer",
      error: err.message
    });
  }
};

// 📌 End step timer - Record when staff completes a step
exports.endStepTimer = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId, stepName, serviceName, notes, stepIndex, isStage, isBulkOperation } = req.body;

    console.log('endStepTimer - Request received:', { jobId, stepName, serviceName, stepIndex, isStage });

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    // Verify job access
    const { data: job, error: jobFetchError } = await queryOne(
      `SELECT id, assigned_staff_ids, location_id, stages FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (!job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const isAdmin = req.user.tier_level === 1;
    const isJobAssigned = await isStaffTaggedOnJob(job, staffId, null);

    const tierLevelEnd = Number(req.user.tier_level);
    const tier45LocationOkEnd =
      (tierLevelEnd === 4 || tierLevelEnd === 5 || tierLevelEnd === 8) &&
      locationId &&
      String(job.location_id) === String(locationId);

    let serviceId = null;
    if (serviceName) {
      const { data: service, error: serviceError } = await queryMaybeOne(
        `SELECT id FROM services WHERE name = $1 AND company_id = $2`,
        [serviceName, companyId]
      );

      if (!serviceError && service) {
        serviceId = service.id;
      }
    }

    let serviceStepId = null;
    if (serviceId && stepName) {
      const { data: serviceStep, error: stepError } = await queryMaybeOne(
        `SELECT id FROM service_steps WHERE service_id = $1 AND step_name = $2`,
        [serviceId, stepName]
      );

      if (!stepError && serviceStep) {
        serviceStepId = serviceStep.id;
      }
    }

    let existingAssignment = null;

    if (serviceStepId) {
      const { data: assignmentsForStep, error: assignmentError } = await query(
        `SELECT id, started_at, completed_at, status, assigned_staff_id
         FROM job_step_assignments WHERE job_id = $1 AND service_step_id = $2`,
        [jobId, serviceStepId]
      );

      if (!assignmentError && assignmentsForStep?.length) {
        existingAssignment = pickBestStepAssignment(assignmentsForStep);
      }
    }

    // If not found, try to find by step_order as fallback (only when service_step_id could not be resolved)
    if (!existingAssignment && stepIndex !== undefined && stepIndex !== null && !isStage && !serviceStepId) {
      const { data: assignment, error: assignmentError } = await queryMaybeOne(
        `SELECT id, started_at, status, assigned_staff_id FROM job_step_assignments
         WHERE job_id = $1 AND assigned_staff_id = $2 AND step_order = $3`,
        [jobId, staffId, stepIndex]
      );

      if (!assignmentError && assignment) {
        existingAssignment = assignment;
        console.log('endStepTimer - Found assignment by step_order:', existingAssignment.id);
      }
    }

    // ============================================
    // STEP-LEVEL PERMISSION CHECK
    // ============================================
    // If user is not an Admin, they MUST be assigned to this specific step
    if (!isAdmin) {
      let isStepAssignedToMe = false;

      // 1. Check if directly assigned in job_step_assignments
      if (existingAssignment?.assigned_staff_id != null && staffIdsEqual(existingAssignment.assigned_staff_id, staffId)) {
        isStepAssignedToMe = true;
      }

      // 2. Check if assigned via group
      if (!isStepAssignedToMe) {
        let stepGroupIds = [];
        if (existingAssignment?.id) {
          const { data: groupAssignments } = await query(
            `SELECT staff_group_id FROM job_step_group_assignments WHERE job_step_assignment_id = $1`,
            [existingAssignment.id]
          );

          if (groupAssignments?.length > 0) {
            stepGroupIds = groupAssignments.map(g => g.staff_group_id);
          }
        }

        if (stepGroupIds.length > 0) {
          const grpPh = stepGroupIds.map((_, i) => `$${i + 2}`).join(", ");
          const { data: membership } = await query(
            `SELECT group_id FROM staff_group_members WHERE staff_id = $1 AND group_id IN (${grpPh}) LIMIT 1`,
            [staffId, ...stepGroupIds]
          );

          if (membership?.length > 0) {
            isStepAssignedToMe = true;
          }
        }
      }

      // 3. Check stages array (pre-job, service steps, recheck, etc.)
      if (!isStepAssignedToMe) {
        const stages = Array.isArray(job.stages) ? job.stages : null;
        if (stages) {
          let stage = null;
          if (isStage) {
            const stageIdx = stepIndex !== undefined ? stepIndex : stages.findIndex((s) => s && s.name === stepName);
            stage = stages[stageIdx];
          } else if (serviceName && stepName) {
            stage = findStageForServiceStep(stages, serviceName, stepName);
          }
          if (stage?.staffId) {
            isStepAssignedToMe = await isStaffAssignedToStageStaffId(staffId, stage.staffId, null);
          }
        }
      }

      if (!isStepAssignedToMe && !isJobAssigned && !tier45LocationOkEnd) {
        return res.status(403).json({
          success: false,
          message: "You are not assigned to this step"
        });
      }
    }

    // ============================================
    // SYNC ASSIGNED_STAFF_IDS (Safety fallback)
    // ============================================
    const currentAssignedIds = Array.isArray(job.assigned_staff_ids) ? job.assigned_staff_ids : [];
    if (!currentAssignedIds.includes(staffId)) {
      console.log(`tier4 - endStepTimer - Adding staff ${staffId} to job ${jobId} assigned_staff_ids`);
      const newAssignedIds = [...currentAssignedIds, staffId];
      await update('jobs', { assigned_staff_ids: newAssignedIds }, 'id = $1', [jobId]);
    }

    if (!existingAssignment) {
      // For stages without service_step_id (pre-job, recheck, reimage),
      // update the job's stages array directly
      if (!serviceStepId && !serviceName) {
        console.log('endStepTimer - Handling stage step without serviceStepId, updating job.stages directly');

        // Fetch current job with stages
        const { data: currentJob, error: jobError } = await queryOne(
          `SELECT stages FROM jobs WHERE id = $1 AND company_id = $2`,
          [jobId, companyId]
        );

        if (jobError || !currentJob) {
          return res.status(404).json({
            success: false,
            message: "Job not found for stage update"
          });
        }

        let stages = Array.isArray(currentJob.stages) ? [...currentJob.stages] : [];

        // Find the stage by stepIndex or stepName
        let stageIdx = stepIndex;
        if (stageIdx === undefined || stageIdx === null || stageIdx < 0 || stageIdx >= stages.length) {
          // Try to find by name
          stageIdx = stages.findIndex(s => s && s.name === stepName);
        }

        if (stageIdx >= 0 && stageIdx < stages.length) {
          const { assertStageCompletionImagesUploaded } = require('../../utils/jobStageStepHelpers');
          const imageError = await assertStageCompletionImagesUploaded(stepName, jobId, companyId);
          if (imageError) {
            return res.status(400).json({
              success: false,
              message: imageError,
            });
          }

          const { applyStageStatusTiming } = require('../../utils/jobStageStepHelpers');
          const nowIso = new Date().toISOString();
          stages[stageIdx] = applyStageStatusTiming(
            { ...stages[stageIdx], status: 'Completed' },
            'Completed',
            nowIso
          );

          // Calculate progress
          const totalStages = stages.length;
          const completedStages = stages.filter(s =>
            s && (s.status === 'Completed' || s.status === 'Done')
          ).length;
          const calculatedProgress = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;

          const { deriveOperationalJobStatus, resolveHasActiveStep, MANUAL_OR_TERMINAL, normalizeJobStatus } = require('../../utils/jobStatusLifecycle');
          const hasActiveStep = await resolveHasActiveStep(null, jobId, stages);
          const derivedStatus = deriveOperationalJobStatus(
            { ...job, stages },
            { hasActiveStep, stages }
          );
          const statusUpdate = MANUAL_OR_TERMINAL.has(normalizeJobStatus(job.status))
            ? {}
            : { status: derivedStatus };

          const { error: updateError } = await update(
            'jobs',
            {
              stages,
              progress: calculatedProgress,
              ...statusUpdate,
              updated_at: new Date().toISOString()
            },
            'id = $1 AND company_id = $2',
            [jobId, companyId]
          );

          if (updateError) {
            console.error('endStepTimer - Error updating job stages:', updateError);
            throw updateError;
          }

          console.log('endStepTimer - Stage completed:', stepName, 'at index:', stageIdx);

          // ============================================
          // CHECK FOR POST-JOB IMAGES WHEN COMPLETING RECHECK STEPS
          // ============================================
          const isRecheckStep = (name) => {
            const n = (name || '').toUpperCase();
            return n.startsWith('READY FOR PICKUP') || n.startsWith('PICKUP') || n.includes('PAYMENT');
          };

          if (isRecheckStep(stepName)) {
            try {
              const notificationHelper = require('../../utils/notificationHelper');
              const { jobRequiresMandatoryImages } = require('../../utils/jobStageStepHelpers');
              const imagesRequired = await jobRequiresMandatoryImages(null, jobId, companyId);

              if (imagesRequired) {
                // Check if job has post-job images
                const imageCheck = await notificationHelper.checkPostJobImages(jobId, companyId);

                if (!imageCheck.hasImages) {
                  // Get job details for notification
                  const { data: jobDetails } = await queryOne(
                    `SELECT job_code, vehicle, customer_name FROM jobs WHERE id = $1`,
                    [jobId]
                  );

                  const { data: staffData } = await queryOne(
                    `SELECT first_name, last_name FROM staff WHERE id = $1`,
                    [staffId]
                  );

                  const staffName = staffData ? `${staffData.first_name || ''} ${staffData.last_name || ''}`.trim() : 'Unknown';
                  const vehicleInfo = jobDetails?.vehicle || 'Unknown Vehicle';
                  const jobCode = jobDetails?.job_code || `Job #${jobId}`;

                  console.log(`⚠️ Recheck step completed without post-job images for job ${jobCode}`);

                  // Send notification about missing post-job images
                  await notificationHelper.notifyMissingPostJobImages(
                    companyId,
                    locationId,
                    jobCode,
                    vehicleInfo,
                    jobId,
                    staffName
                  );
                }
              }
            } catch (imageCheckError) {
              console.error('endStepTimer - Error checking post-job images:', imageCheckError);
              // Don't fail the step completion, just log the error
            }
          }

          try {
            const nh = require('../../utils/notificationHelper');
            await nh.notifyPickupWorkflowIfApplicable(companyId, locationId, jobId, stepName);
          } catch (pickupWorkflowErr) {
            console.error('endStepTimer - pickup workflow notification:', pickupWorkflowErr);
          }

          return res.json({
            success: true,
            message: "Stage step completed",
            timing: {
              started_at: stages[stageIdx].started_at || null,
              completed_at: stages[stageIdx].completed_at || nowIso,
              duration_minutes: stages[stageIdx].duration_minutes || null,
              status: 'completed'
            }
          });
        }
      }

      return res.status(404).json({
        success: false,
        message: "Step assignment record not found"
      });
    }

    if (!existingAssignment.started_at) {
      return res.status(400).json({
        success: false,
        message: "Step has not been started yet"
      });
    }

    if (isAssignmentCompleted(existingAssignment)) {
      return res.json({
        success: true,
        message: "Step already completed",
        skipped: true,
        timing: {
          started_at: existingAssignment.started_at,
          completed_at: existingAssignment.completed_at,
          status: 'completed',
        },
      });
    }

    const startTime = new Date(existingAssignment.started_at);
    const endTime = new Date();
    const durationMinutes = Math.round((endTime - startTime) / 60000);

    const updateData = {
      completed_at: endTime.toISOString(),
      duration_minutes: durationMinutes,
      status: 'completed',
      notes: notes || null,
      updated_at: new Date().toISOString()
    };

    if (!existingAssignment.assigned_staff_id) {
      updateData.assigned_staff_id = staffId;
    }

    const { data, error } = await updateOne(
      'job_step_assignments',
      updateData,
      'id = $1',
      [existingAssignment.id]
    );

    if (error) throw error;

    try {
      const { syncJobOperationalStatus } = require('../../utils/jobStatusLifecycle');
      await syncJobOperationalStatus(null, {
        jobId,
        companyId,
        job,
        stages: job.stages,
        forceActiveStep: false,
      });
    } catch (syncErr) {
      console.error('tier4 endStepTimer syncJobOperationalStatus:', syncErr);
    }

    const resolvedServiceStepId = serviceStepId || data?.service_step_id;
    try {
      const { applyServiceStepDurationOverrunIfNeeded } = require('../../utils/serviceStepDurationDelay');
      await applyServiceStepDurationOverrunIfNeeded({
        companyId,
        locationId,
        jobId,
        userId,
        staffId,
        serviceStepId: resolvedServiceStepId,
        actualDurationMinutes: durationMinutes,
        stepName,
        serviceName,
      });
    } catch (durErr) {
      console.error('tier4 endStepTimer duration overrun check:', durErr);
    }

    // ============================================
    // NOTIFY NEXT PERSON IN LINE
    // ============================================
    try {
      const notificationHelper = require('../../utils/notificationHelper');
      await notificationHelper.processServiceStepEndNotifications({
        companyId,
        locationId,
        jobId,
        staffId,
        stepName,
        serviceName,
        serviceStepId: resolvedServiceStepId,
        currentAssignmentId: existingAssignment.id,
        isBulkOperation: isBulkOperation === true,
        runCompletionFlow: isBulkOperation !== true,
        isStage: isStage === true,
      });
    } catch (notificationError) {
      console.error('Error sending next step notification:', notificationError);
      // Don't fail the step completion if notification fails
    }

    try {
      const nh = require('../../utils/notificationHelper');
      await nh.notifyPickupWorkflowIfApplicable(companyId, locationId, jobId, stepName);
    } catch (pickupWorkflowErr) {
      console.error('endStepTimer - pickup workflow notification:', pickupWorkflowErr);
    }

    res.json({
      success: true,
      message: "Step completed",
      timing: {
        started_at: data.started_at,
        completed_at: data.completed_at,
        duration_minutes: data.duration_minutes,
        status: data.status
      }
    });
  } catch (err) {
    console.error("Error in endStepTimer:", err);
    res.status(500).json({
      success: false,
      message: "Failed to end step timer",
      error: err.message
    });
  }
};

// 📌 Finalize notifications after bulk End All for a service (single completion flow)
exports.finalizeBulkServiceStepEnd = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId } = req.params;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id, first_name, last_name FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user',
      });
    }

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, location_id FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    const notificationHelper = require('../../utils/notificationHelper');
    const completedByStaffName =
      `${staff.first_name || ''} ${staff.last_name || ''}`.trim() || 'Previous staff';

    const result = await notificationHelper.notifyReadyForPickupAssigneeWhenServiceWorkComplete({
      companyId,
      locationId: locationId || job.location_id,
      jobId: parseInt(jobId, 10),
      completedByStaffId: staff.id,
      completedByStaffName,
    });

    return res.json({
      success: true,
      message: 'Bulk service step completion notifications processed',
      result,
    });
  } catch (err) {
    console.error('Error in finalizeBulkServiceStepEnd:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to finalize bulk service step notifications',
      error: err.message,
    });
  }
};

// 📌 Mark re-image stage as optional / not needed (excluded from job summary step counts)
exports.waiveReimageStep = async (req, res) => {
  try {
    const { companyId, id: userId, tier_level } = req.user;
    const { jobId } = req.params;
    const { stageIndex } = req.body;

    if (stageIndex === undefined || stageIndex === null) {
      return res.status(400).json({ success: false, message: 'stageIndex is required' });
    }

    const idx = parseInt(stageIndex, 10);
    if (Number.isNaN(idx) || idx < 0) {
      return res.status(400).json({ success: false, message: 'Invalid stageIndex' });
    }

    const isReimageStepName = (name) => {
      const n = (name || '').toUpperCase();
      return n.startsWith('RE-IMAGE') || n.startsWith('REIMAGE');
    };

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({ success: false, message: 'Staff record not found for this user' });
    }

    const staffId = staff.id;

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, assigned_staff_ids, stages, delays, delay_time, delayed
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({ success: false, message: 'Job not found' });
    }

    const isAdmin = Number(tier_level) === 1;
    const isTagged = await isStaffTaggedOnJob(job, staffId, null);

    if (!isAdmin && !isTagged) {
      return res.status(403).json({ success: false, message: 'Job not assigned to you' });
    }

    const stages = Array.isArray(job.stages) ? [...job.stages] : [];
    if (idx >= stages.length) {
      return res.status(400).json({ success: false, message: 'Invalid stage index' });
    }

    const stage = stages[idx];
    if (!stage || !isReimageStepName(stage.name)) {
      return res.status(400).json({ success: false, message: 'This step is not a re-image stage' });
    }

    if (stage.status === 'Not Needed') {
      const completedStages = stages.filter(s =>
        s && (s.status === 'Completed' || s.status === 'Done' || s.status === 'Not Needed')
      ).length;
      const calculatedProgress = stages.length > 0 ? Math.round((completedStages / stages.length) * 100) : 0;
      return res.json({
        success: true,
        message: 'Re-image step already marked as not needed',
        stage: stages[idx],
        job: { ...job, stages, progress: calculatedProgress }
      });
    }

    if (stage.status === 'Completed' || stage.status === 'Done') {
      return res.status(400).json({ success: false, message: 'Re-image step is already completed' });
    }

    const { canStaffWaiveReimage } = require('../../utils/jobStageStepHelpers');
    const canWaive = await canStaffWaiveReimage(stages, staffId, null);

    if (!isAdmin && !canWaive) {
      return res.status(403).json({
        success: false,
        message: 'Only staff assigned to Pickup/Payment or Ready for Pickup can mark re-image as not needed.'
      });
    }

    stages[idx] = { ...stages[idx], status: 'Not Needed' };

    const completedStages = stages.filter(s =>
      s && (s.status === 'Completed' || s.status === 'Done' || s.status === 'Not Needed')
    ).length;
    const calculatedProgress = stages.length > 0 ? Math.round((completedStages / stages.length) * 100) : 0;

    const prevDelays = Array.isArray(job.delays) ? job.delays : [];
    const { delaysHasDurationExceeded } = require('../../utils/serviceStepDurationDelay');

    const updateData = {
      stages,
      progress: calculatedProgress,
      updated_at: new Date().toISOString(),
      delayed: stages.some((s) => s && s.status === 'Delayed') || delaysHasDurationExceeded(prevDelays),
    };

    const { data: updatedJob, error: updateError } = await updateOne(
      'jobs',
      updateData,
      'id = $1 AND company_id = $2',
      [jobId, companyId]
    );

    if (updateError) {
      throw updateError;
    }

    res.json({
      success: true,
      message: 'Re-image step marked as not needed',
      stage: stages[idx],
      job: updatedJob
    });
  } catch (err) {
    console.error('Error in waiveReimageStep:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to update re-image step',
      error: err.message
    });
  }
};

// 📌 Update stage status
exports.updateStageStatus = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId } = req.params;
    const { stageIndex, status } = req.body;

    console.log('updateStageStatus called - jobId:', jobId, 'stageIndex:', stageIndex, 'status:', status);

    if (!jobId || jobId === 'undefined' || jobId === 'null') {
      return res.status(400).json({
        success: false,
        message: 'Invalid job ID'
      });
    }

    if (stageIndex === undefined || !status) {
      return res.status(400).json({
        success: false,
        message: 'stageIndex and status are required'
      });
    }

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const staffId = staff.id;

    // Fetch the job with its stages (delays* for step-delay tracking)
    const { data: job, error: jobError } = await queryOne(
      `SELECT id, assigned_staff_ids, stages, status, company_id, delays, delay_time, delayed
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: 'Job not found'
      });
    }

    const isAdmin = req.user.tier_level === 1;

    // Validate status (Done removed - use Completed instead)
    const validStatuses = ['Waiting', 'In Progress', 'Completed', 'Delayed'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Valid statuses: ${validStatuses.join(', ')}`
      });
    }

    const stages = Array.isArray(job.stages) ? [...job.stages] : [];
    if (stageIndex < 0 || stageIndex >= stages.length) {
      return res.status(400).json({
        success: false,
        message: 'Invalid stage index'
      });
    }

    // Check if the current staff is assigned to this specific stage
    const currentStage = stages[stageIndex];
    if (!isAdmin && currentStage && currentStage.staffId) {
      let isStageAssignedToCurrentStaff = false;

      // Check if it's a direct staff assignment
      if (currentStage.staffId === staffId || currentStage.staffId === String(staffId)) {
        isStageAssignedToCurrentStaff = true;
      }
      // Check if it's a group assignment
      else if (typeof currentStage.staffId === 'string' && currentStage.staffId.startsWith('group_')) {
        const groupId = currentStage.staffId.replace('group_', '');
        try {
          const { data: groupMembership, error: membershipError } = await queryMaybeOne(
            `SELECT group_id FROM staff_group_members WHERE staff_id = $1 AND group_id = $2`,
            [staffId, groupId]
          );

          if (!membershipError && groupMembership) {
            isStageAssignedToCurrentStaff = true;
          }
        } catch (membershipCheckError) {
          console.error('Error checking group membership:', membershipCheckError);
        }
      }

      // Fallback: If staff is tagged on the job (direct or via group), allow it
      const isJobAssigned = await isStaffTaggedOnJob(job, staffId, null);

      if (!isStageAssignedToCurrentStaff && !isJobAssigned) {
        return res.status(403).json({
          success: false,
          message: 'This step is not assigned to you. Only assigned staff can update step status.'
        });
      }
    }

    if (status === 'Completed') {
      const { assertStageCompletionImagesUploaded } = require('../../utils/jobStageStepHelpers');
      const stageName = stages[stageIndex]?.name;
      const imageError = await assertStageCompletionImagesUploaded(stageName, jobId, companyId);
      if (imageError) {
        return res.status(400).json({
          success: false,
          message: imageError,
        });
      }
    }

    const { applyStageStatusTiming } = require('../../utils/jobStageStepHelpers');
    stages[stageIndex] = applyStageStatusTiming(
      stages[stageIndex],
      status,
      new Date().toISOString()
    );

    // Calculate progress based on completed stages (exclude optional driver relocation)
    const { isDriverStepName } = require('../../utils/driverJobSteps');
    const progressStages = stages.filter((s) => s && !isDriverStepName(s.name));
    const totalStages = progressStages.length;
    const completedStages = progressStages.filter(s =>
      s && (s.status === 'Completed' || s.status === 'Done' || s.status === 'Not Needed')
    ).length;
    const calculatedProgress = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 0;

    const hasDelayedStage = stages.some((s) => s && s.status === 'Delayed');
    const prevDelays = Array.isArray(job.delays) ? job.delays : [];
    const prevDelayTime = Number(job.delay_time) || 0;
    const { delaysHasDurationExceeded } = require('../../utils/serviceStepDurationDelay');

    // Prepare update object (keep job in in_progress/waiting for reports; use delayed flag + delays jsonb)
    const {
      deriveOperationalJobStatus,
      resolveHasActiveStep,
      MANUAL_OR_TERMINAL,
      normalizeJobStatus,
      hasJobStartTime,
      stagesShowJobStarted,
      earliestStageStartIso,
    } = require('../../utils/jobStatusLifecycle');
    const hasActiveStep = await resolveHasActiveStep(null, jobId, stages);
    const derivedStatus = deriveOperationalJobStatus(
      { ...job, stages },
      { hasActiveStep, stages }
    );
    const statusUpdate = MANUAL_OR_TERMINAL.has(normalizeJobStatus(job.status))
      ? {}
      : { status: derivedStatus };

    const updateData = {
      stages: stages,
      progress: calculatedProgress,
      updated_at: new Date().toISOString(),
      ...statusUpdate,
    };

    if (
      !hasJobStartTime(job) &&
      (stagesShowJobStarted(stages) ||
        derivedStatus === 'waiting' ||
        derivedStatus === 'in_progress')
    ) {
      const { applyStartTimeToDetails } = require('../../utils/jobCreationTimer');
      const startIso = earliestStageStartIso(stages) || new Date().toISOString();
      updateData.details = applyStartTimeToDetails(job.details, startIso, job);
    }

    let mergedDelays = prevDelays;

    let insertedDelayRowId = null;
    if (status === 'Delayed') {
      const delayMinutes = Math.max(1, parseInt(req.body.delay_minutes, 10) || 15);
      const delayReason =
        (req.body.delay_reason && String(req.body.delay_reason).trim()) || 'Step marked delayed';
      try {
        const { data: jdIns, error: jdInsErr } = await insert('job_delays', {
          company_id: companyId,
          job_id: parseInt(jobId, 10),
          minutes: delayMinutes,
          reason: delayReason,
          reported_by: userId,
          stage_index: stageIndex,
          step_name: stages[stageIndex]?.name || null,
          source: 'stage_status',
          approval_status: 'pending',
        });
        if (jdInsErr) {
          console.error('tier4 updateStageStatus job_delays insert:', jdInsErr);
        } else {
          insertedDelayRowId = jdIns?.id || null;
        }
      } catch (jdErr) {
        console.error('tier4 updateStageStatus job_delays insert:', jdErr);
      }

      mergedDelays = [
        ...prevDelays,
        {
          at: new Date().toISOString(),
          stage_index: stageIndex,
          step_name: stages[stageIndex]?.name || null,
          staff_id: staffId,
          delay_minutes: delayMinutes,
          reason: delayReason,
          source: 'stage_status',
          ...(insertedDelayRowId ? { job_delay_id: insertedDelayRowId } : {}),
        },
      ];
      updateData.delays = mergedDelays;
      updateData.delay_time = prevDelayTime + delayMinutes;
    }

    updateData.delayed = hasDelayedStage || delaysHasDurationExceeded(mergedDelays);

    const { data: updatedJob, error: updateError } = await updateOne(
      'jobs',
      updateData,
      'id = $1 AND company_id = $2',
      [jobId, companyId]
    );

    if (updateError) {
      throw updateError;
    }

    if (status === 'Completed') {
      try {
        const nh = require('../../utils/notificationHelper');
        await nh.notifyPickupWorkflowIfApplicable(companyId, locationId, jobId, stages[stageIndex]?.name);
      } catch (pickupWorkflowErr) {
        console.error('updateStageStatus - pickup workflow notification:', pickupWorkflowErr);
      }
    }

    if (status === 'Delayed') {
      try {
        const nh = require('../../utils/notificationHelper');
        const jc = updatedJob?.job_code || `Job #${jobId}`;
        const veh = updatedJob?.vehicle || 'Vehicle';
        const sn = stages[stageIndex]?.name || 'Step';
        await nh.notifyJobStepDelayed(
          companyId,
          locationId,
          jc,
          veh,
          sn,
          parseInt(jobId, 10),
          insertedDelayRowId
        );
      } catch (delayNotifErr) {
        console.error('updateStageStatus - delay notification:', delayNotifErr);
      }
    }

    res.json({
      success: true,
      message: 'Stage status updated successfully',
      stage: stages[stageIndex],
      job: updatedJob
    });
  } catch (err) {
    console.error('Error in updateStageStatus:', err);
    res.status(500).json({
      success: false,
      message: 'Failed to update stage status',
      error: err.message
    });
  }
};

// 📌 Complete job
exports.completeJob = async (req, res) => {
  try {
    const { companyId, locationId, id: userId } = req.user;
    const { jobId } = req.params;

    const { data: staff, error: staffError } = await queryOne(
      `SELECT id FROM staff WHERE user_id = $1 AND company_id = $2`,
      [userId, companyId]
    );

    if (staffError || !staff) {
      return res.status(400).json({
        success: false,
        message: 'Staff record not found for this user'
      });
    }

    const { data: job, error: jobError } = await queryOne(
      `SELECT id, assigned_staff_ids, status, location_id, created_at, updated_at, stages, details, services
       FROM jobs WHERE id = $1 AND company_id = $2`,
      [jobId, companyId]
    );

    if (jobError || !job) {
      return res.status(404).json({
        success: false,
        message: "Job not found"
      });
    }

    const isAdmin = req.user.tier_level === 1;
    const isTagged = await isStaffTaggedOnJob(job, staff.id, null);

    if (!isTagged && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Job not assigned to you"
      });
    }

    if (job.status === 'completed') {
      return res.status(400).json({
        success: false,
        message: "Job is already completed"
      });
    }

    // Get job start time from stored details (set when job status changed to in_progress)
    let jobStartTime = null;
    let currentDetails = null;

    // Parse existing details
    if (job.details) {
      try {
        currentDetails = typeof job.details === 'string'
          ? JSON.parse(job.details)
          : job.details;

        // PRIMARY: Use stored job_start_time
        if (currentDetails.job_start_time) {
          jobStartTime = new Date(currentDetails.job_start_time);
        }
      } catch (e) {
        console.log('Could not parse job details:', e);
      }
    }

    // FALLBACK: If no stored job_start_time, use updated_at or created_at
    if (!jobStartTime) {
      if (job.updated_at) {
        jobStartTime = new Date(job.updated_at);
      } else if (job.created_at) {
        jobStartTime = new Date(job.created_at);
      } else {
        jobStartTime = new Date();
      }
    }

    const completionTime = new Date();
    const wallMinutes = Math.max(0, Math.round((completionTime - jobStartTime) / 60000));
    let bufferMinutes = 0;
    try {
      const { computeJobServiceStepBuffer } = require("../../utils/jobInterStepBuffer");
      const buf = await computeJobServiceStepBuffer(null, jobId, job.services || [], {
        now: completionTime,
      });
      bufferMinutes = buf.bufferMinutesTotal || 0;
    } catch (bufErr) {
      console.error("completeJob buffer calc:", bufErr);
    }
    const totalDurationMinutes = Math.max(0, wallMinutes - bufferMinutes);

    const updateData = {
      status: 'completed',
      updated_at: new Date().toISOString()
    };

    // Update details with completion info
    const updatedDetails = currentDetails || {};
    updatedDetails.total_duration_minutes = totalDurationMinutes;
    updatedDetails.buffer_time_minutes = bufferMinutes;
    updatedDetails.completed_at = new Date().toISOString();
    // Preserve existing job_start_time or store it now
    if (!updatedDetails.job_start_time) {
      updatedDetails.job_start_time = jobStartTime.toISOString();
    }
    updateData.details = updatedDetails;

    const { data: updatedJob, error: updateError } = await queryOne(
      `UPDATE jobs SET ${Object.keys(updateData).map((k, i) => `${k} = $${i + 1}`).join(", ")}
       WHERE id = $${Object.keys(updateData).length + 1}
       RETURNING *, (SELECT json_build_object('name', c.name) FROM customers c WHERE c.id = jobs.customer_id) AS customers`,
      [...Object.values(updateData), jobId]
    );

    if (updateError) {
      throw updateError;
    }

    // Deduct stock for absolute-consumption SKU items on job completion
    try {
      const { deductStockOnJobCompletion } = require('../../utils/stockDeductionHelper');
      await deductStockOnJobCompletion(companyId, parseInt(jobId, 10));
    } catch (deductErr) {
      console.error('Error deducting stock on job completion:', deductErr);
    }

    // Send notification to Tier 1, 2, 3 that job is completed and billing needs to be finalized
    try {
      const notificationHelper = require('../../utils/notificationHelper');

      const jobCode = updatedJob.job_code || updatedJob.job_id || `JOB-${updatedJob.id}`;
      const vehicleInfo = updatedJob.vehicle || 'Vehicle';
      const customerName = updatedJob.customer_name || 'Customer';

      await notificationHelper.notifyJobReadyForBilling(
        companyId,
        job.location_id || locationId,
        jobCode,
        vehicleInfo,
        customerName,
        updatedJob.id
      );
      console.log(`Sent billing notification for job ${updatedJob.id}`);

      // Notify Admin (Tier 1) with detailed completion info
      const { data: locationData } = await queryOne(
      `SELECT name, branch_code FROM locations WHERE id = $1`,
      [job.location_id || locationId]
    );

      let staffNames = 'None assigned';
      if (updatedJob.assigned_staff_ids && updatedJob.assigned_staff_ids.length > 0) {
        const staffPh = (updatedJob.assigned_staff_ids || []).map((_, i) => `$${i + 1}`).join(', ');
    const { data: staffList } = staffPh
      ? await query(`SELECT first_name, last_name FROM staff WHERE id IN (${staffPh})`, updatedJob.assigned_staff_ids)
      : { data: [] };
        if (staffList) {
          staffNames = staffList.map(s => `${s.first_name} ${s.last_name}`).join(', ');
        }
      }

      const detailsString = `Vehicle: ${vehicleInfo}\nBranch: ${locationData?.branch_code || 'N/A'}\nLocation: ${locationData?.name || 'N/A'}\nAssigned Staff: ${staffNames}`;

      await notificationHelper.notifyJobCompletionDetail(
        companyId,
        job.location_id || locationId,
        jobCode,
        detailsString,
        updatedJob.id
      );
      console.log(`Sent detailed admin completion notification for job ${updatedJob.id}`);

      await notificationHelper.notifyDriverJobCompleted(
        companyId,
        job.location_id || locationId,
        jobCode,
        updatedJob.id,
        vehicleInfo
      );
      console.log(`Sent driver completion notification for job ${updatedJob.id}`);
    } catch (notificationError) {
      console.error('Error sending notifications in completeJob:', notificationError);
    }

    res.json({
      success: true,
      message: "Job completed successfully. Billing notification sent to managers.",
      job: {
        id: updatedJob.id,
        status: updatedJob.status,
        completed_at: updateData.details?.completed_at || updatedJob.updated_at,
        total_duration_minutes: totalDurationMinutes,
        buffer_time_minutes: bufferMinutes,
        total_duration_hours: (totalDurationMinutes / 60).toFixed(2)
      }
    });

  } catch (err) {
    console.error("Error in completeJob:", err);
    res.status(500).json({
      success: false,
      message: "Failed to complete job",
      error: err.message
    });
  }
};
