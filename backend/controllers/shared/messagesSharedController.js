const { query } = require("../../utils/pg");
const {
  companyIdFromReq,
  resolveStaffId,
  fetchUnreadBySender,
  countUnreadChats,
  countUnreadGroups,
  fetchLatestInboundHint,
  markDirectConversationRead,
  resolveContactStaffId,
  fetchGroupsForStaff,
  markGroupConversationRead,
  getGroupMessages,
  sendGroupMessage,
  createChatGroup,
  getChatGroupDetails,
  addChatGroupMembers,
  removeChatGroupMember,
} = require("../../utils/messagesShared");
const { sendPushToUsers } = require("../../utils/webPushHelper");

exports.getUnreadCounts = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    if (!staffId) {
      return res.status(400).json({ success: false, error: "No staff record found for this user" });
    }

    const companyId = companyIdFromReq(req);

    const [unreadBySender, unreadGroupsCount, latestInbound] = await Promise.all([
      fetchUnreadBySender(staffId).catch(() => ({})),
      companyId ? countUnreadGroups(staffId, companyId).catch(() => 0) : 0,
      fetchLatestInboundHint(staffId, companyId).catch(() => null),
    ]);

    const unreadChatsCount = countUnreadChats(unreadBySender);

    res.json({
      success: true,
      unreadChatsCount,
      unreadGroupsCount,
      unreadCount: unreadChatsCount + unreadGroupsCount,
      latestInbound,
    });
  } catch (err) {
    console.error("getUnreadCounts error", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to fetch unread counts",
    });
  }
};

exports.markConversationRead = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    if (!staffId) {
      return res.status(400).json({ success: false, error: "No staff record found for this user" });
    }

    const contactStaffId = await resolveContactStaffId(
      req.params.contactId,
      req.user?.tierLevel ?? req.user?.tier_level
    );
    if (!contactStaffId) {
      return res.status(400).json({ success: false, error: "Contact not found" });
    }

    await markDirectConversationRead(staffId, contactStaffId);
    res.json({ success: true, message: "Conversation marked as read" });
  } catch (err) {
    console.error("markConversationRead error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to mark conversation as read",
    });
  }
};

exports.getGroups = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    if (!staffId) {
      return res.status(400).json({ success: false, error: "No staff record found for this user" });
    }
    if (!companyId) {
      return res.status(400).json({ success: false, error: "Company not found for this user" });
    }

    const groups = await fetchGroupsForStaff(staffId, companyId);
    res.json({ success: true, groups });
  } catch (err) {
    console.error("getGroups error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to fetch groups",
    });
  }
};

exports.getGroupConversation = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    const { groupId } = req.params;
    if (!staffId || !companyId) {
      return res.status(400).json({ success: false, error: "Invalid session" });
    }

    const messages = await getGroupMessages(groupId, staffId, companyId);
    if (messages === null) {
      return res.status(403).json({ success: false, error: "Not a member of this group" });
    }

    res.json({ success: true, messages });
  } catch (err) {
    console.error("getGroupConversation error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to fetch group conversation",
    });
  }
};

exports.sendGroupMessageHandler = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    const { groupId } = req.params;
    const text = (req.body.text ?? req.body.content ?? "").trim();

    if (!staffId || !companyId) {
      return res.status(400).json({ success: false, error: "Invalid session" });
    }
    if (!text) {
      return res.status(400).json({ success: false, error: "Message content is required" });
    }

    const result = await sendGroupMessage(groupId, staffId, companyId, text);
    if (result.error) {
      return res.status(result.error.includes("not enabled") ? 503 : 403).json({
        success: false,
        error: result.error,
      });
    }

    (async () => {
      try {
        const { data: members } = await query(
          `SELECT staff_id FROM chat_group_members WHERE group_id = $1 AND staff_id != $2`,
          [groupId, staffId]
        );
        if (!members || members.length === 0) return;
        const staffIds = members.map((m) => m.staff_id);
        const { data: staffRows } = await query(
          `SELECT user_id FROM staff WHERE id = ANY($1::int[])`,
          [staffIds]
        );
        const userIds = (staffRows || []).map((s) => s.user_id).filter(Boolean);
        if (userIds.length > 0) {
          await sendPushToUsers(userIds, {
            title: "New group message",
            body: "You have a new message in a group chat.",
            tag: `crm-grpmsg-${result.data?.id || Date.now()}`,
            url: "/messages",
          });
        }
      } catch (err) {
        console.warn("Group push notification failed:", err.message);
      }
    })();

    res.status(201).json({ success: true, message: "Message sent", data: result.data });
  } catch (err) {
    console.error("sendGroupMessageHandler error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to send group message",
    });
  }
};

exports.markGroupRead = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const { groupId } = req.params;
    if (!staffId) {
      return res.status(400).json({ success: false, error: "No staff record found for this user" });
    }

    await markGroupConversationRead(groupId, staffId);
    res.json({ success: true, message: "Group marked as read" });
  } catch (err) {
    console.error("markGroupRead error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to mark group as read",
    });
  }
};

exports.createGroup = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    const name = (req.body.name ?? req.body.groupName ?? "").trim();
    const memberStaffIds = req.body.memberStaffIds ?? req.body.memberIds ?? [];

    if (!staffId || !companyId) {
      return res.status(400).json({ success: false, error: "Invalid session" });
    }

    const result = await createChatGroup(staffId, companyId, name, memberStaffIds);
    if (result.error) {
      return res.status(400).json({ success: false, error: result.error });
    }

    res.status(201).json({ success: true, group: result.group });
  } catch (err) {
    console.error("createGroup error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to create group",
    });
  }
};

exports.getGroupInfo = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    const { groupId } = req.params;
    if (!staffId || !companyId) {
      return res.status(400).json({ success: false, error: "Invalid session" });
    }

    const result = await getChatGroupDetails(groupId, staffId, companyId);
    if (result.error) {
      return res.status(result.error.includes("Not a member") ? 403 : 404).json({
        success: false,
        error: result.error,
      });
    }

    res.json({ success: true, group: result.group });
  } catch (err) {
    console.error("getGroupInfo error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to fetch group info",
    });
  }
};

exports.addGroupMembers = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    const { groupId } = req.params;
    const memberStaffIds = req.body.memberStaffIds ?? req.body.memberIds ?? [];

    if (!staffId || !companyId) {
      return res.status(400).json({ success: false, error: "Invalid session" });
    }

    const result = await addChatGroupMembers(groupId, staffId, companyId, memberStaffIds);
    if (result.error) {
      return res.status(403).json({ success: false, error: result.error });
    }

    res.json({ success: true, group: result.group });
  } catch (err) {
    console.error("addGroupMembers error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to add members",
    });
  }
};

exports.removeGroupMember = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const companyId = companyIdFromReq(req);
    const { groupId, memberStaffId } = req.params;

    if (!staffId || !companyId) {
      return res.status(400).json({ success: false, error: "Invalid session" });
    }

    const result = await removeChatGroupMember(groupId, staffId, companyId, memberStaffId);
    if (result.error) {
      return res.status(400).json({ success: false, error: result.error });
    }

    res.json({ success: true, group: result.group });
  } catch (err) {
    console.error("removeGroupMember error:", err.message);
    res.status(500).json({
      success: false,
      error: "Failed to remove member",
    });
  }
};
