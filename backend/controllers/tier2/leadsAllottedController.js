const { query, queryOne, queryMaybeOne, insert, update, updateOne, insertMany, remove } = require("../../utils/pg");
const { isFranchiseScoped, appendSqlLocationScope } = require("../../utils/franchiseScope");
const {
  VISIBILITY_TIER1_ONLY,
  VISIBILITY_ALL_TIERS,
  decorateHistoryRows,
  collectChangedFieldLabels,
} = require("../../utils/leadHistory");
const { findActiveLeadForPhoneMatch } = require("../../utils/leadConversionFromJob");
const { getAssigneeLocationLabel } = require("../../utils/assigneeLocation");
const { fetchUpsellLineDetails, fetchUpsellPerformanceStats } = require("../../utils/upsellMetrics");
const { sanitizeSearchTerm } = require("../../utils/sanitizeSearchTerm");
const {
  createNotification,
  NOTIFICATION_TYPES,
  SEVERITY,
} = require("../../utils/notificationHelper");
const { tierLevelToLeadsAllottedPath } = require("../../utils/tierWebPath");
const { sendEmailViaGoogleScript } = require("../../utils/sendMailGoogleScript");
const { followupsInsert } = require("../../utils/followupsInsert");

const LEAD_FROM = `
  FROM leads l
  LEFT JOIN customers c ON c.id = l.contact_id
  LEFT JOIN users u ON u.id = l.assigned_to
  LEFT JOIN locations loc ON loc.id = l.location_id
  LEFT JOIN services svc ON svc.id = l.service_id`;

const LEAD_SELECT_SQL = `
  l.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS contact,
  json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'tier_level', u.tier_level) AS assigned_user,
  json_build_object('id', loc.id, 'name', loc.name, 'branch_code', loc.branch_code) AS location,
  json_build_object('id', svc.id, 'name', svc.name, 'description', svc.description) AS service`;

function appendAssigneeScope(parts, params, user) {
  const uid = user.id ?? user.userId;
  if (!uid) return;
  if (isFranchiseScoped(user)) {
    params.push(user.locationId);
    parts.push(`l.location_id = $${params.length}`);
    params.push(uid);
    parts.push(`l.assigned_to = $${params.length}`);
  } else {
    params.push(uid);
    parts.push(`l.assigned_to = $${params.length}`);
  }
}

function restrictLeadsForTier2AssignmentSql(parts, params, locationId, user) {
  if (isFranchiseScoped(user)) {
    params.push(user.locationId);
    parts.push(`l.location_id = $${params.length}`);
  } else if (locationId) {
    params.push(locationId);
    parts.push(`l.location_id = $${params.length}`);
  }
}

// Lead row shape with joined relations (Postgres)
const LEAD_SELECT = LEAD_SELECT_SQL;

const VALID_STATUSES = ['new', 'contacted', 'in_progress', 'qualified', 'converted', 'lost', 'invalid'];
const VALID_HEATS = ['cold', 'warm', 'hot'];
const VALID_QUALIFICATION_FLAGS = ['unset', 'qualified', 'not_qualified'];
const ASSIGNABLE_STATUSES = ['new'];

function isLeadFormSubmission(lead) {
  const typeSlug = lead.crm_lead_type && String(lead.crm_lead_type).trim().toLowerCase();
  if (typeSlug === 'lead_form' || typeSlug === 'google') return true;
  const m = lead.meta && typeof lead.meta === 'object' ? lead.meta : {};
  if (m._crm_kind === 'lead_form') return true;
  if (m.field_data || m.form_id) return true;
  return lead.source === 'google';
}

function inferLeadUiChannel(lead) {
  if (isLeadFormSubmission(lead)) return 'Lead form';

  const raw = lead.lead_channel;
  if (raw) {
    const s = String(raw).toLowerCase().trim();
    if (s === 'messenger' || s === 'facebook' || s === 'fb') return 'Messenger';
    if (s === 'instagram' || s === 'ig') return 'Instagram';
    if (s === 'lead_form' || s === 'lead form' || s === 'form') return 'Lead form';
    return String(raw);
  }
  const m = lead.meta && typeof lead.meta === 'object' ? lead.meta : {};
  const platform = String(m.platform || '').toLowerCase();
  if (platform === 'ig' || platform === 'instagram') return 'Instagram';
  if (platform === 'fb' || platform === 'facebook' || platform === 'messenger') return 'Messenger';
  if (lead.source === 'meta' && (m.campaign_name || m.ad_id)) return 'Lead form';
  if (lead.source) return String(lead.source);
  return '—';
}

const CRM_LEAD_TYPE_LABELS = {
  chat_thread: "Chat thread",
  lead_form: "Lead form",
  google: "Lead form",
  manual: "Manual",
  other: "Other",
};

function inferLeadType(lead) {
  const slug = lead.crm_lead_type && String(lead.crm_lead_type).trim().toLowerCase();
  if (slug && CRM_LEAD_TYPE_LABELS[slug]) return CRM_LEAD_TYPE_LABELS[slug];

  const m = lead.meta && typeof lead.meta === "object" ? lead.meta : {};
  const ext = String(lead.external_id || "").trim();
  if (lead.source === "meta") {
    if (m._crm_kind === "lead_form") return "Lead form";
    if (m._crm_kind === "chat_thread" || ext.startsWith("thread:")) return "Chat thread";
    return "Lead form";
  }
  if (lead.source === "google") return "Lead form";
  if (!lead.source) return "—";
  return "Other";
}

const decorateLead = (lead = {}) => {
  const m = lead.meta && typeof lead.meta === 'object' ? lead.meta : {};
  return {
    ...lead,
    location_name: lead.location?.name,
    service_name: lead.service?.name,
    assigned_to_name: lead.assigned_user?.name || null,
    contact_name: lead.contact?.name || lead.name,
    contact_phone: lead.contact?.phone || lead.mobile,
    contact_email: lead.contact?.email || lead.email,
    ui_channel: inferLeadUiChannel(lead),
    ui_lead_type: inferLeadType(lead),
    ui_display_at: lead.lead_event_at || lead.created_at,
    ui_campaign: lead.campaign_name || m.campaign_name || m.campaign_id || null,
    ui_ad: lead.ad_name || m.ad_name || m.ad_id || null,
  };
};

function userDisplayName(u) {
  if (!u) return "User";
  const n = `${u.first_name || ""} ${u.last_name || ""}`.trim();
  return n || u.name || `User ${u.id}`;
}

// 📌 Get all leads
exports.getLeads = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status, service_id, source, heat, date_from, date_to, search } = req.query;

    const parts = ["l.company_id = $1"];
    const params = [companyId];
    appendAssigneeScope(parts, params, req.user);

    if (status) {
      params.push(status);
      parts.push(`l.status = $${params.length}`);
    }
    if (heat) {
      params.push(heat);
      parts.push(`l.heat = $${params.length}`);
    }
    if (service_id) {
      params.push(service_id);
      parts.push(`l.service_id = $${params.length}`);
    }
    if (source) {
      params.push(source);
      parts.push(`l.source = $${params.length}`);
    }
    if (date_from) {
      params.push(date_from);
      parts.push(`l.created_at >= $${params.length}`);
    }
    if (date_to) {
      params.push(date_to);
      parts.push(`l.created_at <= $${params.length}`);
    }
    const safeSearch = sanitizeSearchTerm(search);
    if (safeSearch) {
      params.push(`%${safeSearch}%`);
      const p = `$${params.length}`;
      parts.push(`(l.name ILIKE ${p} OR l.email ILIKE ${p} OR l.mobile ILIKE ${p} OR l.campaign_name ILIKE ${p} OR l.ad_name ILIKE ${p} OR l.lead_channel ILIKE ${p})`);
    }

    const { data, error } = await query(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE ${parts.join(" AND ")} ORDER BY l.created_at DESC`,
      params
    );
    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      leads: data.map(decorateLead)
    });
  } catch (err) {
    console.error("Error fetching leads:", err);
    res.status(500).json({ success: false, message: "Failed to fetch leads", error: err.message });
  }
};

// 📌 Get lead by ID
exports.getLeadById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const parts = ["l.company_id = $1", "l.id = $2"];
    const params = [companyId, id];
    appendAssigneeScope(parts, params, req.user);

    const { data, error } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE ${parts.join(" AND ")}`,
      params
    );
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, message: "Lead not found" });

    res.json({ success: true, lead: decorateLead(data) });
  } catch (err) {
    console.error("Error fetching lead:", err);
    res.status(500).json({ success: false, message: "Failed to fetch lead", error: err.message });
  }
};

// 📌 Get lead history
exports.getLeadHistory = async (req, res) => {
  try {
    const { companyId } = req.user;
    const tierLevel = req.user.tierLevel ?? req.user.tier_level;
    const { id } = req.params;

    const accessParts = ["l.company_id = $1", "l.id = $2"];
    const accessParams = [companyId, id];
    appendAssigneeScope(accessParts, accessParams, req.user);

    const { data: lead, error: leadError } = await queryOne(
      `SELECT l.id, l.location_id, l.assigned_to ${LEAD_FROM} WHERE ${accessParts.join(" AND ")}`,
      accessParams
    );
    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found or access denied" });
    }

    const { data, error } = await query(
      `SELECT lh.*,
        json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'tier_level', u.tier_level) AS user
       FROM lead_history lh
       LEFT JOIN users u ON u.id = lh.user_id
       WHERE lh.lead_id = $1
       ORDER BY lh.created_at DESC`,
      [id]
    );

    if (error) throw error;

    const withNames = (data || []).map((item) => ({
      ...item,
      user_name: item.user ? userDisplayName(item.user) : null,
    }));

    const history = decorateHistoryRows(withNames, tierLevel);

    res.json({
      success: true,
      history,
    });
  } catch (err) {
    console.error("Error fetching history:", err);
    res.status(500).json({ success: false, message: "Failed to fetch history", error: err.message });
  }
};

// 📌 Get followups
exports.getLeadFollowups = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const accessParts2 = ["l.company_id = $1", "l.id = $2"];
    const accessParams2 = [companyId, id];
    appendAssigneeScope(accessParts2, accessParams2, req.user);
    const { data: lead, error: leadError } = await queryOne(
      `SELECT l.id ${LEAD_FROM} WHERE ${accessParts2.join(" AND ")}`,
      accessParams2
    );
    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

    const { data, error } = await query(
      `SELECT f.*,
        json_build_object('id', u.id, 'name', u.name) AS creator
       FROM followups f
       LEFT JOIN users u ON u.id = f.created_by
       WHERE f.company_id = $1 AND f.lead_id = $2
       ORDER BY f.due_at ASC`,
      [companyId, id]
    );

    if (error) throw error;
    res.json({
      success: true,
      followups: data.map(item => ({
        ...item,
        created_by_name: item.creator?.name || null
      }))
    });
  } catch (err) {
    console.error("Error fetching followups:", err);
    res.status(500).json({ success: false, message: "Failed to fetch followups", error: err.message });
  }
};

// 📌 Create followup
exports.createFollowup = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { id } = req.params;
    const { due_at, channel, message, meeting_link, reminder_at } = req.body;

    if (!due_at) return res.status(400).json({ success: false, message: "due_at required" });

    const accessParts3 = ["l.company_id = $1", "l.id = $2"];
    const accessParams3 = [companyId, id];
    appendAssigneeScope(accessParts3, accessParams3, req.user);
    const { data: leadRow, error: leadError } = await queryOne(
      `SELECT l.id, l.assigned_to, l.name ${LEAD_FROM} WHERE ${accessParts3.join(" AND ")}`,
      accessParams3
    );
    if (leadError || !leadRow) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

    const validChannels = ["call", "sms", "whatsapp", "email", "visit", "other"];
    const channelValue = validChannels.includes(channel) ? channel : "call";

    const insertPayload = {
      company_id: companyId,
      lead_id: id,
      due_at,
      channel: channelValue,
      message,
      created_by: userId,
    };

    const ml = meeting_link != null ? String(meeting_link).trim() : "";
    if (ml) insertPayload.meeting_link = ml;

    const ra = reminder_at != null && String(reminder_at).trim() !== "" ? reminder_at : null;
    if (ra) insertPayload.reminder_at = ra;

    const { data, error } = await followupsInsert(insertPayload);

    if (error) throw error;

    await update(
      "leads",
      { followup_at: due_at, updated_at: new Date().toISOString() },
      "company_id = $1 AND id = $2",
      [companyId, id]
    );

    try {
      await insert("lead_history", {
        lead_id: id,
        user_id: userId,
        action: "followup_scheduled",
        comment: `Follow-up scheduled (${channelValue}) — ${new Date(due_at).toLocaleString()}${ml ? `. Meet link saved.` : ""}`,
        payload: { visibility: VISIBILITY_ALL_TIERS, followup_id: data?.id },
      });
    } catch (histErr) {
      console.warn("lead_history followup_scheduled:", histErr?.message);
    }

    const notifyUserId = leadRow.assigned_to;
    if (notifyUserId) {
      const { data: assigneeUser } = await queryMaybeOne(
        `SELECT tier_level FROM users WHERE id = $1`,
        [notifyUserId]
      );
      const tierPath = tierLevelToLeadsAllottedPath(assigneeUser?.tier_level ?? 3);
      const dueLabel = new Date(due_at).toLocaleString();
      await createNotification({
        companyId,
        userId: notifyUserId,
        type: NOTIFICATION_TYPES.LEAD_FOLLOWUP_SCHEDULED,
        message: `Follow-up scheduled for ${leadRow.name || "lead"} — ${dueLabel}`,
        severity: SEVERITY.MEDIUM,
        actionLink: tierPath,
      });
    }

    res.json({ success: true, followup: data });
  } catch (err) {
    console.error("Error creating followup:", err);
    res.status(500).json({ success: false, message: "Failed to create followup", error: err.message });
  }
};

// 📌 Update followup status
exports.updateFollowupStatus = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { followupId } = req.params;
    const { status, outcome } = req.body;

    const validStatuses = ['pending', 'sent', 'done', 'skipped'];
    const statusValue = validStatuses.includes(status) ? status : 'done';

    const { data, error } = await updateOne(
      "followups",
      {
        status: statusValue,
        outcome: outcome || null,
        completed_at: new Date().toISOString(),
      },
      "company_id = $1 AND id = $2",
      [companyId, followupId]
    );

    if (error) throw error;

    if (data && data.lead_id) {
      await insert("lead_history", {
        lead_id: data.lead_id,
        user_id: userId,
        action: `followup_${statusValue}`,
        comment: outcome || "Follow-up completed",
        created_at: new Date().toISOString(),
      });
    }

    res.json({ success: true, followup: data });
  } catch (err) {
    console.error("Error updating followup:", err);
    res.status(500).json({ success: false, message: "Failed to update followup", error: err.message });
  }
};

// 📌 Pending follow-ups for accessible leads
exports.listPendingFollowups = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: rows, error } = await query(
      `SELECT f.*,
        json_build_object('id', u.id, 'name', u.name) AS creator
       FROM followups f
       LEFT JOIN users u ON u.id = f.created_by
       WHERE f.company_id = $1 AND f.status = 'pending'
       ORDER BY f.due_at ASC
       LIMIT 500`,
      [companyId]
    );

    if (error) throw error;

    const leadIds = [...new Set((rows || []).map((r) => r.lead_id).filter(Boolean))];
    if (!leadIds.length) return res.json({ success: true, followups: [] });

    const lParts = ["l.company_id = $1", "l.id = ANY($2::int[])"];
    const lParams = [companyId, leadIds];
    appendAssigneeScope(lParts, lParams, req.user);
    const { data: leads, error: le } = await query(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE ${lParts.join(" AND ")}`,
      lParams
    );
    if (le) throw le;

    const leadMap = Object.fromEntries((leads || []).map((l) => [l.id, decorateLead(l)]));
    const items = (rows || [])
      .filter((r) => leadMap[r.lead_id])
      .filter((r) => leadMap[r.lead_id].assigned_to != null)
      .map((r) => ({
        ...r,
        created_by_name: r.creator?.name || null,
        lead: leadMap[r.lead_id],
      }));

    res.json({ success: true, followups: items });
  } catch (err) {
    console.error("listPendingFollowups:", err);
    res.status(500).json({ success: false, message: "Failed to load follow-ups", error: err.message });
  }
};

exports.addLeadNote = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const tierLevel = req.user.tierLevel ?? req.user.tier_level;
    const { id } = req.params;
    const comment = String(req.body?.comment ?? "").trim();
    if (!comment) return res.status(400).json({ success: false, message: "Comment is required" });

    const noteParts = ["l.company_id = $1", "l.id = $2"];
    const noteParams = [companyId, id];
    appendAssigneeScope(noteParts, noteParams, req.user);
    const { data: lead, error } = await queryOne(
      `SELECT l.id, l.assigned_to ${LEAD_FROM} WHERE ${noteParts.join(" AND ")}`,
      noteParams
    );

    if (error || !lead) return res.status(404).json({ success: false, message: "Lead not found" });

    if (tierLevel > 2 && tierLevel !== 11 && lead.assigned_to !== userId) {
      return res.status(403).json({ success: false, message: "Only the assignee can add notes on this lead" });
    }

    await insert("lead_history", {
      lead_id: id,
      user_id: userId,
      action: "note",
      comment,
      payload: { visibility: VISIBILITY_ALL_TIERS },
    });

    await update(
      "leads",
      { last_interaction_at: new Date().toISOString(), updated_at: new Date().toISOString() },
      "company_id = $1 AND id = $2",
      [companyId, id]
    );

    res.json({ success: true });
  } catch (err) {
    console.error("addLeadNote:", err);
    res.status(500).json({ success: false, message: "Failed to save note", error: err.message });
  }
};

function applyFollowupEmailPlaceholders(template, { name, meetLink, datetime }) {
  return String(template || "")
    .replace(/\{\{\s*name\s*\}\}/gi, name || "")
    .replace(/\{\{\s*meetLink\s*\}\}/gi, meetLink || "")
    .replace(/\{\{\s*datetime\s*\}\}/gi, datetime || "");
}

exports.sendFollowupMeetingEmail = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const tierLevel = req.user.tierLevel ?? req.user.tier_level;
    const { id: leadId, followupId } = req.params;
    const subjectRaw = String(req.body?.subject ?? "").trim();
    const bodyRaw = req.body?.body ?? "";
    const isHtml = Boolean(req.body?.isHtml);

    const emailParts = ["l.company_id = $1", "l.id = $2"];
    const emailParams = [companyId, leadId];
    appendAssigneeScope(emailParts, emailParams, req.user);
    const { data: lead, error: le } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE ${emailParts.join(" AND ")}`,
      emailParams
    );

    if (le || !lead) return res.status(404).json({ success: false, message: "Lead not found" });

    if (tierLevel > 2 && tierLevel !== 11 && lead.assigned_to !== userId) {
      return res.status(403).json({ success: false, message: "Not allowed to email for this lead" });
    }

    const { data: fu, error: fe } = await queryOne(
      `SELECT * FROM followups WHERE id = $1 AND lead_id = $2 AND company_id = $3`,
      [followupId, leadId, companyId]
    );

    if (fe || !fu) return res.status(404).json({ success: false, message: "Follow-up not found" });

    const decorated = decorateLead(lead);
    const email = String(decorated.contact_email || decorated.email || "").trim();
    if (!email) return res.status(400).json({ success: false, message: "Lead has no email on file" });

    const name = decorated.contact_name || decorated.name || "";
    const meetLink = fu.meeting_link || "";
    const datetime = fu.due_at ? new Date(fu.due_at).toLocaleString() : "";

    const subject = applyFollowupEmailPlaceholders(
      subjectRaw || `Your scheduled call with us — {{datetime}}`,
      { name, meetLink, datetime }
    );
    const inner = applyFollowupEmailPlaceholders(bodyRaw, { name, meetLink, datetime });

    const htmlBody = isHtml
      ? inner
      : `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.55;color:#111">${inner.replace(
          /\n/g,
          "<br/>"
        )}</div>`;

    await sendEmailViaGoogleScript(email, subject, htmlBody);

    await insert("lead_history", {
      lead_id: leadId,
      user_id: userId,
      action: "followup_email_sent",
      comment: `Follow-up meeting details emailed to ${email}`,
      payload: { visibility: VISIBILITY_ALL_TIERS, followup_id: followupId },
    });

    res.json({ success: true, message: "Email sent to lead" });
  } catch (err) {
    console.error("sendFollowupMeetingEmail:", err);
    const msg = err.message || "Failed to send email";
    const status = msg.includes("MAIL_SCRIPT") ? 503 : 500;
    res.status(status).json({ success: false, message: msg });
  }
};

// 📌 Assign leads to Tier 3 in same location (supports `assignments: [{ lead_id, assignee_id }]`)
exports.assignLeads = async (req, res) => {
  try {
    const { companyId, userId, locationId } = req.user;
    const { leadIds, assigneeId, assignments, comment } = req.body;

    if (!locationId) {
      return res.status(400).json({ success: false, message: "Location not configured for user" });
    }

    const pairs = [];
    if (Array.isArray(assignments) && assignments.length > 0) {
      for (const a of assignments) {
        const lid = a.lead_id || a.leadId;
        const aid = Number(a.assignee_id ?? a.assigneeId);
        if (lid && Number.isFinite(aid)) pairs.push({ lead_id: lid, assignee_id: aid });
      }
    } else if (Array.isArray(leadIds) && leadIds.length > 0 && assigneeId != null) {
      const singleAid = Number(assigneeId);
      if (Number.isFinite(singleAid)) {
        for (const lid of leadIds) pairs.push({ lead_id: lid, assignee_id: singleAid });
      }
    }

    if (pairs.length === 0) {
      return res.status(400).json({ success: false, message: "Provide assignments or leadIds + assigneeId" });
    }

    const leadToAssignee = new Map();
    for (const p of pairs) leadToAssignee.set(p.lead_id, p.assignee_id);
    const uniqueLeadIds = [...leadToAssignee.keys()];
    const uniqueAssigneeIds = [...new Set(leadToAssignee.values())];

    const assigneeResult = await query(
      `SELECT id, name, tier_level, franchise_location_id AS location_id, company_id, status FROM users
       WHERE company_id = $1 AND franchise_location_id = $2 AND tier_level = 3 AND id = ANY($3::int[])`,
      [companyId, locationId, uniqueAssigneeIds]
    );

    if (assigneeResult.error) throw assigneeResult.error;
    const assigneeMap = new Map((assigneeResult.data || []).map((u) => [u.id, u]));
    for (const aid of uniqueAssigneeIds) {
      const u = assigneeMap.get(aid);
      if (!u) {
        return res.status(404).json({ success: false, message: "Assignee must be Tier 3 in your location" });
      }
      if (u.status && u.status !== 'active') {
        return res.status(403).json({ success: false, message: "Assignee account is not active" });
      }
    }

    const leadParts = ["l.company_id = $1", "l.id = ANY($2::int[])"];
    const leadParams = [companyId, uniqueLeadIds];
    restrictLeadsForTier2AssignmentSql(leadParts, leadParams, locationId, req.user);
    const { data: leads, error: leadsError } = await query(
      `SELECT l.id, l.status, l.location_id, l.assigned_to ${LEAD_FROM} WHERE ${leadParts.join(" AND ")}`,
      leadParams
    );

    if (leadsError) throw leadsError;
    if (!leads || leads.length !== uniqueLeadIds.length) {
      return res.status(404).json({ success: false, message: "Some leads not found in your scope" });
    }

    const blocked = leads.filter((l) => !ASSIGNABLE_STATUSES.includes(l.status));
    if (blocked.length) {
      return res.status(400).json({ success: false, message: "Only new leads can be assigned" });
    }

    const prevIds = [...new Set((leads || []).map((l) => l.assigned_to).filter(Boolean))];
    const prevNameById = new Map();
    if (prevIds.length) {
      const { data: prevUsers } = await query(
        `SELECT id, name FROM users WHERE id = ANY($1::int[])`,
        [prevIds]
      );
      for (const u of prevUsers || []) prevNameById.set(u.id, userDisplayName(u));
    }

    const assignerName = req.user.name || `User ${userId}`;
    const assignerTier = req.user.tierLevel ?? req.user.tier_level ?? 2;
    const now = new Date().toISOString();
    const historyRows = [];

    for (const l of leads) {
      const targetAssigneeId = leadToAssignee.get(l.id);
      const assignee = assigneeMap.get(targetAssigneeId);
      const assigneeName = assignee?.name || userDisplayName(assignee);
      const prevAssigneeId = l.assigned_to ?? null;
      const previous_assignee_name = prevAssigneeId != null ? prevNameById.get(prevAssigneeId) || null : null;
      const updatePayload = {
        assigned_to: targetAssigneeId,
        status: 'contacted',
        updated_at: now,
        last_interaction_at: now,
      };
      const { error: updateError } = await update(
        "leads",
        updatePayload,
        "id = $1 AND company_id = $2 AND location_id = $3",
        [l.id, companyId, locationId]
      );
      if (updateError) throw updateError;
      historyRows.push({
        lead_id: l.id,
        user_id: userId,
        action: 'assignment',
        comment:
          comment ||
          `${assignerName} (Tier ${assignerTier}) assigned this lead to ${assigneeName} (Tier ${assignee.tier_level})`,
        payload: {
          visibility: VISIBILITY_TIER1_ONLY,
          assigner_id: userId,
          assigner_name: assignerName,
          assigner_tier: assignerTier,
          assignee_id: targetAssigneeId,
          assignee_name: assigneeName,
          assignee_tier: assignee.tier_level,
          previous_assignee_id: prevAssigneeId,
          previous_assignee_name,
        },
        created_at: now,
      });
    }

    if (historyRows.length) await insertMany("lead_history", historyRows);

    res.json({ success: true, message: `Assigned ${uniqueLeadIds.length} lead(s)` });
  } catch (err) {
    console.error("Error assigning leads:", err);
    res.status(500).json({ success: false, message: "Failed to assign leads", error: err.message });
  }
};

// 📌 Update lead status
exports.updateLeadStatus = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { id } = req.params;
    const { status, comment, heat } = req.body;

    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }
    if (heat && !VALID_HEATS.includes(heat)) {
      return res.status(400).json({ success: false, message: "Invalid heat value" });
    }

    const statusAccessParts = ["l.company_id = $1", "l.id = $2"];
    const statusAccessParams = [companyId, id];
    appendAssigneeScope(statusAccessParts, statusAccessParams, req.user);

    const { data: lead, error: leadError } = await queryOne(
      `SELECT l.id, l.assigned_to, l.mobile, l.location_id ${LEAD_FROM} WHERE ${statusAccessParts.join(" AND ")}`,
      statusAccessParams
    );
    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found or access denied" });
    }

    if (status === 'converted') {
      const { data: customer } = await queryOne(
        `SELECT id FROM customers WHERE company_id = $1 AND phone = $2`,
        [companyId, lead.mobile]
      );
      if (!customer) {
        return res.status(400).json({ success: false, message: "Customer not found for this mobile" });
      }

      const { data: booking } = await queryOne(
        `SELECT id FROM bookings WHERE company_id = $1 AND contact_id = $2`,
        [companyId, customer.id]
      );
      if (!booking) {
        return res.status(400).json({ success: false, message: "Booking not created yet" });
      }
    }

    const payload = {
      updated_at: new Date().toISOString(),
      last_interaction_at: new Date().toISOString()
    };
    if (status) payload.status = status;
    if (heat) payload.heat = heat;

    const { data: updatedLead, error: updateError } = await updateOne(
      "leads",
      payload,
      "company_id = $1 AND id = $2",
      [companyId, id]
    );

    if (updateError) throw updateError;

    await insert("lead_history", {
      lead_id: id,
      user_id: userId,
      action: status ? `status_${status}` : "updated",
      comment: comment || "Lead updated",
      created_at: new Date().toISOString(),
    });

    res.json({ success: true, lead: updatedLead });
  } catch (err) {
    console.error("Error updating lead status:", err);
    res.status(500).json({ success: false, message: "Failed to update lead", error: err.message });
  }
};

exports.updateLead = async (req, res) => {
  try {
    const { companyId, userId, tierLevel } = req.user;
    const { id } = req.params;
    const {
      mobile,
      email,
      location_id,
      campaign_name,
      ad_name,
      heat,
      qualification_flag,
      is_crm_active,
    } = req.body;

    const updateAccessParts = ["l.company_id = $1", "l.id = $2"];
    const updateAccessParams = [companyId, id];
    appendAssigneeScope(updateAccessParts, updateAccessParams, req.user);
    const { data: lead, error: leadError } = await queryOne(
      `SELECT l.id, l.assigned_to, l.status, l.meta, l.location_id, l.mobile, l.email, l.campaign_name, l.ad_name, l.heat, l.qualification_flag, l.is_crm_active
       ${LEAD_FROM} WHERE ${updateAccessParts.join(" AND ")}`,
      updateAccessParams
    );

    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found or access denied" });
    }

    const before = {
      mobile: lead.mobile,
      email: lead.email,
      location_id: lead.location_id,
      campaign_name: lead.campaign_name,
      ad_name: lead.ad_name,
      heat: lead.heat,
      qualification_flag: lead.qualification_flag,
      is_crm_active: lead.is_crm_active,
    };

    const payload = { updated_at: new Date().toISOString() };
    if (mobile !== undefined) payload.mobile = mobile;
    if (email !== undefined) payload.email = email;
    if (location_id !== undefined) payload.location_id = location_id || null;
    if (campaign_name !== undefined) payload.campaign_name = campaign_name;
    if (ad_name !== undefined) payload.ad_name = ad_name;
    if (heat !== undefined) {
      if (!VALID_HEATS.includes(heat)) {
        return res.status(400).json({ success: false, message: "Invalid heat value" });
      }
      payload.heat = heat;
    }
    if (qualification_flag !== undefined) {
      if (!VALID_QUALIFICATION_FLAGS.includes(qualification_flag)) {
        return res.status(400).json({ success: false, message: "Invalid qualification_flag" });
      }
      payload.qualification_flag = qualification_flag;
    }
    if (is_crm_active !== undefined) {
      payload.is_crm_active = Boolean(is_crm_active);
    }

    const prevMeta = lead.meta && typeof lead.meta === 'object' ? { ...lead.meta } : {};
    if (campaign_name !== undefined) prevMeta.campaign_name = campaign_name;
    if (ad_name !== undefined) prevMeta.ad_name = ad_name;
    payload.meta = prevMeta;

    const { data: updated, error: updateError } = await updateOne(
      "leads",
      payload,
      "company_id = $1 AND id = $2",
      [companyId, id]
    );

    if (updateError) throw updateError;

    const { data: updatedWithJoins } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE l.company_id = $1 AND l.id = $2`,
      [companyId, id]
    );

    const actorTier = tierLevel ?? req.user.tier_level ?? 2;
    const actorName = req.user.name || `User ${userId}`;
    const changedFields = collectChangedFieldLabels(before, payload, [
      'mobile',
      'email',
      'location_id',
      'campaign_name',
      'ad_name',
      'heat',
      'qualification_flag',
      'is_crm_active',
    ]);

    if (changedFields.length) {
      await insert("lead_history", {
        lead_id: id,
        user_id: userId,
        action: "fields_updated",
        comment: `${actorName} (Tier ${actorTier}) edited: ${changedFields.join(", ")}`,
        payload: {
          visibility: VISIBILITY_ALL_TIERS,
          actor_name: actorName,
          actor_tier: actorTier,
          changed_fields: changedFields,
        },
        created_at: new Date().toISOString(),
      });
    }

    res.json({ success: true, lead: decorateLead(updatedWithJoins || updated) });
  } catch (err) {
    console.error("Error updating lead:", err);
    res.status(500).json({ success: false, message: "Failed to update lead", error: err.message });
  }
};

// 📌 Get team members (Tier 3 in location)
exports.getTeamMembers = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    const { data, error } = await query(
      `SELECT id, name, email, tier_level FROM users WHERE company_id = $1 AND franchise_location_id = $2 AND tier_level = 3 ORDER BY name`,
      [companyId, locationId]
    );

    if (error) throw error;

    res.json({
      success: true,
      members: data.map(member => ({
        ...member,
        name: member.name || member.email || `User ${member.id}`,
      }))
    });
  } catch (err) {
    console.error("Error fetching members:", err);
    res.status(500).json({ success: false, message: "Failed to fetch members", error: err.message });
  }
};

// 📌 Get stats for location
exports.getStats = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { date_from, date_to } = req.query;

    const statsParts = ["l.company_id = $1"];
    const statsParams = [companyId];
    appendAssigneeScope(statsParts, statsParams, req.user);

    if (date_from) {
      statsParams.push(date_from);
      statsParts.push(`l.created_at >= $${statsParams.length}`);
    }
    if (date_to) {
      statsParams.push(date_to);
      statsParts.push(`l.created_at <= $${statsParams.length}`);
    }

    const { data, error } = await query(
      `SELECT l.id, l.status, l.heat, l.created_at ${LEAD_FROM} WHERE ${statsParts.join(" AND ")}`,
      statsParams
    );
    if (error) throw error;

    const total = data.length;
    const stageCounts = VALID_STATUSES.reduce((acc, status) => {
      acc[status] = data.filter(l => l.status === status).length;
      return acc;
    }, {});
    const heatCounts = VALID_HEATS.reduce((acc, h) => {
      acc[h] = data.filter(l => l.heat === h).length;
      return acc;
    }, {});
    const conversionRate = total ? ((stageCounts.converted || 0) / total * 100).toFixed(2) : 0;

    res.json({ success: true, stats: { total, ...stageCounts, heatCounts, conversionRate } });
  } catch (err) {
    console.error("Error fetching stats:", err);
    res.status(500).json({ success: false, message: "Failed to fetch stats", error: err.message });
  }
};

// 📌 Check conversion (location scoped)
exports.checkConversion = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { mobile } = req.query;

    if (!mobile) {
      return res.status(400).json({ success: false, message: "Mobile required" });
    }

    const convParts = ["l.company_id = $1", "l.mobile = $2", "l.status IN ('contacted', 'in_progress', 'qualified')"];
    const convParams = [companyId, mobile];
    appendAssigneeScope(convParts, convParams, req.user);

    const { data: lead } = await queryOne(
      `SELECT l.id, l.status, l.mobile ${LEAD_FROM}
       WHERE ${convParts.join(" AND ")}
       ORDER BY l.created_at DESC
       LIMIT 1`,
      convParams
    );

    if (!lead) {
      return res.json({ success: true, hasActiveLead: false, message: "No active lead found" });
    }

    const { data: customer } = await queryOne(
      `SELECT id FROM customers WHERE company_id = $1 AND phone = $2`,
      [companyId, mobile]
    );

    if (!customer) {
      return res.json({ success: true, hasActiveLead: true, hasBooking: false, lead });
    }

    const { data: booking } = await queryOne(
      `SELECT id, date FROM bookings WHERE company_id = $1 AND contact_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [companyId, customer.id]
    );

    if (!booking) {
      return res.json({ success: true, hasActiveLead: true, hasBooking: false, lead });
    }

    await update(
      "leads",
      { status: "converted", updated_at: new Date().toISOString() },
      "id = $1",
      [lead.id]
    );

    await insert("lead_history", {
      lead_id: lead.id,
      user_id: userId,
      action: "converted",
      comment: "Auto-converted via booking mobile match",
      created_at: new Date().toISOString(),
    });

    res.json({
      success: true,
      hasActiveLead: true,
      hasBooking: true,
      isConversion: true,
      lead,
      booking
    });
  } catch (err) {
    console.error("Error checking conversion:", err);
    res.status(500).json({ success: false, message: "Failed to check conversion", error: err.message });
  }
};

exports.matchLeadByPhone = async (req, res) => {
  try {
    const { companyId } = req.user;
    const phone = req.query.phone || req.query.mobile;
    if (!phone || !String(phone).trim()) {
      return res.status(400).json({ success: false, message: "phone or mobile query required" });
    }
    const row = await findActiveLeadForPhoneMatch(null, companyId, phone);
    if (!row) {
      return res.json({ success: true, match: false, lead: null });
    }
    const assigned_to_location = await getAssigneeLocationLabel(
      companyId,
      row.assigned_to
    );
    res.json({
      success: true,
      match: true,
      lead: {
        id: row.id,
        name: row.name,
        mobile: row.mobile,
        assigned_to: row.assigned_to,
        assigned_to_name: row.assigned_user?.name || null,
        assigned_to_location,
      },
    });
  } catch (err) {
    console.error("matchLeadByPhone:", err);
    res.status(500).json({ success: false, message: "Failed to match lead", error: err.message });
  }
};

exports.getMyLeadPerformance = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { date_from, date_to } = req.query;

    const perfParts = ["l.company_id = $1"];
    const perfParams = [companyId];
    appendAssigneeScope(perfParts, perfParams, req.user);

    const { data, error } = await query(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE ${perfParts.join(" AND ")} ORDER BY l.created_at DESC`,
      perfParams
    );

    if (error) throw error;

    const rawLeads = data || [];
    let leads = rawLeads.map(decorateLead);

    const jobPkIds = [
      ...new Set(
        leads
          .map((l) => l.converted_job_id)
          .filter((id) => id != null && id !== "")
          .map((id) => Number(id))
          .filter((n) => Number.isFinite(n))
      ),
    ];
    if (jobPkIds.length > 0) {
      const jobParts = ["j.company_id = $1", "j.id = ANY($2::int[])"];
      const jobParams = [companyId, jobPkIds];
      appendSqlLocationScope(jobParts, jobParams, req.user);
      const { data: jobRows, error: jobLookupErr } = await query(
        `SELECT j.id, j.job_code, j.human_code FROM jobs j WHERE ${jobParts.join(" AND ")}`,
        jobParams
      );
      if (jobLookupErr) {
        console.error("getMyLeadPerformance job labels:", jobLookupErr.message);
      } else {
        const idToCode = Object.fromEntries(
          (jobRows || []).map((r) => [
            Number(r.id),
            r.job_code || r.human_code || `JOB-${r.id}`,
          ])
        );
        leads = leads.map((l) => {
          const pk = l.converted_job_id != null ? Number(l.converted_job_id) : NaN;
          return {
            ...l,
            converted_job_code: Number.isFinite(pk) ? idToCode[pk] ?? null : null,
          };
        });
      }
    }

    const total_assigned = leads.length;
    const converted_all = leads.filter((l) => l.status === "converted");
    const converted_all_count = converted_all.length;
    const revenue_all_time = converted_all.reduce(
      (s, l) => s + (Number(l.conversion_invoice_total) || 0),
      0
    );
    const rate_all =
      total_assigned > 0 ? ((converted_all_count / total_assigned) * 100).toFixed(2) : "0";

    const endIso =
      date_to && String(date_to).length === 10 ? `${date_to}T23:59:59.999Z` : date_to || null;

    const inPeriod = (iso) => {
      if (!iso) return false;
      if (date_from && iso < date_from) return false;
      if (endIso && iso > endIso) return false;
      return true;
    };

    const converted_period = converted_all.filter((l) => inPeriod(l.converted_at));
    const converted_in_period = converted_period.length;
    const revenue_in_period = converted_period.reduce(
      (s, l) => s + (Number(l.conversion_invoice_total) || 0),
      0
    );
    const rate_period =
      total_assigned > 0 ? ((converted_in_period / total_assigned) * 100).toFixed(2) : "0";

    const dateRangeApplied = !!(date_from || date_to);
    const leadConverted = dateRangeApplied ? converted_in_period : converted_all_count;
    const leadRevenue = dateRangeApplied ? revenue_in_period : revenue_all_time;
    const leadConversionRatePct = dateRangeApplied ? rate_period : rate_all;

    let upsell_lines = [];
    let upsell_kpis = {
      jobs_with_upsell: 0,
      upsell_revenue: 0,
      total_invoiced_jobs: 0,
      upsell_conversion_rate_pct: "0.00",
    };
    // DB / JWT may expose tier_level as string "3"; strict === 3 would skip filtering and show all branch upsells.
    const tierNum = parseInt(String(req.user.tierLevel ?? req.user.tier_level ?? ""), 10);
    let invoiceLocationId = null;
    let upsellCreatedByUserId = null;
    // Tier 3 (Leads → Performance): upsells must be this user's billing only, at their store location.
    if (tierNum === 3) {
      invoiceLocationId = req.user.locationId ?? req.user.location_id ?? null;
      upsellCreatedByUserId = req.user.userId ?? req.user.id ?? null;
    } else if (isFranchiseScoped(req.user)) {
      invoiceLocationId = req.user.locationId;
    }
    const upsellOpts = {
      startDate: date_from || null,
      endDate: date_to || null,
      locationId: invoiceLocationId,
      createdByUserId: upsellCreatedByUserId,
    };
    try {
      upsell_lines = await fetchUpsellLineDetails(null, req, upsellOpts);
    } catch (e) {
      console.error("getMyLeadPerformance upsell_lines:", e.message);
    }
    try {
      upsell_kpis = await fetchUpsellPerformanceStats(null, req, upsellOpts);
    } catch (e) {
      console.error("getMyLeadPerformance upsell_kpis:", e.message);
    }

    res.json({
      success: true,
      performance: {
        total_assigned_leads: total_assigned,
        date_from: date_from || null,
        date_to: date_to || null,
        date_range_applied: dateRangeApplied,
        converted_count: leadConverted,
        revenue_from_conversions: leadRevenue,
        conversion_rate_pct: leadConversionRatePct,
        converted_all_time: converted_all_count,
        conversion_rate_all_time_pct: rate_all,
        revenue_from_conversions_all_time: revenue_all_time,
        converted_in_period,
        revenue_from_conversions_in_period: revenue_in_period,
        conversion_rate_in_period_pct: date_from || date_to ? rate_period : rate_all,
        performance_leads: leads,
        upsell_lines,
        upsell_kpis,
      },
    });
  } catch (err) {
    console.error("getMyLeadPerformance:", err);
    res.status(500).json({
      success: false,
      message: "Failed to load performance",
      error: err.message,
    });
  }
};
