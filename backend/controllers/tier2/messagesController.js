const { query, queryOne, insert, updateOne } = require("../../utils/pg");
const { isFranchiseScoped } = require("../../utils/franchiseScope");
const {
  fetchUnreadBySender,
  fetchRecentDirectMessages,
  applyDirectContactMeta,
  encryptMessageText,
  resolveStaffId,
  mapDirectConversationMessages,
} = require("../../utils/messagesShared");
const { sendPushToUser } = require("../../utils/webPushHelper");

exports.getContacts = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    if (!staffId) return res.status(400).json({ error: "No staff record found for this user" });

    const { data: staffData, error: staffError } = await queryOne(
      "SELECT company_id FROM staff WHERE id = $1",
      [staffId]
    );

    if (staffError) throw staffError;
    if (!staffData) throw new Error("Staff not found");

    const parts = ["company_id = $1", "id != $2"];
    const params = [staffData.company_id, staffId];
    if (isFranchiseScoped(req.user)) {
      params.push(req.user.locationId);
      parts.push(`location_id = $${params.length}`);
    }

    const { data: contacts, error } = await query(
      `SELECT id, first_name, last_name, role, mobile, email, status, user_id
       FROM staff WHERE ${parts.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const [recentMessages, unreadBySender] = await Promise.all([
      fetchRecentDirectMessages(staffId),
      fetchUnreadBySender(staffId),
    ]);

    const baseContacts = (contacts || []).map((contact) => ({
      id: contact.user_id,
      name: `${contact.first_name || ""} ${contact.last_name || ""}`.trim(),
      role: contact.role,
      email: contact.email,
      mobile: contact.mobile,
      status: contact.status || "active",
      staffId: contact.id,
    }));

    res.json(
      applyDirectContactMeta(baseContacts, staffId, recentMessages, unreadBySender, (c) => c.staffId)
    );
  } catch (err) {
    console.error("getContacts error", err);
    res.status(500).json({ error: "Failed to fetch contacts", details: err.message });
  }
};

exports.getConversation = async (req, res) => {
  try {
    const staffId = await resolveStaffId(req);
    const contactUserId = parseInt(req.params.contactId, 10);
    if (!staffId) return res.status(400).json({ error: "No staff record found for this user" });
    if (!contactUserId) return res.status(400).json({ error: "Missing contact id" });

    const { data: contactStaff, error: contactError } = await queryOne(
      "SELECT id, first_name, last_name FROM staff WHERE user_id = $1",
      [contactUserId]
    );

    if (contactError || !contactStaff) {
      return res.status(400).json({ error: "Contact staff not found" });
    }

    const contactStaffId = contactStaff.id;

    const { data: messages, error } = await query(
      `SELECT id, sender_id, receiver_id, message_text, sent_at, read_status
       FROM messages
       WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
       ORDER BY sent_at ASC`,
      [staffId, contactStaffId]
    );

    if (error) throw error;

    const senderIds = [...new Set((messages || []).map((m) => m.sender_id))];
    const { data: senders, error: sendersError } = await query(
      `SELECT id, first_name, last_name FROM staff WHERE id = ANY($1::int[])`,
      [senderIds.length ? senderIds : [0]]
    );

    if (sendersError) throw sendersError;

    const senderMap = {};
    (senders || []).forEach((sender) => {
      senderMap[sender.id] = `${sender.first_name || ""} ${sender.last_name || ""}`.trim();
    });

    res.json(mapDirectConversationMessages(messages, staffId, senderMap));
  } catch (err) {
    console.error("getConversation error", err);
    res.status(500).json({ error: "Failed to fetch conversation", details: err.message });
  }
};

exports.sendMessage = async (req, res) => {
  try {
    const fromStaffId = await resolveStaffId(req);
    const { toUserId, text } = req.body;

    if (!fromStaffId) return res.status(400).json({ error: "No staff record found for this user" });
    if (!toUserId) return res.status(400).json({ error: "Missing recipient user id" });
    if (!text) return res.status(400).json({ error: "Message content is required" });

    const { data: staffData, error: staffError } = await queryOne(
      "SELECT company_id FROM staff WHERE id = $1",
      [fromStaffId]
    );

    if (staffError) throw staffError;
    if (!staffData) throw new Error("Staff not found");

    const { data: receiverStaff, error: receiverError } = await queryOne(
      "SELECT id FROM staff WHERE user_id = $1",
      [toUserId]
    );

    if (receiverError || !receiverStaff) {
      return res.status(400).json({ error: "Recipient staff not found" });
    }

    const { data, error } = await insert("messages", {
      company_id: staffData.company_id,
      sender_id: fromStaffId,
      receiver_id: receiverStaff.id,
      message_text: encryptMessageText(text.trim()),
      sent_at: new Date().toISOString(),
      status: "sent",
      read_status: false,
    });

    if (error) throw error;

    void sendPushToUser(toUserId, {
      title: "New message",
      body: "You have a new chat message.",
      tag: `crm-msg-${data.id}`,
      url: "/messages",
    });

    res.status(201).json({
      message: "Message sent",
      data: { id: data.id, sent_at: data.sent_at, encrypted: true },
    });
  } catch (err) {
    console.error("sendMessage error", err);
    res.status(500).json({ error: "Failed to send message", details: err.message });
  }
};
