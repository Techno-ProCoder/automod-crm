const { query, queryOne, insert, updateOne } = require("../../utils/pg");
const {
	fetchUnreadBySender,
	fetchRecentDirectMessages,
	applyDirectContactMeta,
	encryptMessageText,
	resolveStaffId,
	companyIdFromReq,
	mapDirectConversationMessages,
} = require("../../utils/messagesShared");
const { sendPushToUser } = require("../../utils/webPushHelper");

const locationIdFromReq = (req) => req.user?.location_id || req.user?.locationId || null;

async function collectStaffIdsForTier3Store(companyId, locationId) {
	const ids = new Set();

	const { data: direct, error: dErr } = await query(
		`SELECT id FROM staff WHERE company_id = $1 AND location_id = $2`,
		[companyId, locationId]
	);
	if (dErr && dErr.code !== "42P01") throw dErr;
	(direct || []).forEach((r) => ids.add(r.id));

	const { data: ass, error: aErr } = await query(
		`SELECT staff_id FROM location_staff_assignments
		 WHERE location_id = $1 AND company_id = $2 AND is_active = true`,
		[locationId, companyId]
	);
	if (aErr && aErr.code !== "42P01") throw aErr;
	(ass || []).forEach((r) => {
		if (r.staff_id) ids.add(r.staff_id);
	});

	try {
		const { data: fr, error: fErr } = await query(
			`SELECT id FROM staff WHERE company_id = $1 AND franchise_location_id = $2`,
			[companyId, locationId]
		);
		if (fErr) {
			if (fErr.code !== "42703" && fErr.code !== "42P01") throw fErr;
		} else {
			(fr || []).forEach((r) => ids.add(r.id));
		}
	} catch (e) {
		if (e.code !== "42703" && e.code !== "42P01") throw e;
	}

	return ids;
}

async function staffReachableForTier3Messages(companyId, locationId, other) {
	if (!other || !companyId) return false;
	if (other.company_id !== companyId) return false;

	const tl = Number(other.tier_level);
	if ([1, 2, 11].includes(tl)) return true;

	if (locationId && other.location_id === locationId) return true;

	if (
		locationId &&
		other.franchise_location_id != null &&
		String(other.franchise_location_id) === String(locationId)
	) {
		return true;
	}

	if (!locationId) return false;

	const { data: assign, error } = await queryOne(
		`SELECT id FROM location_staff_assignments
		 WHERE location_id = $1 AND company_id = $2 AND staff_id = $3 AND is_active = true`,
		[locationId, companyId, other.id]
	);

	if (error && error.code !== "42P01") {
		console.warn("staffReachableForTier3Messages assignment check:", error.message);
	}
	return !!assign;
}

exports.getContacts = async (req, res) => {
	try {
		const staffId = await resolveStaffId(req);
		if (!staffId) {
			return res.status(400).json({
				success: false,
				error: "No staff record found for this user",
			});
		}

		const locationId = locationIdFromReq(req);
		if (!locationId) {
			return res.status(400).json({
				success: false,
				error: "Location not set for this user",
			});
		}

		const { data: staffData, error: staffError } = await queryOne(
			`SELECT company_id FROM staff WHERE id = $1`,
			[staffId]
		);

		if (staffError) throw staffError;
		if (!staffData) {
			return res.status(400).json({ success: false, error: "Staff record not found" });
		}

		const companyId = staffData.company_id;
		const atStoreIds = await collectStaffIdsForTier3Store(companyId, locationId);
		const storeIdList = [...atStoreIds].filter((id) => id !== staffId);

		let locScoped = [];
		if (storeIdList.length > 0) {
			const { data: rows, error: locErr } = await query(
				`SELECT id, first_name, last_name, role, mobile, email, status, user_id, tier_level
				 FROM staff WHERE company_id = $1 AND id = ANY($2::int[]) AND user_id IS NOT NULL`,
				[companyId, storeIdList]
			);
			if (locErr) throw locErr;
			locScoped = rows || [];
		}

		const { data: hqRows, error: hqErr } = await query(
			`SELECT id, first_name, last_name, role, mobile, email, status, user_id, tier_level
			 FROM staff WHERE company_id = $1 AND tier_level = ANY($2::int[])
			   AND id != $3 AND user_id IS NOT NULL`,
			[companyId, [1, 2, 11], staffId]
		);

		if (hqErr) throw hqErr;

		const byId = new Map();
		for (const s of [...locScoped, ...(hqRows || [])]) {
			if (!byId.has(s.id)) byId.set(s.id, s);
		}
		const contacts = Array.from(byId.values()).sort((a, b) => {
			const fa = (a.first_name || "").toLowerCase();
			const fb = (b.first_name || "").toLowerCase();
			if (fa !== fb) return fa.localeCompare(fb);
			return (a.last_name || "").toLowerCase().localeCompare((b.last_name || "").toLowerCase());
		});

		const [recentMessages, unreadBySender] = await Promise.all([
			fetchRecentDirectMessages(staffId),
			fetchUnreadBySender(staffId),
		]);

		const baseContacts = (contacts || []).map((c) => ({
			id: c.user_id,
			name: `${c.first_name || ""} ${c.last_name || ""}`.trim(),
			role: c.role,
			email: c.email,
			mobile: c.mobile,
			status: c.status || "active",
			staffId: c.id,
		}));

		const contactsWithLastMessage = applyDirectContactMeta(
			baseContacts,
			staffId,
			recentMessages,
			unreadBySender,
			(c) => c.staffId
		);

		res.json({
			success: true,
			contacts: contactsWithLastMessage,
		});
	} catch (err) {
		console.error("Error in getContacts:", err);
		res.status(500).json({
			success: false,
			message: "Failed to fetch contacts",
			error: err.message,
		});
	}
};

exports.getConversation = async (req, res) => {
	try {
		const companyId = companyIdFromReq(req);
		const locationId = locationIdFromReq(req);
		const staffId = await resolveStaffId(req);
		const contactUserId = parseInt(req.params.contactId, 10);

		if (!staffId) {
			return res.status(400).json({
				success: false,
				error: "No staff record found for this user",
			});
		}
		if (!contactUserId) {
			return res.status(400).json({ success: false, message: "Missing contact id" });
		}

		const { data: contactStaff, error: contactError } = await queryOne(
			`SELECT id, first_name, last_name, location_id, company_id, tier_level, franchise_location_id
			 FROM staff WHERE user_id = $1`,
			[contactUserId]
		);

		if (contactError || !contactStaff) {
			return res.status(400).json({ success: false, message: "Contact staff not found" });
		}
		if (companyId && contactStaff.company_id !== companyId) {
			return res.status(403).json({ success: false, message: "Contact not in your company" });
		}
		const canMessage = await staffReachableForTier3Messages(
			companyId,
			locationId,
			contactStaff
		);
		if (!canMessage) {
			return res.status(403).json({
				success: false,
				message: "Contact is not available for messaging from this store",
			});
		}

		const contactStaffId = contactStaff.id;

		const { data: messageRows, error } = await query(
			`SELECT id, sender_id, receiver_id, message_text, sent_at, read_status
			 FROM messages
			 WHERE company_id = $1
			   AND ((sender_id = $2 AND receiver_id = $3) OR (sender_id = $3 AND receiver_id = $2))
			 ORDER BY sent_at ASC`,
			[companyId, staffId, contactStaffId]
		);

		if (error) throw error;

		const rows = messageRows || [];
		if (rows.length === 0) {
			return res.json({ success: true, messages: [] });
		}

		const senderIds = [...new Set(rows.map((m) => m.sender_id))];
		const { data: senders, error: sendersError } = await query(
			`SELECT id, first_name, last_name FROM staff WHERE id = ANY($1::int[])`,
			[senderIds]
		);

		if (sendersError) throw sendersError;

		const senderMap = {};
		(senders || []).forEach((sender) => {
			senderMap[sender.id] = `${sender.first_name || ""} ${sender.last_name || ""}`.trim();
		});

		res.json({
			success: true,
			messages: mapDirectConversationMessages(rows, staffId, senderMap, { format: "tier3" }),
		});
	} catch (err) {
		console.error("Error in getConversation:", err);
		res.status(500).json({
			success: false,
			message: "Failed to fetch conversation",
			error: err.message,
		});
	}
};

exports.sendMessage = async (req, res) => {
	try {
		const companyId = companyIdFromReq(req);
		const locationId = locationIdFromReq(req);
		const staffId = await resolveStaffId(req);

		const toUserId = req.body.toUserId ?? req.body.contactId;
		const text = (req.body.text ?? req.body.content ?? "").trim();

		if (!staffId) {
			return res.status(400).json({
				success: false,
				error: "No staff record found for this user",
			});
		}
		if (!toUserId) {
			return res.status(400).json({ success: false, message: "Missing recipient user id" });
		}
		if (!text) {
			return res.status(400).json({ success: false, message: "Message content is required" });
		}

		const { data: receiverStaff, error: receiverError } = await queryOne(
			`SELECT id, location_id, company_id, tier_level, franchise_location_id
			 FROM staff WHERE user_id = $1`,
			[toUserId]
		);

		if (receiverError || !receiverStaff) {
			return res.status(400).json({ success: false, message: "Recipient staff not found" });
		}
		if (companyId && receiverStaff.company_id !== companyId) {
			return res.status(403).json({ success: false, message: "Recipient not in your company" });
		}
		const canSend = await staffReachableForTier3Messages(
			companyId,
			locationId,
			receiverStaff
		);
		if (!canSend) {
			return res.status(403).json({
				success: false,
				message: "Recipient is not available for messaging from this store",
			});
		}

		const { data, error } = await insert("messages", {
			company_id: companyId,
			sender_id: staffId,
			receiver_id: receiverStaff.id,
			message_text: encryptMessageText(text),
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
			success: true,
			message: "Message sent successfully",
			data,
		});
	} catch (err) {
		console.error("Error in sendMessage:", err);
		res.status(500).json({
			success: false,
			message: "Failed to send message",
			error: err.message,
		});
	}
};

exports.markAsRead = async (req, res) => {
	try {
		const companyId = companyIdFromReq(req);
		const staffId = await resolveStaffId(req);
		const { messageId } = req.params;

		if (!staffId) {
			return res.status(400).json({
				success: false,
				error: "No staff record found for this user",
			});
		}

		const { data, error } = await updateOne(
			"messages",
			{ read_status: true },
			"id = $1 AND company_id = $2 AND receiver_id = $3",
			[messageId, companyId, staffId]
		);

		if (error) throw error;

		res.json({
			success: true,
			message: "Message marked as read",
			data,
		});
	} catch (err) {
		console.error("Error in markAsRead:", err);
		res.status(500).json({
			success: false,
			message: "Failed to mark message as read",
			error: err.message,
		});
	}
};
