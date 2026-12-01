/**
 * Bulk-complete all waiting and in_progress jobs for a company.
 *
 * Mirrors tier5 completeJob: sets status/progress/stages/details, closes open
 * job_step_assignments, and runs stock deduction per job.
 *
 * Usage (from car_crm_backend):
 *   node scripts/completeActiveJobs.js              # dry-run (preview only)
 *   node scripts/completeActiveJobs.js --execute    # apply changes
 *
 * Optional env overrides:
 *   CLEANUP_COMPANY_ID=<uuid>
 */

require("dotenv").config();
const { query, update, updateOne, pool } = require("../utils/pg");
const { deductStockOnJobCompletion } = require("../utils/stockDeductionHelper");
const { computeJobServiceStepBuffer } = require("../utils/jobInterStepBuffer");

const COMPANY_ID =
  process.env.CLEANUP_COMPANY_ID || "be882b15-53b9-4421-b87b-b88a672f4bf8";

const EXECUTE = process.argv.includes("--execute");
const TARGET_STATUSES = ["not_started", "waiting", "in_progress", "Waiting", "pending"];

function parseDetails(raw) {
  if (!raw) return {};
  if (typeof raw === "object") return { ...raw };
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function resolveJobStartTime(job, details) {
  if (details.job_start_time) {
    return new Date(details.job_start_time);
  }
  if (job.updated_at) return new Date(job.updated_at);
  if (job.created_at) return new Date(job.created_at);
  return new Date();
}

function markStagesCompleted(stages) {
  if (!Array.isArray(stages)) return stages;
  return stages.map((stage) => {
    if (!stage || typeof stage !== "object") return stage;
    const status = String(stage.status || "").trim();
    if (
      status === "Not Needed" ||
      status === "Done" ||
      status === "Completed"
    ) {
      return stage;
    }
    return { ...stage, status: "Completed" };
  });
}

function isAssignmentCompleted(assignment) {
  return !!(
    assignment?.completed_at ||
    String(assignment?.status || "").toLowerCase() === "completed"
  );
}

async function completeOpenStepAssignments(jobId, completionTime) {
  const { data: assignments, error } = await query(
    `SELECT id, started_at, completed_at, status
     FROM job_step_assignments
     WHERE job_id = $1`,
    [jobId]
  );

  if (error) {
    throw new Error(
      `Failed to fetch job_step_assignments for job ${jobId}: ${error.message}`
    );
  }

  const open = (assignments || []).filter((a) => !isAssignmentCompleted(a));
  if (!open.length) return 0;

  let updated = 0;
  for (const assignment of open) {
    const endTime = completionTime.toISOString();
    const startTime = assignment.started_at
      ? new Date(assignment.started_at)
      : completionTime;
    const durationMinutes = Math.max(
      0,
      Math.round((completionTime - startTime) / 60000)
    );

    const patch = {
      status: "completed",
      completed_at: endTime,
      duration_minutes: durationMinutes,
      updated_at: endTime,
    };
    if (!assignment.started_at) {
      patch.started_at = startTime.toISOString();
    }

    const { error: updateErr } = await updateOne(
      "job_step_assignments",
      patch,
      "id = $1",
      [assignment.id]
    );

    if (updateErr) {
      throw new Error(
        `Failed to complete assignment ${assignment.id}: ${updateErr.message}`
      );
    }
    updated += 1;
  }

  return updated;
}

async function buildJobUpdate(job, completionTime) {
  const details = parseDetails(job.details);
  const jobStartTime = resolveJobStartTime(job, details);

  const wallMinutes = Math.max(
    0,
    Math.round((completionTime - jobStartTime) / 60000)
  );

  let bufferMinutes = 0;
  try {
    const buf = await computeJobServiceStepBuffer(
      null,
      job.id,
      job.services || [],
      { now: completionTime }
    );
    bufferMinutes = buf.bufferMinutesTotal || 0;
  } catch (err) {
    console.warn(`  Warning: buffer calc failed for job ${job.id}: ${err.message}`);
  }

  const totalDurationMinutes = Math.max(0, wallMinutes - bufferMinutes);
  const updatedDetails = {
    ...details,
    total_duration_minutes: totalDurationMinutes,
    buffer_time_minutes: bufferMinutes,
    completed_at: completionTime.toISOString(),
  };
  if (!updatedDetails.job_start_time) {
    updatedDetails.job_start_time = jobStartTime.toISOString();
  }

  const stages = markStagesCompleted(job.stages);

  return {
    status: "completed",
    progress: 100,
    delayed: false,
    stages,
    details: updatedDetails,
    updated_at: completionTime.toISOString(),
  };
}

async function fetchTargetJobs() {
  const statusPlaceholders = TARGET_STATUSES.map((_, i) => `$${i + 2}`).join(", ");
  const { data, error } = await query(
    `SELECT id, job_code, human_code, status, location_id, created_at, updated_at, stages, details, services, progress
     FROM jobs
     WHERE company_id = $1 AND status IN (${statusPlaceholders})
     ORDER BY id ASC`,
    [COMPANY_ID, ...TARGET_STATUSES]
  );

  if (error) {
    throw new Error(`Failed to fetch jobs: ${error.message}`);
  }

  return data || [];
}

async function main() {
  console.log("Bulk-complete waiting / in_progress jobs");
  console.log(`Company ID: ${COMPANY_ID}`);
  console.log(`Statuses: ${TARGET_STATUSES.join(", ")}`);
  console.log(`Mode: ${EXECUTE ? "EXECUTE (will update)" : "DRY-RUN (preview only)"}`);
  console.log("");

  const jobs = await fetchTargetJobs();

  if (!jobs.length) {
    console.log("No matching jobs found.");
    return;
  }

  const byStatus = {};
  for (const job of jobs) {
    byStatus[job.status] = (byStatus[job.status] || 0) + 1;
  }

  console.log(`Found ${jobs.length} job(s):`);
  for (const [status, count] of Object.entries(byStatus)) {
    console.log(`  ${status}: ${count}`);
  }
  console.log("");

  let jobsUpdated = 0;
  let assignmentsUpdated = 0;
  let stockDeductions = 0;
  const errors = [];

  for (const job of jobs) {
    const label =
      job.job_code || job.human_code || `JOB-${job.id}`;
    console.log(`Job ${job.id} (${label}) — status: ${job.status}, progress: ${job.progress ?? 0}%`);

    if (!EXECUTE) continue;

    const completionTime = new Date();

    try {
      const updateData = await buildJobUpdate(job, completionTime);

      const { error: jobErr } = await update(
        "jobs",
        updateData,
        "id = $1 AND company_id = $2",
        [job.id, COMPANY_ID]
      );

      if (jobErr) {
        throw new Error(jobErr.message);
      }

      const closedAssignments = await completeOpenStepAssignments(
        job.id,
        completionTime
      );

      let deductResult = { deducted: 0, errors: [] };
      try {
        deductResult = await deductStockOnJobCompletion(COMPANY_ID, job.id);
      } catch (deductErr) {
        console.warn(`  Warning: stock deduction failed: ${deductErr.message}`);
      }

      jobsUpdated += 1;
      assignmentsUpdated += closedAssignments;
      stockDeductions += deductResult.deducted || 0;

      console.log(
        `  -> completed (assignments closed: ${closedAssignments}, stock items deducted: ${deductResult.deducted || 0})`
      );
    } catch (err) {
      errors.push({ jobId: job.id, message: err.message });
      console.error(`  -> FAILED: ${err.message}`);
    }
  }

  console.log("");
  console.log("Summary");
  console.log(`  Jobs matched: ${jobs.length}`);
  if (EXECUTE) {
    console.log(`  Jobs updated: ${jobsUpdated}`);
    console.log(`  Step assignments closed: ${assignmentsUpdated}`);
    console.log(`  Stock line items deducted: ${stockDeductions}`);
    if (errors.length) {
      console.log(`  Errors: ${errors.length}`);
      for (const e of errors) {
        console.log(`    - job ${e.jobId}: ${e.message}`);
      }
      process.exitCode = 1;
    } else {
      console.log("Done.");
    }
  } else {
    console.log("");
    console.log("Dry-run complete. Re-run with --execute to apply changes.");
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => pool.end());
