/**
 * Staff availability for listings: busy when assigned to a job whose status is
 * in_progress or waiting (see jobs.stages, jobs.assigned_staff_ids,
 * job_staff_assignments, job_step_assignments, job_step_group_assignments).
 */

const { query, updateOne } = require("./pg");

function normalizeJobStatus(status) {
  if (status == null) return "";
  return String(status).trim().toLowerCase().replace(/\s+/g, "_");
}

function isJobBlockingAvailability(status) {
  const n = normalizeJobStatus(status);
  return n === "in_progress" || n === "waiting";
}

function parseId(raw) {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : parseInt(String(raw), 10);
  return Number.isFinite(n) ? n : null;
}

function normalizeGroupId(raw) {
  if (raw == null || raw === "") return null;
  return String(raw).trim().toLowerCase();
}

function normalizeStagesField(stages) {
  if (stages == null) return [];
  if (typeof stages === "string") {
    try {
      const parsed = JSON.parse(stages);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(stages) ? stages : [];
}

/** Group IDs assigned via stages JSON (`staffId: "group_<uuid>"`). */
function extractGroupIdsFromStages(stages) {
  const ids = [];
  for (const stage of normalizeStagesField(stages)) {
    if (!stage || typeof stage !== "object") continue;
    const raw = stage.staffId ?? stage.staff_id;
    if (raw == null || raw === "") continue;
    const str = String(raw).trim();
    if (!str.startsWith("group_")) continue;
    const gid = normalizeGroupId(str.slice(6));
    if (gid) ids.push(gid);
  }
  return ids;
}

/**
 * @param {{ companyId: string, locationId?: string | null }} scope
 * @returns {Promise<{
 *   busyStaffIds: Set<number>,
 *   staffIdToJob: Map<number, { job_id: number, job_code: string | null }>,
 *   busyGroupIds: Set<string>,
 *   groupIdToJob: Map<string, { job_id: number, job_code: string | null }>
 * }>}
 */
async function getActiveJobBusyEnrichment({ companyId, locationId = null }) {
  const staffIdToJob = new Map();
  const groupIdToJob = new Map();

  const empty = () => ({
    busyStaffIds: new Set(),
    staffIdToJob,
    busyGroupIds: new Set(),
    groupIdToJob,
  });

  if (!companyId) return empty();

  let sql = `SELECT id, assigned_staff_ids, status, location_id, job_code, stages
             FROM jobs WHERE company_id = $1`;
  const params = [companyId];

  if (locationId) {
    sql += ` AND location_id = $2`;
    params.push(locationId);
  }

  const { data: jobs, error: jobsErr } = await query(sql, params);
  if (jobsErr) throw jobsErr;

  const activeJobs = (jobs || []).filter((j) => isJobBlockingAvailability(j.status));
  const jobMeta = new Map();
  for (const j of activeJobs) {
    if (j.id != null) {
      jobMeta.set(j.id, { job_id: j.id, job_code: j.job_code != null ? String(j.job_code) : null });
    }
  }

  function assignStaff(staffIdRaw, jobId) {
    const n = parseId(staffIdRaw);
    if (n == null || jobId == null) return;
    if (!staffIdToJob.has(n)) {
      staffIdToJob.set(n, jobMeta.get(jobId) || { job_id: jobId, job_code: null });
    }
  }

  function assignGroup(groupIdRaw, jobId) {
    const gid = normalizeGroupId(groupIdRaw);
    if (gid == null || jobId == null) return;
    if (!groupIdToJob.has(gid)) {
      groupIdToJob.set(gid, jobMeta.get(jobId) || { job_id: jobId, job_code: null });
    }
  }

  for (const j of activeJobs) {
    const jid = j.id;
    if (jid == null) continue;
    const ids = j.assigned_staff_ids;
    if (Array.isArray(ids)) {
      for (const id of ids) assignStaff(id, jid);
    }
    for (const gid of extractGroupIdsFromStages(j.stages)) {
      assignGroup(gid, jid);
    }
  }

  const activeJobIds = activeJobs.map((j) => j.id).filter((id) => id != null);
  if (activeJobIds.length === 0) {
    return {
      busyStaffIds: new Set(staffIdToJob.keys()),
      staffIdToJob,
      busyGroupIds: new Set(groupIdToJob.keys()),
      groupIdToJob,
    };
  }

  const { data: jsaRows, error: jsaErr } = await query(
    `SELECT staff_id, status, job_id FROM job_staff_assignments WHERE job_id = ANY($1)`,
    [activeJobIds]
  );

  if (!jsaErr && jsaRows) {
    for (const row of jsaRows) {
      const st = row.status == null ? "active" : String(row.status).toLowerCase();
      if (st === "completed" || st === "cancelled") continue;
      assignStaff(row.staff_id, row.job_id);
    }
  }

  const { data: stepRows, error: stepErr } = await query(
    `SELECT id, job_id, assigned_staff_id FROM job_step_assignments WHERE job_id = ANY($1)`,
    [activeJobIds]
  );

  if (!stepErr && stepRows) {
    for (const row of stepRows) {
      if (row.assigned_staff_id != null) assignStaff(row.assigned_staff_id, row.job_id);
    }

    const stepIds = stepRows.map((r) => r.id).filter((id) => id != null);
    if (stepIds.length > 0) {
      const { data: groupLinks, error: glErr } = await query(
        `SELECT job_step_assignment_id, staff_group_id, status
         FROM job_step_group_assignments WHERE job_step_assignment_id = ANY($1)`,
        [stepIds]
      );

      const stepIdToJobId = new Map(stepRows.map((r) => [r.id, r.job_id]));
      if (!glErr && groupLinks) {
        for (const row of groupLinks) {
          const st = row.status == null ? "active" : String(row.status).toLowerCase();
          if (st === "completed" || st === "cancelled") continue;
          const jid = stepIdToJobId.get(row.job_step_assignment_id);
          if (jid != null) assignGroup(row.staff_group_id, jid);
        }
      }
    }
  }

  return {
    busyStaffIds: new Set(staffIdToJob.keys()),
    staffIdToJob,
    busyGroupIds: new Set(groupIdToJob.keys()),
    groupIdToJob,
  };
}

/**
 * @param {{ companyId: string, locationId?: string | null }} scope
 * @returns {Promise<Set<number>>}
 */
async function getStaffIdsBusyOnActiveJobs(scope) {
  const { busyStaffIds } = await getActiveJobBusyEnrichment(scope);
  return busyStaffIds;
}

function enrichStaffRowWithJobAvailability(row, busyIds, staffIdToJob = null) {
  const sid = row?.id;
  const n = typeof sid === "number" ? sid : parseInt(String(sid), 10);
  const busy = Number.isFinite(n) && busyIds.has(n);
  const jobRef = staffIdToJob && Number.isFinite(n) ? staffIdToJob.get(n) : null;
  const out = {
    ...row,
    busy_on_active_job: busy,
  };
  if (busy && jobRef) {
    out.busy_active_job_id = jobRef.job_id;
    out.busy_active_job_code = jobRef.job_code;
  } else if (busy) {
    out.busy_active_job_id = null;
    out.busy_active_job_code = null;
  }
  return out;
}

function enrichGroupRowWithJobAvailability(group, busyGroupIds, groupIdToJob = null) {
  const gid = normalizeGroupId(group?.id);
  const busy = gid != null && busyGroupIds.has(gid);
  const jobRef = groupIdToJob && gid != null ? groupIdToJob.get(gid) : null;
  const out = {
    ...group,
    busy_on_active_job: busy,
  };
  if (busy && jobRef) {
    out.busy_active_job_id = jobRef.job_id;
    out.busy_active_job_code = jobRef.job_code;
  } else if (busy) {
    out.busy_active_job_id = null;
    out.busy_active_job_code = null;
  }
  return out;
}

/**
 * Keep staff.availability in sync with job assignments (optional DB column).
 */
async function syncStaffAvailabilityColumn(staffId, { companyId, locationId = null }) {
  const sid = typeof staffId === "number" ? staffId : parseInt(String(staffId), 10);
  if (!companyId || !Number.isFinite(sid)) return;
  const busyIds = await getStaffIdsBusyOnActiveJobs({ companyId, locationId });
  const availability = busyIds.has(sid) ? "busy" : "available";
  await updateOne("staff", { availability }, "id = $1 AND company_id = $2", [sid, companyId]);
}

module.exports = {
  normalizeJobStatus,
  isJobBlockingAvailability,
  normalizeGroupId,
  normalizeStagesField,
  extractGroupIdsFromStages,
  getStaffIdsBusyOnActiveJobs,
  getActiveJobBusyEnrichment,
  enrichStaffRowWithJobAvailability,
  enrichGroupRowWithJobAvailability,
  syncStaffAvailabilityColumn,
};
