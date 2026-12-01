/**
 * Inter-service-step buffer: idle time after a service step completed until the
 * next pipeline service step's worker started. Excluded from net job duration.
 */

const { query } = require("./pg");

function normalizeServiceIds(services) {
  if (!Array.isArray(services)) return [];
  return services.map((s) => String(s).trim()).filter(Boolean);
}

function mergeAssignmentsByServiceStepId(assignments) {
  const map = new Map();
  for (const a of assignments || []) {
    if (!a || !a.service_step_id) continue;
    const existing = map.get(a.service_step_id);
    if (!existing || (a.completed_at && !existing.completed_at)) {
      map.set(a.service_step_id, a);
    }
  }
  return map;
}

function orderAssignmentsForBuffer(mergedMap, stepRows, jobServicesArray) {
  const stepById = new Map((stepRows || []).map((s) => [s.id, s]));
  const serviceOrder = normalizeServiceIds(jobServicesArray);
  const serviceIndex = new Map(serviceOrder.map((id, i) => [String(id), i]));

  const rows = [...mergedMap.entries()]
    .map(([serviceStepId, assignment]) => {
      const meta = stepById.get(serviceStepId);
      return {
        assignment,
        service_id: meta?.service_id,
        step_order: Number(meta?.step_order) || 0,
      };
    })
    .filter((r) => r.service_id);

  rows.sort((a, b) => {
    const ia = serviceIndex.get(String(a.service_id));
    const ib = serviceIndex.get(String(b.service_id));
    const sai = ia === undefined ? 9999 : ia;
    const sbi = ib === undefined ? 9999 : ib;
    if (sai !== sbi) return sai - sbi;
    if (a.step_order !== b.step_order) return a.step_order - b.step_order;
    return (a.assignment.id || 0) - (b.assignment.id || 0);
  });

  return rows.map((r) => r.assignment);
}

function minutesBetween(isoFrom, isoTo) {
  if (!isoFrom || !isoTo) return 0;
  const ms = new Date(isoTo) - new Date(isoFrom);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms / 60000);
}

/**
 * @param {Array<{ started_at?: string|null, completed_at?: string|null }>} ordered
 * @param {string} nowIso
 */
function computeBufferBreakdownFromOrderedAssignments(ordered, nowIso) {
  let closedBufferMinutes = 0;
  for (let i = 0; i < ordered.length - 1; i++) {
    const prev = ordered[i];
    const next = ordered[i + 1];
    if (prev.completed_at && next.started_at) {
      closedBufferMinutes += minutesBetween(prev.completed_at, next.started_at);
    }
  }

  let openBufferMinutes = 0;
  let lastCompletedIdx = -1;
  for (let i = 0; i < ordered.length; i++) {
    if (ordered[i].completed_at) lastCompletedIdx = i;
  }
  if (lastCompletedIdx >= 0 && lastCompletedIdx < ordered.length - 1) {
    const next = ordered[lastCompletedIdx + 1];
    if (next && !next.started_at && ordered[lastCompletedIdx].completed_at) {
      openBufferMinutes = minutesBetween(ordered[lastCompletedIdx].completed_at, nowIso);
    }
  }

  return {
    closedBufferMinutes,
    openBufferMinutes,
    bufferMinutesTotal: closedBufferMinutes + openBufferMinutes,
  };
}

/**
 * @param {string|number} jobId
 * @param {unknown} jobServices - jobs.services JSON array
 * @param {{ now?: Date }} [options]
 */
async function computeJobServiceStepBuffer(_db, jobId, jobServices, options = {}) {
  const now = options.now || new Date();
  const nowIso = now.toISOString();

  const { data: raw, error } = await query(
    `SELECT id, service_step_id, started_at, completed_at, duration_minutes, status
     FROM job_step_assignments
     WHERE job_id = $1 AND service_step_id IS NOT NULL`,
    [jobId]
  );

  if (error || !raw?.length) {
    return {
      closedBufferMinutes: 0,
      openBufferMinutes: 0,
      bufferMinutesTotal: 0,
      orderedAssignments: [],
    };
  }

  const merged = mergeAssignmentsByServiceStepId(raw);
  const ids = [...merged.keys()];
  const ph = ids.map((_, i) => `$${i + 1}`).join(", ");
  const { data: steps } = await query(
    `SELECT id, service_id, step_order FROM service_steps WHERE id IN (${ph})`,
    ids
  );

  const ordered = orderAssignmentsForBuffer(merged, steps || [], jobServices);
  const { closedBufferMinutes, openBufferMinutes, bufferMinutesTotal } =
    computeBufferBreakdownFromOrderedAssignments(ordered, nowIso);

  return {
    closedBufferMinutes,
    openBufferMinutes,
    bufferMinutesTotal,
    orderedAssignments: ordered,
  };
}

function parseJobDetails(details) {
  if (!details) return {};
  if (typeof details === "string") {
    try {
      return JSON.parse(details);
    } catch {
      return {};
    }
  }
  if (typeof details === "object") return details;
  return {};
}

/**
 * Wall-clock minutes from job_start to end reference time.
 */
function wallMinutesFromDetails(job, endDate) {
  const d = parseJobDetails(job.details);
  if (!d.job_start_time) return null;
  const start = new Date(d.job_start_time);
  const end = endDate instanceof Date ? endDate : new Date(endDate);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return null;
  return Math.max(0, Math.round((end - start) / 60000));
}

module.exports = {
  computeJobServiceStepBuffer,
  computeBufferBreakdownFromOrderedAssignments,
  orderAssignmentsForBuffer,
  mergeAssignmentsByServiceStepId,
  wallMinutesFromDetails,
  parseJobDetails,
};
