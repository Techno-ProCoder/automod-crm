const axios = require("axios");
const { query, queryOne, queryMaybeOne, insert, insertMany, update, updateOne, remove } = require("../../utils/pg");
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

// Helper to get a stable encryption key (must match integrationSettingsController)
const getEncryptionKey = () => {
  const crypto = require("crypto");
  if (process.env.INTEGRATION_ENCRYPTION_KEY) {
    return process.env.INTEGRATION_ENCRYPTION_KEY.padEnd(32).slice(0, 32);
  }
  if (process.env.JWT_SECRET) {
    return crypto.createHash("sha256").update(process.env.JWT_SECRET).digest("hex").slice(0, 32);
  }
  return null;
};

// Helper to get decrypted credentials - handles case where table doesn't exist
const getDecryptedCredentials = async (companyId, integrationType, locationId = null) => {
  try {
    const crypto = require("crypto");
    const ALGORITHM = "aes-256-cbc";
    const ENCRYPTION_KEY = getEncryptionKey();
    if (!ENCRYPTION_KEY) {
      console.log("Integration credentials: No INTEGRATION_ENCRYPTION_KEY or JWT_SECRET set for decryption");
      return null;
    }

    const decryptCredentials = (encryptedData, iv) => {
      const key = Buffer.from(String(ENCRYPTION_KEY).padEnd(32).slice(0, 32), "utf8");
      const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, "hex"));
      let decrypted = decipher.update(encryptedData, "hex", "utf8");
      decrypted += decipher.final("utf8");
      return JSON.parse(decrypted);
    };

    if (locationId) {
      const { data: locationCred } = await queryOne(
        `SELECT * FROM integration_credentials
         WHERE company_id = $1 AND integration_type = $2 AND is_active = true AND location_id = $3`,
        [companyId, integrationType, locationId]
      );
      if (locationCred) {
        return decryptCredentials(locationCred.credentials_encrypted, locationCred.encryption_iv);
      }
    }

    const { data: companyCred } = await queryOne(
      `SELECT * FROM integration_credentials
       WHERE company_id = $1 AND integration_type = $2 AND is_active = true AND location_id IS NULL`,
      [companyId, integrationType]
    );

    if (companyCred) {
      return decryptCredentials(companyCred.credentials_encrypted, companyCred.encryption_iv);
    }

    return null;
  } catch (error) {
    if (error.code === "42P01" || error.message?.includes("relation") || error.message?.includes("does not exist")) {
      console.log("Integration credentials table not found or empty");
    } else if (error.message?.includes("decrypt") || error.message?.includes("bad decrypt") || error.code === "ERR_OSSL") {
      console.error("Integration credentials decryption failed. Re-save your Meta credentials in Integration Settings.");
    } else {
      console.error("Integration credentials error:", error.message);
    }
    return null;
  }
};

const LEAD_FROM = `
  FROM leads l
  LEFT JOIN customers c ON c.id = l.contact_id
  LEFT JOIN users u ON u.id = l.assigned_to
  LEFT JOIN users cb ON cb.id = l.created_by
  LEFT JOIN locations loc ON loc.id = l.location_id
  LEFT JOIN services svc ON svc.id = l.service_id`;

const LEAD_SELECT_SQL = `
  l.*,
  json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email) AS contact,
  json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'tier_level', u.tier_level) AS assigned_user,
  json_build_object('id', cb.id, 'name', cb.name, 'email', cb.email) AS created_by_user,
  json_build_object('id', loc.id, 'name', loc.name, 'branch_code', loc.branch_code) AS location,
  json_build_object('id', svc.id, 'name', svc.name, 'description', svc.description) AS service`;

const LEAD_SELECT = LEAD_SELECT_SQL;

const VALID_STATUSES = ['new', 'contacted', 'in_progress', 'qualified', 'converted', 'lost', 'invalid'];
const VALID_HEATS = ['cold', 'warm', 'hot'];
const VALID_QUALIFICATION_FLAGS = ['unset', 'qualified', 'not_qualified'];
const ASSIGNABLE_STATUSES_NEW_ONLY = ['new'];
const NON_ASSIGNABLE_STATUSES = ['converted', 'lost', 'invalid'];
const ASSIGNEE_TIER_LEVELS = [1, 2, 3, 11];

function isTier1LikeOperator(tierLevel) {
  return tierLevel === 1 || tierLevel === 11;
}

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

/** Prefer DB crm_lead_type; else infer from meta (legacy rows). */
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

// Utility to build friendly payload for UI
const decorateLead = (lead = {}) => {
  const m = lead.meta && typeof lead.meta === 'object' ? lead.meta : {};
  return {
    ...lead,
    location_name: lead.location?.name,
    service_name: lead.service?.name,
    assigned_to_name: lead.assigned_user?.name || null,
    assigned_to_tier_level: lead.assigned_user?.tier_level ?? null,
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

// 📌 Get all leads
exports.getLeads = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { status, location_id, service_id, source, heat, date_from, date_to, search } = req.query;

    const parts = ["l.company_id = $1"];
    const params = [companyId];
    appendSqlLocationScope(parts, params, req.user, "location_id", "l");

    if (status) {
      params.push(status);
      parts.push(`l.status = $${params.length}`);
    }
    if (heat) {
      params.push(heat);
      parts.push(`l.heat = $${params.length}`);
    }
    if (location_id && !isFranchiseScoped(req.user)) {
      params.push(location_id);
      parts.push(`l.location_id = $${params.length}`);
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
      parts.push(
        `(l.name ILIKE ${p} OR l.email ILIKE ${p} OR l.mobile ILIKE ${p} OR l.campaign_name ILIKE ${p} OR l.ad_name ILIKE ${p} OR l.lead_channel ILIKE ${p} OR l.crm_lead_type ILIKE ${p})`
      );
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
    res.status(500).json({
      success: false,
      message: "Failed to fetch leads",
      error: err.message
    });
  }
};

// 📌 Get lead by ID
exports.getLeadById = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

    const { data, error } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE l.company_id = $1 AND l.id = $2`,
      [companyId, id]
    );

    if (error) throw error;
    if (!data) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

    res.json({ success: true, lead: decorateLead(data) });
  } catch (err) {
    console.error("Error fetching lead:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch lead",
      error: err.message
    });
  }
};

// 📌 Get lead activity history (status changes + comments)
exports.getLeadHistory = async (req, res) => {
  try {
    const { companyId } = req.user;
    const tierLevel = req.user.tierLevel ?? req.user.tier_level;
    const { id } = req.params;

    const { data: lead, error: leadError } = await queryOne(
      `SELECT id FROM leads WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found" });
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
      user_name: item.user?.name || null,
    }));
    const history = decorateHistoryRows(withNames, tierLevel);

    res.json({
      success: true,
      count: history.length,
      history,
    });
  } catch (err) {
    console.error("Error fetching lead history:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch lead history",
      error: err.message
    });
  }
};

// 📌 Get follow-ups for a lead
exports.getLeadFollowups = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { id } = req.params;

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
    res.status(500).json({
      success: false,
      message: "Failed to fetch follow-ups",
      error: err.message
    });
  }
};

// 📌 Create a follow-up entry
exports.createFollowup = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { id } = req.params;
    const { due_at, channel, message, meeting_link, reminder_at } = req.body;

    if (!due_at) {
      return res.status(400).json({ success: false, message: "Follow-up date/time required" });
    }

    const leadParts = ["l.company_id = $1", "l.id = $2"];
    const leadParams = [companyId, id];
    appendSqlLocationScope(leadParts, leadParams, req.user, "location_id", "l");
    const { data: leadRow, error: leadErr } = await queryOne(
      `SELECT l.id, l.assigned_to, l.name ${LEAD_FROM} WHERE ${leadParts.join(" AND ")}`,
      leadParams
    );

    if (leadErr || !leadRow) {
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

    const { data: inserted, error } = await followupsInsert(insertPayload);

    if (error) throw error;

    await update(
      "leads",
      { followup_at: due_at, updated_at: new Date().toISOString() },
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    try {
      await insert("lead_history", {
        lead_id: id,
        user_id: userId,
        action: "followup_scheduled",
        comment: `Follow-up scheduled (${channelValue}) — ${new Date(due_at).toLocaleString()}${ml ? `. Meet link saved.` : ""}`,
        payload: { visibility: VISIBILITY_ALL_TIERS, followup_id: inserted?.id },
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
      const tierPath = tierLevelToLeadsAllottedPath(assigneeUser?.tier_level ?? 1);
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

    res.json({ success: true, followup: inserted });
  } catch (err) {
    console.error("Error creating followup:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create follow-up",
      error: err.message,
    });
  }
};

// 📌 Update follow-up status/outcome
exports.updateFollowupStatus = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { followupId } = req.params;
    const { status, outcome } = req.body;

    const validStatuses = ['pending', 'sent', 'done', 'skipped'];
    const statusValue = validStatuses.includes(status) ? status : 'done';

    const payload = {
      status: statusValue,
      outcome: outcome || null,
      completed_at: new Date().toISOString()
    };

    const { data, error } = await updateOne(
      "followups",
      {
        status: statusValue,
        outcome: outcome || null,
        completed_at: new Date().toISOString(),
      },
      "id = $1 AND company_id = $2",
      [followupId, companyId]
    );

    if (error) throw error;

    if (data && data.lead_id) {
      await insert("lead_history", {
        lead_id: data.lead_id,
        user_id: userId,
        action: `followup_${payload.status}`,
        comment: outcome || 'Follow-up completed',
        created_at: new Date().toISOString(),
        payload: { followup_id: followupId },
      });
    }

    res.json({ success: true, followup: data });
  } catch (err) {
    console.error("Error updating followup:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update follow-up",
      error: err.message
    });
  }
};

// 📌 Pending follow-ups across accessible leads (Follow-ups tab)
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
    if (!leadIds.length) {
      return res.json({ success: true, followups: [] });
    }

    const lParts = ["l.company_id = $1", "l.id = ANY($2::uuid[])"];
    const lParams = [companyId, leadIds];
    appendSqlLocationScope(lParts, lParams, req.user, "location_id", "l");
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

// 📌 Add a CRM note on an assigned lead (activity log)
exports.addLeadNote = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const tierLevel = req.user.tierLevel ?? req.user.tier_level;
    const { id } = req.params;
    const comment = String(req.body?.comment ?? "").trim();

    if (!comment) {
      return res.status(400).json({ success: false, message: "Comment is required" });
    }

    const noteParts = ["l.company_id = $1", "l.id = $2"];
    const noteParams = [companyId, id];
    appendSqlLocationScope(noteParts, noteParams, req.user, "location_id", "l");
    const { data: lead, error } = await queryOne(
      `SELECT l.id, l.assigned_to ${LEAD_FROM} WHERE ${noteParts.join(" AND ")}`,
      noteParams
    );

    if (error || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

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
      "id = $1 AND company_id = $2",
      [id, companyId]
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

// 📌 Email lead about scheduled follow-up / meeting (MAIL_SCRIPT)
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
    appendSqlLocationScope(emailParts, emailParams, req.user, "location_id", "l");
    const { data: lead, error: le } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE ${emailParts.join(" AND ")}`,
      emailParams
    );

    if (le || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

    if (tierLevel > 2 && tierLevel !== 11 && lead.assigned_to !== userId) {
      return res.status(403).json({ success: false, message: "Not allowed to email for this lead" });
    }

    const { data: fu, error: fe } = await queryOne(
      `SELECT * FROM followups WHERE id = $1 AND lead_id = $2 AND company_id = $3`,
      [followupId, leadId, companyId]
    );

    if (fe || !fu) {
      return res.status(404).json({ success: false, message: "Follow-up not found" });
    }

    const decorated = decorateLead(lead);
    const email = String(decorated.contact_email || decorated.email || "").trim();
    if (!email) {
      return res.status(400).json({ success: false, message: "Lead has no email on file" });
    }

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

// 📌 Sync leads from Meta & Google Ads
exports.syncLeads = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { location_id } = req.query; // Optional: sync for specific location
    let totalSynced = 0;
    const syncResults = { meta: 0, google: 0, errors: [] };

    // Get Meta credentials: prefer env vars, then database
    const metaCredentials = await getMetaCredentials(companyId, location_id);
    const metaAccessToken = metaCredentials?.access_token;
    const metaPageId = metaCredentials?.page_id ? String(metaCredentials.page_id).trim() : "";

    if (metaAccessToken && metaPageId) {
      try {
        const metaRes = await syncMetaLeadsDetailed(companyId, location_id);
        syncResults.meta = metaRes.total_inserted;
        totalSynced += syncResults.meta;
      } catch (err) {
        console.error("Error syncing Meta leads:", err);
        syncResults.errors.push(`Meta: ${err.message}`);
      }
    }

    // Get Google Ads credentials from database (falls back to env vars)
    const googleCredentials = await getDecryptedCredentials(companyId, "google_ads", location_id);
    const googleDeveloperToken = googleCredentials?.developer_token || process.env.GOOGLE_ADS_DEVELOPER_TOKEN;

    if (googleDeveloperToken) {
      try {
        syncResults.google = await syncGoogleLeads(companyId, googleCredentials, location_id);
        totalSynced += syncResults.google;
      } catch (err) {
        console.error("Error syncing Google leads:", err);
        syncResults.errors.push(`Google: ${err.message}`);
      }
    }

    // If no credentials configured at all
    if (!metaAccessToken && !googleDeveloperToken) {
      return res.status(400).json({
        success: false,
        message: "No integration credentials configured. Please set up Meta or Google Ads credentials in Settings."
      });
    }

    res.json({
      success: true,
      message: `Synced ${totalSynced} leads`,
      synced: totalSynced,
      details: syncResults
    });
  } catch (err) {
    console.error("Error syncing leads:", err);
    res.status(500).json({
      success: false,
      message: "Failed to sync leads",
      error: err.message
    });
  }
};

// 📌 Pull Meta leadgen + page conversations into CRM (used by Leads allotted & Meta dashboard refresh)
exports.syncLeadsFromMeta = async (req, res) => {
  try {
    const companyId = req.user?.companyId ?? req.user?.company_id;
    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "User has no company_id; cannot sync leads.",
      });
    }

    let locationId = req.query.location_id || null;
    if (isFranchiseScoped(req.user)) locationId = req.user.locationId;

    const metaCredentials = await getMetaCredentials(companyId, locationId);
    if (!metaCredentials?.access_token?.trim()) {
      return res.status(400).json({
        success: false,
        message:
          "Meta access token not configured. Add User access token or System access token under Integration Settings.",
      });
    }
    const pageId = metaCredentials?.page_id ? String(metaCredentials.page_id).trim() : "";
    if (!pageId) {
      return res.status(400).json({
        success: false,
        message:
          "Meta Page ID is required to sync (same data as Conversations & Form Leads on the Meta dashboard). Add it under Integration Settings.",
      });
    }

    const result = await syncMetaLeadsDetailed(companyId, locationId);
    res.json({
      success: true,
      message: `Imported ${result.total_inserted} new lead(s) from Meta`,
      fetch_window: result.fetch_window,
      conversations: result.conversations,
      form_leads: result.form_leads,
      strategy_errors: result.strategy_errors,
      total_inserted: result.total_inserted,
    });
  } catch (err) {
    console.error("syncLeadsFromMeta:", err.response?.data || err);
    const metaErr = err.response?.data?.error;
    const msg = metaErr?.message || err.message || "Unknown error";
    const code = metaErr?.code;
    const clientStatus = err.response?.status === 400 || code === 190 || code === 100 ? 400 : 500;
    res.status(clientStatus).json({
      success: false,
      message: "Failed to sync leads from Meta",
      error: msg,
    });
  }
};

// 📌 Assign leads to team members (Tier 1 / 1A: tiers 1,2,3,11; per-lead assignee via `assignments`)
exports.assignLeads = async (req, res) => {
  try {
    const { companyId, userId, tierLevel } = req.user;
    const { leadIds, assigneeId, assignments, comment } = req.body;
    const tier1Like = isTier1LikeOperator(tierLevel);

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

    const assigneesRes = await query(
      `SELECT id, name, tier_level, company_id, status FROM users
       WHERE company_id = $1 AND id = ANY($2::int[])`,
      [companyId, uniqueAssigneeIds]
    );

    if (assigneesRes.error) throw assigneesRes.error;
    const assigneeMap = new Map((assigneesRes.data || []).map((u) => [u.id, u]));
    for (const aid of uniqueAssigneeIds) {
      const u = assigneeMap.get(aid);
      if (!u) {
        return res.status(404).json({ success: false, message: `Assignee not found: ${aid}` });
      }
      if (u.status && u.status !== 'active') {
        return res.status(403).json({ success: false, message: `Assignee is not active: ${aid}` });
      }
      if (!ASSIGNEE_TIER_LEVELS.includes(u.tier_level)) {
        return res.status(403).json({ success: false, message: "Assign only to tier 1, 2, 3, or tier 1A (11)" });
      }
    }

    const leadsParts = ["l.company_id = $1", "l.id = ANY($2::uuid[])"];
    const leadsParams = [companyId, uniqueLeadIds];
    appendSqlLocationScope(leadsParts, leadsParams, req.user, "location_id", "l");
    const { data: leads, error: leadsError } = await query(
      `SELECT l.id, l.status, l.assigned_to ${LEAD_FROM} WHERE ${leadsParts.join(" AND ")}`,
      leadsParams
    );

    if (leadsError) throw leadsError;
    if (!leads || leads.length !== uniqueLeadIds.length) {
      return res.status(404).json({ success: false, message: "Some leads not found or out of scope" });
    }

    const prevIds = [...new Set((leads || []).map((l) => l.assigned_to).filter(Boolean))];
    const prevNameById = new Map();
    if (prevIds.length) {
      const { data: prevUsers } = await query(
        `SELECT id, name FROM users WHERE id = ANY($1::int[])`,
        [prevIds]
      );
      for (const u of prevUsers || []) {
        prevNameById.set(u.id, u.name || `User ${u.id}`);
      }
    }

    const assignerName = req.user.name || `User ${userId}`;
    const assignerTier = tierLevel ?? req.user.tier_level ?? 1;

    for (const l of leads) {
      const ok = tier1Like
        ? !NON_ASSIGNABLE_STATUSES.includes(l.status)
        : ASSIGNABLE_STATUSES_NEW_ONLY.includes(l.status);
      if (!ok) {
        return res.status(400).json({
          success: false,
          message: tier1Like
            ? "Cannot assign converted, lost, or invalid leads"
            : "Only new leads can be assigned",
        });
      }
    }

    const now = new Date().toISOString();
    const historyRows = [];

    for (const l of leads) {
      const targetAssigneeId = leadToAssignee.get(l.id);
      const assigneeUser = assigneeMap.get(targetAssigneeId);
      const assigneeName = assigneeUser?.name || 'Team Member';
      const prevAssigneeId = l.assigned_to ?? null;
      const previous_assignee_name = prevAssigneeId != null ? prevNameById.get(prevAssigneeId) || null : null;
      const updatePayload = {
        assigned_to: targetAssigneeId,
        updated_at: now,
        last_interaction_at: now,
      };
      if (l.status === 'new') updatePayload.status = 'contacted';

      const updateWhereParts = ["id = $1", "company_id = $2"];
      const updateWhereParams = [l.id, companyId];
      appendSqlLocationScope(updateWhereParts, updateWhereParams, req.user);
      const { error: updateError } = await update(
        "leads",
        updatePayload,
        updateWhereParts.join(" AND "),
        updateWhereParams
      );
      if (updateError) throw updateError;

      historyRows.push({
        lead_id: l.id,
        user_id: userId,
        action: 'assignment',
        comment:
          comment ||
          `${assignerName} (Tier ${assignerTier}) assigned this lead to ${assigneeName} (Tier ${assigneeUser.tier_level})`,
        payload: {
          visibility: VISIBILITY_TIER1_ONLY,
          assigner_id: userId,
          assigner_name: assignerName,
          assigner_tier: assignerTier,
          assignee_id: targetAssigneeId,
          assignee_name: assigneeName,
          assignee_tier: assigneeUser.tier_level,
          previous_assignee_id: prevAssigneeId,
          previous_assignee_name,
        },
        created_at: now,
      });
    }

    if (historyRows.length) await insertMany("lead_history", historyRows);

    res.json({
      success: true,
      message: `Updated assignment for ${uniqueLeadIds.length} lead(s)`,
    });
  } catch (err) {
    console.error("Error assigning leads:", err);
    res.status(500).json({
      success: false,
      message: "Failed to assign leads",
      error: err.message
    });
  }
};

// 📌 Update lead status
exports.updateLeadStatus = async (req, res) => {
  try {
    const { companyId, userId, tierLevel } = req.user;
    const { id } = req.params;
    const { status, comment, heat } = req.body;

    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status" });
    }
    if (heat && !VALID_HEATS.includes(heat)) {
      return res.status(400).json({ success: false, message: "Invalid heat value" });
    }

    const { data: lead, error: leadError } = await queryOne(
      `SELECT id, assigned_to, status, mobile FROM leads WHERE id = $1 AND company_id = $2`,
      [id, companyId]
    );

    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

    if (tierLevel > 2 && lead.assigned_to !== userId) {
      return res.status(403).json({ success: false, message: "Not allowed to update this lead" });
    }

    if (status === 'converted') {
      const { data: customer } = await queryOne(
        `SELECT id FROM customers WHERE company_id = $1 AND phone = $2`,
        [companyId, lead.mobile]
      );

      if (!customer) {
        return res.status(400).json({ success: false, message: "No customer found with this mobile" });
      }

      const { data: booking } = await queryOne(
        `SELECT id FROM bookings WHERE company_id = $1 AND contact_id = $2`,
        [companyId, customer.id]
      );

      if (!booking) {
        return res.status(400).json({ success: false, message: "No booking created yet for this customer" });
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
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (updateError) throw updateError;

    await insert("lead_history", {
      lead_id: id,
      user_id: userId,
      action: status ? `status_${status}` : 'updated',
      comment: comment || (status ? `Status updated to ${status}` : 'Lead updated'),
      created_at: new Date().toISOString()
    });

    res.json({ success: true, lead: updatedLead });
  } catch (err) {
    console.error("Error updating lead status:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update lead status",
      error: err.message
    });
  }
};

const VALID_LEAD_CHANNEL_SLUGS = ['messenger', 'instagram', 'lead_form', 'other'];

// 📌 Patch lead fields (phone, email, location, channel, campaign, ad)
exports.updateLead = async (req, res) => {
  try {
    const { companyId, userId, tierLevel } = req.user;
    const { id } = req.params;
    const {
      mobile,
      email,
      location_id,
      lead_channel,
      campaign_name,
      ad_name,
      heat,
      qualification_flag,
      is_crm_active,
    } = req.body;

    const accessParts = ["l.company_id = $1", "l.id = $2"];
    const accessParams = [companyId, id];
    appendSqlLocationScope(accessParts, accessParams, req.user, "location_id", "l");
    const { data: lead, error: leadError } = await queryOne(
      `SELECT l.id, l.assigned_to, l.status, l.meta, l.mobile, l.email, l.location_id, l.lead_channel, l.campaign_name, l.ad_name, l.heat, l.qualification_flag, l.is_crm_active
       ${LEAD_FROM} WHERE ${accessParts.join(" AND ")}`,
      accessParams
    );

    if (leadError || !lead) {
      return res.status(404).json({ success: false, message: "Lead not found" });
    }

    if (tierLevel > 2 && tierLevel !== 11 && lead.assigned_to !== userId) {
      return res.status(403).json({ success: false, message: "Not allowed to update this lead" });
    }

    const before = {
      mobile: lead.mobile,
      email: lead.email,
      location_id: lead.location_id,
      campaign_name: lead.campaign_name,
      ad_name: lead.ad_name,
      lead_channel: lead.lead_channel,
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
    if (lead_channel !== undefined) {
      const slug = String(lead_channel).toLowerCase().trim();
      payload.lead_channel = VALID_LEAD_CHANNEL_SLUGS.includes(slug) ? slug : 'other';
    }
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
    if (lead_channel !== undefined) prevMeta.channel = payload.lead_channel;
    payload.meta = prevMeta;

    const updateWhereParts = ["id = $1", "company_id = $2"];
    const updateWhereParams = [id, companyId];
    appendSqlLocationScope(updateWhereParts, updateWhereParams, req.user);
    const { error: updateError } = await update(
      "leads",
      payload,
      updateWhereParts.join(" AND "),
      updateWhereParams
    );

    if (updateError) throw updateError;

    const { data: updated } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE l.company_id = $1 AND l.id = $2`,
      [companyId, id]
    );

    const actorTier = tierLevel ?? req.user.tier_level ?? 1;
    const actorName = req.user.name || `User ${userId}`;
    const changedFields = collectChangedFieldLabels(before, payload, [
      'mobile',
      'email',
      'location_id',
      'campaign_name',
      'ad_name',
      'lead_channel',
      'heat',
      'qualification_flag',
      'is_crm_active',
    ]);

    if (changedFields.length) {
      await insert("lead_history", {
        lead_id: id,
        user_id: userId,
        action: 'fields_updated',
        comment: `${actorName} (Tier ${actorTier}) edited: ${changedFields.join(', ')}`,
        payload: {
          visibility: VISIBILITY_ALL_TIERS,
          actor_name: actorName,
          actor_tier: actorTier,
          changed_fields: changedFields,
        },
        created_at: new Date().toISOString(),
      });
    }

    res.json({ success: true, lead: decorateLead(updated) });
  } catch (err) {
    console.error("Error updating lead:", err);
    res.status(500).json({
      success: false,
      message: "Failed to update lead",
      error: err.message,
    });
  }
};

// 📌 Create a new lead manually
exports.createLead = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { name, mobile, email, source, service_interest, location_id, service_id, notes, heat } = req.body;

    if (!name && !mobile) {
      return res.status(400).json({ success: false, message: "Name or mobile required" });
    }

    const heatValue = VALID_HEATS.includes(heat) ? heat : 'warm';

    // Franchise scoping: force franchise location_id
    const effectiveLocationId = isFranchiseScoped(req.user) ? req.user.locationId : location_id;

    const now = new Date().toISOString();
    const { data: inserted, error } = await insert("leads", {
      company_id: companyId,
      created_by: userId,
      name,
      mobile,
      email,
      source: source || 'manual',
      service_interest,
      location_id: effectiveLocationId,
      service_id,
      notes,
      heat: heatValue,
      qualification_flag: 'unset',
      is_crm_active: true,
      status: 'new',
      crm_lead_type: 'manual',
      lead_event_at: now,
      created_at: now,
      updated_at: now
    });

    if (error) throw error;

    const { data: insertedWithJoins } = await queryOne(
      `SELECT ${LEAD_SELECT_SQL} ${LEAD_FROM} WHERE l.company_id = $1 AND l.id = $2`,
      [companyId, inserted.id]
    );

    await insert("lead_history", {
      lead_id: inserted.id,
      user_id: userId,
      action: 'created',
      comment: 'Lead created manually',
      created_at: new Date().toISOString()
    });

    res.json({ success: true, lead: decorateLead(insertedWithJoins || inserted) });
  } catch (err) {
    console.error("Error creating lead:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create lead",
      error: err.message
    });
  }
};

// 📌 Get team members for assignment
exports.getTeamMembers = async (req, res) => {
  try {
    const { companyId } = req.user;

    const teamParts = ["company_id = $1", "tier_level = ANY($2::int[])"];
    const teamParams = [companyId, [1, 2, 3, 11]];
    if (isFranchiseScoped(req.user)) {
      teamParams.push(req.user.locationId);
      teamParts.push(`franchise_location_id = $${teamParams.length}`);
    }

    const { data, error } = await query(
      `SELECT id, name, email, tier_level FROM users
       WHERE ${teamParts.join(" AND ")}
       ORDER BY tier_level, name`,
      teamParams
    );

    if (error) throw error;

    res.json({
      success: true,
      count: data.length,
      members: data
    });
  } catch (err) {
    console.error("Error fetching team members:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch team members",
      error: err.message
    });
  }
};

// 📌 Get sales statistics
exports.getStats = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { date_from, date_to } = req.query;

    const statsParts = ["l.company_id = $1"];
    const statsParams = [companyId];
    appendSqlLocationScope(statsParts, statsParams, req.user, "location_id", "l");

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

    res.json({
      success: true,
      stats: {
        total,
        ...stageCounts,
        heatCounts,
        conversionRate
      }
    });
  } catch (err) {
    console.error("Error fetching stats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch stats",
      error: err.message
    });
  }
};

// 📌 Check for conversion (booking with same mobile)
exports.checkConversion = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { mobile } = req.query;

    if (!mobile) {
      return res.status(400).json({ success: false, message: "Mobile is required" });
    }

    const { data: lead } = await queryOne(
      `SELECT id, status, mobile FROM leads
       WHERE company_id = $1 AND mobile = $2 AND status IN ('contacted', 'in_progress', 'qualified')
       ORDER BY created_at DESC
       LIMIT 1`,
      [companyId, mobile]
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
      { status: 'converted', updated_at: new Date().toISOString() },
      "id = $1",
      [lead.id]
    );

    await insert("lead_history", {
      lead_id: lead.id,
      user_id: userId,
      action: 'converted',
      comment: 'Auto-converted via booking mobile match',
      created_at: new Date().toISOString()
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
    res.status(500).json({
      success: false,
      message: "Failed to check conversion",
      error: err.message
    });
  }
};

/** Match active lead by phone (job form / billing UI). */
exports.matchLeadByPhone = async (req, res) => {
  try {
    const { companyId } = req.user;
    const phone = req.query.phone || req.query.mobile;
    if (!phone || !String(phone).trim()) {
      return res.status(400).json({ success: false, message: "phone or mobile query required" });
    }
    const row = await findActiveLeadForPhoneMatch(null, companyId, phone);
    if (!row) {
      return res.json({
        success: true,
        match: false,
        lead: null,
      });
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

/** Conversion performance: mine_only=1 → current user’s assigned leads; mine_only=0 → all assigned leads in company (Tier 1). Optional staff_id (company-wide only) narrows to that assignee. */
exports.getMyLeadPerformance = async (req, res) => {
  try {
    const { companyId, userId } = req.user;
    const { date_from, date_to, mine_only, staff_id: staffIdRaw } = req.query;

    const mineOnly =
      mine_only === "1" || mine_only === "true" || String(mine_only).toLowerCase() === "yes";

    let filterByStaffId = null;
    if (!mineOnly && staffIdRaw != null && String(staffIdRaw).trim() !== "") {
      const sid = parseInt(String(staffIdRaw), 10);
      if (Number.isFinite(sid)) filterByStaffId = sid;
    }

    const perfParts = ["l.company_id = $1"];
    const perfParams = [companyId];
    appendSqlLocationScope(perfParts, perfParams, req.user, "location_id", "l");

    if (mineOnly) {
      perfParams.push(userId);
      perfParts.push(`l.assigned_to = $${perfParams.length}`);
    } else {
      perfParts.push("l.assigned_to IS NOT NULL");
      if (filterByStaffId != null) {
        perfParams.push(filterByStaffId);
        perfParts.push(`l.assigned_to = $${perfParams.length}`);
      }
    }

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
      appendSqlLocationScope(jobParts, jobParams, req.user, "location_id", "j");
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
    let invoiceLocationId = null;
    if (isFranchiseScoped(req.user)) {
      invoiceLocationId = req.user.locationId;
    }
    const upsellOpts = {
      startDate: date_from || null,
      endDate: date_to || null,
      locationId: invoiceLocationId,
      createdByUserId: mineOnly ? userId : filterByStaffId != null ? filterByStaffId : null,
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
        // Legacy fields (same as unified KPIs when range matches)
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

// Helper functions for syncing leads from Meta into `public.leads`
// Uses the same Graph sources as the Meta dashboard (conversations + page leadgen_forms), not GET /act_xxx/leads.

function conversationPlatformToLeadChannel(platform) {
  if (platform === "instagram") return "instagram";
  if (platform === "messenger") return "messenger";
  return "other";
}

async function upsertConversationRowsFromMeta(companyId, locationId, rows) {
  const stats = { inserted: 0, skipped: 0, fetched: Array.isArray(rows) ? rows.length : 0 };
  if (!Array.isArray(rows) || rows.length === 0) return stats;

  for (const row of rows) {
    try {
      if (row?.id == null) {
        stats.skipped += 1;
        continue;
      }
      const externalId = `thread:${row.id}`;
      const { data: existing } = await queryMaybeOne(
        `SELECT id FROM leads WHERE company_id = $1 AND source = 'meta' AND external_id = $2`,
        [companyId, externalId]
      );

      if (existing) {
        stats.skipped += 1;
        continue;
      }

      const lead_channel = conversationPlatformToLeadChannel(row.platform);
      const metaPayload = { ...row, _crm_kind: "chat_thread" };
      const eventAt = row.created_time || new Date().toISOString();

      const { error: insErr } = await insert("leads", {
        company_id: companyId,
        location_id: locationId || null,
        name: row.name || "Chat thread",
        mobile: row.phone || null,
        email: row.email || null,
        source: "meta",
        external_id: externalId,
        meta: metaPayload,
        lead_channel,
        campaign_name: null,
        ad_name: null,
        status: "new",
        heat: "warm",
        crm_lead_type: "chat_thread",
        lead_event_at: eventAt,
        created_at: eventAt,
        updated_at: new Date().toISOString(),
      });

      if (insErr) {
        console.error("Meta conversation lead insert:", insErr);
        stats.skipped += 1;
        continue;
      }
      stats.inserted += 1;
    } catch (e) {
      console.error("Meta conversation row:", e);
      stats.skipped += 1;
    }
  }
  return stats;
}

async function upsertFormRowsFromMeta(companyId, locationId, rows) {
  const stats = { inserted: 0, skipped: 0, fetched: Array.isArray(rows) ? rows.length : 0 };
  if (!Array.isArray(rows) || rows.length === 0) return stats;

  for (const row of rows) {
    try {
      if (row?.id == null) {
        stats.skipped += 1;
        continue;
      }
      const externalId = String(row.id);
      const { data: existing } = await queryMaybeOne(
        `SELECT id FROM leads WHERE company_id = $1 AND source = 'meta' AND external_id = $2`,
        [companyId, externalId]
      );

      if (existing) {
        stats.skipped += 1;
        continue;
      }

      const name = row.name || `Lead ${row.id}`;
      const mobile = row.phone || null;
      const email = row.email || null;
      const lead_channel = "lead_form";
      const campaign_name = row.campaign_name || null;
      const ad_name = row.ad_name || null;
      const metaPayload = { ...row, _crm_kind: "lead_form" };
      const eventAt = row.created_time || new Date().toISOString();

      const { error: insErr } = await insert("leads", {
        company_id: companyId,
        location_id: locationId || null,
        name,
        mobile,
        email,
        source: "meta",
        external_id: externalId,
        meta: metaPayload,
        lead_channel,
        campaign_name,
        ad_name,
        status: "new",
        heat: "warm",
        crm_lead_type: "lead_form",
        lead_event_at: eventAt,
        created_at: eventAt,
        updated_at: new Date().toISOString(),
      });

      if (insErr) {
        console.error("Meta form lead insert:", insErr);
        stats.skipped += 1;
        continue;
      }
      stats.inserted += 1;
    } catch (e) {
      console.error("Meta form lead row:", e);
      stats.skipped += 1;
    }
  }
  return stats;
}

async function syncMetaLeadsDetailed(companyId, locationId = null) {
  const creds = await getMetaCredentials(companyId, locationId);
  const token = (creds?.access_token || "").trim();
  const pageId = creds?.page_id ? String(creds.page_id).trim() : "";
  if (!token || !pageId) {
    return {
      conversations: { inserted: 0, skipped: 0, fetched: 0 },
      form_leads: { inserted: 0, skipped: 0, fetched: 0 },
      fetch_window: null,
      strategy_errors: undefined,
      total_inserted: 0,
    };
  }

  const metaController = require("./metaController");
  const bundle = await metaController.fetchLeadsForCrmSync(creds, { days: 30 });

  const convStats = await upsertConversationRowsFromMeta(companyId, locationId, bundle.conversation_leads);
  const formStats = await upsertFormRowsFromMeta(companyId, locationId, bundle.form_leads);

  return {
    conversations: convStats,
    form_leads: formStats,
    fetch_window: { date_from: bundle.date_from, date_to: bundle.date_to },
    strategy_errors: bundle.strategy_errors,
    total_inserted: convStats.inserted + formStats.inserted,
  };
}

// Ensure ad account ID has act_ prefix
function ensureActPrefix(id) {
  if (!id) return null;
  const s = String(id).trim();
  return s.startsWith("act_") ? s : `act_${s}`;
}

const { getMetaCredentialsForCompany } = require("../../utils/metaCredentials");

async function getMetaCredentials(companyId, locationId = null) {
  return getMetaCredentialsForCompany(companyId, locationId);
}

// 📌 Get Meta leads directly from API (no location filter)
exports.getMetaLeads = async (req, res) => {
  try {
    const companyId = req.user?.companyId ?? req.user?.company_id;
    const metaCredentials = await getMetaCredentials(companyId, null);
    const accessToken = metaCredentials?.access_token;
    let adAccountId = metaCredentials?.ad_account_id;
    adAccountId = ensureActPrefix(adAccountId);

    if (!accessToken || !adAccountId) {
      return res.status(400).json({
        success: false,
        message: "Meta credentials not configured. Add access token and Ad Account ID under Integration Settings."
      });
    }

    const response = await axios.get(
      `https://graph.facebook.com/v18.0/${adAccountId}/leads`,
      {
        params: {
          access_token: accessToken,
          fields: "id,created_time,field_data,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name"
        },
        timeout: 30000
      }
    );

    const rawLeads = response.data.data || [];
    const leads = rawLeads.map((metaLead) => {
      const fieldData = {};
      metaLead.field_data?.forEach((field) => {
        fieldData[field.name] = field.values?.[0] || null;
      });
      return {
        id: metaLead.id,
        created_time: metaLead.created_time,
        name: fieldData.full_name || fieldData.name || "Unknown",
        phone: fieldData.phone_number || fieldData.phone || null,
        email: fieldData.email || null,
        ad_name: metaLead.ad_name,
        campaign_name: metaLead.campaign_name,
        adset_name: metaLead.adset_name,
        field_data: fieldData,
        meta: metaLead
      };
    });

    res.json({
      success: true,
      count: leads.length,
      leads,
      source: "meta_api"
    });
  } catch (err) {
    const metaError = err.response?.data?.error;
    const msg = metaError?.message || err.message;
    const code = metaError?.code;
    console.error("Error fetching Meta leads:", err.response?.data || err.message);

    // Meta API errors (invalid token, permission, etc.) - return 400 so frontend can show message
    if (err.response?.status === 400 || code === 190 || code === 100) {
      return res.status(400).json({
        success: false,
        message: "Meta API error",
        error: msg
      });
    }
    return res.status(500).json({
      success: false,
      message: "Failed to fetch Meta leads",
      error: msg
    });
  }
};

// 📌 Get Meta ad insights (Reach, Results by platform)
exports.getMetaInsights = async (req, res) => {
  try {
    const companyId = req.user?.companyId ?? req.user?.company_id;
    const { date_preset = "last_7d" } = req.query;
    const metaCredentials = await getMetaCredentials(companyId, null);
    const accessToken = metaCredentials?.access_token;
    let adAccountId = metaCredentials?.ad_account_id;
    adAccountId = ensureActPrefix(adAccountId);

    if (!accessToken || !adAccountId) {
      return res.status(400).json({
        success: false,
        message: "Meta credentials not configured. Add access token and Ad Account ID under Integration Settings."
      });
    }

    const [platformRes, totalsRes] = await Promise.all([
      axios.get(`https://graph.facebook.com/v18.0/${adAccountId}/insights`, {
        params: {
          access_token: accessToken,
          fields: "reach,impressions,clicks,spend,actions",
          breakdowns: "publisher_platform",
          date_preset,
          level: "account"
        },
        timeout: 30000
      }),
      axios.get(`https://graph.facebook.com/v18.0/${adAccountId}/insights`, {
        params: {
          access_token: accessToken,
          fields: "reach,impressions,clicks,spend,actions",
          date_preset,
          level: "account"
        },
        timeout: 30000
      })
    ]);

    const rawInsights = platformRes.data.data || [];
    const totalsData = totalsRes.data.data?.[0] || {};
    const totalActions = totalsData.actions || [];
    const leadAction = totalActions.find((a) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped");

    const byPlatform = rawInsights.map((row) => {
      const actions = row.actions || [];
      const la = actions.find((a) => a.action_type === "lead" || a.action_type === "onsite_conversion.lead_grouped");
      const results = la ? parseInt(la.value || "0", 10) : 0;
      return {
        publisher_platform: row.publisher_platform || "unknown",
        reach: parseInt(row.reach || "0", 10),
        impressions: parseInt(row.impressions || "0", 10),
        clicks: parseInt(row.clicks || "0", 10),
        spend: parseFloat(row.spend || "0") || 0,
        results
      };
    });

    const totals = {
      reach: parseInt(totalsData.reach || "0", 10),
      impressions: parseInt(totalsData.impressions || "0", 10),
      clicks: parseInt(totalsData.clicks || "0", 10),
      spend: parseFloat(totalsData.spend || "0") || 0,
      results: leadAction ? parseInt(leadAction.value || "0", 10) : 0
    };

    res.json({
      success: true,
      date_preset,
      by_platform: byPlatform,
      totals,
      source: "meta_api"
    });
  } catch (err) {
    const metaError = err.response?.data?.error;
    const msg = metaError?.message || err.message;
    const code = metaError?.code;
    console.error("Error fetching Meta insights:", err.response?.data || err.message);

    if (err.response?.status === 400 || code === 190 || code === 100) {
      return res.status(400).json({
        success: false,
        message: "Meta API error",
        error: msg
      });
    }
    return res.status(500).json({
      success: false,
      message: "Failed to fetch Meta insights",
      error: msg
    });
  }
};

// 📌 Test Meta integration credentials (simple connection check)
exports.testMetaConnection = async (req, res) => {
  try {
    const companyId = req.user?.companyId ?? req.user?.company_id;
    const metaCredentials = await getMetaCredentials(companyId, null);
    const accessToken = metaCredentials?.access_token;
    let adAccountId = metaCredentials?.ad_account_id;
    adAccountId = ensureActPrefix(adAccountId);

    if (!accessToken || !adAccountId) {
      return res.status(400).json({
        success: false,
        message: "Meta credentials not configured. Add access token and Ad Account ID under Integration Settings.",
        details: {
          has_access_token: !!accessToken,
          has_ad_account_id: !!metaCredentials?.ad_account_id
        }
      });
    }

    const response = await axios.get(
      `https://graph.facebook.com/v18.0/${adAccountId}`,
      {
        params: {
          access_token: accessToken,
          fields: "id,account_id,name,account_status,currency,timezone_name,owner,amount_spent"
        },
        timeout: 15000
      }
    );

    return res.json({
      success: true,
      message: "Meta connection successful",
      credentials: {
        ad_account_id: adAccountId,
        access_token_present: true
      },
      account: response.data
    });
  } catch (err) {
    const metaError = err.response?.data?.error;
    const msg = metaError?.message || err.message;
    const code = metaError?.code;
    console.error("Error testing Meta connection:", err.response?.data || err.message);

    if (err.response?.status === 400 || err.response?.status === 401 || code === 190 || code === 100) {
      return res.status(400).json({
        success: false,
        message: "Meta API error",
        error: msg,
        code
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to test Meta connection",
      error: msg
    });
  }
};

async function syncGoogleLeads(companyId, credentials, locationId = null) {
  try {
    if (!credentials) {
      console.log("Google Ads credentials not configured");
      return 0;
    }

    // Google Ads API integration would go here
    // This requires OAuth2 flow and Google Ads API client library
    // For now, log that credentials are configured
    console.log("Google Ads sync - credentials configured, API integration pending");
    
    // Placeholder for future Google Ads API implementation
    // const { GoogleAdsApi } = require('google-ads-api');
    // const client = new GoogleAdsApi({
    //   client_id: credentials.client_id,
    //   client_secret: credentials.client_secret,
    //   developer_token: credentials.developer_token
    // });
    // const customer = client.Customer({
    //   customer_id: credentials.customer_id,
    //   refresh_token: credentials.refresh_token
    // });
    
    return 0;
  } catch (err) {
    console.error("Error syncing Google leads:", err);
    throw err;
  }
}
