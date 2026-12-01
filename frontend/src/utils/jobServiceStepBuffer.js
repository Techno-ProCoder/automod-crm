/**
 * Client-side inter-step buffer (idle after a service step completed until the
 * next pipeline step started). Mirrors backend jobInterStepBuffer.js ordering.
 */

function minutesBetween(isoFrom, isoTo) {
  if (!isoFrom || !isoTo) return 0;
  const ms = new Date(isoTo) - new Date(isoFrom);
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms / 60000);
}

/** Collect service steps in job order: services[] then step_order. */
export function collectOrderedServiceStepTiming(job) {
  if (!job || !Array.isArray(job.services)) return [];

  const out = [];
  for (const svc of job.services) {
    if (!svc?.steps?.length) continue;
    const steps = [...svc.steps].sort(
      (a, b) => (Number(a.step_order) || 0) - (Number(b.step_order) || 0)
    );
    for (const st of steps) {
      const timing = st.timing || {};
      out.push({
        started_at: timing.started_at || null,
        completed_at: timing.completed_at || null,
      });
    }
  }
  return out;
}

/**
 * @param {object} job - enriched job from tier4/5 details (services[].steps[].timing)
 * @param {Date} [nowDate]
 * @returns {{ bufferMinutesTotal: number, closedBufferMinutes: number, openBufferMinutes: number }}
 */
export function computeServiceStepBufferFromJob(job, nowDate = new Date()) {
  const ordered = collectOrderedServiceStepTiming(job);
  const nowIso = nowDate.toISOString();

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
