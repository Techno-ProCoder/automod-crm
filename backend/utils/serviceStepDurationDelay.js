/**
 * When a service step finishes over estimate + buffer, mark job delayed, log, notify tier 3/4.
 */

const { query, queryOne, update, insert } = require("./pg");
const notificationHelper = require("./notificationHelper");

/** Minutes allowed beyond service_steps / service estimate before auto-delay (between 15–20). */
const DURATION_BUFFER_MINUTES = 18;

function delaysHasDurationExceeded(delays) {
  return Array.isArray(delays) && delays.some((d) => d && d.source === "duration_exceeded");
}

/**
 * After job_step_assignments is completed, compare actual minutes to estimate + buffer.
 * @returns {{ triggered: boolean, excess?: number }}
 */
async function applyServiceStepDurationOverrunIfNeeded({
  companyId,
  locationId,
  jobId,
  userId,
  staffId,
  serviceStepId,
  actualDurationMinutes,
  stepName,
  serviceName,
}) {
  if (!serviceStepId || actualDurationMinutes == null) {
    return { triggered: false };
  }

  const { data: stepRow, error: stepErr } = await queryOne(
    `SELECT estimated_duration_minutes, step_name, service_id
     FROM service_steps WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [serviceStepId, companyId]
  );

  if (stepErr || !stepRow) {
    return { triggered: false };
  }

  let estimated = Number(stepRow.estimated_duration_minutes);
  if (!Number.isFinite(estimated) || estimated <= 0) {
    const { data: svc } = await queryOne(
      `SELECT duration_minutes FROM services WHERE id = $1 AND company_id = $2 LIMIT 1`,
      [stepRow.service_id, companyId]
    );

    const svcDur = Number(svc?.duration_minutes);
    if (!Number.isFinite(svcDur) || svcDur <= 0) {
      return { triggered: false };
    }

    const { data: countRow, error: cErr } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM service_steps WHERE service_id = $1 AND company_id = $2`,
      [stepRow.service_id, companyId]
    );

    const n = cErr ? 1 : Math.max(1, countRow?.count || 1);
    estimated = Math.ceil(svcDur / n);
  }

  const threshold = estimated + DURATION_BUFFER_MINUTES;
  if (actualDurationMinutes <= threshold) {
    return { triggered: false };
  }

  const excess = actualDurationMinutes - threshold;

  const { data: jobRow, error: jErr } = await queryOne(
    `SELECT delays, delay_time, delayed, job_code, vehicle, stages
     FROM jobs WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [jobId, companyId]
  );

  if (jErr || !jobRow) {
    console.error("applyServiceStepDurationOverrunIfNeeded: job fetch", jErr);
    return { triggered: false };
  }

  const prevDelays = Array.isArray(jobRow.delays) ? jobRow.delays : [];
  const displayStep = stepName || stepRow.step_name || "Service step";

  const entry = {
    at: new Date().toISOString(),
    source: "duration_exceeded",
    service_step_id: serviceStepId,
    step_name: displayStep,
    service_name: serviceName || null,
    staff_id: staffId,
    estimated_duration_minutes: estimated,
    actual_duration_minutes: actualDurationMinutes,
    buffer_minutes: DURATION_BUFFER_MINUTES,
    excess_minutes: excess,
  };

  const newDelays = [...prevDelays, entry];
  const newDelayTime = (Number(jobRow.delay_time) || 0) + excess;

  const { error: upErr } = await update(
    "jobs",
    {
      delays: newDelays,
      delay_time: newDelayTime,
      delayed: true,
      updated_at: new Date().toISOString(),
    },
    "id = $1 AND company_id = $2",
    [jobId, companyId]
  );

  if (upErr) {
    console.error("applyServiceStepDurationOverrunIfNeeded: job update", upErr);
    return { triggered: false, error: upErr };
  }

  try {
    await insert("job_delays", {
      company_id: companyId,
      job_id: parseInt(jobId, 10),
      minutes: excess,
      reason: `Time overrun: "${displayStep}" ${actualDurationMinutes}m vs ${estimated}m estimate + ${DURATION_BUFFER_MINUTES}m buffer (+${excess}m)`,
      reported_by: userId,
      step_name: displayStep,
      source: "duration_exceeded",
      approval_status: "not_required",
    });
  } catch (jdErr) {
    console.error("applyServiceStepDurationOverrunIfNeeded job_delays:", jdErr);
  }

  try {
    await notificationHelper.notifyJobStepDurationOverrun(
      companyId,
      locationId,
      jobRow.job_code || `Job #${jobId}`,
      jobRow.vehicle || "Vehicle",
      displayStep,
      actualDurationMinutes,
      estimated,
      DURATION_BUFFER_MINUTES,
      parseInt(jobId, 10)
    );
  } catch (nErr) {
    console.error("applyServiceStepDurationOverrunIfNeeded notify:", nErr);
  }

  return { triggered: true, excess, estimated, threshold };
}

module.exports = {
  applyServiceStepDurationOverrunIfNeeded,
  delaysHasDurationExceeded,
  DURATION_BUFFER_MINUTES,
};
