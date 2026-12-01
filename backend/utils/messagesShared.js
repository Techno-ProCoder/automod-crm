const { query, queryOne, insert, insertMany, update, upsert, remove, isTransientPgError } = require("./pg");
const { encryptMessageText, decryptMessageText } = require("./messageCrypto");

const companyIdFromReq = (req) => req.user?.company_id || req.user?.companyId || null;

async function resolveStaffId(req) {
  if (!req.user?.id) return null;
  try {
    const companyId = companyIdFromReq(req);
    const params = [req.user.id];
    let sql = `SELECT id, company_id FROM staff WHERE user_id = $1`;
    if (companyId) {
      sql += ` AND company_id = $2`;
      params.push(companyId);
    }
    sql += ` LIMIT 1`;
    const { data: staff, error } = await queryOne(sql, params);
    if (error) {
      if (isTransientPgError(error)) {
        console.warn("Staff lookup temporarily unavailable for user:", req.user.id);
      } else if (error.code !== "PGRST116") {
        console.error("Error resolving staff ID for user:", req.user.id, error.message);
      }
      return null;
    }
    if (!staff) return null;
    return staff.id;
  } catch (err) {
    if (isTransientPgError(err)) {
      console.warn("Staff lookup temporarily unavailable for user:", req.user.id);
    }
    return null;
  }
}

async function fetchUnreadBySender(staffId) {
  const { data, error } = await query(
    `SELECT sender_id FROM messages WHERE receiver_id = $1 AND read_status = false`,
    [staffId]
  );
  if (error) throw error;

  const unreadBySender = {};
  (data || []).forEach((m) => {
    unreadBySender[m.sender_id] = (unreadBySender[m.sender_id] || 0) + 1;
  });
  return unreadBySender;
}

async function fetchRecentDirectMessages(staffId, limit = 500) {
  const { data, error } = await query(
    `SELECT sender_id, receiver_id, message_text, sent_at FROM messages
     WHERE sender_id = $1 OR receiver_id = $1
     ORDER BY sent_at DESC
     LIMIT $2`,
    [staffId, limit]
  );
  if (error) throw error;
  return data || [];
}

function applyDirectContactMeta(contacts, staffId, recentMessages, unreadBySender, getContactStaffId) {
  const enriched = (contacts || []).map((c) => {
    const contactStaffId = getContactStaffId(c);
    const lastM = (recentMessages || []).find(
      (m) =>
        (m.sender_id === staffId && m.receiver_id === contactStaffId) ||
        (m.sender_id === contactStaffId && m.receiver_id === staffId)
    );
    return {
      ...c,
      lastMessage: lastM ? decryptMessageText(lastM.message_text) : c.lastMessage ?? null,
      lastMessageTime: lastM ? lastM.sent_at : c.lastMessageTime ?? null,
      unreadCount: unreadBySender[contactStaffId] || 0,
    };
  });

  return enriched.sort((a, b) => {
    const ta = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
    const tb = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" });
  });
}

function countUnreadChats(unreadBySender) {
  return Object.keys(unreadBySender).length;
}

async function markDirectConversationRead(staffId, contactStaffId) {
  const { error } = await update(
    "messages",
    { read_status: true },
    "receiver_id = $1 AND sender_id = $2 AND read_status = false",
    [staffId, contactStaffId]
  );
  if (error) throw error;
}

function formatMessageTime(sentAt) {
  if (!sentAt) return "";
  try {
    return new Date(sentAt).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

/** True when every other group member's read cursor is at or after message sent_at. */
function isGroupMessageReadByAll(messageSentAt, otherMemberIds, cursorByStaffId) {
  if (!otherMemberIds || otherMemberIds.length === 0) return true;
  const sentMs = new Date(messageSentAt).getTime();
  if (Number.isNaN(sentMs)) return false;
  return otherMemberIds.every((memberId) => {
    const lastRead = cursorByStaffId?.[memberId];
    if (!lastRead) return false;
    const readMs = new Date(lastRead).getTime();
    return !Number.isNaN(readMs) && readMs >= sentMs;
  });
}

/** Map group message rows with read receipts on sender's messages (all members must have read). */
function mapGroupConversationMessages(rows, staffId, senderMap, { otherMemberIds, cursorByStaffId } = {}) {
  return (rows || []).map((m) => {
    const isMine = m.sender_id === staffId;
    const text = decryptMessageText(m.message_text);
    const readByAll = isMine
      ? isGroupMessageReadByAll(m.sent_at, otherMemberIds, cursorByStaffId)
      : false;
    const readFields = isMine ? { isRead: readByAll, read_status: readByAll } : {};

    return {
      id: m.id,
      from: isMine ? "me" : senderMap[m.sender_id] || `Staff ${m.sender_id}`,
      text,
      createdAt: m.sent_at,
      senderName: isMine ? null : senderMap[m.sender_id] || null,
      ...readFields,
    };
  });
}

/** Map DB message rows to API payload with read receipts on outbound messages. */
function mapDirectConversationMessages(rows, staffId, senderMap, { format } = {}) {
  return (rows || []).map((m) => {
    const isMine = m.sender_id === staffId;
    const text = decryptMessageText(m.message_text);
    const readFields = isMine
      ? { isRead: !!m.read_status, read_status: !!m.read_status }
      : {};

    if (format === "tier3") {
      return {
        id: m.id,
        from: isMine ? "me" : senderMap[m.sender_id] || `Staff ${m.sender_id}`,
        text,
        createdAt: m.sent_at,
        timestamp: formatMessageTime(m.sent_at),
        ...readFields,
      };
    }

    return {
      id: m.id,
      from: isMine ? "me" : senderMap[m.sender_id] || `Staff ${m.sender_id}`,
      to: m.receiver_id,
      text,
      encryptedContent: null,
      keyId: null,
      isEncrypted: true,
      createdAt: m.sent_at,
      ...readFields,
    };
  });
}

async function resolveContactStaffId(contactId, tierLevel) {
  if (Number(tierLevel) === 5) {
    return parseInt(contactId, 10) || null;
  }
  const userId = parseInt(contactId, 10);
  if (!userId) return null;
  const { data, error } = await queryOne(
    `SELECT id FROM staff WHERE user_id = $1 LIMIT 1`,
    [userId]
  );
  if (error || !data) return null;
  return data.id;
}

async function getGroupReadCursor(groupId, staffId) {
  const { data, error } = await queryOne(
    `SELECT last_read_at FROM group_message_read_cursors
     WHERE group_id = $1 AND staff_id = $2 LIMIT 1`,
    [groupId, staffId]
  );
  if (error && error.code === "42P01") return null;
  if (error) throw error;
  return data?.last_read_at || null;
}

async function countUnreadGroupMessages(groupId, staffId, lastReadAt) {
  let sql = `SELECT COUNT(*)::int AS count FROM group_messages
             WHERE group_id = $1 AND sender_id <> $2`;
  const params = [groupId, staffId];
  if (lastReadAt) {
    sql += ` AND sent_at > $3`;
    params.push(lastReadAt);
  }
  const { data, error } = await queryOne(sql, params);
  if (error) {
    if (error.code === "42P01") return 0;
    throw error;
  }
  return data?.count || 0;
}

async function resolveGroupIdsForStaff(staffId, companyId) {
  const { data: memberships, error: memErr } = await query(
    `SELECT group_id FROM chat_group_members WHERE staff_id = $1`,
    [staffId]
  );
  if (memErr) {
    if (memErr.code === "42P01") return [];
    throw memErr;
  }

  const groupIds = [...new Set((memberships || []).map((m) => m.group_id).filter(Boolean))];
  if (groupIds.length === 0) return [];

  const ph = groupIds.map((_, i) => `$${i + 2}`).join(", ");
  const { data: groups, error: grpErr } = await query(
    `SELECT id FROM chat_groups WHERE company_id = $1 AND id IN (${ph})`,
    [companyId, ...groupIds]
  );
  if (grpErr) {
    if (grpErr.code === "42P01") return [];
    throw grpErr;
  }

  return (groups || []).map((g) => g.id);
}

async function fetchGroupsForStaff(staffId, companyId) {
  const { data: memberships, error: memErr } = await query(
    `SELECT group_id FROM chat_group_members WHERE staff_id = $1`,
    [staffId]
  );
  if (memErr) {
    if (memErr.code === "42P01") return [];
    throw memErr;
  }

  const groupIds = [...new Set((memberships || []).map((m) => m.group_id).filter(Boolean))];
  if (groupIds.length === 0) return [];

  const companyScopedPh = groupIds.map((_, i) => `$${i + 2}`).join(", ");
  const idsPh = groupIds.map((_, i) => `$${i + 1}`).join(", ");
  const [groupsResult, memberCountResult] = await Promise.all([
    query(
      `SELECT id, name, created_at, company_id FROM chat_groups
       WHERE company_id = $1 AND id IN (${companyScopedPh})`,
      [companyId, ...groupIds]
    ),
    query(
      `SELECT group_id FROM chat_group_members WHERE group_id IN (${idsPh})`,
      groupIds
    ),
  ]);

  if (groupsResult.error) {
    if (groupsResult.error.code === "42P01") return [];
    throw groupsResult.error;
  }
  if (memberCountResult.error && memberCountResult.error.code !== "42P01") {
    throw memberCountResult.error;
  }

  const groups = groupsResult.data || [];
  const memberCounts = {};
  (memberCountResult.data || []).forEach((r) => {
    memberCounts[r.group_id] = (memberCounts[r.group_id] || 0) + 1;
  });

  const enriched = await Promise.all(
    groups.map(async (g) => {
      const [msgResult, lastReadAt, unreadCount] = await Promise.all([
        queryOne(
          `SELECT message_text, sent_at, sender_id FROM group_messages
           WHERE group_id = $1 ORDER BY sent_at DESC LIMIT 1`,
          [g.id]
        ),
        getGroupReadCursor(g.id, staffId),
        countUnreadGroupMessages(g.id, staffId, null),
      ]);

      const lastMsg = (!msgResult.error || msgResult.error?.code === "42P01") ? msgResult.data : null;

      let finalUnread = unreadCount;
      if (lastReadAt) {
        finalUnread = await countUnreadGroupMessages(g.id, staffId, lastReadAt);
      }

      return {
        id: g.id,
        name: g.name,
        memberCount: memberCounts[g.id] || 0,
        lastMessage: lastMsg?.message_text ? decryptMessageText(lastMsg.message_text) : null,
        lastMessageTime: lastMsg?.sent_at || null,
        unreadCount: finalUnread,
      };
    })
  );

  return enriched.sort((a, b) => {
    const ta = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
    const tb = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" });
  });
}

async function countUnreadGroups(staffId, companyId) {
  const groupIds = await resolveGroupIdsForStaff(staffId, companyId);
  if (groupIds.length === 0) return 0;

  let count = 0;
  await Promise.all(
    groupIds.map(async (gid) => {
      const lastReadAt = await getGroupReadCursor(gid, staffId);
      const unread = await countUnreadGroupMessages(gid, staffId, lastReadAt);
      if (unread > 0) count++;
    })
  );
  return count;
}

function formatStaffDisplayName(staffRow) {
  if (!staffRow) return null;
  const name = `${staffRow.first_name || ""} ${staffRow.last_name || ""}`.trim();
  return name || null;
}

/** Latest inbound direct or group message — used for live sound + sync. */
async function fetchLatestInboundHint(staffId, companyId) {
  const [directResult, membershipsResult] = await Promise.all([
    queryOne(
      `SELECT id, sent_at, sender_id FROM messages
       WHERE receiver_id = $1 ORDER BY sent_at DESC LIMIT 1`,
      [staffId]
    ),
    query(`SELECT group_id FROM chat_group_members WHERE staff_id = $1`, [staffId]),
  ]);

  if (directResult.error && directResult.error.code !== "42P01") throw directResult.error;
  if (membershipsResult.error && membershipsResult.error.code !== "42P01") {
    throw membershipsResult.error;
  }

  let best = null;
  const directRow = directResult.data;
  if (directRow) {
    best = {
      key: `d-${directRow.id}`,
      conversationKey: `direct:${directRow.sender_id}`,
      sentAt: directRow.sent_at,
      kind: "direct",
      senderStaffId: directRow.sender_id,
    };
  }

  const groupIds = [
    ...new Set((membershipsResult.data || []).map((m) => m.group_id).filter(Boolean)),
  ];
  if (groupIds.length > 0) {
    const ph = groupIds.map((_, i) => `$${i + 1}`).join(", ");
    const params = [...groupIds, staffId];
    let sql = `SELECT id, sent_at, group_id, sender_id FROM group_messages
       WHERE group_id IN (${ph}) AND sender_id <> $${groupIds.length + 1}`;
    if (companyId) {
      sql += ` AND company_id = $${params.length + 1}`;
      params.push(companyId);
    }
    sql += ` ORDER BY sent_at DESC LIMIT 1`;
    const { data: groupRow, error: groupErr } = await queryOne(sql, params);
    if (groupErr && groupErr.code !== "42P01") throw groupErr;
    if (groupRow) {
      const candidate = {
        key: `g-${groupRow.id}`,
        conversationKey: `group:${groupRow.group_id}`,
        sentAt: groupRow.sent_at,
        kind: "group",
        groupId: groupRow.group_id,
        senderStaffId: groupRow.sender_id,
      };
      if (
        !best ||
        new Date(candidate.sentAt).getTime() > new Date(best.sentAt).getTime()
      ) {
        best = candidate;
      }
    }
  }

  if (!best) return null;

  if (best.kind === "group" && best.groupId) {
    const [groupResult, senderResult] = await Promise.all([
      queryOne(`SELECT name FROM chat_groups WHERE id = $1 LIMIT 1`, [best.groupId]),
      best.senderStaffId
        ? queryOne(
            `SELECT first_name, last_name FROM staff WHERE id = $1 LIMIT 1`,
            [best.senderStaffId]
          )
        : Promise.resolve({ data: null }),
    ]);
    const groupName = groupResult.data?.name?.trim() || null;
    const senderName = formatStaffDisplayName(senderResult.data);
    return {
      key: best.key,
      conversationKey: best.conversationKey,
      sentAt: best.sentAt,
      senderName,
      groupName,
    };
  }

  if (best.senderStaffId) {
    const { data: sender } = await queryOne(
      `SELECT first_name, last_name FROM staff WHERE id = $1 LIMIT 1`,
      [best.senderStaffId]
    );
    const senderName = formatStaffDisplayName(sender);
    return {
      key: best.key,
      conversationKey: best.conversationKey,
      sentAt: best.sentAt,
      senderName,
    };
  }

  return {
    key: best.key,
    conversationKey: best.conversationKey,
    sentAt: best.sentAt,
  };
}

async function markGroupConversationRead(groupId, staffId) {
  const now = new Date().toISOString();
  const { error } = await upsert(
    "group_message_read_cursors",
    {
      group_id: groupId,
      staff_id: staffId,
      last_read_at: now,
    },
    ["group_id", "staff_id"]
  );
  if (error) {
    if (error.code === "42P01") return;
    throw error;
  }
}

async function isChatGroupMember(groupId, staffId) {
  const { data, error } = await queryOne(
    `SELECT id FROM chat_group_members WHERE group_id = $1 AND staff_id = $2 LIMIT 1`,
    [groupId, staffId]
  );
  if (error) {
    if (error.code === "42P01") return false;
    throw error;
  }
  return !!data;
}

async function getGroupMessages(groupId, staffId, companyId) {
  const member = await isChatGroupMember(groupId, staffId);
  if (!member) return null;

  const { data: messages, error } = await query(
    `SELECT id, sender_id, message_text, sent_at FROM group_messages
     WHERE group_id = $1 AND company_id = $2
     ORDER BY sent_at ASC`,
    [groupId, companyId]
  );
  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  const senderIds = [...new Set((messages || []).map((m) => m.sender_id))];
  let senderMap = {};
  if (senderIds.length > 0) {
    const ph = senderIds.map((_, i) => `$${i + 1}`).join(", ");
    const { data: senders } = await query(
      `SELECT id, first_name, last_name FROM staff WHERE id IN (${ph})`,
      senderIds
    );
    (senders || []).forEach((s) => {
      senderMap[s.id] = `${s.first_name || ""} ${s.last_name || ""}`.trim();
    });
  }

  const { data: memberRows, error: memErr } = await query(
    `SELECT staff_id FROM chat_group_members WHERE group_id = $1`,
    [groupId]
  );
  if (memErr && memErr.code !== "42P01") throw memErr;

  const otherMemberIds = (memberRows || [])
    .map((m) => m.staff_id)
    .filter((id) => id != null && id !== staffId);

  const { data: cursors, error: curErr } = await query(
    `SELECT staff_id, last_read_at FROM group_message_read_cursors WHERE group_id = $1`,
    [groupId]
  );
  if (curErr && curErr.code !== "42P01") throw curErr;

  const cursorByStaffId = {};
  (cursors || []).forEach((c) => {
    cursorByStaffId[c.staff_id] = c.last_read_at;
  });

  return mapGroupConversationMessages(messages, staffId, senderMap, {
    otherMemberIds,
    cursorByStaffId,
  });
}

async function sendGroupMessage(groupId, staffId, companyId, text) {
  const member = await isChatGroupMember(groupId, staffId);
  if (!member) return { error: "Not a member of this group" };

  const { data, error } = await insert("group_messages", {
    company_id: companyId,
    group_id: groupId,
    sender_id: staffId,
    message_text: encryptMessageText(text.trim()),
    sent_at: new Date().toISOString(),
  });
  if (error) {
    if (error.code === "42P01") return { error: "Group messaging is not enabled yet. Run create_group_messages.sql migration." };
    throw error;
  }
  return { data };
}

async function createChatGroup(staffId, companyId, name, memberStaffIds = []) {
  const trimmedName = (name || "").trim();
  if (!trimmedName) return { error: "Group name is required" };

  const memberSet = new Set([staffId]);
  (memberStaffIds || []).forEach((id) => {
    const n = parseInt(id, 10);
    if (n && n !== staffId) memberSet.add(n);
  });

  if (memberSet.size < 2) {
    return { error: "Select at least one other participant" };
  }

  const { data: group, error: groupErr } = await insert("chat_groups", {
    company_id: companyId,
    name: trimmedName,
    created_by: staffId,
  });

  if (groupErr) {
    if (groupErr.code === "42P01") {
      return { error: "Chat groups are not enabled yet. Run create_group_messages.sql migration." };
    }
    throw groupErr;
  }

  const memberRows = [...memberSet].map((sid) => ({
    group_id: group.id,
    staff_id: sid,
  }));

  const { error: memErr } = await insertMany("chat_group_members", memberRows);
  if (memErr) {
    await remove("chat_groups", "id = $1", [group.id]);
    throw memErr;
  }

  return {
    group: {
      id: group.id,
      name: group.name,
      memberCount: memberRows.length,
      lastMessage: null,
      lastMessageTime: null,
      unreadCount: 0,
      createdBy: staffId,
    },
  };
}

async function getChatGroupDetails(groupId, staffId, companyId) {
  const member = await isChatGroupMember(groupId, staffId);
  if (!member) return { error: "Not a member of this group" };

  const { data: group, error } = await queryOne(
    `SELECT id, name, created_by, created_at, company_id FROM chat_groups
     WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [groupId, companyId]
  );

  if (error) {
    if (error.code === "42P01") return { error: "Chat groups are not enabled yet" };
    throw error;
  }
  if (!group) return { error: "Group not found" };

  const { data: memberRows, error: memErr } = await query(
    `SELECT staff_id, joined_at FROM chat_group_members WHERE group_id = $1`,
    [groupId]
  );
  if (memErr) throw memErr;

  const staffIds = (memberRows || []).map((m) => m.staff_id).filter(Boolean);
  let staffRows = [];
  if (staffIds.length > 0) {
    const ph = staffIds.map((_, i) => `$${i + 1}`).join(", ");
    const { data, error: staffErr } = await query(
      `SELECT id, first_name, last_name, role, email, mobile FROM staff WHERE id IN (${ph})`,
      staffIds
    );
    if (staffErr) throw staffErr;
    staffRows = data || [];
  }

  let creatorName = null;
  if (group.created_by) {
    const creator = staffRows.find((s) => s.id === group.created_by);
    if (creator) {
      creatorName = `${creator.first_name || ""} ${creator.last_name || ""}`.trim();
    } else {
      const { data: c } = await queryOne(
        `SELECT first_name, last_name FROM staff WHERE id = $1 LIMIT 1`,
        [group.created_by]
      );
      if (c) creatorName = `${c.first_name || ""} ${c.last_name || ""}`.trim();
    }
  }

  const members = staffRows
    .map((s) => ({
      staffId: s.id,
      name: `${s.first_name || ""} ${s.last_name || ""}`.trim(),
      role: s.role,
      email: s.email,
      mobile: s.mobile,
      isCreator: s.id === group.created_by,
    }))
    .sort((a, b) => {
      if (a.isCreator !== b.isCreator) return a.isCreator ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

  return {
    group: {
      id: group.id,
      name: group.name,
      createdAt: group.created_at,
      createdBy: group.created_by,
      createdByName: creatorName,
      isCreator: group.created_by === staffId,
      memberCount: members.length,
      members,
    },
  };
}

async function addChatGroupMembers(groupId, actorStaffId, companyId, memberStaffIds = []) {
  const details = await getChatGroupDetails(groupId, actorStaffId, companyId);
  if (details.error) return details;
  if (!details.group.isCreator) {
    return { error: "Only the group creator can add members" };
  }

  const existing = new Set((details.group.members || []).map((m) => m.staffId));
  const toAdd = [...new Set((memberStaffIds || []).map((id) => parseInt(id, 10)).filter(Boolean))].filter(
    (id) => !existing.has(id)
  );

  if (toAdd.length === 0) return { error: "No new members to add" };

  const rows = toAdd.map((sid) => ({ group_id: groupId, staff_id: sid }));
  const { error } = await insertMany("chat_group_members", rows);
  if (error) throw error;

  return getChatGroupDetails(groupId, actorStaffId, companyId);
}

async function removeChatGroupMember(groupId, actorStaffId, companyId, targetStaffId) {
  const targetId = parseInt(targetStaffId, 10);
  if (!targetId) return { error: "Invalid member" };

  const details = await getChatGroupDetails(groupId, actorStaffId, companyId);
  if (details.error) return details;
  if (!details.group.isCreator) {
    return { error: "Only the group creator can remove members" };
  }
  if (targetId === actorStaffId) {
    return { error: "You cannot remove yourself as the group creator" };
  }
  if ((details.group.members || []).length <= 2) {
    return { error: "A group must have at least 2 members" };
  }
  if (!details.group.members.some((m) => m.staffId === targetId)) {
    return { error: "Member not in this group" };
  }

  const { error } = await remove(
    "chat_group_members",
    "group_id = $1 AND staff_id = $2",
    [groupId, targetId]
  );
  if (error) throw error;

  return getChatGroupDetails(groupId, actorStaffId, companyId);
}

module.exports = {
  companyIdFromReq,
  resolveStaffId,
  fetchUnreadBySender,
  fetchRecentDirectMessages,
  applyDirectContactMeta,
  countUnreadChats,
  countUnreadGroups,
  fetchLatestInboundHint,
  markDirectConversationRead,
  mapDirectConversationMessages,
  resolveContactStaffId,
  fetchGroupsForStaff,
  markGroupConversationRead,
  getGroupMessages,
  sendGroupMessage,
  createChatGroup,
  getChatGroupDetails,
  addChatGroupMembers,
  removeChatGroupMember,
  encryptMessageText,
  decryptMessageText,
};
