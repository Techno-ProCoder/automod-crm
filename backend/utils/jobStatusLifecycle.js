/**
 * Job-level operational status:
 * - not_started: created, work has not begun (no job_start_time / no stage activity)
 * - waiting: job has started, but no job step is currently in progress (between steps)
 * - in_progress: at least one job step is currently in progress
 *
 * Terminal / manual statuses (completed, ready, on_hold, delayed, etc.) are left alone.
 */

const { query, update } = require("./pg");

function normalizeJobStatus(status) {
  return String(status || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

const MANUAL_OR_TERMINAL = new Set([
  "completed",
  "cancelled",
  "refunded",
  "ready",
  "on_hold",
  "delayed",
  "paused",
]);

function parseJobDetails(details) {
  if (!details) return {};
  if (typeof details === "string") {
    try {
      return JSON.parse(details) || {};
    } catch {
      return {};
    }
  }
  return typeof details === "object" ? details : {};
}

function hasJobStartTime(job) {
  const details = parseJobDetails(job?.details);
  return !!(details.job_start_time && String(details.job_start_time).trim());
}

function isStageInProgress(status) {
  return normalizeJobStatus(status) === "in_progress";
}

function isStageCompleted(status) {
  const n = normalizeJobStatus(status);
  return n === "completed" || n === "done" || n === "not_needed";
}

function stagesHaveInProgress(stages) {
  if (!Array.isArray(stages)) return false;
  const { isDriverStepName } = require("./driverJobSteps");
  return stages.some(
    (s) => s && !isDriverStepName(s.name) && isStageInProgress(s.status)
  );
}

function allStagesCompleted(stages) {
  if (!Array.isArray(stages) || stages.length === 0) return false;
  const { isDriverStepName } = require("./driverJobSteps");
  const relevant = stages.filter((s) => s && !isDriverStepName(s.name));
  if (relevant.length === 0) return false;
  return relevant.every((s) => isStageCompleted(s.status));
}

/** True when any non-driver stage shows real work has begun (status or timing). */
function stagesShowJobStarted(stages) {
  if (!Array.isArray(stages)) return false;
  const { isDriverStepName } = require("./driverJobSteps");
  return stages.some((s) => {
    if (!s || isDriverStepName(s.name)) return false;
    if (isStageInProgress(s.status) || isStageCompleted(s.status)) return true;
    if (s.started_at || s.completed_at) return true;
    const timing = s.timing;
    if (timing && (timing.started_at || timing.completed_at)) return true;
    return false;
  });
}

/** Earliest non-driver stage start/complete timestamp, if any. */
function earliestStageStartIso(stages) {
  if (!Array.isArray(stages)) return null;
  const { isDriverStepName } = require("./driverJobSteps");
  let earliest = null;
  for (const s of stages) {
    if (!s || isDriverStepName(s.name)) continue;
    const candidates = [
      s.started_at,
      s.completed_at,
      s.timing?.started_at,
      s.timing?.completed_at,
    ];
    for (const v of candidates) {
      if (!v) continue;
      const t = new Date(v).getTime();
      if (!Number.isFinite(t)) continue;
      if (earliest == null || t < earliest) earliest = t;
    }
  }
  return earliest != null ? new Date(earliest).toISOString() : null;
}

function isAwaitingJobStartStatus(status) {
  const n = normalizeJobStatus(status);
  return n === "not_started" || n === "pending" || !n;
}

/** Normalize create-job payloads that still send Waiting/pending. */
function canonicalizeCreateStatus(status) {
  const n = normalizeJobStatus(status);
  if (!n || n === "waiting" || n === "pending" || n === "not_started") {
    return "not_started";
  }
  if (n === "in_progress") return "in_progress";
  return n;
}

/**
 * @param {object} job
 * @param {{ stages?: any[], hasActiveStep?: boolean }} [opts]
 */
function deriveOperationalJobStatus(job, opts = {}) {
  const current = normalizeJobStatus(job?.status);
  if (MANUAL_OR_TERMINAL.has(current)) {
    return current;
  }

  const stages = opts.stages !== undefined ? opts.stages : job?.stages;
  const hasActive =
    typeof opts.hasActiveStep === "boolean"
      ? opts.hasActiveStep
      : stagesHaveInProgress(stages);

  if (hasActive) return "in_progress";

  if (allStagesCompleted(stages)) {
    return current === "ready" ? "ready" : "in_progress";
  }

  // Stage activity or job_start_time means the job has begun — even if status
  // was left as not_started (e.g. Tier 1 marked pre-job Completed without Start).
  const stageStarted = stagesShowJobStarted(stages);
  const started = hasJobStartTime(job) || stageStarted || current === "in_progress";

  // Legacy "Waiting" on a never-touched job → not_started
  if (!started && (isAwaitingJobStartStatus(current) || current === "waiting")) {
    return "not_started";
  }

  if (started || current === "waiting") {
    return "waiting";
  }

  return "not_started";
}

async function resolveHasActiveStep(_db, jobId, stages) {
  if (stagesHaveInProgress(stages)) return true;
  if (!jobId) return false;

  const { data, error } = await query(
    `SELECT id FROM job_step_assignments WHERE job_id = $1 AND status = $2 LIMIT 1`,
    [jobId, "in_progress"]
  );

  if (error) {
    console.error("resolveHasActiveStep:", error);
    return stagesHaveInProgress(stages);
  }
  return !!(data && data.length);
}

/**
 * Persist derived not_started / waiting / in_progress when appropriate.
 * Also backfills details.job_start_time when stage evidence shows the job started.
 * @returns {Promise<string|null>} new status or null if unchanged
 */
async function syncJobOperationalStatus(
  _db,
  { jobId, companyId, job, stages, forceActiveStep }
) {
  if (!jobId || !job) return null;

  const current = normalizeJobStatus(job.status);
  if (MANUAL_OR_TERMINAL.has(current)) return null;

  const effectiveStages = stages !== undefined ? stages : job.stages;
  let hasActiveStep = forceActiveStep === true;
  if (forceActiveStep !== true) {
    hasActiveStep = await resolveHasActiveStep(null, jobId, effectiveStages);
  }

  const nextStored = deriveOperationalJobStatus(
    { ...job, stages: effectiveStages },
    { hasActiveStep, stages: effectiveStages }
  );

  const statusChanged = normalizeJobStatus(job.status) !== nextStored;
  const needsStartTime =
    !hasJobStartTime(job) &&
    (nextStored === "waiting" ||
      nextStored === "in_progress" ||
      stagesShowJobStarted(effectiveStages));

  if (!statusChanged && !needsStartTime) return null;

  const updateRow = { updated_at: new Date().toISOString() };
  if (statusChanged) {
    updateRow.status = nextStored;
  }
  if (needsStartTime) {
    const { applyStartTimeToDetails } = require("./jobCreationTimer");
    const startIso = earliestStageStartIso(effectiveStages) || new Date().toISOString();
    updateRow.details = applyStartTimeToDetails(job.details, startIso, job);
  }

  const where = companyId ? "id = $1 AND company_id = $2" : "id = $1";
  const params = companyId ? [jobId, companyId] : [jobId];
  const { error } = await update("jobs", updateRow, where, params);
  if (error) {
    console.error("syncJobOperationalStatus:", error);
    return null;
  }
  if (updateRow.details) {
    job.details = updateRow.details;
  }
  return statusChanged ? nextStored : normalizeJobStatus(job.status);
}

/**
 * Heal stuck jobs where stages show work began but status is still not_started.
 * Safe to call on list/detail reads; no-ops when already consistent.
 */
async function healJobStartedFromStages(job, { companyId } = {}) {
  if (!job?.id) return job;
  const current = normalizeJobStatus(job.status);
  if (MANUAL_OR_TERMINAL.has(current)) return job;

  const stageStarted = stagesShowJobStarted(job.stages);
  const needsHeal =
    (isAwaitingJobStartStatus(current) && stageStarted) ||
    ((current === "waiting" || current === "in_progress") &&
      !hasJobStartTime(job) &&
      stageStarted);

  if (!needsHeal) return job;

  const next = await syncJobOperationalStatus(null, {
    jobId: job.id,
    companyId: companyId || job.company_id,
    job,
    stages: job.stages,
  });
  if (next) {
    return { ...job, status: next, details: job.details };
  }
  return job;
}

module.exports = {
  normalizeJobStatus,
  MANUAL_OR_TERMINAL,
  parseJobDetails,
  hasJobStartTime,
  stagesHaveInProgress,
  stagesShowJobStarted,
  earliestStageStartIso,
  allStagesCompleted,
  isAwaitingJobStartStatus,
  canonicalizeCreateStatus,
  deriveOperationalJobStatus,
  resolveHasActiveStep,
  syncJobOperationalStatus,
  healJobStartedFromStages,
};
