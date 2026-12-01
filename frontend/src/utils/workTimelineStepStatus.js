/** Work-step state for tier 4/5 bulk Start all / End all controls. */

function normalizedStatus(step) {
  return String(step?.status || step?.assignment?.status || '').toLowerCase();
}

export function isWorkTimelineStepCompleted(step) {
  const st = normalizedStatus(step);
  const isWaived = String(step?.status || '') === 'Not Needed';
  return (
    !!step?.timing?.completed_at ||
    st === 'done' ||
    st === 'completed' ||
    isWaived
  );
}

export function isWorkTimelineStepRunning(step) {
  if (isWorkTimelineStepCompleted(step)) return false;
  const st = normalizedStatus(step);
  return (
    !!(step?.timing?.started_at && !step?.timing?.completed_at) ||
    st === 'in progress' ||
    st === 'in_progress'
  );
}
