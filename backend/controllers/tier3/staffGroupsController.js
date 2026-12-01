const { query, queryOne, insert, updateOne, remove, insertMany } = require('../../utils/pg');
const {
  getActiveJobBusyEnrichment,
  enrichGroupRowWithJobAvailability,
} = require("../../utils/staffJobAvailability");
const {
  getStaffCurrentGroup,
  canTransferStaff,
  transferStaffToGroup,
  addStaffToGroup,
  syncGroupMembers,
  getGroupMembershipHistory,
} = require("../../utils/staffGroupMembership");

const GROUP_SELECT = `
  sg.id, sg.company_id, sg.location_id, sg.name, sg.description,
  sg.expertise_id, sg.created_by, sg.created_at, sg.updated_at,
  json_build_object('id', e.id, 'name', e.name, 'category', e.category) AS expertise`;

const GROUP_FROM = `
  FROM staff_groups sg
  LEFT JOIN expertise e ON e.id = sg.expertise_id`;

async function fetchGroupMembers(groupId) {
  const { data: members, error: membersError } = await query(
    `SELECT sgm.staff_id, sgm.added_at,
      json_build_object('id', s.id, 'first_name', s.first_name, 'last_name', s.last_name, 'role', s.role) AS staff
     FROM staff_group_members sgm
     LEFT JOIN staff s ON s.id = sgm.staff_id
     WHERE sgm.group_id = $1
     ORDER BY sgm.added_at ASC`,
    [groupId]
  );
  if (membersError) throw membersError;
  return members || [];
}

function mapGroupRow(group, members) {
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    expertiseId: group.expertise_id,
    expertise_id: group.expertise_id,
    expertiseName: group.expertise?.name,
    expertiseCategory: group.expertise?.category,
    memberIds: (members || []).map(m => m.staff_id),
    members: members || [],
    createdAt: group.created_at,
    updatedAt: group.updated_at
  };
}

exports.getAllStaffGroups = async (req, res) => {
  try {
    const { company_id, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    const { data: groups, error } = await query(
      `SELECT ${GROUP_SELECT} ${GROUP_FROM}
       WHERE sg.company_id = $1 AND sg.location_id = $2
       ORDER BY sg.created_at DESC`,
      [company_id, locationId]
    );

    if (error) throw error;

    const groupsWithMembers = await Promise.all(
      (groups || []).map(async (group) => {
        try {
          const members = await fetchGroupMembers(group.id);
          return mapGroupRow(group, members);
        } catch (membersError) {
          console.error('Error fetching members:', membersError);
          return mapGroupRow(group, []);
        }
      })
    );

    let groupJobBusy = {
      busyGroupIds: new Set(),
      groupIdToJob: new Map(),
    };
    if (company_id && locationId) {
      try {
        groupJobBusy = await getActiveJobBusyEnrichment({
          companyId: company_id,
          locationId,
        });
      } catch (availErr) {
        console.warn("Tier3 getAllStaffGroups: job busy enrichment failed:", availErr?.message || availErr);
      }
    }

    const groupsEnriched = groupsWithMembers.map((g) =>
      enrichGroupRowWithJobAvailability(g, groupJobBusy.busyGroupIds, groupJobBusy.groupIdToJob)
    );

    res.json({
      success: true,
      groups: groupsEnriched
    });
  } catch (error) {
    console.error('Error fetching staff groups:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch staff groups',
      error: error.message
    });
  }
};

exports.getStaffGroupById = async (req, res) => {
  try {
    const { id } = req.params;
    const { company_id, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    const { data: group, error } = await queryOne(
      `SELECT ${GROUP_SELECT} ${GROUP_FROM}
       WHERE sg.id = $1 AND sg.company_id = $2 AND sg.location_id = $3`,
      [id, company_id, locationId]
    );

    if (error || !group) {
      return res.status(404).json({
        success: false,
        message: 'Staff group not found'
      });
    }

    const members = await fetchGroupMembers(id);

    res.json({
      success: true,
      group: mapGroupRow(group, members)
    });
  } catch (error) {
    console.error('Error fetching staff group:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch staff group',
      error: error.message
    });
  }
};

exports.createStaffGroup = async (req, res) => {
  try {
    const { name, description, expertiseId, memberIds, transferMemberIds } = req.body;
    const { company_id, locationId, id: user_id } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Group name is required'
      });
    }

    if (!expertiseId) {
      return res.status(400).json({
        success: false,
        message: 'Expertise is required'
      });
    }

    const totalMembers = (memberIds?.length || 0) + (transferMemberIds?.length || 0);
    if (totalMembers < 2) {
      return res.status(400).json({
        success: false,
        message: 'At least two staff members are required to create a group'
      });
    }

    if (transferMemberIds && Array.isArray(transferMemberIds) && transferMemberIds.length > 0) {
      for (const transfer of transferMemberIds) {
        const staffId = parseInt(transfer.staffId, 10);
        const eligibility = await canTransferStaff(staffId, company_id);
        if (!eligibility.allowed) {
          return res.status(409).json({
            success: false,
            message: eligibility.reason || 'Cannot transfer staff - group is assigned to active job',
            busyJobCode: eligibility.busyJobCode,
            staffId
          });
        }
      }
    }

    const { data: newGroup, error: insertError } = await insert('staff_groups', {
      company_id,
      location_id: locationId,
      name: name.trim(),
      description: description?.trim() || null,
      expertise_id: expertiseId,
      created_by: user_id
    });

    if (insertError) throw insertError;

    const transferredStaffIds = [];
    if (transferMemberIds && Array.isArray(transferMemberIds) && transferMemberIds.length > 0) {
      for (const transfer of transferMemberIds) {
        const staffId = parseInt(transfer.staffId, 10);
        const fromGroupId = transfer.fromGroupId;

        await transferStaffToGroup({
          companyId: company_id,
          staffId,
          fromGroupId,
          toGroupId: newGroup.id,
          userId: user_id
        });
        transferredStaffIds.push(staffId);
      }
    }

    const regularMemberIds = (memberIds || []).filter(id => !transferredStaffIds.includes(parseInt(id, 10)));

    if (regularMemberIds.length > 0) {
      const { data: validStaff, error: staffError } = await query(
        `SELECT id FROM staff WHERE company_id = $1 AND location_id = $2 AND id = ANY($3::int[])`,
        [company_id, locationId, regularMemberIds.map(Number)]
      );

      if (staffError) throw staffError;

      for (const s of validStaff || []) {
        await addStaffToGroup({
          companyId: company_id,
          groupId: newGroup.id,
          staffId: s.id,
          userId: user_id,
          reason: 'created'
        });
      }
    }

    const { data: finalMembers } = await query(
      `SELECT staff_id FROM staff_group_members WHERE group_id = $1`,
      [newGroup.id]
    );

    const finalMemberIds = (finalMembers || []).map(m => m.staff_id);

    res.status(201).json({
      success: true,
      message: 'Staff group created successfully',
      group: {
        id: newGroup.id,
        name: newGroup.name,
        description: newGroup.description,
        expertiseId: newGroup.expertise_id,
        memberIds: finalMemberIds,
        createdAt: newGroup.created_at,
        updatedAt: newGroup.updated_at
      }
    });
  } catch (error) {
    console.error('Error creating staff group:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create staff group',
      error: error.message
    });
  }
};

exports.updateStaffGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, description, expertiseId, memberIds, transferMemberIds } = req.body;
    const { company_id, locationId, id: user_id } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Group name is required'
      });
    }

    if (!expertiseId) {
      return res.status(400).json({
        success: false,
        message: 'Expertise is required'
      });
    }

    const totalMembers = (memberIds?.length || 0) + (transferMemberIds?.length || 0);
    if (totalMembers < 1) {
      return res.status(400).json({
        success: false,
        message: 'At least one staff member is required'
      });
    }

    const { data: existingGroup, error: checkError } = await queryOne(
      `SELECT id FROM staff_groups WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, company_id, locationId]
    );

    if (checkError || !existingGroup) {
      return res.status(404).json({
        success: false,
        message: 'Staff group not found or access denied'
      });
    }

    if (transferMemberIds && Array.isArray(transferMemberIds) && transferMemberIds.length > 0) {
      for (const transfer of transferMemberIds) {
        const staffId = parseInt(transfer.staffId, 10);
        const eligibility = await canTransferStaff(staffId, company_id);
        if (!eligibility.allowed) {
          return res.status(409).json({
            success: false,
            message: eligibility.reason || 'Cannot transfer staff - group is assigned to active job',
            busyJobCode: eligibility.busyJobCode,
            staffId
          });
        }
      }
    }

    const { error: updateError } = await updateOne(
      'staff_groups',
      {
        name: name.trim(),
        description: description?.trim() || null,
        expertise_id: expertiseId,
        updated_at: new Date().toISOString()
      },
      'id = $1 AND company_id = $2 AND location_id = $3',
      [id, company_id, locationId]
    );

    if (updateError) throw updateError;

    const allMemberIds = [...(memberIds || [])];
    if (transferMemberIds) {
      for (const t of transferMemberIds) {
        if (!allMemberIds.includes(t.staffId) && !allMemberIds.includes(parseInt(t.staffId, 10))) {
          allMemberIds.push(parseInt(t.staffId, 10));
        }
      }
    }

    if (allMemberIds.length > 0) {
      const { error: staffError } = await query(
        `SELECT id FROM staff WHERE company_id = $1 AND location_id = $2 AND id = ANY($3::int[])`,
        [company_id, locationId, allMemberIds.map(Number)]
      );
      if (staffError) throw staffError;
    }

    await syncGroupMembers({
      companyId: company_id,
      groupId: id,
      newMemberIds: allMemberIds.map(mid => parseInt(mid, 10)),
      transferMemberIds: transferMemberIds || [],
      userId: user_id
    });

    const { data: updatedGroup, error: fetchError } = await queryOne(
      `SELECT * FROM staff_groups WHERE id = $1`,
      [id]
    );

    if (fetchError) throw fetchError;

    const { data: finalMembers } = await query(
      `SELECT staff_id FROM staff_group_members WHERE group_id = $1`,
      [id]
    );

    const finalMemberIds = (finalMembers || []).map(m => m.staff_id);

    res.json({
      success: true,
      message: 'Staff group updated successfully',
      group: {
        id: updatedGroup.id,
        name: updatedGroup.name,
        description: updatedGroup.description,
        expertiseId: updatedGroup.expertise_id,
        memberIds: finalMemberIds,
        updatedAt: updatedGroup.updated_at
      }
    });
  } catch (error) {
    console.error('Error updating staff group:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update staff group',
      error: error.message
    });
  }
};

exports.deleteStaffGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const { company_id, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    const { data: existingGroup, error: checkError } = await queryOne(
      `SELECT id FROM staff_groups WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, company_id, locationId]
    );

    if (checkError || !existingGroup) {
      return res.status(404).json({
        success: false,
        message: 'Staff group not found or access denied'
      });
    }

    await remove('staff_group_members', 'group_id = $1', [id]);

    const { error: deleteError } = await remove(
      'staff_groups',
      'id = $1 AND company_id = $2 AND location_id = $3',
      [id, company_id, locationId]
    );

    if (deleteError) throw deleteError;

    res.json({
      success: true,
      message: 'Staff group deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting staff group:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete staff group',
      error: error.message
    });
  }
};

exports.getGroupsByExpertise = async (req, res) => {
  try {
    const { expertiseId } = req.params;
    const { company_id, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    const { data: groups, error } = await query(
      `SELECT id, name, description FROM staff_groups
       WHERE company_id = $1 AND location_id = $2 AND expertise_id = $3
       ORDER BY name ASC`,
      [company_id, locationId, expertiseId]
    );

    if (error) throw error;

    const groupsWithCounts = await Promise.all(
      (groups || []).map(async (group) => {
        const { data: countRow, error: countError } = await queryOne(
          `SELECT COUNT(*)::int AS cnt FROM staff_group_members WHERE group_id = $1`,
          [group.id]
        );
        return {
          ...group,
          member_count: countError ? 0 : (countRow?.cnt || 0)
        };
      })
    );

    res.json({
      success: true,
      groups: groupsWithCounts
    });
  } catch (error) {
    console.error('Error fetching groups by expertise:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch groups',
      error: error.message
    });
  }
};

exports.checkTransferEligibility = async (req, res) => {
  try {
    const { staffId } = req.params;
    const { company_id, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    const staffIdNum = parseInt(staffId, 10);
    if (isNaN(staffIdNum)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid staff ID'
      });
    }

    const currentGroup = await getStaffCurrentGroup(staffIdNum);
    const eligibility = await canTransferStaff(staffIdNum, company_id);

    res.json({
      success: true,
      allowed: eligibility.allowed,
      currentGroupId: eligibility.currentGroupId || currentGroup?.groupId || null,
      currentGroupName: eligibility.currentGroupName || currentGroup?.groupName || null,
      staffOnJob: eligibility.staffOnJob || false,
      staffJobCode: eligibility.staffJobCode || null,
      groupOnJob: eligibility.groupOnJob || false,
      groupJobCode: eligibility.groupJobCode || null,
      busyOnJob: eligibility.groupOnJob || false,
      busyJobCode: eligibility.groupJobCode || null,
      reason: eligibility.reason || null
    });
  } catch (error) {
    console.error('Error checking transfer eligibility:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to check transfer eligibility',
      error: error.message
    });
  }
};

exports.getMembershipHistory = async (req, res) => {
  try {
    const { id } = req.params;
    const { company_id, locationId } = req.user;

    if (!locationId) {
      return res.status(400).json({
        success: false,
        message: 'Location not assigned to user'
      });
    }

    const { data: group, error: groupError } = await queryOne(
      `SELECT id, name FROM staff_groups
       WHERE id = $1 AND company_id = $2 AND location_id = $3`,
      [id, company_id, locationId]
    );

    if (groupError || !group) {
      return res.status(404).json({
        success: false,
        message: 'Staff group not found'
      });
    }

    const history = await getGroupMembershipHistory(id);

    res.json({
      success: true,
      groupId: id,
      groupName: group.name,
      history
    });
  } catch (error) {
    console.error('Error fetching membership history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch membership history',
      error: error.message
    });
  }
};
