const { query, queryOne, updateOne } = require("../../utils/pg");
const { parseJobDetails } = require("../../utils/jobCreationTimer");
const { resolveServiceNamesForJobs } = require("../../utils/resolveServiceNamesForJobs");
const notificationHelper = require("../../utils/notificationHelper");
const {
  isDriverToWorkshopStepName,
  isDriverToParkingStepName,
  markDriverStageCompleted,
  appendRelocationLog,
  areServiceStagesCompleted,
} = require("../../utils/driverJobSteps");

const JOB_EMBED_SELECT = `
  j.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS customers,
  json_build_object('id', b.id, 'name', b.name, 'bay_number', b.bay_number) AS bays,
  json_build_object('id', l.id, 'name', l.name, 'branch_code', l.branch_code) AS locations`;

const JOB_EMBED_FROM = `
  FROM jobs j
  LEFT JOIN customers c ON c.id = j.customer_id
  LEFT JOIN bays b ON b.id = j.bay_id
  LEFT JOIN locations l ON l.id = j.location_id`;

function getLocationId(req) {
  return req.user.locationId || req.user.location_id;
}

function getCompanyId(req) {
  return req.user.companyId || req.user.company_id;
}

function normalizeStatus(status) {
  return String(status || "").toLowerCase().replace(/\s+/g, "_");
}

function getCompletedAt(job) {
  const details = parseJobDetails(job?.details);
  return details.completed_at || null;
}

async function resolveActingStaff(req, companyId) {
  const userId = req.user.id || req.user.userId;
  const { data: staff } = await queryOne(
    `SELECT id, first_name, last_name, tier_level
     FROM staff
     WHERE company_id = $1 AND user_id = $2
     LIMIT 1`,
    [companyId, userId]
  );
  if (!staff) {
    return { staffId: null, staffName: req.user.name || req.user.email || "Driver" };
  }
  const staffName = [staff.first_name, staff.last_name].filter(Boolean).join(" ").trim() || "Driver";
  return { staffId: staff.id, staffName };
}

exports.getAllJobs = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const locationId = getLocationId(req);
    const { status, priority, include_completed_driving } = req.query;

    if (!companyId || !locationId) {
      return res.status(403).json({
        success: false,
        message: "Driver tier requires company and branch location assignment",
      });
    }

    let sql = `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM}
      WHERE j.company_id = $1 AND j.location_id = $2`;
    const params = [companyId, locationId];
    let idx = 3;

    // Driving tab default: hide finished relocation cycles and cancelled jobs
    if (String(include_completed_driving || "").toLowerCase() !== "true") {
      sql += ` AND COALESCE(j.relocation_status, 'at_parking') <> 'back_to_parking'
               AND LOWER(REPLACE(COALESCE(j.status, ''), ' ', '_')) <> 'cancelled'`;
    }

    if (status) {
      sql += ` AND j.status = $${idx++}`;
      params.push(status);
    }
    if (priority) {
      sql += ` AND j.priority = $${idx++}`;
      params.push(priority);
    }
    sql += ` ORDER BY j.created_at DESC`;

    const { data, error } = await query(sql, params);
    if (error) throw error;

    const jobs = await resolveServiceNamesForJobs(data || [], companyId);

    res.json({ success: true, count: jobs.length, jobs });
  } catch (err) {
    console.error("tier8 getAllJobs:", err);
    res.status(500).json({ success: false, message: "Failed to fetch jobs", error: err.message });
  }
};

exports.getJobStats = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const locationId = getLocationId(req);

    if (!companyId || !locationId) {
      return res.status(403).json({
        success: false,
        message: "Driver tier requires company and branch location assignment",
      });
    }

    const { data, error } = await query(
      `SELECT id, status, relocation_status FROM jobs WHERE company_id = $1 AND location_id = $2`,
      [companyId, locationId]
    );

    if (error) throw error;

    const jobs = data || [];
    const stats = {
      total: jobs.length,
      pending: jobs.filter((j) => ["pending", "waiting"].includes(normalizeStatus(j.status))).length,
      in_progress: jobs.filter((j) => normalizeStatus(j.status) === "in_progress").length,
      completed: jobs.filter((j) => normalizeStatus(j.status) === "completed").length,
      at_parking: jobs.filter((j) => (j.relocation_status || "at_parking") === "at_parking").length,
      at_workshop: jobs.filter((j) => j.relocation_status === "at_workshop").length,
      back_to_parking: jobs.filter((j) => j.relocation_status === "back_to_parking").length,
      active_driving: jobs.filter(
        (j) =>
          (j.relocation_status || "at_parking") !== "back_to_parking" &&
          normalizeStatus(j.status) !== "cancelled"
      ).length,
    };

    res.json({ success: true, stats });
  } catch (err) {
    console.error("tier8 getJobStats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch job stats", error: err.message });
  }
};

exports.getJobById = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const locationId = getLocationId(req);
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM}
       WHERE j.id = $1 AND j.company_id = $2 AND j.location_id = $3`,
      [id, companyId, locationId]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }

    const [resolvedJob] = await resolveServiceNamesForJobs([data], companyId);

    res.json({ success: true, job: resolvedJob });
  } catch (err) {
    console.error("tier8 getJobById:", err);
    res.status(500).json({ success: false, message: "Failed to fetch job", error: err.message });
  }
};

exports.updateRelocationStatus = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const locationId = getLocationId(req);
    const { id } = req.params;
    const { action } = req.body;

    if (!action || !["move_to_workshop", "return_to_parking"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "action must be move_to_workshop or return_to_parking",
      });
    }

    const { data: job, error: fetchError } = await queryOne(
      `SELECT id, status, details, stages, relocation_status, moved_to_workshop_at, returned_to_parking_at,
              job_code, human_code, vehicle, customer_name
       FROM jobs WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, companyId, locationId]
    );

    if (fetchError || !job) {
      return res.status(404).json({ success: false, message: "Job not found" });
    }

    const { staffId, staffName } = await resolveActingStaff(req, companyId);
    const currentRelocation = job.relocation_status || "at_parking";
    const now = new Date().toISOString();
    const updateData = { updated_at: now };
    let logAction = action;
    let nextRelocation = currentRelocation;

    if (action === "move_to_workshop") {
      if (currentRelocation !== "at_parking") {
        return res.status(400).json({
          success: false,
          message: "Vehicle must be at parking before moving to workshop",
        });
      }
      nextRelocation = "at_workshop";
      updateData.relocation_status = "at_workshop";
      updateData.moved_to_workshop_at = now;
      updateData.stages = markDriverStageCompleted(job.stages, isDriverToWorkshopStepName, {
        at: now,
        staffId,
        staffName,
      });
    } else {
      if (currentRelocation !== "at_workshop") {
        return res.status(400).json({
          success: false,
          message: "Vehicle must be at workshop before returning to parking",
        });
      }
      const completedAt = getCompletedAt(job);
      const statusNorm = normalizeStatus(job.status);
      const servicesDone = areServiceStagesCompleted(job);
      if (statusNorm !== "completed" && !completedAt && !servicesDone) {
        return res.status(400).json({
          success: false,
          message: "Finish service work before returning vehicle to parking",
        });
      }
      nextRelocation = "back_to_parking";
      updateData.relocation_status = "back_to_parking";
      updateData.returned_to_parking_at = now;
      updateData.stages = markDriverStageCompleted(job.stages, isDriverToParkingStepName, {
        at: now,
        staffId,
        staffName,
      });
    }

    updateData.details = appendRelocationLog(job.details, {
      action: logAction,
      from: currentRelocation,
      to: nextRelocation,
      staff_id: staffId,
      staff_name: staffName,
      at: now,
    });

    const { data: updated, error: updateError } = await updateOne(
      "jobs",
      updateData,
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (updateError) throw updateError;

    const { data: fullJob } = await queryOne(
      `SELECT ${JOB_EMBED_SELECT} ${JOB_EMBED_FROM} WHERE j.id = $1`,
      [id]
    );

    const [resolvedJob] = await resolveServiceNamesForJobs([fullJob], companyId);

    try {
      const jobCode = job.job_code || job.human_code || `Job #${job.id}`;
      if (action === "move_to_workshop" && typeof notificationHelper.notifyDriverVehicleMoved === "function") {
        await notificationHelper.notifyDriverVehicleMoved(
          companyId,
          locationId,
          jobCode,
          job.id,
          job.vehicle,
          staffName
        );
      }
    } catch (notifyErr) {
      console.error("tier8 relocation notify:", notifyErr);
    }

    res.json({
      success: true,
      message: action === "move_to_workshop" ? "Vehicle moved to workshop" : "Vehicle returned to parking",
      job: resolvedJob || updated,
    });
  } catch (err) {
    console.error("tier8 updateRelocationStatus:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update relocation status",
      error: err.message,
    });
  }
};
