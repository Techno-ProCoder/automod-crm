/** Timeline stage helpers for mandatory media before completion (tier 4/5). */

import { isWorkTimelineStepCompleted } from './workTimelineStepStatus';

export function isReceivedStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('RECEIVED');
}

export function isInspectionStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('INSPECTION');
}

export function isReadyForPickupStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('READY FOR PICKUP');
}

const RECHECK_STEP_PATTERNS = ['READY FOR PICKUP', 'PICKUP', 'PAYMENT', 'DELIVERY'];

/** True for post-job recheck steps (Ready for Pickup, Pickup/Payment, Delivery). */
export function isRecheckStepName(name) {
  const n = String(name || '').toUpperCase();
  return RECHECK_STEP_PATTERNS.some((p) => n.includes(p));
}

export const RECEIVING_IMAGES_REQUIRED_MSG =
  'Upload receiving images (Receiving Pre-Check) before completing this step.';

export const INSPECTION_IMAGES_REQUIRED_MSG =
  'Upload inspection images (Receiving or Pre-Inspection) before completing this step.';

export const READY_FOR_PICKUP_IMAGES_REQUIRED_MSG =
  'Upload pickup images (Ready for Pickup or After Job) before completing this step.';

/** True when any service on the job has image_required enabled. */
export function jobRequiresStageImages(job) {
  if (job?.requires_stage_images === true) return true;
  if (job?.requires_stage_images === false) return false;
  const services = job?.services;
  if (!Array.isArray(services) || services.length === 0) return false;
  return services.some((s) => typeof s === 'object' && s.image_required === true);
}

export function receivedStepNeedsImages(isStage, stepName, hasReceivingImages, imagesRequired = false) {
  if (!imagesRequired) return false;
  return isStage && isReceivedStepName(stepName) && !hasReceivingImages;
}

export function inspectionStepNeedsImages(isStage, stepName, hasPreJobImages, imagesRequired = false) {
  if (!imagesRequired) return false;
  return isStage && isInspectionStepName(stepName) && !hasPreJobImages;
}

export function readyForPickupStepNeedsImages(isStage, stepName, hasPostJobImages, imagesRequired = false) {
  if (!imagesRequired) return false;
  return isStage && isReadyForPickupStepName(stepName) && !hasPostJobImages;
}

/** Returns the blocking message when media is required, or null when completion is allowed. */
export function getMandatoryStepImageMessage(
  isStage,
  stepName,
  hasPreJobImages,
  hasPostJobImages,
  hasReceivingImages,
  imagesRequired = false
) {
  if (!imagesRequired) return null;
  if (receivedStepNeedsImages(isStage, stepName, hasReceivingImages, imagesRequired)) {
    return RECEIVING_IMAGES_REQUIRED_MSG;
  }
  if (inspectionStepNeedsImages(isStage, stepName, hasPreJobImages, imagesRequired)) {
    return INSPECTION_IMAGES_REQUIRED_MSG;
  }
  if (readyForPickupStepNeedsImages(isStage, stepName, hasPostJobImages, imagesRequired)) {
    return READY_FOR_PICKUP_IMAGES_REQUIRED_MSG;
  }
  return null;
}

function staffIdsEqual(a, b) {
  if (a == null || b == null) return false;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na === nb;
  return String(a) === String(b);
}

/** First Receiving stage row from jobs.stages (who may start the job from the list). */
export function findReceivingStage(stages) {
  if (!Array.isArray(stages)) return null;
  return stages.find((s) => s && isReceivedStepName(s.name)) || null;
}

/**
 * Whether the viewer may use the jobs-list "Start" button for this job.
 * Prefer API flag `can_start_job`; otherwise match Receiving stage staffId.
 */
export function canViewerStartJobFromList(job, currentStaffId) {
  if (job?.can_start_job === true) return true;
  if (job?.can_start_job === false) return false;

  const status = normalizeJobStatus(job?.status);
  // Only not-started jobs use the list "Start" action; waiting = between-step idle
  if (
    status === 'in_progress' ||
    status === 'completed' ||
    status === 'waiting' ||
    status === 'ready' ||
    status === 'on_hold' ||
    status === 'cancelled' ||
    status === 'refunded'
  ) {
    return false;
  }

  const receivingStage = findReceivingStage(job?.stages);
  if (!receivingStage?.staffId || currentStaffId == null) return false;

  const stageStaff = receivingStage.staffId;
  if (String(stageStaff).startsWith('group_')) return false;

  return staffIdsEqual(stageStaff, currentStaffId);
}

/** Whether the signed-in technician can act on this timeline row (Start / Delay / End). */
export function isStepAssignedToCurrentViewer(step, service, job) {
  if (step?.is_assigned_to_current_staff) return true;

  const currentStaffId = job?.current_staff?.id;
  if (currentStaffId == null) return false;

  if (staffIdsEqual(step?.assigned_staff?.id, currentStaffId)) return true;
  if (staffIdsEqual(step?.assignment?.assigned_staff_id, currentStaffId)) return true;

  const stepName = step?.name || step?.step_name || '';
  const svc = service?.name || step?.service_name || '';
  const stages = job?.stages;
  if (!Array.isArray(stages) || !stepName) return false;

  const candidates = [stepName];
  if (svc) {
    candidates.push(`${svc} — ${stepName}`, `${svc} - ${stepName}`, `${svc} – ${stepName}`);
  }

  for (const candidate of candidates) {
    const stage = stages.find((s) => s && String(s.name || '').trim() === candidate);
    if (!stage?.staffId) continue;
    const stageStaff = stage.staffId;
    if (String(stageStaff).startsWith('group_')) {
      const gid = String(stageStaff).replace('group_', '');
      const groups = step?.assigned_groups || [];
      if (
        groups.some(
          (g) =>
            String(g.group_id) === gid &&
            (g.members || []).some((m) => staffIdsEqual(m.id ?? m.staff_id, currentStaffId))
        )
      ) {
        return true;
      }
    } else if (staffIdsEqual(stageStaff, currentStaffId)) {
      return true;
    }
  }

  return false;
}

/**
 * Whether the signed-in technician may mark a re-image step as "No need".
 * Only staff assigned to Pickup/Payment or Ready for Pickup recheck steps may waive.
 */
export function canViewerWaiveReimage(job) {
  const currentStaffId = job?.current_staff?.id;
  if (currentStaffId == null) return false;

  const recheckSteps = [];
  if (Array.isArray(job?.recheck_steps)) {
    recheckSteps.push(...job.recheck_steps);
  }
  if (Array.isArray(job?.stages)) {
    for (const stage of job.stages) {
      if (stage && isRecheckStepName(stage.name)) {
        const already = recheckSteps.some(
          (s) => String(s?.name || s?.step_name || '').trim() === String(stage.name || '').trim()
        );
        if (!already) recheckSteps.push(stage);
      }
    }
  }

  for (const step of recheckSteps) {
    if (isStepAssignedToCurrentViewer(step, null, job)) {
      return true;
    }
  }

  return false;
}

/** True for pre-job step names (Receiving, Inspection). */
export function isPreJobStepName(name) {
  const n = String(name || '').toUpperCase();
  return n.startsWith('RECEIVED') || n.startsWith('INSPECTION');
}

/** True when a stage/step status indicates completion. */
export function isStageStepCompleted(step) {
  if (!step) return false;
  const status = String(step.status || '').toLowerCase();
  if (status === 'completed' || status === 'done') return true;
  if (step.timing?.completed_at) return true;
  return false;
}

/** Filter stages or pre_job_steps array to only pre-job steps (Receiving, Inspection). */
function getPreJobSteps(job) {
  if (Array.isArray(job?.pre_job_steps) && job.pre_job_steps.length > 0) {
    return job.pre_job_steps;
  }
  if (Array.isArray(job?.stages)) {
    return job.stages.filter((s) => {
      if (!s) return false;
      const t = String(s.stageType || s.stage_type || '')
        .toLowerCase()
        .replace(/-/g, '_');
      if (t === 'pre_job') return true;
      if (t === 'service' || t === 'work' || t === 'recheck' || t === 'reimage') return false;
      // "Service — Received" is a work stage, not job-level pre-job
      if (/\s*[—–-]\s*/.test(s.name || '')) return false;
      return isPreJobStepName(s.name);
    });
  }
  return [];
}

/** Normalize job.status for comparisons (Waiting → waiting, In Progress → in_progress). */
export function normalizeJobStatus(status) {
  return String(status || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

/** Human-readable job status label. */
export function formatJobStatusLabel(status) {
  const n = normalizeJobStatus(status);
  if (!n || n === 'pending') return 'Not Started';
  if (n === 'not_started') return 'Not Started';
  if (n === 'in_progress') return 'In Progress';
  if (n === 'on_hold') return 'On Hold';
  return String(status || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** True when the job has not been started yet. */
export function isJobNotStartedStatus(jobOrStatus) {
  const status = typeof jobOrStatus === 'object' && jobOrStatus !== null
    ? jobOrStatus.status
    : jobOrStatus;
  const n = normalizeJobStatus(status);
  return n === 'not_started' || n === 'pending' || !n;
}

/**
 * True when job status is Waiting: job has started but no step is currently in progress
 * (idle between steps).
 */
export function isJobWaitingStatus(job) {
  return normalizeJobStatus(job?.status) === 'waiting';
}

/** @deprecated Waiting no longer blocks step work; kept for call-site compatibility. */
export const JOB_WAITING_STATUS_MESSAGE =
  'This job is waiting for the next step. You can start your assigned step when ready.';

/** Waiting is between-step idle — do not block staff from starting steps. */
export function getJobWaitingBlockedMessage(_job) {
  return null;
}

/**
 * Returns true if service work steps are allowed (job has started AND all pre-job steps are completed).
 * "waiting" (between steps) is allowed; "not_started" / "pending" are not.
 */
export function isServiceWorkAllowed(job) {
  if (!job) return false;

  const jobStatus = normalizeJobStatus(job.status);
  if (jobStatus === 'on_hold') return false;
  if (jobStatus === 'pending' || jobStatus === 'not_started' || !jobStatus) {
    return false;
  }

  const preJobSteps = getPreJobSteps(job);
  for (const step of preJobSteps) {
    if (!isStageStepCompleted(step)) {
      return false;
    }
  }

  // Driver relocation (MOVE TO WORKSHOP / RETURN TO PARKING) is optional — never blocks service work.
  return true;
}

/**
 * Returns null if service work is allowed, otherwise an error message.
 */
export function getServiceWorkBlockedMessage(job) {
  if (!job) return 'Job not found.';

  const jobStatus = normalizeJobStatus(job.status);
  if (jobStatus === 'on_hold') {
    return 'This job is currently on hold. Ask Tier 1, Tier 2, or Tier 3 to resume it before continuing.';
  }
  if (jobStatus === 'pending' || jobStatus === 'not_started' || !jobStatus) {
    return 'This job has not been started yet. Complete pre-job steps first.';
  }

  const preJobSteps = getPreJobSteps(job);
  for (const step of preJobSteps) {
    if (!isStageStepCompleted(step)) {
      const stepName = step.name || 'Pre-job step';
      return `Complete all pre-job steps (Receiving and Inspection) before starting service work. "${stepName}" is not yet completed.`;
    }
  }

  // Driver relocation is optional and must not block service work.
  return null;
}

/** Collect every service work step on a job (flat list with parent service). */
function getAllServiceWorkSteps(job) {
  const results = [];
  const seen = new Set();

  const addFromServices = (services) => {
    if (!Array.isArray(services)) return;
    for (const service of services) {
      if (!Array.isArray(service?.steps)) continue;
      for (const step of service.steps) {
        const key = step?.id ?? `${service.id ?? service.name}:${step?.name ?? step?.step_name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ step, service });
      }
    }
  };

  addFromServices(job?.services);
  if (results.length === 0 && job?.services_by_category) {
    for (const services of Object.values(job.services_by_category)) {
      addFromServices(services);
    }
  }

  return results;
}

/**
 * Returns true when every service step on the job is completed (or waived).
 * Jobs with no service steps are treated as complete.
 */
export function areAllServiceStepsCompleted(job) {
  const allSteps = getAllServiceWorkSteps(job);
  if (allSteps.length === 0) return true;
  return allSteps.every(({ step }) => isWorkTimelineStepCompleted(step));
}

/**
 * Returns null if post-job (recheck) steps may start, otherwise an error message.
 */
export function getPostJobWorkBlockedMessage(job) {
  if (!job) return 'Job not found.';

  const incomplete = getAllServiceWorkSteps(job).filter(
    ({ step }) => !isWorkTimelineStepCompleted(step)
  );
  if (incomplete.length > 0) {
    const first = incomplete[0];
    const stepName = first.step?.name || first.step?.step_name || 'Service step';
    const serviceName = first.service?.name;
    const label = serviceName ? `"${serviceName} — ${stepName}"` : `"${stepName}"`;
    return `Complete all service steps before starting post-job steps. ${label} is not yet completed.`;
  }

  // Driver RETURN TO PARKING is optional — never blocks post-job / recheck steps.
  return null;
}

/** Merge step.timing with timestamps stored on the job stages row (pre/post/reimage). */
export function resolveStepTiming(step, jobStages, resolvedStageIndex) {
  const stageRow =
    resolvedStageIndex != null &&
    resolvedStageIndex >= 0 &&
    Array.isArray(jobStages)
      ? jobStages[resolvedStageIndex]
      : null;

  const fromStep = step?.timing && typeof step.timing === 'object' ? step.timing : null;

  const started_at = fromStep?.started_at || stageRow?.started_at || null;
  const completed_at = fromStep?.completed_at || stageRow?.completed_at || null;

  if (!started_at && !completed_at) {
    return fromStep;
  }

  let duration_minutes = fromStep?.duration_minutes ?? stageRow?.duration_minutes ?? null;
  if (!duration_minutes && started_at && completed_at) {
    const startMs = new Date(started_at).getTime();
    const endMs = new Date(completed_at).getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      duration_minutes = Math.max(1, Math.round((endMs - startMs) / 60000));
    }
  }

  const merged = {
    started_at,
    completed_at,
    duration_minutes: duration_minutes ?? null,
  };

  const staffId = fromStep?.staff_id ?? stageRow?.staffId ?? null;
  if (staffId != null) merged.staff_id = staffId;

  return merged;
}

/**
 * Keep stages[] and pre/post/reimage step rows in sync when status/timing changes (optimistic UI).
 */
export function applyOptimisticStageStepTiming(
  job,
  { stageIndex, stepName, newStatus, nowIso = new Date().toISOString() }
) {
  if (!job) return job;

  const normalizedStepName = String(stepName || '').trim();
  let stages = Array.isArray(job.stages) ? [...job.stages] : [];
  let resolvedIndex = stageIndex;

  if (
    (resolvedIndex == null || resolvedIndex < 0 || resolvedIndex >= stages.length) &&
    normalizedStepName &&
    stages.length
  ) {
    resolvedIndex = stages.findIndex(
      (s) => s && String(s.name || '').trim() === normalizedStepName
    );
  }

  if (resolvedIndex != null && resolvedIndex >= 0 && resolvedIndex < stages.length) {
    stages[resolvedIndex] = applyStageStatusTiming(stages[resolvedIndex], newStatus, nowIso);
  }

  const stageRow =
    resolvedIndex != null && resolvedIndex >= 0 && resolvedIndex < stages.length
      ? stages[resolvedIndex]
      : null;

  const patchSteps = (steps) => {
    if (!Array.isArray(steps)) return steps;
    return steps.map((s) => {
      const nm = String(s?.name || s?.step_name || '').trim();
      const match =
        (resolvedIndex != null &&
          resolvedIndex >= 0 &&
          (s.stage_index === resolvedIndex ||
            s.step_index === resolvedIndex ||
            s.step_order === resolvedIndex)) ||
        (normalizedStepName && nm === normalizedStepName);
      if (!match) return s;

      const timing = {
        ...(s.timing || {}),
        started_at: stageRow?.started_at || s.timing?.started_at || null,
        completed_at: stageRow?.completed_at ?? s.timing?.completed_at ?? null,
        duration_minutes: stageRow?.duration_minutes ?? s.timing?.duration_minutes ?? null,
      };

      return {
        ...s,
        status: newStatus,
        timing,
      };
    });
  };

  return {
    ...job,
    stages,
    pre_job_steps: patchSteps(job.pre_job_steps),
    recheck_steps: patchSteps(job.recheck_steps),
    reimage_steps: patchSteps(job.reimage_steps),
  };
}

function isInProgressStatus(status) {
  const s = String(status || '').toLowerCase().replace(/\s+/g, '_');
  return s === 'in_progress' || s === 'inprogress';
}

function isCompletedStatus(status) {
  const s = String(status || '').toLowerCase();
  return s === 'completed' || s === 'done';
}

/** Client-side mirror of backend applyStageStatusTiming for job edit flows. */
export function applyStageStatusTiming(stage, newStatus, nowIso = new Date().toISOString()) {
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
