/**
 * When tier 1 / 2 / 3 edit a job and change stage (workflow step) staff/group assignments:
 * - Log rows to job_step_assignment_history (if table exists)
 * - Notify only affected users: removed assignees, newly assigned (staff or all group members)
 * - One notification per user per event type (removed vs assigned), aggregating multiple steps
 */

const { query, queryOne, insertMany } = require("./pg");
const notificationHelper = require("./notificationHelper");

function normalizeStagesArray(stages) {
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

function staffIdKey(staffId) {
  if (staffId == null || staffId === "") return "";
  return String(staffId).trim();
}

function parseAssignmentIds(staffIdVal) {
  if (staffIdVal == null || staffIdVal === "") return { staffId: null, groupId: null };
  const s = String(staffIdVal).trim();
  if (s.startsWith("group_")) {
    const gid = s.replace(/^group_/, "");
    return { staffId: null, groupId: gid || null };
  }
  const num = parseInt(s, 10);
  return Number.isFinite(num) ? { staffId: num, groupId: null } : { staffId: null, groupId: null };
}

/**
 * @returns {{ index: number, label: string, stepName: string, serviceName: string | null, oldStaffId: *, newStaffId: * }[]}
 */
function diffStageStaffAssignmentsDetailed(oldStages, newStages) {
  const changes = [];
  if (!Array.isArray(newStages)) return changes;
  const old = Array.isArray(oldStages) ? oldStages : [];
  const maxLen = Math.max(old.length, newStages.length);
  for (let i = 0; i < maxLen; i++) {
    const a = old[i];
    const b = newStages[i];
    if (!b && !a) continue;
    const oldSid = staffIdKey(a?.staffId);
    const newSid = staffIdKey(b?.staffId);
    if (oldSid === newSid) continue;
    const name = String(b?.name || a?.name || `Step ${i + 1}`).trim();
    const svc = b?.serviceName || b?.service_name || a?.serviceName || a?.service_name || null;
    const label = svc ? `${svc} — ${name}` : name;
    changes.push({
      index: i,
      label,
      stepName: name,
      serviceName: svc,
      oldStaffId: a?.staffId ?? null,
      newStaffId: b?.staffId ?? null,
    });
  }
  return changes;
}

function editorCanTriggerStepReassignBroadcast(tierLevel) {
  const t = Number(tierLevel);
  return t === 1 || t === 2 || t === 3 || t === 11;
}

async function expandAssigneeToUserIds(staffIdVal) {
  if (staffIdVal == null || staffIdVal === "") return [];
  const s = String(staffIdVal).trim();
  if (s.startsWith("group_")) {
    const gid = s.replace(/^group_/, "");
    if (!gid) return [];
    const { data: members, error } = await query(
      `SELECT s.user_id
       FROM staff_group_members sgm
       JOIN staff s ON s.id = sgm.staff_id
       WHERE sgm.group_id = $1`,
      [gid]
    );
    if (error) {
      console.error("expandAssigneeToUserIds group:", error);
      return [];
    }
    const ids = [];
    for (const m of members || []) {
      if (m.user_id) ids.push(m.user_id);
    }
    return [...new Set(ids)];
  }
  const num = parseInt(s, 10);
  if (!Number.isFinite(num)) return [];
  const { data: row } = await queryOne(
    `SELECT user_id FROM staff WHERE id = $1 LIMIT 1`,
    [num]
  );
  return row?.user_id ? [row.user_id] : [];
}

async function resolveAssigneeDisplay(staffIdVal) {
  if (staffIdVal == null || staffIdVal === "") return "Unassigned";
  const s = String(staffIdVal).trim();
  if (s.startsWith("group_")) {
    const gid = s.replace(/^group_/, "");
    if (!gid) return "Group";
    const { data: g } = await queryOne(
      `SELECT name FROM staff_groups WHERE id = $1 LIMIT 1`,
      [gid]
    );
    if (!g) return "Group";
    return (g.name || "Group").trim() || "Group";
  }
  const num = parseInt(s, 10);
  if (!Number.isFinite(num)) return "Unknown";
  const { data: st } = await queryOne(
    `SELECT first_name, last_name FROM staff WHERE id = $1 LIMIT 1`,
    [num]
  );
  if (!st) return `Staff #${num}`;
  const nm = `${st.first_name || ""} ${st.last_name || ""}`.trim();
  return nm || `Staff #${num}`;
}

async function insertAssignmentHistoryRows({
  companyId,
  locationId,
  jobId,
  changes,
  changedByUserId,
  changedByName,
}) {
  const rows = [];
  for (const ch of changes) {
    const prev = parseAssignmentIds(ch.oldStaffId);
    const next = parseAssignmentIds(ch.newStaffId);
    const [prevDisp, newDisp] = await Promise.all([
      resolveAssigneeDisplay(ch.oldStaffId),
      resolveAssigneeDisplay(ch.newStaffId),
    ]);
    rows.push({
      company_id: companyId,
      job_id: jobId,
      location_id: locationId,
      stage_index: ch.index,
      step_name: ch.stepName,
      service_name: ch.serviceName,
      previous_staff_id: prev.staffId,
      previous_group_id: prev.groupId,
      new_staff_id: next.staffId,
      new_group_id: next.groupId,
      previous_assignee_display: prevDisp,
      new_assignee_display: newDisp,
      changed_by_user_id: changedByUserId ?? null,
      changed_by_name: changedByName || null,
    });
  }
  if (rows.length === 0) return;
  const { error } = await insertMany("job_step_assignment_history", rows);
  if (error) {
    console.error("job_step_assignment_history insert:", error.message);
  }
}

async function sendTargetedReassignmentNotifications({
  companyId,
  locationId,
  jobId,
  jobCode,
  changes,
}) {
  const jobLabel = await notificationHelper.resolveJobVehicleLabel(jobId, jobCode, null, companyId);

  /** @type {Map<number, { stepLabel: string, replacedBy: string }[]>} */
  const removedAgg = new Map();
  /** @type {Map<number, string[]>} */
  const addedAgg = new Map();

  for (const ch of changes) {
    const oldUsers = await expandAssigneeToUserIds(ch.oldStaffId);
    const newUsers = await expandAssigneeToUserIds(ch.newStaffId);
    const newSet = new Set(newUsers);
    const oldSet = new Set(oldUsers);
    const replacedBy = await resolveAssigneeDisplay(ch.newStaffId);

    for (const uid of oldUsers) {
      if (newSet.has(uid)) continue;
      if (!removedAgg.has(uid)) removedAgg.set(uid, []);
      removedAgg.get(uid).push({ stepLabel: ch.label, replacedBy });
    }
    for (const uid of newUsers) {
      if (oldSet.has(uid)) continue;
      if (!addedAgg.has(uid)) addedAgg.set(uid, []);
      const arr = addedAgg.get(uid);
      if (!arr.includes(ch.label)) arr.push(ch.label);
    }
  }

  for (const [userId, entries] of removedAgg) {
    const parts = entries.map((e) => `"${e.stepLabel}" (assignment is now: ${e.replacedBy})`);
    const message = `You are no longer assigned to the following step(s) on ${jobLabel} — someone else has been assigned instead: ${parts.join("; ")}.`;
    await notificationHelper.notifyUserJobStepReplacedOnJobEdit(
      companyId,
      locationId,
      userId,
      jobCode,
      jobId,
      message
    );
  }

  for (const [userId, stepLabels] of addedAgg) {
    const quoted = stepLabels.map((s) => `"${s}"`).join(", ");
    const message = `You are now assigned to ${quoted} on ${jobLabel}. Open the job for details and begin when it is your turn for each step.`;
    await notificationHelper.notifyUserJobStepAssignedOnJobEdit(
      companyId,
      locationId,
      userId,
      jobCode,
      jobId,
      message
    );
  }
}

async function fetchStepAssignmentHistoryForJob(_client, jobId) {
  const { data, error } = await query(
    `SELECT * FROM job_step_assignment_history
     WHERE job_id = $1
     ORDER BY created_at DESC
     LIMIT 200`,
    [jobId]
  );
  if (error) {
    console.error("fetchStepAssignmentHistoryForJob:", error.message);
    return [];
  }
  return data || [];
}

function formatHistoryForApi(rows) {
  return (rows || []).map((h) => ({
    id: h.id,
    stage_index: h.stage_index,
    step_name: h.step_name,
    service_name: h.service_name,
    previous_assignee_display: h.previous_assignee_display,
    new_assignee_display: h.new_assignee_display,
    changed_by_name: h.changed_by_name,
    changed_by_user_id: h.changed_by_user_id,
    created_at: h.created_at,
  }));
}

/**
 * Fire-and-forget safe: await or .catch in caller.
 */
async function notifyIfStagesStaffChanged({
  companyId,
  locationId,
  jobId,
  jobCode,
  oldStages,
  newStages,
  editorTierLevel,
  changedByUserId,
  changedByName,
}) {
  if (!editorCanTriggerStepReassignBroadcast(editorTierLevel)) return;
  if (!companyId || !locationId || jobId == null) return;

  const changes = diffStageStaffAssignmentsDetailed(normalizeStagesArray(oldStages), normalizeStagesArray(newStages));
  if (changes.length === 0) return;

  await insertAssignmentHistoryRows({
    companyId,
    locationId,
    jobId,
    changes,
    changedByUserId,
    changedByName,
  });

  await sendTargetedReassignmentNotifications({
    companyId,
    locationId,
    jobId,
    jobCode,
    changes,
  });
}

module.exports = {
  normalizeStagesArray,
  diffStageStaffAssignmentsDetailed,
  editorCanTriggerStepReassignBroadcast,
  notifyIfStagesStaffChanged,
  fetchStepAssignmentHistoryForJob,
  formatHistoryForApi,
};
