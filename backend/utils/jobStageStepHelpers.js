/**
 * Shared helpers for timeline stages that require media before completion (tier 4/5).
 */

function isReceivedStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('RECEIVED');
}

function isInspectionStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('INSPECTION');
}

function isReadyForPickupStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('READY FOR PICKUP');
}

const RECHECK_STEP_PATTERNS = ['READY FOR PICKUP', 'PICKUP', 'PAYMENT', 'DELIVERY'];

function isRecheckStepName(name) {
  const n = String(name || '').toUpperCase();
  return RECHECK_STEP_PATTERNS.some((p) => n.includes(p));
}

function isPreJobStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('RECEIVED') || n.startsWith('INSPECTION');
}

const RECEIVING_IMAGES_REQUIRED_MSG =
  'Upload receiving images (Receiving Pre-Check) before completing this step.';

const INSPECTION_IMAGES_REQUIRED_MSG =
  'Upload inspection images (Receiving or Pre-Inspection) before completing this step.';

const READY_FOR_PICKUP_IMAGES_REQUIRED_MSG =
  'Upload pickup images (Ready for Pickup or After Job) before completing this step.';

/**
 * Returns null when images are present; otherwise an error message string.
 */
async function assertReceivingImagesUploaded(jobId, companyId) {
  const notificationHelper = require('./notificationHelper');
  const imageCheck = await notificationHelper.checkReceivingImages(jobId, companyId);
  if (!imageCheck.hasImages) {
    return RECEIVING_IMAGES_REQUIRED_MSG;
  }
  return null;
}

/**
 * Returns null when images are present; otherwise an error message string.
 */
async function assertInspectionImagesUploaded(jobId, companyId) {
  const notificationHelper = require('./notificationHelper');
  const imageCheck = await notificationHelper.checkPreJobImages(jobId, companyId);
  if (!imageCheck.hasImages) {
    return INSPECTION_IMAGES_REQUIRED_MSG;
  }
  return null;
}

/**
 * Returns null when images are present; otherwise an error message string.
 */
async function assertReadyForPickupImagesUploaded(jobId, companyId) {
  const notificationHelper = require('./notificationHelper');
  const imageCheck = await notificationHelper.checkPostJobImages(jobId, companyId);
  if (!imageCheck.hasImages) {
    return READY_FOR_PICKUP_IMAGES_REQUIRED_MSG;
  }
  return null;
}

/**
 * True when any service on the job has image_required enabled.
 */
async function jobRequiresMandatoryImages(_db, jobId, companyId) {
  const { queryOne, query } = require('./pg');
  const { data: job, error: jobError } = await queryOne(
    `SELECT services FROM jobs WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [jobId, companyId]
  );

  if (jobError || !job) return false;

  const serviceIds = Array.isArray(job.services) ? job.services.filter(Boolean) : [];
  if (serviceIds.length === 0) return false;

  const ph = serviceIds.map((_, i) => `$${i + 1}`).join(', ');
  const { data: services, error } = await query(
    `SELECT image_required FROM services WHERE id IN (${ph}) AND company_id = $${serviceIds.length + 1}`,
    [...serviceIds, companyId]
  );

  if (error || !services) return false;
  return services.some((s) => s.image_required === true);
}

/**
 * True when any service in the list has image_required enabled.
 */
function servicesRequireMandatoryImages(services) {
  if (!Array.isArray(services) || services.length === 0) return false;
  return services.some((s) => typeof s === 'object' && s.image_required === true);
}

/**
 * Validate required media for a stage before marking it complete.
 */
async function assertStageCompletionImagesUploaded(stageName, jobId, companyId, supabaseClient) {
  const imagesRequired = await jobRequiresMandatoryImages(supabaseClient, jobId, companyId);
  if (!imagesRequired) return null;

  if (isReceivedStepName(stageName)) {
    return assertReceivingImagesUploaded(jobId, companyId);
  }
  if (isInspectionStepName(stageName)) {
    return assertInspectionImagesUploaded(jobId, companyId);
  }
  if (isReadyForPickupStepName(stageName)) {
    return assertReadyForPickupImagesUploaded(jobId, companyId);
  }
  return null;
}

function stageCountsAsIncompleteWithoutImages(
  stageName,
  hasPreJobImages,
  hasPostJobImages,
  hasReceivingImages,
  imagesRequired = false
) {
  if (!imagesRequired) return false;
  if (isReceivedStepName(stageName) && !hasReceivingImages) return true;
  if (isInspectionStepName(stageName) && !hasPreJobImages) return true;
  if (isReadyForPickupStepName(stageName) && !hasPostJobImages) return true;
  return false;
}

/** Build possible jobs.stages names for a service workflow step. */
function buildServiceStepStageNameCandidates(serviceName, stepName) {
  const sn = String(stepName || '').trim();
  const svc = String(serviceName || '').trim();
  if (!svc || !sn) return [];
  return [`${svc} — ${sn}`, `${svc} - ${sn}`, `${svc} – ${sn}`];
}

/** Find the matching stage row for a service step (jobs.stages is the assignment source of truth). */
function findStageForServiceStep(stages, serviceName, stepName) {
  if (!Array.isArray(stages)) return null;
  const candidates = buildServiceStepStageNameCandidates(serviceName, stepName);
  for (const candidate of candidates) {
    const stage = stages.find((s) => s && String(s.name || '').trim() === candidate);
    if (stage) return stage;
  }
  return null;
}

function findServiceStepStageStaffId(stages, serviceName, stepName) {
  const stage = findStageForServiceStep(stages, serviceName, stepName);
  return stage?.staffId ?? null;
}

function staffIdsEqual(a, b) {
  if (a == null || b == null) return false;
  if (String(a).startsWith('group_') || String(b).startsWith('group_')) return false;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  return String(a) === String(b);
}

async function isStaffAssignedToStageStaffId(staffId, stageStaffId, _db) {
  if (!stageStaffId) return false;
  if (String(stageStaffId).startsWith('group_')) {
    const groupId = String(stageStaffId).replace('group_', '');
    const { query } = require('./pg');
    const { data: membership } = await query(
      `SELECT group_id FROM staff_group_members WHERE staff_id = $1 AND group_id = $2 LIMIT 1`,
      [staffId, groupId]
    );
    return !!(membership && membership.length > 0);
  }
  return staffIdsEqual(stageStaffId, staffId);
}

/** First timeline stage whose name is the Receiving step (job start gate). */
function findReceivingStage(stages) {
  if (!Array.isArray(stages)) return null;
  return stages.find((s) => s && isReceivedStepName(s.name)) || null;
}

/** True when staffId is assigned to the Receiving stage (direct or group). */
async function canStaffStartJob(stages, staffId, supabaseClient) {
  const receivingStage = findReceivingStage(stages);
  if (!receivingStage?.staffId) return false;
  return isStaffAssignedToStageStaffId(staffId, receivingStage.staffId, supabaseClient);
}

/** Prefer completed > in-progress > started > assigned when duplicate rows exist. */
function assignmentStateScore(assignment) {
  if (!assignment) return -1;
  if (assignment.completed_at || assignment.status === 'completed') return 3;
  if (assignment.started_at && assignment.status === 'in_progress') return 2;
  if (assignment.started_at) return 1;
  return 0;
}

function pickBestStepAssignment(assignments) {
  if (!Array.isArray(assignments) || assignments.length === 0) return null;
  return assignments.reduce((best, cur) =>
    assignmentStateScore(cur) > assignmentStateScore(best) ? cur : best
  );
}

function mergeAssignmentIntoStepMap(map, assignment) {
  if (!assignment?.service_step_id) return;
  const existing = map.get(assignment.service_step_id);
  map.set(assignment.service_step_id, pickBestStepAssignment([existing, assignment].filter(Boolean)));
}

function deriveWorkStepStatus(assignment) {
  if (!assignment) return 'Waiting';
  if (assignment.completed_at || assignment.status === 'completed') return 'Completed';
  if (assignment.started_at || assignment.status === 'in_progress') return 'In Progress';
  return 'Waiting';
}

function isAssignmentCompleted(assignment) {
  return !!(assignment?.completed_at || assignment?.status === 'completed');
}

function isAssignmentInProgress(assignment) {
  if (!assignment || isAssignmentCompleted(assignment)) return false;
  return !!(assignment.started_at || assignment.status === 'in_progress');
}

/** True when a stage status indicates completion. */
function isStageCompleted(stage) {
  if (!stage) return false;
  const status = String(stage.status || '').toLowerCase();
  return status === 'completed' || status === 'done';
}

/** Filter stages array to only pre-job steps (Receiving, Inspection). */
function getPreJobStages(stages) {
  if (!Array.isArray(stages)) return [];
  return stages.filter((s) => s && isPreJobStepName(s.name));
}

/**
 * Returns null if service work steps are allowed, otherwise an error message.
 * Service work is blocked until the job has started (in_progress or between-step waiting)
 * AND all pre-job stages are completed.
 * "waiting" = job started, no step currently running (allowed to start next step).
 */
function assertServiceWorkAllowed(job) {
  if (!job) return 'Job not found.';

  const jobStatus = String(job.status || '').toLowerCase().replace(/\s+/g, '_');
  if (jobStatus === 'on_hold') {
    return 'This job is currently on hold. Ask Tier 1, Tier 2, or Tier 3 to resume it before continuing.';
  }
  if (jobStatus === 'not_started' || jobStatus === 'pending' || !jobStatus) {
    return 'This job has not been started yet. Complete pre-job steps first.';
  }

  const preJobStages = getPreJobStages(job.stages);
  for (const stage of preJobStages) {
    if (!isStageCompleted(stage)) {
      const stageName = stage.name || 'Pre-job step';
      return `Complete all pre-job steps (Receiving and Inspection) before starting service work. "${stageName}" is not yet completed.`;
    }
  }

  // Driver relocation is optional — never blocks service work.
  return null;
}

/**
 * Legacy gate name kept for call sites.
 * "waiting" now means between-step idle and must NOT block step starts.
 * Only on_hold blocks continuing work.
 */
function assertJobNotWaiting(job) {
  if (!job) return 'Job not found.';
  const jobStatus = String(job.status || '').toLowerCase().replace(/\s+/g, '_');
  if (jobStatus === 'on_hold') {
    return 'This job is currently on hold. Ask Tier 1, Tier 2, or Tier 3 to resume it before continuing.';
  }
  return null;
}

/**
 * Returns null if post-job (recheck) steps may start, otherwise an error message.
 * Post-job work is blocked until every service step assignment on the job is completed.
 */
async function assertPostJobWorkAllowed(jobId, _db, job = null) {
  const { query, queryOne } = require('./pg');
  let serviceIds = job?.services;
  if (!Array.isArray(serviceIds)) {
    const { data: jobRow, error: jobErr } = await queryOne(
      `SELECT services FROM jobs WHERE id = $1 LIMIT 1`,
      [jobId]
    );
    if (jobErr) return 'Unable to verify service step completion.';
    serviceIds = jobRow?.services;
  }

  if (!Array.isArray(serviceIds) || serviceIds.length === 0) {
    return null;
  }

  const ph = serviceIds.map((_, i) => `$${i + 1}`).join(', ');
  const { data: serviceSteps, error: stepsErr } = await query(
    `SELECT id, step_name, service_id FROM service_steps WHERE service_id IN (${ph})`,
    serviceIds
  );

  if (stepsErr) return 'Unable to verify service step completion.';
  if (!serviceSteps?.length) return null;

  const { data: servicesData } = await query(
    `SELECT id, name FROM services WHERE id IN (${ph})`,
    serviceIds
  );
  const serviceNameById = new Map((servicesData || []).map((s) => [s.id, s.name]));

  const { data: assignments, error: assignErr } = await query(
    `SELECT service_step_id, status, completed_at, started_at
     FROM job_step_assignments WHERE job_id = $1 AND service_step_id IS NOT NULL`,
    [jobId]
  );

  if (assignErr) return 'Unable to verify service step completion.';

  const assignmentByStepId = new Map();
  (assignments || []).forEach((assignment) => {
    if (!assignment?.service_step_id) return;
    const existing = assignmentByStepId.get(assignment.service_step_id);
    assignmentByStepId.set(
      assignment.service_step_id,
      pickBestStepAssignment([existing, assignment].filter(Boolean))
    );
  });

  for (const step of serviceSteps) {
    const assignment = assignmentByStepId.get(step.id);
    if (!isAssignmentCompleted(assignment)) {
      const svcName = serviceNameById.get(step.service_id) || 'Service';
      const stepName = step.step_name || 'Service step';
      return `Complete all service steps before starting post-job steps. "${svcName} — ${stepName}" is not yet completed.`;
    }
  }

  // Driver RETURN TO PARKING is optional — never blocks post-job / recheck steps.
  return null;
}

/** True when staffId appears in assigned_staff_ids (JSONB may store numbers or strings). */
function isStaffInAssignedStaffIds(assignedStaffIds, staffId) {
  if (!Array.isArray(assignedStaffIds)) return false;
  return assignedStaffIds.some((id) => staffIdsEqual(id, staffId));
}

/**
 * True when staff is tagged on a job — either in assigned_staff_ids or on any timeline stage
 * (direct assignee or member of an assigned group).
 */
async function isStaffTaggedOnJob(job, staffId, supabaseClient) {
  if (!job || staffId == null) return false;
  if (isStaffInAssignedStaffIds(job.assigned_staff_ids, staffId)) return true;

  const stages = Array.isArray(job.stages) ? job.stages : [];
  for (const stage of stages) {
    if (!stage?.staffId) continue;
    if (await isStaffAssignedToStageStaffId(staffId, stage.staffId, supabaseClient)) {
      return true;
    }
  }
  return false;
}

/** True when staff is assigned to a Pickup/Payment or Ready for Pickup recheck stage. */
async function canStaffWaiveReimage(stages, staffId, supabaseClient) {
  if (!Array.isArray(stages) || staffId == null) return false;
  for (const stage of stages) {
    if (!stage || !isRecheckStepName(stage.name) || !stage.staffId) continue;
    if (await isStaffAssignedToStageStaffId(staffId, stage.staffId, supabaseClient)) {
      return true;
    }
  }
  return false;
}

function isInProgressStatus(status) {
  const s = String(status || '').toLowerCase().replace(/\s+/g, '_');
  return s === 'in_progress' || s === 'inprogress';
}

function isCompletedStatus(status) {
  const s = String(status || '').toLowerCase();
  return s === 'completed' || s === 'done';
}

/**
 * Persist started_at / completed_at on a stage row when status changes via dropdown or stage timer.
 */
function applyStageStatusTiming(stage, newStatus, nowIso = new Date().toISOString()) {
  const next = { ...(stage || {}), status: newStatus };

  if (isInProgressStatus(newStatus) && !next.started_at) {
    next.started_at = nowIso;
  }

  if (isCompletedStatus(newStatus)) {
    if (!next.started_at) {
      next.started_at = nowIso;
    }
    if (!next.completed_at) {
      next.completed_at = nowIso;
    }
    if (!next.duration_minutes && next.started_at && next.completed_at) {
      const startMs = new Date(next.started_at).getTime();
      const endMs = new Date(next.completed_at).getTime();
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
        next.duration_minutes = Math.max(1, Math.round((endMs - startMs) / 60000));
      }
    }
  }

  return next;
}

/**
 * Build timing payload for pre/post/reimage stage steps (API + UI).
 */
function buildStageTimingFromStageRow(stage, assignment = null) {
  const started_at = stage?.started_at || assignment?.started_at || null;
  const completed_at = stage?.completed_at || assignment?.completed_at || null;
  if (!started_at && !completed_at) return null;

  let duration_minutes = stage?.duration_minutes ?? assignment?.duration_minutes ?? null;
  if (!duration_minutes && started_at && completed_at) {
    const startMs = new Date(started_at).getTime();
    const endMs = new Date(completed_at).getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      duration_minutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    }
  }

  return {
    started_at,
    completed_at,
    duration_minutes: duration_minutes ?? null,
    staff_id: assignment?.assigned_staff_id || stage?.staffId || null,
  };
}

module.exports = {
  isReceivedStepName,
  isInspectionStepName,
  isReadyForPickupStepName,
  isRecheckStepName,
  isPreJobStepName,
  RECEIVING_IMAGES_REQUIRED_MSG,
  INSPECTION_IMAGES_REQUIRED_MSG,
  READY_FOR_PICKUP_IMAGES_REQUIRED_MSG,
  jobRequiresMandatoryImages,
  servicesRequireMandatoryImages,
  assertReceivingImagesUploaded,
  assertInspectionImagesUploaded,
  assertReadyForPickupImagesUploaded,
  assertStageCompletionImagesUploaded,
  stageCountsAsIncompleteWithoutImages,
  buildServiceStepStageNameCandidates,
  findStageForServiceStep,
  findServiceStepStageStaffId,
  staffIdsEqual,
  isStaffInAssignedStaffIds,
  isStaffTaggedOnJob,
  isStaffAssignedToStageStaffId,
  findReceivingStage,
  canStaffStartJob,
  canStaffWaiveReimage,
  assignmentStateScore,
  pickBestStepAssignment,
  mergeAssignmentIntoStepMap,
  deriveWorkStepStatus,
  isAssignmentCompleted,
  isAssignmentInProgress,
  isStageCompleted,
  getPreJobStages,
  assertServiceWorkAllowed,
  assertPostJobWorkAllowed,
  assertJobNotWaiting,
  applyStageStatusTiming,
  buildStageTimingFromStageRow,
};

