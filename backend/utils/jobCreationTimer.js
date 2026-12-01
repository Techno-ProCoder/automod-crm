/**
 * Job creation timer — time from job creation until the job is started.
 * Stored in jobs.details: job_creation_time, job_start_time, job_creation_to_start_minutes
 */

function parseJobDetails(raw) {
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

function getJobCreationTimeIso(job) {
  if (!job) return null;
  const details = parseJobDetails(job.details);
  if (details.job_creation_time) return details.job_creation_time;
  if (job.created_at) return new Date(job.created_at).toISOString();
  return null;
}

function minutesBetweenIso(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const from = new Date(fromIso);
  const to = new Date(toIso);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  return Math.max(0, Math.round((to - from) / 60000));
}

/** Stamp job_creation_time when a job is first created. */
function ensureCreationTimeInDetails(details, createdAt) {
  const d = parseJobDetails(details);
  if (!d.job_creation_time) {
    d.job_creation_time = createdAt
      ? new Date(createdAt).toISOString()
      : new Date().toISOString();
  }
  return d;
}

/**
 * When a job starts, persist job_start_time and the creation→start wait duration.
 * Preserves existing values when already set.
 */
function applyStartTimeToDetails(details, startTimeIso, job) {
  const d = parseJobDetails(details);
  const startIso = startTimeIso || new Date().toISOString();

  if (!d.job_creation_time && job?.created_at) {
    d.job_creation_time = new Date(job.created_at).toISOString();
  }

  if (!d.job_start_time) {
    d.job_start_time = startIso;
  }

  if (d.job_creation_to_start_minutes == null) {
    const creationIso =
      d.job_creation_time ||
      (job?.created_at ? new Date(job.created_at).toISOString() : null);
    const mins = minutesBetweenIso(creationIso, d.job_start_time);
    if (mins != null) {
      d.job_creation_to_start_minutes = mins;
    }
  }

  return d;
}

/** Stored or computed wait minutes (creation → start). */
function getCreationToStartMinutes(job) {
  if (!job) return null;
  const details = parseJobDetails(job.details);
  const stored = details.job_creation_to_start_minutes;
  if (stored != null && Number.isFinite(Number(stored))) {
    return Number(stored);
  }
  const creation = getJobCreationTimeIso(job);
  const start = details.job_start_time;
  return minutesBetweenIso(creation, start);
}

module.exports = {
  parseJobDetails,
  getJobCreationTimeIso,
  minutesBetweenIso,
  ensureCreationTimeInDetails,
  applyStartTimeToDetails,
  getCreationToStartMinutes,
};
