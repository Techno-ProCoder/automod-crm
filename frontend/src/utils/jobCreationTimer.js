/**
 * Job creation timer — time from job creation until the job is started.
 */

export function parseJobDetails(raw) {
  if (raw == null) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s || !s.startsWith('{')) return {};
    try {
      const parsed = JSON.parse(s);
      return typeof parsed === 'object' && parsed !== null ? { ...parsed } : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function getJobCreationTimeIso(job) {
  if (!job) return null;
  const details = parseJobDetails(job.details);
  if (details.job_creation_time) return details.job_creation_time;
  if (job.created_at) return new Date(job.created_at).toISOString();
  return null;
}

export function getJobStartTimeFromDetails(job) {
  if (!job) return null;
  const details = parseJobDetails(job.details);
  return details.job_start_time || null;
}

export function isJobAwaitingStart(status) {
  const s = String(status || '').toLowerCase().replace(/\s+/g, '_');
  return s === 'waiting' || s === 'pending' || s === '';
}

export function hasJobStarted(job) {
  if (!job) return false;
  if (getJobStartTimeFromDetails(job)) return true;
  const s = String(job.status || '').toLowerCase().replace(/\s+/g, '_');
  return s === 'in_progress' || s === 'completed';
}

export function minutesBetweenIso(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const from = new Date(fromIso);
  const to = new Date(toIso);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  return Math.max(0, Math.round((to - from) / 60000));
}

/** Stored or computed wait minutes (creation → start). Pass `now` for live waiting jobs. */
export function getCreationToStartMinutes(job, now = new Date()) {
  if (!job) return null;
  const details = parseJobDetails(job.details);
  const stored = details.job_creation_to_start_minutes;
  if (stored != null && Number.isFinite(Number(stored))) {
    return Number(stored);
  }
  const creation = getJobCreationTimeIso(job);
  const start = details.job_start_time;
  if (start) {
    return minutesBetweenIso(creation, start);
  }
  if (isJobAwaitingStart(job.status) && creation) {
    return minutesBetweenIso(creation, now.toISOString());
  }
  return null;
}

/** Optimistic client update when a job auto-starts from a step timer. */
export function applyOptimisticJobStartDetails(details, startTimeIso, createdAt) {
  const d = parseJobDetails(details);
  const startIso = startTimeIso || new Date().toISOString();
  if (!d.job_creation_time && createdAt) {
    d.job_creation_time = new Date(createdAt).toISOString();
  }
  if (!d.job_start_time) {
    d.job_start_time = startIso;
  }
  if (d.job_creation_to_start_minutes == null) {
    const creationIso = d.job_creation_time || (createdAt ? new Date(createdAt).toISOString() : null);
    const mins = minutesBetweenIso(creationIso, d.job_start_time);
    if (mins != null) d.job_creation_to_start_minutes = mins;
  }
  return d;
}

export function formatCreationTimerMinutes(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h > 0) return `${h}h ${rem}m`;
  return `${rem}m`;
}
