/**
 * Staff group membership utilities:
 * - Track membership history (join/leave/transfer)
 * - Check transfer eligibility (blocked if group is on active job)
 * - Snapshot group members when assigned to job steps
 */

const { query, queryOne, insert, insertMany, update, remove } = require("./pg");
const { getActiveJobBusyEnrichment } = require("./staffJobAvailability");

/**
 * Get the current group a staff member belongs to.
 * @param {number} staffId
 * @returns {Promise<{ groupId: string, groupName: string, companyId: string } | null>}
 */
async function getStaffCurrentGroup(staffId) {
  const { data, error } = await queryOne(
    `SELECT sgm.group_id, sg.id AS sg_id, sg.name AS sg_name, sg.company_id AS sg_company_id
     FROM staff_group_members sgm
     INNER JOIN staff_groups sg ON sg.id = sgm.group_id
     WHERE sgm.staff_id = $1
     LIMIT 1`,
    [staffId]
  );

  if (error || !data) return null;

  return {
    groupId: data.group_id,
    groupName: data.sg_name || "Unknown Group",
    companyId: data.sg_company_id,
  };
}

/**
 * Get all groups a staff member belongs to (usually 1, but handles edge cases).
 * @param {number} staffId
 * @returns {Promise<Array<{ groupId: string, groupName: string, companyId: string }>>}
 */
async function getStaffAllGroups(staffId) {
  const { data, error } = await query(
    `SELECT sgm.group_id, sg.id AS sg_id, sg.name AS sg_name, sg.company_id AS sg_company_id
     FROM staff_group_members sgm
     INNER JOIN staff_groups sg ON sg.id = sgm.group_id
     WHERE sgm.staff_id = $1`,
    [staffId]
  );

  if (error || !data) return [];

  return data.map((row) => ({
    groupId: row.group_id,
    groupName: row.sg_name || "Unknown Group",
    companyId: row.sg_company_id,
  }));
}

/**
 * Check if a staff member can be transferred out of their current group.
 * Transfer is blocked if the staff's current group is assigned to an active job.
 */
async function canTransferStaff(staffId, companyId) {
  const staffIdNum = typeof staffId === "number" ? staffId : parseInt(String(staffId), 10);
  const currentGroup = await getStaffCurrentGroup(staffIdNum);

  const { busyStaffIds, staffIdToJob, busyGroupIds, groupIdToJob } =
    await getActiveJobBusyEnrichment({ companyId });

  const staffJobRef = Number.isFinite(staffIdNum) ? staffIdToJob.get(staffIdNum) : null;
  const staffOnJob = Number.isFinite(staffIdNum) && busyStaffIds.has(staffIdNum);

  if (!currentGroup) {
    return {
      allowed: true,
      staffOnJob,
      staffJobCode: staffJobRef?.job_code || null,
      groupOnJob: false,
      groupJobCode: null,
      busyOnJob: false,
      busyJobCode: null,
    };
  }

  const groupIdStr = String(currentGroup.groupId).trim();
  const groupJobRef = groupIdToJob.get(groupIdStr);
  const groupOnJob = busyGroupIds.has(groupIdStr);

  if (groupOnJob) {
    return {
      allowed: false,
      currentGroupId: currentGroup.groupId,
      currentGroupName: currentGroup.groupName,
      staffOnJob,
      staffJobCode: staffJobRef?.job_code || null,
      groupOnJob: true,
      groupJobCode: groupJobRef?.job_code || null,
      busyOnJob: true,
      busyJobCode: groupJobRef?.job_code || null,
      reason: `Cannot transfer - group "${currentGroup.groupName}" is assigned to active job ${groupJobRef?.job_code || `#${groupJobRef?.job_id}`}`,
    };
  }

  return {
    allowed: true,
    currentGroupId: currentGroup.groupId,
    currentGroupName: currentGroup.groupName,
    staffOnJob,
    staffJobCode: staffJobRef?.job_code || null,
    groupOnJob: false,
    groupJobCode: null,
    busyOnJob: false,
    busyJobCode: null,
  };
}

/**
 * Record a membership join in history.
 */
async function recordMembershipJoin({ companyId, groupId, staffId, userId, previousGroupId, reason }) {
  const { error } = await insert("staff_group_membership_history", {
    company_id: companyId,
    group_id: groupId,
    staff_id: staffId,
    previous_group_id: previousGroupId || null,
    joined_at: new Date().toISOString(),
    added_by: userId,
    change_reason: reason,
  });

  if (error) {
    console.error("Error recording membership join:", error);
    throw error;
  }
}

/**
 * Record a membership leave in history (set left_at on active row).
 */
async function recordMembershipLeave({ groupId, staffId, userId, reason }) {
  const { error } = await update(
    "staff_group_membership_history",
    {
      left_at: new Date().toISOString(),
      removed_by: userId,
      change_reason: reason,
    },
    "group_id = $1 AND staff_id = $2 AND left_at IS NULL",
    [groupId, staffId]
  );

  if (error) {
    console.error("Error recording membership leave:", error);
  }
}

/**
 * Transfer a staff member from one group to another.
 */
async function transferStaffToGroup({ companyId, staffId, fromGroupId, toGroupId, userId }) {
  await recordMembershipLeave({
    groupId: fromGroupId,
    staffId,
    userId,
    reason: "transfer",
  });

  const { error: deleteError } = await remove(
    "staff_group_members",
    "group_id = $1 AND staff_id = $2",
    [fromGroupId, staffId]
  );

  if (deleteError) {
    console.error("Error removing staff from old group:", deleteError);
    throw deleteError;
  }

  const { error: insertError } = await insert("staff_group_members", {
    group_id: toGroupId,
    staff_id: staffId,
    added_by: userId,
  });

  if (insertError) {
    console.error("Error adding staff to new group:", insertError);
    throw insertError;
  }

  await recordMembershipJoin({
    companyId,
    groupId: toGroupId,
    staffId,
    userId,
    previousGroupId: fromGroupId,
    reason: "transfer",
  });
}

/**
 * Add a staff member to a group (not a transfer).
 */
async function addStaffToGroup({ companyId, groupId, staffId, userId, reason = "created" }) {
  const { error: insertError } = await insert("staff_group_members", {
    group_id: groupId,
    staff_id: staffId,
    added_by: userId,
  });

  if (insertError) {
    console.error("Error adding staff to group:", insertError);
    throw insertError;
  }

  await recordMembershipJoin({
    companyId,
    groupId,
    staffId,
    userId,
    reason,
  });
}

/**
 * Remove a staff member from a group (not a transfer).
 */
async function removeStaffFromGroup({ groupId, staffId, userId }) {
  await recordMembershipLeave({
    groupId,
    staffId,
    userId,
    reason: "removed",
  });

  const { error } = await remove("staff_group_members", "group_id = $1 AND staff_id = $2", [
    groupId,
    staffId,
  ]);

  if (error) {
    console.error("Error removing staff from group:", error);
    throw error;
  }
}

/**
 * Snapshot current group members when assigning group to a job step.
 */
async function snapshotGroupMembers({ jobStepGroupAssignmentId, groupId }) {
  const { data: members, error: fetchError } = await query(
    `SELECT sgm.staff_id, s.id AS staff_id_ref, s.first_name, s.last_name
     FROM staff_group_members sgm
     LEFT JOIN staff s ON s.id = sgm.staff_id
     WHERE sgm.group_id = $1`,
    [groupId]
  );

  if (fetchError) {
    console.error("Error fetching group members for snapshot:", fetchError);
    return;
  }

  if (!members || members.length === 0) {
    console.log("No members to snapshot for group:", groupId);
    return;
  }

  const snapshotRows = members.map((m) => ({
    job_step_group_assignment_id: jobStepGroupAssignmentId,
    group_id: groupId,
    staff_id: m.staff_id,
    staff_first_name: m.first_name || null,
    staff_last_name: m.last_name || null,
    snapshotted_at: new Date().toISOString(),
  }));

  const { error: insertError } = await insertMany("job_step_group_member_snapshots", snapshotRows);

  if (insertError) {
    console.error("Error creating group member snapshot:", insertError);
  } else {
    console.log(`Snapshotted ${snapshotRows.length} members for group ${groupId}`);
  }
}

/**
 * Get group members from snapshot (for past jobs) or fall back to current members.
 */
async function getGroupMembersForDisplay({ jobStepGroupAssignmentId, groupId }) {
  if (jobStepGroupAssignmentId) {
    const { data: snapshotMembers, error: snapshotError } = await query(
      `SELECT staff_id, staff_first_name, staff_last_name
       FROM job_step_group_member_snapshots
       WHERE job_step_group_assignment_id = $1`,
      [jobStepGroupAssignmentId]
    );

    if (!snapshotError && snapshotMembers && snapshotMembers.length > 0) {
      return {
        members: snapshotMembers.map((m) => ({
          staff_id: m.staff_id,
          id: m.staff_id,
          name:
            `${m.staff_first_name || ""} ${m.staff_last_name || ""}`.trim() ||
            `Staff ${m.staff_id}`,
        })),
        fromSnapshot: true,
      };
    }
  }

  const { data: currentMembers, error: currentError } = await query(
    `SELECT sgm.staff_id, s.id AS staff_id_ref, s.first_name, s.last_name
     FROM staff_group_members sgm
     LEFT JOIN staff s ON s.id = sgm.staff_id
     WHERE sgm.group_id = $1
     ORDER BY sgm.added_at ASC`,
    [groupId]
  );

  if (currentError || !currentMembers) {
    return { members: [], fromSnapshot: false };
  }

  return {
    members: currentMembers.map((m) => ({
      staff_id: m.staff_id,
      id: m.staff_id,
      name:
        m.first_name || m.last_name
          ? `${m.first_name || ""} ${m.last_name || ""}`.trim()
          : `Staff ${m.staff_id}`,
    })),
    fromSnapshot: false,
  };
}

/**
 * Get membership history for a group.
 */
async function getGroupMembershipHistory(groupId) {
  const { data, error } = await query(
    `SELECT h.staff_id, h.joined_at, h.left_at, h.change_reason,
            s.first_name, s.last_name
     FROM staff_group_membership_history h
     LEFT JOIN staff s ON s.id = h.staff_id
     WHERE h.group_id = $1
     ORDER BY h.joined_at DESC`,
    [groupId]
  );

  if (error || !data) {
    console.error("Error fetching membership history:", error);
    return [];
  }

  const now = new Date();

  return data.map((row) => {
    const joinedAt = new Date(row.joined_at);
    const leftAt = row.left_at ? new Date(row.left_at) : null;
    const endDate = leftAt || now;
    const tenureDays = Math.floor((endDate - joinedAt) / (1000 * 60 * 60 * 24));

    return {
      staffId: row.staff_id,
      staffName: row.first_name
        ? `${row.first_name || ""} ${row.last_name || ""}`.trim()
        : `Staff ${row.staff_id}`,
      joinedAt: row.joined_at,
      leftAt: row.left_at,
      tenureDays,
      changeReason: row.change_reason,
    };
  });
}

/**
 * Sync diff-based updates to group members (for edit flow).
 */
async function syncGroupMembers({ companyId, groupId, newMemberIds, transferMemberIds = [], userId }) {
  const { data: currentMembers } = await query(
    `SELECT staff_id FROM staff_group_members WHERE group_id = $1`,
    [groupId]
  );

  const currentIds = new Set((currentMembers || []).map((m) => m.staff_id));
  const newIds = new Set(newMemberIds.map((id) => parseInt(id, 10)));
  const transferIds = new Set(transferMemberIds.map((t) => parseInt(t.staffId, 10)));

  const toRemove = [...currentIds].filter((id) => !newIds.has(id));
  const toAdd = [...newIds].filter((id) => !currentIds.has(id) && !transferIds.has(id));

  for (const staffId of toRemove) {
    await removeStaffFromGroup({ groupId, staffId, userId });
  }

  for (const transfer of transferMemberIds) {
    const staffId = parseInt(transfer.staffId, 10);
    if (!currentIds.has(staffId)) {
      await transferStaffToGroup({
        companyId,
        staffId,
        fromGroupId: transfer.fromGroupId,
        toGroupId: groupId,
        userId,
      });
    }
  }

  for (const staffId of toAdd) {
    await addStaffToGroup({
      companyId,
      groupId,
      staffId,
      userId,
      reason: "added",
    });
  }
}

module.exports = {
  getStaffCurrentGroup,
  getStaffAllGroups,
  canTransferStaff,
  transferStaffToGroup,
  addStaffToGroup,
  removeStaffFromGroup,
  recordMembershipJoin,
  recordMembershipLeave,
  snapshotGroupMembers,
  getGroupMembersForDisplay,
  getGroupMembershipHistory,
  syncGroupMembers,
};
