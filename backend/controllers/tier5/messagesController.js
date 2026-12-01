const { query, queryOne, queryMaybeOne, insert, updateOne } = require("../../utils/pg");
const {
	fetchUnreadBySender,
	fetchRecentDirectMessages,
	applyDirectContactMeta,
	countUnreadChats,
	countUnreadGroups,
	companyIdFromReq,
	encryptMessageText,
	decryptMessageText,
	resolveStaffId,
} = require("../../utils/messagesShared");
const { sendPushToUser } = require("../../utils/webPushHelper");

exports.getContacts = async (req, res) => {
	try {
		const staffId = await resolveStaffId(req);
		if (!staffId) return res.status(400).json({
			success: false,
			error: 'No staff record found for this user'
		});

		const { data: staffData, error: staffError } = await queryOne(
			`SELECT company_id, location_id FROM staff WHERE id = $1`,
			[staffId]
		);

		if (staffError || !staffData) {
			return res.status(400).json({
				success: false,
				error: 'Staff record not found'
			});
		}

		const { data: contacts, error } = await query(
			`SELECT id, first_name, last_name, role, mobile, email, status, user_id, location_id
			 FROM staff
			 WHERE company_id = $1 AND id != $2
			 ORDER BY first_name ASC`,
			[staffData.company_id, staffId]
		);

		if (error) throw error;

		const [recentMessages, unreadBySender] = await Promise.all([
			fetchRecentDirectMessages(staffId),
			fetchUnreadBySender(staffId),
		]);

		const baseContacts = (contacts || []).map((c) => ({
			id: c.id,
			first_name: c.first_name,
			last_name: c.last_name,
			name: `${c.first_name || ''} ${c.last_name || ''}`.trim(),
			role: c.role,
			email: c.email,
			mobile: c.mobile,
			status: c.status || 'active',
			user_id: c.user_id,
			location_id: c.location_id,
			staffId: c.id,
		}));

		const mapped = applyDirectContactMeta(
			baseContacts,
			staffId,
			recentMessages,
			unreadBySender,
			(c) => c.staffId
		);

		res.json({ success: true, contacts: mapped });
	} catch (err) {
		console.error('getContacts error', err);
		res.status(500).json({
			success: false,
			error: 'Failed to fetch contacts',
			details: err.message
		});
	}
};

exports.getConversation = async (req, res) => {
	try {
		const staffId = await resolveStaffId(req);
		const contactStaffId = parseInt(req.params.contactId, 10);
		if (!staffId) return res.status(400).json({
			success: false,
			error: 'No staff record found for this user'
		});
		if (!contactStaffId) return res.status(400).json({
			success: false,
			error: 'Missing contact id'
		});

		const { data: messages, error } = await query(
			`SELECT id, sender_id, receiver_id, message_text, sent_at, read_status
			 FROM messages
			 WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
			 ORDER BY sent_at ASC`,
			[staffId, contactStaffId]
		);

		if (error) throw error;

		const senderIds = [...new Set((messages || []).map(m => m.sender_id))];
		const { data: senders, error: sendersError } = await query(
			`SELECT id, first_name, last_name FROM staff WHERE id = ANY($1::int[])`,
			[senderIds]
		);

		if (sendersError) throw sendersError;

		const senderMap = {};
		(senders || []).forEach(sender => {
			senderMap[sender.id] = `${sender.first_name || ''} ${sender.last_name || ''}`.trim();
		});

		const converted = (messages || []).map((m) => {
			const isMine = m.sender_id === staffId;
			const read = !!m.read_status;
			return {
				id: m.id,
				sender_id: m.sender_id,
				receiver_id: m.receiver_id,
				content: decryptMessageText(m.message_text),
				created_at: m.sent_at,
				is_read: read,
				...(isMine ? { isRead: read, read_status: read } : {}),
				from: isMine ? 'me' : senderMap[m.sender_id] || `Staff ${m.sender_id}`,
			};
		});

		res.json({ success: true, messages: converted });
	} catch (err) {
		console.error('getConversation error', err);
		res.status(500).json({
			success: false,
			error: 'Failed to fetch conversation',
			details: err.message
		});
	}
};

exports.sendMessage = async (req, res) => {
	try {
		const fromStaffId = await resolveStaffId(req);
		const { contactId, receiver_id, content, message_type } = req.body;
		const finalReceiverId = contactId || receiver_id;

		if (!fromStaffId) return res.status(400).json({
			success: false,
			error: 'No staff record found for this user'
		});
		if (!finalReceiverId) return res.status(400).json({
			success: false,
			error: 'Missing recipient id'
		});
		if (!content) return res.status(400).json({
			success: false,
			error: 'Message content is required'
		});

		const { data: staffData, error: staffError } = await queryOne(
			`SELECT company_id FROM staff WHERE id = $1`,
			[fromStaffId]
		);

		if (staffError) throw staffError;
		if (!staffData) throw new Error('Staff not found');

		const payload = {
			company_id: staffData.company_id,
			sender_id: fromStaffId,
			receiver_id: finalReceiverId,
			message_text: encryptMessageText(content.trim()),
			sent_at: new Date().toISOString(),
			status: 'sent',
			read_status: false
		};

		const { data, error } = await insert('messages', payload);

		if (error) throw error;

		const { data: receiverStaff } = await queryMaybeOne(
			`SELECT user_id FROM staff WHERE id = $1`,
			[finalReceiverId]
		);
		if (receiverStaff?.user_id) {
			void sendPushToUser(receiverStaff.user_id, {
				title: "New message",
				body: "You have a new chat message.",
				tag: `crm-msg-${data.id}`,
				url: "/messages",
			});
		}

		res.status(201).json({
			success: true,
			message: 'Message sent',
			data: { id: data.id, sent_at: data.sent_at }
		});
	} catch (err) {
		console.error('sendMessage error', err);
		res.status(500).json({
			success: false,
			error: 'Failed to send message',
			details: err.message
		});
	}
};

exports.markAsRead = async (req, res) => {
	try {
		const staffId = await resolveStaffId(req);
		const { messageId } = req.params;

		if (!staffId) return res.status(400).json({
			success: false,
			error: 'No staff record found for this user'
		});

		const { data, error } = await updateOne(
			'messages',
			{ read_status: true },
			'id = $1 AND receiver_id = $2',
			[messageId, staffId]
		);

		if (error) throw error;

		res.json({ success: true, message: 'Message marked as read', data });
	} catch (err) {
		console.error('markAsRead error', err);
		res.status(500).json({
			success: false,
			error: 'Failed to mark message as read',
			details: err.message
		});
	}
};

exports.getUnreadCount = async (req, res) => {
	try {
		const staffId = await resolveStaffId(req);

		if (!staffId) return res.status(400).json({
			success: false,
			error: 'No staff record found for this user'
		});

		const companyId = companyIdFromReq(req);
		const unreadBySender = await fetchUnreadBySender(staffId);
		const unreadChatsCount = countUnreadChats(unreadBySender);
		const unreadGroupsCount = companyId ? await countUnreadGroups(staffId, companyId) : 0;

		res.json({
			success: true,
			unreadChatsCount,
			unreadGroupsCount,
			unreadCount: unreadChatsCount + unreadGroupsCount,
		});
	} catch (err) {
		console.error('getUnreadCount error', err);
	 res.status(500).json({
			success: false,
			error: 'Failed to fetch unread count',
			details: err.message
		});
	}
};
