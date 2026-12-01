/**
 * 🔔 Notification Helper Service
 * Creates notifications for various events across the CRM system
 * Notifications are automatically cleaned up after 2 days
 */

const {
  query,
  queryOne,
  insert,
  insertMany,
  update,
  remove,
  upsert,
  isTransientPgError,
} = require("./pg");
const {
  tierLevelToWebPrefix,
  resolveNotificationActionLink,
} = require("./tierWebPath");
const { sendPushToUser, sendPushToUsers } = require("./webPushHelper");

function formatNotificationTypeForPush(type) {
  if (!type || typeof type !== "string") return "Notification";
  return type
    .split("_")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

function transientSchedulerFailure(label, err) {
  if (isTransientPgError(err)) {
    return {
      success: false,
      transient: true,
      error: err.message || String(err),
    };
  }
  console.error(label, err);
  return { success: false, error: err.message || String(err) };
}

// Notification Types
const NOTIFICATION_TYPES = {
  // Jobs & Bookings
  NEW_BOOKING: "new_booking",
  JOB_CREATED: "job_created",
  JOB_ASSIGNED: "job_assigned",
  JOB_ASSIGNED_GROUP: "job_assigned_group",
  STEP_ASSIGNED: "step_assigned",
  /** Service step timer was started (e.g. by Tier 4/5 for assignees); notifies assigned staff / group */
  STEP_STARTED_FOR_ASSIGNEES: "step_started_for_assignees",
  STEP_ASSIGNED_GROUP: "step_assigned_group",
  NEXT_STEP_READY: "next_step_ready",
  /** Tier 1–3 edited job: assignee removed from a workflow step */
  STEP_REPLACED_ON_JOB_EDIT: "step_replaced_on_job_edit",
  /** Tier 1–3 edited job: assignee added to a workflow step */
  STEP_ASSIGNED_ON_JOB_EDIT: "step_assigned_on_job_edit",
  /** @deprecated Legacy type; prefer STEP_REPLACED / STEP_ASSIGNED */
  STEP_REASSIGNED_ON_JOB_EDIT: "step_reassigned_on_job_edit",
  JOB_STARTED: "job_started",
  JOB_COMPLETED: "job_completed",
  JOB_DELAYED: "job_delayed",
  /** Job marked high priority (workflow / job edit) */
  JOB_MARKED_PRIORITY: "job_marked_priority",
  VEHICLE_READY: "vehicle_ready",
  /** Pickup / payment workflow step completed (keys handoff, payment closed) */
  CUSTOMER_HANDOFF_COMPLETE: "customer_handoff_complete",
  MID_SERVICE_INSPECTION: "mid_service_inspection",
  JOB_READY_FOR_BILLING: "job_ready_for_billing",
  /** Requested delivery approaching (3h / 2h / 1h before) — tiers 1–5 */
  REQUESTED_DELIVERY_REMINDER: "requested_delivery_reminder",

  // Job Media Alerts
  MISSING_PRE_JOB_IMAGES: "missing_pre_job_images",
  MISSING_POST_JOB_IMAGES: "missing_post_job_images",

  // Inventory
  LOW_STOCK: "low_stock",
  STOCK_REORDER: "stock_reorder",
  PO_CREATED: "po_created",
  PO_APPROVAL_NEEDED: "po_approval_needed",
  PO_APPROVED: "po_approved",
  PO_FINALIZED: "po_finalized",
  STOCK_TRANSFER_REQUEST: "stock_transfer_request",
  STOCK_TRANSFER_APPROVED: "stock_transfer_approved",
  STOCK_RECEIVED: "stock_received",
  STOCK_ADDON: "stock_addon",

  // Staff & HR
  STAFF_CREATED: "staff_created",
  STAFF_APPROVAL_NEEDED: "staff_approval_needed",
  STAFF_APPROVED: "staff_approved",
  STAFF_ATTENDANCE: "staff_attendance",
  /** Tier 3–5 self check-out day rating ≤ 3; alerts Tier 1 & 2 */
  ATTENDANCE_LOW_DAY_RATING: "attendance_low_day_rating",
  ATTENDANCE_APPROVED: "attendance_approved",
  ATTENDANCE_REJECTED: "attendance_rejected",
  ATTENDANCE_MARKED: "attendance_marked",
  LEAVE_SUBMITTED: "leave_submitted",
  LEAVE_DECISION: "leave_decision",
  EXPERTISE_ADDED: "expertise_added",

  // Finance
  PAYMENT_RECEIVED: "payment_received",
  INVOICE_CREATED: "invoice_created",
  INVOICE_OVERDUE: "invoice_overdue",
  CUSTOMER_PAYMENT_DUE: "customer_payment_due",
  /** Job refund processed — notify Tier 1, 1A, 2, 3 */
  REFUND_PROCESSED: "refund_processed",

  // System
  SYSTEM_ALERT: "system_alert",
  PASSWORD_CHANGED: "password_changed",
  NEW_CUSTOMER: "new_customer",
  CUSTOMER_UPDATED: "customer_updated",

  // Offers
  OFFER_REWARDED: "offer_rewarded",

  // Sales / leads
  LEAD_FOLLOWUP_SCHEDULED: "lead_followup_scheduled",
  LEAD_FOLLOWUP_REMINDER: "lead_followup_reminder",

  // ============================================
  // NEW NOTIFICATION TYPES (per spec)
  // ============================================

  // Daily Operations
  OPENING_SHEET_REMINDER: "opening_sheet_reminder",
  CLOSING_SHEET_REMINDER: "closing_sheet_reminder",
  CLOCK_IN: "clock_in",
  CLOCK_OUT: "clock_out",
  LATE_ARRIVAL: "late_arrival",
  CONSECUTIVE_DAYS_WORKED: "consecutive_days_worked",
  SCHEDULE_EXPIRING: "schedule_expiring",
  /** Staff member's work schedule was assigned / updated / cleared */
  STAFF_SCHEDULE_UPDATED: "staff_schedule_updated",

  // Reviews & Quality
  LOW_REVIEW_ALERT: "low_review_alert",
  WASHROOM_CLEANLINESS: "washroom_cleanliness",
  TRAVEL_PATH_CHECK: "travel_path_check",
  YELLOW_TOWELS_EXPIRY: "yellow_towels_expiry",

  // Vendor & Payments
  VENDOR_PAYMENT_DUE: "vendor_payment_due",

  // Maintenance Reminders (Customer Services)
  PPF_MAINTENANCE_DUE: "ppf_maintenance_due",
  CERAMIC_COATING_DUE: "ceramic_coating_due",

  // Service Time Escalations
  SERVICE_TIME_EXCEEDED_5MIN: "service_time_exceeded_5min",
  SERVICE_TIME_EXCEEDED_10MIN: "service_time_exceeded_10min",
  SERVICE_TIME_EXCEEDED_15MIN: "service_time_exceeded_15min",

  // Stock & Cash Management
  STOCK_MISMATCH: "stock_mismatch",
  CASH_DISCREPANCY: "cash_discrepancy",
  CASH_SKIM_ALERT: "cash_skim_alert",

  // Equipment & Maintenance
  ELECTRICAL_MAINTENANCE_DUE: "electrical_maintenance_due",
};

// Severity levels
const SEVERITY = {
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high",
  CRITICAL: "critical",
};

async function fetchStepAssignmentWithGroupLinks(whereClause, params) {
  const { data } = await queryOne(
    `SELECT jsa.id, jsa.assigned_staff_id,
      COALESCE(
        (SELECT json_agg(json_build_object('staff_group_id', jsga.staff_group_id))
         FROM job_step_group_assignments jsga
         WHERE jsga.job_step_assignment_id = jsa.id),
        '[]'::json
      ) AS job_step_group_assignments
     FROM job_step_assignments jsa
     WHERE ${whereClause}
     LIMIT 1`,
    params
  );
  return data;
}

function mapGroupMembersRows(rows) {
  return (rows || []).map((r) => ({
    staff_id: r.staff_id,
    staff: r.staff_user_id != null ? { user_id: r.staff_user_id } : null,
  }));
}

/**
 * Parse jobs.vehicle string (e.g. "Lambo SVJ (QWE-123 - 2024)") into plate + model.
 */
function parseVehicleInfo(vehicleInfo) {
  const raw = (vehicleInfo && String(vehicleInfo).trim()) || "";
  if (!raw) return { plate: null, model: null };

  const parenMatch = raw.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (parenMatch) {
    const model = parenMatch[1].trim();
    const inner = parenMatch[2].trim();
    const yearMatch = inner.match(/^(.+?)\s*-\s*(\d{4})\s*$/);
    const plate = yearMatch ? yearMatch[1].trim() : inner;
    return { plate: plate || null, model: model || null };
  }

  return { plate: null, model: raw };
}

/**
 * Format job notifications as "Plate Model [JOB-CODE]" (car number + model, job ID in brackets).
 */
function formatJobVehicleLabel(jobCode, vehicleInfo, jobId = null) {
  const code =
    jobCode != null && String(jobCode).trim()
      ? String(jobCode).trim()
      : jobId != null
        ? `#${jobId}`
        : null;

  const { plate, model } = parseVehicleInfo(vehicleInfo);
  const plateStr = plate?.trim() || null;
  const modelStr = model?.trim() || null;
  const fallbackVehicle = (vehicleInfo && String(vehicleInfo).trim()) || null;

  let vehiclePart;
  if (plateStr && modelStr) {
    vehiclePart = `${plateStr} ${modelStr}`;
  } else if (plateStr) {
    vehiclePart = plateStr;
  } else if (modelStr) {
    vehiclePart = modelStr;
  } else {
    vehiclePart = fallbackVehicle || "Vehicle";
  }

  return code ? `${vehiclePart} [${code}]` : vehiclePart;
}

/**
 * Resolve plate/model label from params or jobs table when vehicle string is not passed.
 */
async function resolveJobVehicleLabel(jobId, jobCode = null, vehicleInfo = null, companyId = null) {
  if (vehicleInfo) {
    return formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  }
  if (jobId) {
    let sql = `SELECT job_code, vehicle FROM jobs WHERE id = $1`;
    const params = [jobId];
    if (companyId) {
      sql += ` AND company_id = $2`;
      params.push(companyId);
    }
    sql += ` LIMIT 1`;
    const { data } = await queryOne(sql, params);
    if (data) {
      return formatJobVehicleLabel(data.job_code || jobCode, data.vehicle, jobId);
    }
  }
  return formatJobVehicleLabel(jobCode, null, jobId);
}

/**
 * Create a notification
 * @param {Object} options - Notification options
 * @param {string} options.companyId - Company UUID
 * @param {string} options.locationId - Location UUID (optional)
 * @param {number} options.userId - Target user ID (optional, null for broadcast)
 * @param {number[]} options.targetTierLevels - Array of tier levels that should see this (e.g., [1, 2])
 * @param {string} options.type - Notification type from NOTIFICATION_TYPES
 * @param {string} options.message - Notification message
 * @param {string} options.severity - Severity level from SEVERITY
 * @param {string} options.actionLink - Link to navigate to on click (optional)
 * @param {number} options.jobId - Related job ID (optional)
 * @returns {Object} Created notification or error
 */
async function createNotification(options) {
  try {
    const {
      companyId,
      locationId = null,
      userId = null,
      targetTierLevels = null,
      type,
      message,
      severity = SEVERITY.MEDIUM,
      actionLink = null,
      jobId = null,
    } = options;

    if (!companyId || !type || !message) {
      throw new Error("companyId, type, and message are required");
    }

    // For STAFF_ATTENDANCE notifications, check if one already exists for today to prevent duplicates
    if (type === NOTIFICATION_TYPES.STAFF_ATTENDANCE && userId) {
      const today = new Date().toISOString().split('T')[0];
      const todayStart = new Date(today + 'T00:00:00.000Z').toISOString();
      const todayEnd = new Date(today + 'T23:59:59.999Z').toISOString();

      const { data: existingNotification } = await queryOne(
        `SELECT id FROM notifications
         WHERE company_id = $1 AND user_id = $2 AND type = $3
           AND created_at >= $4 AND created_at <= $5
         LIMIT 1`,
        [companyId, userId, NOTIFICATION_TYPES.STAFF_ATTENDANCE, todayStart, todayEnd]
      );

      if (existingNotification) {
        // Notification already exists for today, return success without creating duplicate
        console.log(`Attendance notification already exists for user ${userId} today, skipping duplicate creation`);
        return { success: true, notification: existingNotification, duplicate: true };
      }
    }

    // Broadcast to tiers: one row per user (reliable delivery). Avoid user_id:null rows.
    if (
      userId == null &&
      Array.isArray(targetTierLevels) &&
      targetTierLevels.length > 0
    ) {
      return broadcastToTiers({
        companyId,
        locationId,
        targetTierLevels,
        type,
        message,
        severity,
        actionLink,
        jobId,
      });
    }

    if (userId == null) {
      console.warn(
        "createNotification: missing userId and targetTierLevels — notification would reach no one",
        { type, message }
      );
      return {
        success: false,
        error: "targetTierLevels or userId is required",
      };
    }

    // Generate time display text
    const timeDisplay = getRelativeTimeDisplay(new Date());

    let resolvedActionLink = actionLink;
    if (actionLink && userId) {
      const { data: targetUser } = await queryOne(
        `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
        [userId]
      );
      if (targetUser?.tier_level != null) {
        resolvedActionLink = resolveNotificationActionLink(actionLink, targetUser.tier_level);
      }
    }

    const { data: notification, error } = await insert("notifications", {
        company_id: companyId,
        location_id: locationId,
        user_id: userId,
        target_tier_levels: targetTierLevels,
        type,
        message,
        severity,
        action_link: resolvedActionLink,
        job_id: jobId,
        time_display: timeDisplay,
        is_read: false,
        created_at: new Date().toISOString(),
      });

    if (error) {
      console.error("Error creating notification:", error);
      throw error;
    }

    // Send Web Push notification (fire-and-forget)
    void sendPushToUser(userId, {
      title: formatNotificationTypeForPush(type),
      body: message,
      tag: `crm-notif-${notification.id}`,
      url: resolvedActionLink || "/notifications",
    });

    return { success: true, notification };
  } catch (err) {
    console.error("createNotification error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Collect notification recipients with their tier_level for per-user action links.
 */
async function collectTierRecipients(companyId, locationId, targetTierLevels, locationScopedOnly = false) {
  const recipientMap = new Map();

  if (locationId && targetTierLevels && targetTierLevels.length > 0) {
    const { data: staffAtLocation, error: staffError } = await query(
      `SELECT user_id, tier_level FROM staff
       WHERE company_id = $1 AND location_id = $2
         AND tier_level = ANY($3::int[]) AND user_id IS NOT NULL`,
      [companyId, locationId, targetTierLevels]
    );

    if (staffError) {
      console.error("collectTierRecipients: staff", staffError);
      return { success: false, error: staffError.message, recipients: [] };
    }

    for (const row of staffAtLocation || []) {
      if (row.user_id) recipientMap.set(row.user_id, row.tier_level);
    }

    const upperTiers = targetTierLevels.filter((t) => t <= 2 || t === 11);
    if (!locationScopedOnly && upperTiers.length > 0) {
      const { data: upperUsers, error: upperError } = await query(
        `SELECT id, tier_level FROM users
         WHERE company_id = $1 AND tier_level = ANY($2::int[])`,
        [companyId, upperTiers]
      );

      if (!upperError && upperUsers) {
        for (const u of upperUsers) {
          if (!recipientMap.has(u.id)) recipientMap.set(u.id, u.tier_level);
        }
      }
    }
  } else {
    let userSql = `SELECT id, tier_level FROM users WHERE company_id = $1`;
    const userParams = [companyId];
    if (targetTierLevels && targetTierLevels.length > 0) {
      userSql += ` AND tier_level = ANY($2::int[])`;
      userParams.push(targetTierLevels);
    }
    const { data, error } = await query(userSql, userParams);
    if (error) {
      console.error("collectTierRecipients: users", error);
      return { success: false, error: error.message, recipients: [] };
    }
    for (const u of data || []) {
      recipientMap.set(u.id, u.tier_level);
    }
  }

  const recipients = [...recipientMap.entries()].map(([id, tier_level]) => ({ id, tier_level }));
  return { success: true, recipients };
}

/**
 * Broadcast notification to multiple users based on tier levels
 * When locationId is provided, uses staff table to only notify users at that location
 */
async function broadcastToTiers(options) {
  const {
    companyId,
    locationId,
    targetTierLevels,
    message,
    type,
    locationScopedOnly = false,
  } = options;

  try {
    const collected = await collectTierRecipients(
      companyId,
      locationId,
      targetTierLevels,
      locationScopedOnly
    );
    if (!collected.success) return { success: false, error: collected.error };
    const recipients = collected.recipients;

    if (recipients.length === 0) {
      return { success: true, count: 0 };
    }

    const notificationsToInsert = recipients.map((r) => ({
      company_id: companyId,
      location_id: locationId,
      user_id: r.id,
      target_tier_levels: targetTierLevels,
      type: options.type,
      message: options.message,
      severity: options.severity || SEVERITY.MEDIUM,
      action_link: options.actionLink
        ? resolveNotificationActionLink(options.actionLink, r.tier_level)
        : null,
      job_id: options.jobId || null,
      time_display: getRelativeTimeDisplay(new Date()),
      is_read: false,
      created_at: new Date().toISOString(),
    }));

    const { data: inserted, error: insertError } = await insertMany("notifications", notificationsToInsert);

    if (insertError) {
      console.error("broadcastToTiers: Error bulk inserting", insertError);
      throw insertError;
    }

    // Send Web Push notifications to all recipients (fire-and-forget)
    const userIds = recipients.map((r) => r.id);
    void sendPushToUsers(userIds, {
      title: formatNotificationTypeForPush(type),
      body: message,
      tag: `crm-notif-broadcast-${Date.now()}`,
      url: options.actionLink || "/notifications",
    });

    return { success: true, count: inserted ? inserted.length : 0 };

  } catch (err) {
    console.error("broadcastToTiers error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify a single user or all users at target tier levels (per-user rows).
 * Prefer this over raw notifications.insert with user_id: null broadcast rows.
 */
async function notifyTierAudience(options) {
  const {
    companyId,
    locationId = null,
    targetTierLevels = null,
    message,
    type = NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
    severity = SEVERITY.MEDIUM,
    actionLink = null,
    locationScopedOnly = false,
    userId = null,
    jobId = null,
  } = options;

  if (!companyId || !message) {
    return { success: false, error: "companyId and message are required" };
  }

  if (userId != null) {
    return createNotification({
      companyId,
      locationId,
      userId,
      targetTierLevels: null,
      type,
      message,
      severity,
      actionLink,
      jobId,
    });
  }

  if (!targetTierLevels || targetTierLevels.length === 0) {
    return { success: false, error: "targetTierLevels or userId is required" };
  }

  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels,
    type,
    message,
    severity,
    actionLink,
    locationScopedOnly,
    jobId,
  });
}

/**
 * Broadcast to tiers with a per-recipient action link to their tier's Jobs page (job deep link).
 * Tier 3 (front desk) and others each get /tierN/jobs?jobId=… instead of a single /tier1/jobs link.
 */
async function broadcastToTiersWithPerUserJobLink(options) {
  const {
    companyId,
    locationId,
    targetTierLevels,
    type,
    message,
    severity = SEVERITY.MEDIUM,
    jobId,
    /** Optional extra query string (without leading &), e.g. delayRequestId=<uuid> */
    linkQueryExtra,
  } = options;

  const pathForTier = tierLevelToWebPrefix;

  try {
    const collected = await collectTierRecipients(companyId, locationId, targetTierLevels);
    if (!collected.success) return { success: false, error: collected.error };
    const recipients = collected.recipients.map((r) => ({ id: r.id, tier_level: r.tier_level }));
    if (recipients.length === 0) {
      return { success: true, count: 0 };
    }

    const notificationsToInsert = recipients.map((r) => ({
      company_id: companyId,
      location_id: locationId,
      user_id: r.id,
      target_tier_levels: targetTierLevels,
      type,
      message,
      severity,
      action_link: jobId
        ? `/${pathForTier(r.tier_level)}/jobs?jobId=${jobId}${linkQueryExtra ? `&${linkQueryExtra}` : ""}`
        : `/${pathForTier(r.tier_level)}/jobs`,
      job_id: jobId,
      time_display: getRelativeTimeDisplay(new Date()),
      is_read: false,
      created_at: new Date().toISOString(),
    }));

    const bulkInsertResult = await insertMany("notifications", notificationsToInsert);
    const { error: insertError } = bulkInsertResult;
    if (insertError) {
      console.error("broadcastToTiersWithPerUserJobLink: insert", insertError);
      throw insertError;
    }

    return { success: true, count: recipients.length };
  } catch (err) {
    console.error("broadcastToTiersWithPerUserJobLink error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify Tier 1, 1A, 2, and 3 company-wide when a job refund is processed.
 * Excludes the user who processed the refund. Message includes actor, amount, and reason.
 */
async function notifyJobRefundProcessed({
  companyId,
  locationId,
  jobId,
  jobCode,
  customerName,
  refundAmount,
  refundReason,
  refundedByUserId,
}) {
  const targetTierLevels = [1, 2, 3, 11];

  let refundedByDisplayName = "Staff";
  let actorTierLevel = null;
  if (refundedByUserId) {
    const { data: actor } = await queryOne(
      `SELECT first_name, last_name, tier_level FROM users WHERE id = $1 LIMIT 1`,
      [refundedByUserId]
    );
    if (actor) {
      refundedByDisplayName =
        [actor.first_name, actor.last_name].filter(Boolean).join(" ").trim() ||
        `User #${refundedByUserId}`;
      actorTierLevel = actor.tier_level;
    }
  }

  const tierLabel =
    actorTierLevel === 11
      ? "Tier 1A"
      : actorTierLevel != null
        ? `Tier ${actorTierLevel}`
        : "User";

  const amountLabel =
    typeof refundAmount === "number"
      ? refundAmount.toLocaleString(undefined, {
          maximumFractionDigits: 2,
        })
      : String(refundAmount ?? "");
  const reasonText =
    refundReason && String(refundReason).trim()
      ? String(refundReason).trim()
      : "(none provided)";

  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  const message = `Refund of ${amountLabel} for ${jobLabel} (${customerName || "Customer"}) processed by ${refundedByDisplayName} (${tierLabel}). Reason: ${reasonText}`;

  const { data: usersRows, error } = await query(
    `SELECT id, tier_level FROM users WHERE company_id = $1 AND tier_level = ANY($2::int[])`,
    [companyId, targetTierLevels]
  );

  if (error) {
    console.error("notifyJobRefundProcessed: users", error);
    return { success: false, error: error.message };
  }

  const pathForTier = (tl) => {
    if (tl === 11) return "tier1a";
    if (tl === 1) return "tier1";
    const n = Number(tl);
    if (Number.isFinite(n) && n > 0) return `tier${n}`;
    return "tier1";
  };

  const recipients = (usersRows || []).filter(
    (u) =>
      refundedByUserId == null ||
      String(u.id) !== String(refundedByUserId)
  );
  if (recipients.length === 0) {
    return { success: true, count: 0 };
  }

  const notificationsToInsert = recipients.map((r) => ({
    company_id: companyId,
    location_id: locationId || null,
    user_id: r.id,
    target_tier_levels: targetTierLevels,
    type: NOTIFICATION_TYPES.REFUND_PROCESSED,
    message,
    severity: SEVERITY.HIGH,
    action_link: jobId
      ? `/${pathForTier(r.tier_level)}/jobs?jobId=${jobId}`
      : `/${pathForTier(r.tier_level)}/billing`,
    job_id: jobId,
    time_display: getRelativeTimeDisplay(new Date()),
    is_read: false,
    created_at: new Date().toISOString(),
  }));

  const refundInsertResult = await insertMany("notifications", notificationsToInsert);
  const { error: insertError } = refundInsertResult;

  if (insertError) {
    console.error("notifyJobRefundProcessed: insert", insertError);
    return { success: false, error: insertError.message };
  }

  return { success: true, count: notificationsToInsert.length };
}

// ============================================
// CONVENIENCE METHODS FOR SPECIFIC EVENTS
// ============================================

/**
 * Notify when a new booking is created
 */
async function notifyNewBooking(companyId, locationId, customerName, serviceName, bookingDate) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.NEW_BOOKING,
    message: `New booking: ${customerName} booked ${serviceName} for ${bookingDate}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/schedule",
  });
}

/**
 * New booking routed to Tier 3 staff at the booking location and Tier 2 company-wide.
 * Uses per-recipient Schedule deep links matching their tier.
 */
async function notifyNewBookingReceivingBranchManagers(companyId, locationId, message, options = {}) {
  const { excludeUserIds = [] } = options;
  const excludeSet = new Set((excludeUserIds || []).filter(Boolean).map((x) => String(x)));
  const targetTierLevels = [2, 3];
  const pathForTierSchedule = (tl) => {
    if (tl === 11) return "tier1a";
    if (tl === 1) return "tier1";
    const n = Number(tl);
    if (Number.isFinite(n) && n > 0) return `tier${n}`;
    return "tier1";
  };

  try {
    const recipientMap = new Map();

    const { data: staffAtLocation, error: staffError } = await query(
      `SELECT user_id, tier_level FROM staff
       WHERE company_id = $1 AND location_id = $2
         AND tier_level = ANY($3::int[]) AND user_id IS NOT NULL`,
      [companyId, locationId, targetTierLevels]
    );

    if (staffError) {
      console.error("notifyNewBookingReceivingBranchManagers: staff", staffError);
      return { success: false, error: staffError.message };
    }

    for (const row of staffAtLocation || []) {
      if (row.user_id && !excludeSet.has(String(row.user_id))) {
        recipientMap.set(row.user_id, row.tier_level);
      }
    }

    const upperTiers = targetTierLevels.filter((t) => t <= 2 || t === 11);
    if (upperTiers.length > 0) {
      const { data: upperUsers, error: upperError } = await query(
        `SELECT id, tier_level FROM users
         WHERE company_id = $1 AND tier_level = ANY($2::int[])`,
        [companyId, upperTiers]
      );

      if (!upperError && upperUsers) {
        for (const u of upperUsers) {
          if (excludeSet.has(String(u.id))) continue;
          if (!recipientMap.has(u.id)) {
            recipientMap.set(u.id, u.tier_level);
          }
        }
      }
    }

    const recipients = [...recipientMap.entries()].map(([id, tier_level]) => ({ id, tier_level }));
    if (recipients.length === 0) {
      return { success: true, count: 0 };
    }

    const notificationsToInsert = recipients.map((r) => ({
      company_id: companyId,
      location_id: locationId,
      user_id: r.id,
      target_tier_levels: targetTierLevels,
      type: NOTIFICATION_TYPES.NEW_BOOKING,
      message,
      severity: SEVERITY.MEDIUM,
      action_link: `/${pathForTierSchedule(r.tier_level)}/schedule`,
      job_id: null,
      time_display: getRelativeTimeDisplay(new Date()),
      is_read: false,
      created_at: new Date().toISOString(),
    }));

    const bulkInsertResult = await insertMany("notifications", notificationsToInsert);
    const { error: insertError } = bulkInsertResult;
    if (insertError) {
      console.error("notifyNewBookingReceivingBranchManagers: insert", insertError);
      throw insertError;
    }

    return { success: true, count: recipients.length };
  } catch (err) {
    console.error("notifyNewBookingReceivingBranchManagers:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify when a job is created
 */
async function notifyJobCreated(companyId, locationId, jobCode, customerName, services, jobId, vehicleInfo = null) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, vehicleInfo, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 8],
    type: NOTIFICATION_TYPES.JOB_CREATED,
    message: `${jobLabel} created for ${customerName}: ${services}`,
    severity: SEVERITY.LOW,
    actionLink: jobId ? `/jobs?jobId=${jobId}` : "/jobs",
    jobId,
  });
}

/**
 * Notify staff when a job is assigned to them
 */
async function notifyJobAssigned(companyId, locationId, userId, jobCode, vehicleInfo, jobId) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  return createNotification({
    companyId,
    locationId,
    userId,
    targetTierLevels: [4, 5],
    type: NOTIFICATION_TYPES.JOB_ASSIGNED,
    message: `${jobLabel} assigned to you`,
    severity: SEVERITY.MEDIUM,
    actionLink: `/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * Notify assigned staff that a job was marked high priority (edit or new high-priority job).
 * Skips the user who made the change when editorUserId is set.
 */
async function notifyStaffJobMarkedPriority({
  companyId,
  locationId,
  jobCode,
  jobId,
  vehicleInfo,
  editorUserId,
  targetUserIds,
}) {
  if (!companyId || !jobCode || !Array.isArray(targetUserIds) || targetUserIds.length === 0) {
    return { success: true, count: 0 };
  }
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  const results = [];
  for (const userId of targetUserIds) {
    const uid = userId != null ? Number(userId) : NaN;
    if (!Number.isInteger(uid)) continue;
    if (editorUserId != null && Number(editorUserId) === uid) continue;
    try {
      const r = await createNotification({
        companyId,
        locationId,
        userId: uid,
        targetTierLevels: [4, 5],
        type: NOTIFICATION_TYPES.JOB_MARKED_PRIORITY,
        message: `Priority: ${jobLabel} is marked HIGH PRIORITY`,
        severity: SEVERITY.HIGH,
        actionLink: `/jobs?jobId=${jobId}`,
        jobId,
      });
      results.push(r);
    } catch (e) {
      console.error("notifyStaffJobMarkedPriority user notification failed:", e);
    }
  }
  return { success: true, count: results.length };
}

/**
 * Notify all members of a group when a job is assigned to the group
 */
async function notifyGroupJobAssigned(companyId, locationId, groupId, groupName, jobCode, vehicleInfo, jobId) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  try {
    // Fetch all staff members in the group
    const { data: groupMemberRows, error } = await query(
      `SELECT sgm.staff_id, s.user_id AS staff_user_id
       FROM staff_group_members sgm
       JOIN staff s ON s.id = sgm.staff_id
       WHERE sgm.group_id = $1`,
      [groupId]
    );
    const groupMembers = mapGroupMembersRows(groupMemberRows);

    if (error) {
      console.error('Error fetching group members:', error);
      return { success: false, error: error.message };
    }

    if (!groupMembers || groupMembers.length === 0) {
      return { success: true, message: 'No members in group' };
    }

    // Create notification for each group member
    const notifications = [];
    for (const member of groupMembers) {
      if (member.staff && member.staff.user_id) {
        const result = await createNotification({
          companyId,
          locationId,
          userId: member.staff.user_id,
          targetTierLevels: [4, 5],
          type: NOTIFICATION_TYPES.JOB_ASSIGNED_GROUP,
          message: `${jobLabel} assigned to your group "${groupName}"`,
          severity: SEVERITY.MEDIUM,
          actionLink: `/jobs?jobId=${jobId}`,
          jobId,
        });
        notifications.push(result);
      }
    }

    return { success: true, notifications, count: notifications.length };
  } catch (err) {
    console.error('Error in notifyGroupJobAssigned:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify staff when a service step is assigned to them
 */
async function notifyStepAssigned(companyId, locationId, userId, jobCode, stepName, serviceName, jobId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  return createNotification({
    companyId,
    locationId,
    userId,
    targetTierLevels: [4, 5],
    type: NOTIFICATION_TYPES.STEP_ASSIGNED,
    message: `Step assigned: "${stepName}" for ${serviceName} on ${jobLabel}`,
    severity: SEVERITY.MEDIUM,
    actionLink: `/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * Notify all members of a group when a service step is assigned to the group
 */
async function notifyGroupStepAssigned(companyId, locationId, groupId, groupName, jobCode, stepName, serviceName, jobId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  try {
    // Fetch all staff members in the group
    const { data: groupMemberRows, error } = await query(
      `SELECT sgm.staff_id, s.user_id AS staff_user_id
       FROM staff_group_members sgm
       JOIN staff s ON s.id = sgm.staff_id
       WHERE sgm.group_id = $1`,
      [groupId]
    );
    const groupMembers = mapGroupMembersRows(groupMemberRows);

    if (error) {
      console.error('Error fetching group members:', error);
      return { success: false, error: error.message };
    }

    if (!groupMembers || groupMembers.length === 0) {
      return { success: true, message: 'No members in group' };
    }

    // Create notification for each group member
    const notifications = [];
    for (const member of groupMembers) {
      if (member.staff && member.staff.user_id) {
        const result = await createNotification({
          companyId,
          locationId,
          userId: member.staff.user_id,
          targetTierLevels: [4, 5],
          type: NOTIFICATION_TYPES.STEP_ASSIGNED_GROUP,
          message: `Step assigned to your group "${groupName}": "${stepName}" for ${serviceName} on ${jobLabel}`,
          severity: SEVERITY.MEDIUM,
          actionLink: `/jobs?jobId=${jobId}`,
          jobId,
        });
        notifications.push(result);
      }
    }

    return { success: true, notifications, count: notifications.length };
  } catch (err) {
    console.error('Error in notifyGroupStepAssigned:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify direct assignee and group members that this job step timer was started (excludes starter).
 */
async function notifyAssigneesStepTimerStartedByLead({
  companyId,
  locationId,
  jobId,
  jobCode,
  stepName,
  serviceName,
  starterStaffId,
  starterUserId,
  jobStepAssignmentId,
}) {
  try {
    if (!companyId || !jobId || !jobStepAssignmentId) return { success: false, skipped: true };

    const { data: starterStaff } = await queryOne(
      `SELECT first_name, last_name FROM staff WHERE id = $1 LIMIT 1`,
      [starterStaffId]
    );
    const starterName = starterStaff
      ? `${starterStaff.first_name || ""} ${starterStaff.last_name || ""}`.trim() || "A team member"
      : "A team member";

    const sn = String(stepName || "Step").trim();
    const svc = String(serviceName || "Service").trim();
    const jc = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);

    const targetUserIds = new Set();

    const { data: assignRow } = await queryOne(
      `SELECT assigned_staff_id FROM job_step_assignments WHERE id = $1 LIMIT 1`,
      [jobStepAssignmentId]
    );

    if (assignRow?.assigned_staff_id) {
      const { data: assigneeStaff } = await queryOne(
        `SELECT user_id FROM staff WHERE id = $1 LIMIT 1`,
        [assignRow.assigned_staff_id]
      );
      if (assigneeStaff?.user_id && assigneeStaff.user_id !== starterUserId) {
        targetUserIds.add(assigneeStaff.user_id);
      }
    }

    const { data: groupLinks } = await query(
      `SELECT staff_group_id FROM job_step_group_assignments WHERE job_step_assignment_id = $1`,
      [jobStepAssignmentId]
    );

    for (const g of groupLinks || []) {
      const { data: memberRows } = await query(
        `SELECT sgm.staff_id, s.user_id AS staff_user_id
         FROM staff_group_members sgm
         JOIN staff s ON s.id = sgm.staff_id
         WHERE sgm.group_id = $1`,
        [g.staff_group_id]
      );
      const members = mapGroupMembersRows(memberRows);

      for (const m of members || []) {
        const uid = m.staff?.user_id;
        if (uid && uid !== starterUserId) targetUserIds.add(uid);
      }
    }

    for (const uid of targetUserIds) {
      const { data: userRow } = await queryOne(
        `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
        [uid]
      );
      const tier = Number(userRow?.tier_level) || 5;
      const tierPath = `tier${tier}`;

      await createNotification({
        companyId,
        locationId,
        userId: uid,
        targetTierLevels: [tier],
        type: NOTIFICATION_TYPES.STEP_STARTED_FOR_ASSIGNEES,
        message: `Your step "${sn}" (${svc}) on ${jc} was started by ${starterName}.`,
        severity: SEVERITY.HIGH,
        actionLink: `/${tierPath}/jobs?jobId=${jobId}`,
        jobId,
      });
    }

    return { success: true, count: targetUserIds.size };
  } catch (err) {
    console.error("notifyAssigneesStepTimerStartedByLead:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify assignee that their workflow step is ready (new job first step, or handoff after a step completes).
 * @param {string} assignedStepName - Step the recipient should work on
 * @param {string} serviceName - Retained for callers; optional for copy
 * @param {string} completedByStaffName - Who finished the prior step (handoff only)
 * @param {object} [handoff] - Optional context
 * @param {boolean} [handoff.isFirstWorkflowStep] - First assignee when the job is created
 * @param {string} [handoff.completedStepName] - Name of the step that was just completed (handoff)
 */
async function notifyNextStepReady(companyId, locationId, nextUserId, jobCode, assignedStepName, serviceName, completedByStaffName, jobId, handoff = {}) {
  const { isFirstWorkflowStep = false, completedStepName = null } = handoff;
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);

  // Fetch user's tier to create correct action link
  const { data: user } = await queryOne(
    `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
    [nextUserId]
  );

  const userTier = user?.tier_level || 5; // Default to tier5 if not found
  const tierPath = `tier${userTier}`;

  let message;
  if (isFirstWorkflowStep) {
    message = `You have been assigned to ${jobLabel}. You are on the first step (${assignedStepName}). Please begin work on it immediately.`;
  } else {
    const prevLabel =
      completedStepName && String(completedStepName).trim() ? completedStepName : 'the previous step';
    message = `You have been assigned to the "${assignedStepName}" step on ${jobLabel}. ${completedByStaffName} has completed the previous step (${prevLabel}). Please start your step immediately.`;
  }

  return createNotification({
    companyId,
    locationId,
    userId: nextUserId,
    targetTierLevels: [userTier], // Use user's actual tier
    type: NOTIFICATION_TYPES.NEXT_STEP_READY,
    message,
    severity: SEVERITY.HIGH,
    actionLink: `/${tierPath}/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * Notify all members of a group when their workflow step is ready (first step or handoff).
 * @param {object} [handoff] - Same as notifyNextStepReady: isFirstWorkflowStep, completedStepName
 */
async function notifyGroupNextStepReady(companyId, locationId, groupId, groupName, jobCode, assignedStepName, serviceName, completedByStaffName, jobId, handoff = {}) {
  const { isFirstWorkflowStep = false, completedStepName = null } = handoff;
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);

  try {
    // Fetch all staff members in the group
    const { data: groupMemberRows, error } = await query(
      `SELECT sgm.staff_id, s.user_id AS staff_user_id
       FROM staff_group_members sgm
       JOIN staff s ON s.id = sgm.staff_id
       WHERE sgm.group_id = $1`,
      [groupId]
    );
    const groupMembers = mapGroupMembersRows(groupMemberRows);

    if (error) {
      console.error('Error fetching group members:', error);
      return { success: false, error: error.message };
    }

    if (!groupMembers || groupMembers.length === 0) {
      return { success: true, message: 'No members in group' };
    }

    // Create notification for each group member
    const notifications = [];
    for (const member of groupMembers) {
      if (member.staff && member.staff.user_id) {
        // Fetch user's tier to create correct action link
        const { data: user } = await queryOne(
          `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
          [member.staff.user_id]
        );

        const userTier = user?.tier_level || 5; // Default to tier5 if not found
        const tierPath = `tier${userTier}`;

        let groupMessage;
        if (isFirstWorkflowStep) {
          groupMessage = `Your group "${groupName}" has been assigned to ${jobLabel} for the first step (${assignedStepName}). Please begin work on it immediately.`;
        } else {
          const prevLabel =
            completedStepName && String(completedStepName).trim() ? completedStepName : 'the previous step';
          groupMessage = `Your group "${groupName}" has been assigned to the "${assignedStepName}" step on ${jobLabel}. ${completedByStaffName} has completed the previous step (${prevLabel}). Please start your step immediately.`;
        }

        const result = await createNotification({
          companyId,
          locationId,
          userId: member.staff.user_id,
          targetTierLevels: [userTier], // Use user's actual tier
          type: NOTIFICATION_TYPES.NEXT_STEP_READY,
          message: groupMessage,
          severity: SEVERITY.HIGH,
          actionLink: `/${tierPath}/jobs?jobId=${jobId}`,
          jobId,
        });
        notifications.push(result);
      }
    }

    return { success: true, notifications, count: notifications.length };
  } catch (err) {
    console.error('Error in notifyGroupNextStepReady:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify when a job is started
 */
async function notifyJobStarted(companyId, locationId, jobCode, staffName, jobId, vehicleInfo = null) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, vehicleInfo, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 8],
    type: NOTIFICATION_TYPES.JOB_STARTED,
    message: `${jobLabel} started by ${staffName}`,
    severity: SEVERITY.LOW,
    actionLink: jobId ? `/jobs?jobId=${jobId}` : "/jobs",
    jobId,
  });
}

/**
 * Notify when a job is completed
 */
async function notifyJobCompleted(companyId, locationId, jobCode, vehicleInfo, jobId) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.JOB_COMPLETED,
    message: `${jobLabel} is ready`,
    severity: SEVERITY.LOW,
    actionLink: jobId ? `/jobs?jobId=${jobId}` : "/jobs",
    jobId,
  });
}

/**
 * Notify Admin (Tier 1) with detailed job completion info
 */
async function notifyJobCompletionDetail(companyId, locationId, jobCode, detailsString, jobId, vehicleInfo = null) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, vehicleInfo, companyId);
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [1, 11],
    type: NOTIFICATION_TYPES.JOB_COMPLETED,
    message: `${jobLabel} fully completed.\n${detailsString}`,
    severity: SEVERITY.MEDIUM,
    jobId,
  });
}

/**
 * Notify when vehicle is ready for customer pickup (READY FOR PICKUP step completed).
 * Alerts Tier 1, 1A, 2, and 3 at the job's location with tier-correct job deep links.
 */
async function notifyVehicleReady(companyId, locationId, vehiclePlate, bayName, jobId, jobCode = null) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehiclePlate, jobId);
  const message = bayName
    ? `${jobLabel} is ready for customer pickup at ${bayName}.`
    : `${jobLabel} is ready for customer pickup.`;
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 11],
    type: NOTIFICATION_TYPES.VEHICLE_READY,
    message,
    severity: SEVERITY.MEDIUM,
    jobId,
  });
}

/**
 * Notify when pickup/payment workflow step is completed (e.g. PICKUP / PAYMENT).
 */
async function notifyCustomerHandoffStepComplete(companyId, locationId, jobCode, vehicleInfo, customerName, jobId) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  const cust = customerName ? ` — ${customerName}` : "";
  const message = `Pickup/payment step completed for ${jobLabel}${cust}.`;
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 11],
    type: NOTIFICATION_TYPES.CUSTOMER_HANDOFF_COMPLETE,
    message,
    severity: SEVERITY.MEDIUM,
    jobId,
  });
}

function tierPathForNotificationUser(tierLevel) {
  return tierLevelToWebPrefix(tierLevel);
}

/**
 * User was removed from one or more workflow steps when a manager edited the job.
 */
async function notifyUserJobStepReplacedOnJobEdit(companyId, locationId, userId, jobCode, jobId, message) {
  const { data: user } = await queryOne(
    `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const userTier = user?.tier_level ?? 5;
  const tierPath = tierPathForNotificationUser(userTier);
  return createNotification({
    companyId,
    locationId,
    userId,
    targetTierLevels: [userTier],
    type: NOTIFICATION_TYPES.STEP_REPLACED_ON_JOB_EDIT,
    message,
    severity: SEVERITY.HIGH,
    actionLink: `/${tierPath}/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * User was assigned to one or more workflow steps when a manager edited the job.
 */
async function notifyUserJobStepAssignedOnJobEdit(companyId, locationId, userId, jobCode, jobId, message) {
  const { data: user } = await queryOne(
    `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const userTier = user?.tier_level ?? 5;
  const tierPath = tierPathForNotificationUser(userTier);
  return createNotification({
    companyId,
    locationId,
    userId,
    targetTierLevels: [userTier],
    type: NOTIFICATION_TYPES.STEP_ASSIGNED_ON_JOB_EDIT,
    message,
    severity: SEVERITY.HIGH,
    actionLink: `/${tierPath}/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * When a recheck-stage or service step name matches ready-for-pickup or pickup/payment, notify front desk / managers.
 * Call from tier4/tier5 endStepTimer and updateStageStatus after the step is marked complete.
 */
async function notifyPickupWorkflowIfApplicable(companyId, locationId, jobId, stepName) {
  const n = (stepName || "").toUpperCase();
  const isReadyForPickup = n.startsWith("READY FOR PICKUP");
  const isPickupPayment =
    (n.startsWith("PICKUP") && !isReadyForPickup) ||
    (n.includes("PAYMENT") && !isReadyForPickup);

  if (!isReadyForPickup && !isPickupPayment) {
    return { skipped: true };
  }

  const { data: jobRow, error: jobErr } = await queryOne(
    `SELECT j.job_code, j.vehicle, j.customer_name, b.name AS bay_name
     FROM jobs j
     LEFT JOIN bays b ON b.id = j.bay_id
     WHERE j.id = $1 AND j.company_id = $2
     LIMIT 1`,
    [jobId, companyId]
  );

  if (jobErr || !jobRow) {
    console.error("notifyPickupWorkflowIfApplicable: job fetch", jobErr);
    return { success: false, error: jobErr?.message || "Job not found" };
  }

  const bayName = jobRow.bay_name || null;
  const jobCode = jobRow.job_code || `Job #${jobId}`;
  const vehicle = jobRow.vehicle || "Vehicle";
  const customerName = jobRow.customer_name || "";

  if (isReadyForPickup) {
    await notifyVehicleReady(companyId, locationId, vehicle, bayName, jobId, jobCode);
  }
  if (isPickupPayment) {
    await notifyCustomerHandoffStepComplete(
      companyId,
      locationId,
      jobCode,
      vehicle,
      customerName,
      jobId
    );
  }

  return { success: true, isReadyForPickup, isPickupPayment };
}

function getStepAssigneeKey(assignment) {
  if (!assignment) return null;
  if (assignment.assigned_staff_id) {
    return `staff:${assignment.assigned_staff_id}`;
  }
  const groupId =
    assignment.job_step_group_assignments?.[0]?.staff_group_id ||
    assignment.staff_group_id ||
    null;
  if (groupId) return `group:${groupId}`;
  return null;
}

function isSameStepAssignee(currentAssignment, nextAssignment) {
  const currentKey = getStepAssigneeKey(currentAssignment);
  const nextKey = getStepAssigneeKey(nextAssignment);
  if (!currentKey || !nextKey) return false;
  return currentKey === nextKey;
}

function isReadyForPickupStageName(name) {
  return (name || "").toUpperCase().startsWith("READY FOR PICKUP");
}

/**
 * True when every job_step_assignments row for the job is completed.
 */
async function areAllJobServiceStepsComplete(jobId) {
  const { data: assignments, error } = await query(
    `SELECT id, status, completed_at FROM job_step_assignments WHERE job_id = $1`,
    [jobId]
  );

  if (error || !assignments || assignments.length === 0) {
    return false;
  }

  return assignments.every(
    (a) => a.status === "completed" || a.completed_at != null
  );
}

/**
 * Notify the assignee of the READY FOR PICKUP recheck stage when all service work is done.
 */
async function notifyReadyForPickupAssigneeWhenServiceWorkComplete({
  companyId,
  locationId,
  jobId,
  completedByStaffId,
  completedByStaffName,
}) {
  const allComplete = await areAllJobServiceStepsComplete(jobId);
  if (!allComplete) {
    return { skipped: true, reason: "not_all_service_steps_complete" };
  }

  const { data: job, error: jobErr } = await queryOne(
    `SELECT job_code, stages FROM jobs WHERE id = $1 AND company_id = $2 LIMIT 1`,
    [jobId, companyId]
  );

  if (jobErr || !job?.stages?.length) {
    return { skipped: true, reason: "job_or_stages_not_found" };
  }

  const pickupStage = job.stages.find((s) => isReadyForPickupStageName(s?.name));
  if (!pickupStage) {
    return { skipped: true, reason: "no_ready_for_pickup_stage" };
  }

  const stageStatus = (pickupStage.status || "Waiting").toLowerCase();
  if (stageStatus === "completed" || stageStatus === "done" || stageStatus === "in progress") {
    return { skipped: true, reason: "pickup_stage_already_active_or_done" };
  }

  const jobCode = job.job_code || `Job #${jobId}`;
  const pickupStepName = pickupStage.name || "READY FOR PICKUP";
  const handoff = { completedStepName: "All service steps" };
  const staffName = completedByStaffName || "Previous staff";

  const stageStaffId = pickupStage.staffId;
  if (!stageStaffId) {
    return { skipped: true, reason: "pickup_stage_unassigned" };
  }

  if (typeof stageStaffId === "string" && stageStaffId.startsWith("group_")) {
    const groupId = stageStaffId.replace("group_", "");
    const { data: grp } = await queryOne(
      `SELECT id, group_name FROM staff_groups WHERE id = $1 LIMIT 1`,
      [groupId]
    );
    if (!grp) {
      return { skipped: true, reason: "pickup_group_not_found" };
    }
    await notifyGroupNextStepReady(
      companyId,
      locationId,
      grp.id,
      grp.group_name,
      jobCode,
      pickupStepName,
      "Recheck",
      staffName,
      jobId,
      handoff
    );
    return { success: true, notified: "group", groupId: grp.id };
  }

  const nextStaffId = parseInt(stageStaffId, 10);
  if (Number.isNaN(nextStaffId)) {
    return { skipped: true, reason: "invalid_pickup_staff_id" };
  }

  if (completedByStaffId && nextStaffId === completedByStaffId) {
    return { skipped: true, reason: "same_assignee_as_completer" };
  }

  const { data: st } = await queryOne(
    `SELECT user_id FROM staff WHERE id = $1 LIMIT 1`,
    [nextStaffId]
  );

  if (!st?.user_id) {
    return { skipped: true, reason: "pickup_staff_user_not_found" };
  }

  await notifyNextStepReady(
    companyId,
    locationId,
    st.user_id,
    jobCode,
    pickupStepName,
    "Recheck",
    staffName,
    jobId,
    handoff
  );

  return { success: true, notified: "staff", staffId: nextStaffId };
}

/**
 * After a service step ends, notify the next in-service assignee (individual flow only)
 * and/or the READY FOR PICKUP assignee when all service work is finished.
 */
async function processServiceStepEndNotifications({
  companyId,
  locationId,
  jobId,
  staffId,
  stepName,
  serviceName,
  serviceStepId,
  currentAssignmentId,
  isBulkOperation = false,
  runCompletionFlow = true,
  isStage = false,
}) {
  if (isStage || !serviceStepId) {
    return { skipped: true, reason: "not_a_service_step" };
  }

  const { data: currentStaffData } = await queryOne(
    `SELECT first_name, last_name FROM staff WHERE id = $1 LIMIT 1`,
    [staffId]
  );

  const currentStaffName = currentStaffData
    ? `${currentStaffData.first_name || ""} ${currentStaffData.last_name || ""}`.trim()
    : "Previous staff";

  const { data: jobCodeData } = await queryOne(
    `SELECT job_code FROM jobs WHERE id = $1 LIMIT 1`,
    [jobId]
  );
  const jobCode = jobCodeData?.job_code || "JOB";

  let nextStepNotified = false;

  if (!isBulkOperation) {
    const { data: currentStep } = await queryOne(
      `SELECT step_order, service_id FROM service_steps WHERE id = $1 LIMIT 1`,
      [serviceStepId]
    );

    if (currentStep) {
      const { data: nextStep } = await queryOne(
        `SELECT id, step_name FROM service_steps
         WHERE service_id = $1 AND step_order = $2 LIMIT 1`,
        [currentStep.service_id, currentStep.step_order + 1]
      );

      if (nextStep) {
        const currentAssignment = await fetchStepAssignmentWithGroupLinks("jsa.id = $1", [currentAssignmentId]);

        const nextAssignment = await fetchStepAssignmentWithGroupLinks(
          "jsa.job_id = $1 AND jsa.service_step_id = $2",
          [jobId, nextStep.id]
        );

        if (nextAssignment && !isSameStepAssignee(currentAssignment, nextAssignment)) {
          if (nextAssignment.assigned_staff_id) {
            const { data: st } = await queryOne(
              `SELECT user_id FROM staff WHERE id = $1 LIMIT 1`,
              [nextAssignment.assigned_staff_id]
            );
            if (st?.user_id) {
              await notifyNextStepReady(
                companyId,
                locationId,
                st.user_id,
                jobCode,
                nextStep.step_name,
                serviceName || "Service",
                currentStaffName,
                jobId,
                { completedStepName: stepName }
              );
              nextStepNotified = true;
            }
          } else if (nextAssignment.job_step_group_assignments?.length > 0) {
            const groupId = nextAssignment.job_step_group_assignments[0].staff_group_id;
            const { data: grp } = await queryOne(
              `SELECT id, group_name FROM staff_groups WHERE id = $1 LIMIT 1`,
              [groupId]
            );
            if (grp) {
              await notifyGroupNextStepReady(
                companyId,
                locationId,
                grp.id,
                grp.group_name,
                jobCode,
                nextStep.step_name,
                serviceName || "Service",
                currentStaffName,
                jobId,
                { completedStepName: stepName }
              );
              nextStepNotified = true;
            }
          }
        }
      }
    }
  }

  let pickupNotified = null;
  if (runCompletionFlow) {
    pickupNotified = await notifyReadyForPickupAssigneeWhenServiceWorkComplete({
      companyId,
      locationId,
      jobId,
      completedByStaffId: staffId,
      completedByStaffName: currentStaffName,
    });
  }

  return {
    success: true,
    nextStepNotified,
    isBulkOperation,
    pickupNotified,
  };
}

/**
 * When a workflow stage step is marked Delayed (tier 4/5), alert supervisors and front desk.
 */
async function notifyJobStepDelayed(
  companyId,
  locationId,
  jobCode,
  vehicleInfo,
  stepName,
  jobId,
  delayRequestId = null
) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  const step = stepName || "A step";
  const message = `"${step}" marked delayed for ${jobLabel}. Open the job to approve or deny the delay reason.`;
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 11],
    type: NOTIFICATION_TYPES.JOB_DELAYED,
    message,
    severity: SEVERITY.HIGH,
    jobId,
    linkQueryExtra: delayRequestId
      ? `delayRequestId=${encodeURIComponent(String(delayRequestId))}`
      : null,
  });
}

/**
 * Service step actual time exceeded estimate + buffer (auto-delay).
 */
async function notifyJobStepDurationOverrun(
  companyId,
  locationId,
  jobCode,
  vehicleInfo,
  stepName,
  actualMinutes,
  estimatedMinutes,
  bufferMinutes,
  jobId
) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  const step = stepName || "Service step";
  const message = `"${step}" took ${actualMinutes}m (allowed ${estimatedMinutes}m + ${bufferMinutes}m) — ${jobLabel} flagged delayed.`;
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 11],
    type: NOTIFICATION_TYPES.JOB_DELAYED,
    message,
    severity: SEVERITY.HIGH,
    jobId,
  });
}

/**
 * Notify low stock alert
 */
async function notifyLowStock(companyId, locationId, skuName, currentQty, reorderPoint) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.LOW_STOCK,
    message: `Low Stock Alert: ${skuName} (${currentQty} units left). Reorder point: ${reorderPoint}`,
    severity: SEVERITY.HIGH,
    actionLink: "/inventory",
  });
}

/**
 * Notify PO approval needed
 */
async function notifyPOApprovalNeeded(companyId, poId, vendorName, total) {
  return broadcastToTiers({
    companyId,
    locationId: null,
    targetTierLevels: [1, 11], // Tier 1 and Tier 1A
    type: NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
    message: `Purchase Order needs approval: ${vendorName} - ${total.toLocaleString()}`,
    severity: SEVERITY.HIGH,
    actionLink: "/inventory",
  });
}

/**
 * Notify PO approved/finalized
 */
async function notifyPOApproved(companyId, poId, vendorName, approverName) {
  return broadcastToTiers({
    companyId,
    locationId: null,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.PO_APPROVED,
    message: `Purchase Order approved: ${vendorName} by ${approverName}`,
    severity: SEVERITY.LOW,
    actionLink: "/inventory",
  });
}

/**
 * Notify stock transfer request
 */
async function notifyStockTransferRequest(companyId, fromLocation, toLocation, skuName, qty) {
  return broadcastToTiers({
    companyId,
    locationId: null,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.STOCK_TRANSFER_REQUEST,
    message: `Stock transfer requested: ${qty} x ${skuName} from ${fromLocation} to ${toLocation}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/inventory",
  });
}

/**
 * Notify stock received
 */
async function notifyStockReceived(companyId, locationId, skuName, qty, source) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.STOCK_RECEIVED,
    message: `Stock received: ${qty} x ${skuName} from ${source}`,
    severity: SEVERITY.LOW,
    actionLink: "/inventory",
  });
}

/**
 * Notify Tier 1, 1A, 2, and 3 when Tier 1/1A/2 completes a bulk stock addon at a location.
 */
async function notifyStockAddon(
  companyId,
  locationId,
  locationLabel,
  skuCount,
  totalAdded,
  updatedByName,
  createdSkuCount = 0
) {
  const createdPart =
    createdSkuCount > 0 ? ` (${createdSkuCount} new SKU(s) created)` : "";
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 11],
    type: NOTIFICATION_TYPES.STOCK_ADDON,
    message: `Stock addon at ${locationLabel}: ${skuCount} SKU(s), +${totalAdded} units added by ${updatedByName}${createdPart}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/inventory?tab=stock",
  });
}

/**
 * Notify Tier 1 and Tier 1A that a staff profile was updated directly (no approval required).
 * Used when Tier 1/2 apply location, expertise, or franchise assignment changes immediately.
 */
async function notifyStaffDirectUpdateToOversightTiers({
  companyId,
  staffName,
  updatedByName,
  changeLines,
  beforeSource = null,
  afterSource = null,
  useUpdateMerge = false,
  passwordChanged = false,
  targetTierLevels = [1, 11],
}) {
  const { buildStaffOversightUpdateMessage } = require("./staffProfileChangeSummary");
  let lines = changeLines;
  if (beforeSource && afterSource) {
    lines = await buildStaffProfileChangeLinesWithDisplayNames(beforeSource, afterSource, {
      companyId,
      useUpdateMerge,
      passwordChanged,
    });
  }
  const message = buildStaffOversightUpdateMessage(staffName, updatedByName, lines);
  if (!message) {
    return { success: true, skipped: true, reason: "no_changes" };
  }

  return broadcastToTiers({
    companyId,
    locationId: null,
    targetTierLevels,
    type: NOTIFICATION_TYPES.STAFF_APPROVED,
    message,
    severity: SEVERITY.MEDIUM,
    actionLink: "/staff",
  });
}

/**
 * Notify staff approval needed
 */
async function notifyStaffApprovalNeeded(companyId, staffName, requestedBy, changeType) {
  return broadcastToTiers({
    companyId,
    locationId: null,
    targetTierLevels: [11], // Tier 1A only
    type: NOTIFICATION_TYPES.STAFF_APPROVAL_NEEDED,
    message: `Staff update pending approval: ${staffName} - ${changeType} by ${requestedBy}`,
    severity: SEVERITY.HIGH,
    actionLink: "/tier1a/staff?tab=approvals",
  });
}

/**
 * Notify a staff member that their profile was updated (e.g. after Tier 1A approval).
 */
async function notifyStaffProfileUpdated({
  companyId,
  locationId = null,
  staffUserId,
  updatedByName,
  changeLines,
}) {
  const {
    buildStaffProfileUpdateMessage,
  } = require("./staffProfileChangeSummary");

  if (!companyId || !staffUserId) {
    return { success: false, error: "companyId and staffUserId are required" };
  }

  const message = buildStaffProfileUpdateMessage(changeLines, updatedByName);
  if (!message) {
    return { success: true, skipped: true, reason: "no_changes" };
  }

  return createNotification({
    companyId,
    locationId,
    userId: staffUserId,
    type: NOTIFICATION_TYPES.STAFF_APPROVED,
    message,
    severity: SEVERITY.MEDIUM,
    actionLink: "/profile",
  });
}

/**
 * Resolve location and expertise display names for staff profile change summaries.
 */
async function resolveStaffChangeDisplayOptions(beforeSource, afterSource, companyId = null) {
  const {
    collectExpertiseTagIds,
    collectLocationIds,
    normalizeLookupId,
  } = require("./staffProfileChangeSummary");

  let locationNames = null;
  let expertiseNames = null;

  const locationIds = collectLocationIds(beforeSource, afterSource);
  if (locationIds.length > 0) {
    const lph = locationIds.map((_, i) => `$${i + 1}`).join(", ");
    let locSql = `SELECT id, name FROM locations WHERE id IN (${lph})`;
    const locParams = [...locationIds];
    if (companyId) {
      locSql += ` AND company_id = $${locParams.length + 1}`;
      locParams.push(companyId);
    }
    const { data: locations, error: locError } = await query(locSql, locParams);
    if (locError) {
      console.warn("resolveStaffChangeDisplayOptions: location lookup failed:", locError.message);
    } else if (locations?.length) {
      locationNames = {};
      for (const loc of locations) {
        const label = (loc.name || "").trim() || String(loc.id);
        const idKey = String(loc.id).trim();
        locationNames[idKey] = label;
        locationNames[normalizeLookupId(idKey)] = label;
      }
    }
  }

  const expertiseIds = collectExpertiseTagIds(beforeSource, afterSource);
  if (expertiseIds.length > 0) {
    const eph = expertiseIds.map((_, i) => `$${i + 1}`).join(", ");
    let expSql = `SELECT id, name FROM expertise WHERE id IN (${eph})`;
    const expParams = [...expertiseIds];
    if (companyId) {
      expSql += ` AND company_id = $${expParams.length + 1}`;
      expParams.push(companyId);
    }
    const { data: expertiseList, error: expError } = await query(expSql, expParams);
    if (expError) {
      console.warn("resolveStaffChangeDisplayOptions: expertise lookup failed:", expError.message);
    } else if (expertiseList?.length) {
      expertiseNames = {};
      for (const exp of expertiseList) {
        const label = (exp.name || "").trim() || String(exp.id);
        const idKey = String(exp.id).trim();
        expertiseNames[idKey] = label;
        expertiseNames[normalizeLookupId(idKey)] = label;
      }
    }
  }

  return { locationNames, expertiseNames };
}

/**
 * Build staff profile change lines with location/expertise names resolved from the database.
 */
async function buildStaffProfileChangeLinesWithDisplayNames(
  beforeSource,
  afterSource,
  {
    companyId = null,
    useUpdateMerge = false,
    passwordChanged = false,
    ...rest
  } = {}
) {
  const {
    buildStaffProfileChangeLines,
    buildStaffProfileChangeLinesFromUpdate,
  } = require("./staffProfileChangeSummary");

  let displayOptions = { locationNames: null, expertiseNames: null };
  try {
    displayOptions = await resolveStaffChangeDisplayOptions(beforeSource, afterSource, companyId);
  } catch (e) {
    console.warn(
      "buildStaffProfileChangeLinesWithDisplayNames: display name lookup failed:",
      e?.message || e
    );
  }

  const options = { passwordChanged, ...displayOptions, ...rest };
  if (useUpdateMerge) {
    return buildStaffProfileChangeLinesFromUpdate(beforeSource, afterSource, options);
  }
  return buildStaffProfileChangeLines(beforeSource, afterSource, options);
}

const UUID_IN_TEXT_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

function extractUuidsFromText(text) {
  if (!text || typeof text !== "string") return [];
  const matches = text.match(UUID_IN_TEXT_REGEX) || [];
  return [...new Set(matches.map((m) => m.toLowerCase()))];
}

async function buildUuidDisplayNameMap(uuids, companyId = null) {
  if (!Array.isArray(uuids) || uuids.length === 0) return {};

  const { normalizeLookupId } = require("./staffProfileChangeSummary");
  const map = {};

  const uph = uuids.map((_, i) => `$${i + 1}`).join(", ");
  let locSql = `SELECT id, name FROM locations WHERE id IN (${uph})`;
  const locParams = [...uuids];
  if (companyId) {
    locSql += ` AND company_id = $${locParams.length + 1}`;
    locParams.push(companyId);
  }
  const { data: locations, error: locError } = await query(locSql, locParams);
  if (locError) {
    console.warn("buildUuidDisplayNameMap: location lookup failed:", locError.message);
  } else {
    for (const loc of locations || []) {
      const label = (loc.name || "").trim() || String(loc.id);
      const idKey = String(loc.id).trim();
      map[idKey] = label;
      map[normalizeLookupId(idKey)] = label;
    }
  }

  let expSql = `SELECT id, name FROM expertise WHERE id IN (${uph})`;
  const expParams = [...uuids];
  if (companyId) {
    expSql += ` AND company_id = $${expParams.length + 1}`;
    expParams.push(companyId);
  }
  const { data: expertiseList, error: expError } = await query(expSql, expParams);
  if (expError) {
    console.warn("buildUuidDisplayNameMap: expertise lookup failed:", expError.message);
  } else {
    for (const exp of expertiseList || []) {
      const label = (exp.name || "").trim() || String(exp.id);
      const idKey = String(exp.id).trim();
      if (!map[idKey] && !map[normalizeLookupId(idKey)]) {
        map[idKey] = label;
        map[normalizeLookupId(idKey)] = label;
      }
    }
  }

  return map;
}

function replaceUuidsInTextWithNames(text, nameMap) {
  if (!text || typeof text !== "string" || !nameMap || typeof nameMap !== "object") {
    return text;
  }
  return text.replace(UUID_IN_TEXT_REGEX, (match) => {
    const resolved =
      nameMap[match] || nameMap[match.toLowerCase()] || nameMap[match.toUpperCase()];
    return resolved || match;
  });
}

/**
 * Replace stored location/expertise UUIDs in notification messages with readable names.
 * Used when serving older notifications that were persisted before name resolution existed.
 */
async function enrichNotificationMessages(notifications, companyId = null) {
  if (!Array.isArray(notifications) || notifications.length === 0) {
    return notifications;
  }

  const uuidSet = new Set();
  for (const notification of notifications) {
    for (const uuid of extractUuidsFromText(notification?.message)) {
      uuidSet.add(uuid);
    }
  }

  if (uuidSet.size === 0) {
    return notifications;
  }

  let nameMap = {};
  try {
    nameMap = await buildUuidDisplayNameMap([...uuidSet], companyId);
  } catch (e) {
    console.warn("enrichNotificationMessages: name lookup failed:", e?.message || e);
    return notifications;
  }

  if (!nameMap || Object.keys(nameMap).length === 0) {
    return notifications;
  }

  return notifications.map((notification) => {
    if (!notification?.message) return notification;
    const message = replaceUuidsInTextWithNames(notification.message, nameMap);
    if (message === notification.message) return notification;
    return { ...notification, message };
  });
}

/**
 * Resolve location names for staff profile change summaries.
 */
async function resolveLocationNamesForStaffChanges(changeLines, beforeSource, afterSource) {
  const { locationNames } = await resolveStaffChangeDisplayOptions(beforeSource, afterSource);
  return locationNames;
}

/**
 * Notify staff member about profile changes with optional location name resolution.
 */
async function notifyStaffProfileUpdatedFromSources({
  companyId,
  locationId = null,
  staffUserId,
  updatedByName,
  beforeSource,
  afterSource,
  passwordChanged = false,
  useUpdateMerge = true,
}) {
  const changeLines = await buildStaffProfileChangeLinesWithDisplayNames(
    beforeSource,
    afterSource,
    {
      companyId,
      useUpdateMerge,
      passwordChanged,
    }
  );

  return notifyStaffProfileUpdated({
    companyId,
    locationId,
    staffUserId,
    updatedByName,
    changeLines,
  });
}



/**
 * Notify payment received
 */
async function notifyPaymentReceived(companyId, locationId, amount, customerName, invoiceId) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.PAYMENT_RECEIVED,
    message: `Payment received: ${amount.toLocaleString()} from ${customerName}`,
    severity: SEVERITY.LOW,
    actionLink: "/billing",
  });
}

/**
 * Notify staff attendance
 */
async function notifyStaffAttendance(companyId, locationId, staffName, action, time) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.STAFF_ATTENDANCE,
    message: `${staffName} marked ${action} at ${time}`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });
}

/**
 * Notify new customer created
 * Links to Customers with the new name pre-searched.
 * Tier 4 has no Customers route — omit them from targets.
 */
async function notifyNewCustomer(companyId, locationId, customerName, createdBy, _tierLevel = 1) {
  const search = customerName != null ? String(customerName).trim() : "";
  const actionLink = search
    ? `/customers?search=${encodeURIComponent(search)}`
    : "/customers";
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.NEW_CUSTOMER,
    message: `New customer added: ${customerName} by ${createdBy}`,
    severity: SEVERITY.LOW,
    actionLink,
  });
}

/**
 * Notify customer updated
 */
async function notifyCustomerUpdated(companyId, locationId, customerName, updatedBy, tierLevel = 1) {
  const tierPath = tierLevel === 1 ? 'tier1' : `tier${tierLevel}`;
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3, 4],
    type: NOTIFICATION_TYPES.CUSTOMER_UPDATED,
    message: `Customer details updated: ${customerName} by ${updatedBy}`,
    severity: SEVERITY.LOW,
    actionLink: `/${tierPath}/customers`,
  });
}

/**
 * Notify Driver/SKH tier (8) when a job is completed — return vehicle to parking.
 */
async function notifyDriverJobCompleted(companyId, locationId, jobCode, jobId, vehicleInfo = null) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, vehicleInfo, companyId);
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [8],
    type: NOTIFICATION_TYPES.JOB_COMPLETED,
    message: `${jobLabel} completed. Return vehicle to parking.`,
    severity: SEVERITY.HIGH,
    jobId,
  });
}

/**
 * Notify when a job is ready for billing (completed)
 */
async function notifyJobReadyForBilling(companyId, locationId, jobCode, vehicleInfo, customerName, jobId) {
  const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
  return broadcastToTiersWithPerUserJobLink({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.JOB_READY_FOR_BILLING,
    message: `${jobLabel} completed for ${customerName}. Please finalize the billing.`,
    severity: SEVERITY.HIGH,
    jobId,
  });
}

/**
 * Create system alert notification
 */
async function createSystemAlert(companyId, message, severity = SEVERITY.MEDIUM, targetTiers = [1, 2, 3]) {
  return broadcastToTiers({
    companyId,
    locationId: null,
    targetTierLevels: targetTiers,
    type: NOTIFICATION_TYPES.SYSTEM_ALERT,
    message,
    severity,
  });
}

/**
 * Notify MID service inspection (50% task pending notification)
 * Targets T3/T4 inspector staff when a service reaches 50% of ideal time
 * @param {string} companyId - Company UUID
 * @param {string} locationId - Location UUID
 * @param {number|null} inspectorUserId - Specific inspector user_id (or null for broadcast)
 * @param {string} jobCode - Job code for display
 * @param {string} serviceName - Service name
 * @param {number} jobId - Job ID for actionLink
 * @param {string} serviceId - Service ID for reference
 * @returns {Object} Created notification or error
 */
async function notifyMidServiceInspection(companyId, locationId, inspectorUserId, jobCode, serviceName, jobId, serviceId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  const message = `MID Service Inspection due: ${serviceName} on ${jobLabel} (50% of ideal time reached)`;

  // Use high severity since this is a time-sensitive inspection reminder
  // that requires immediate attention to ensure job stays on track
  const severity = SEVERITY.HIGH;

  // Action link points to job details - T3/T4 can use tier3/jobs or tier4/jobs
  // Using tier3 as primary since T3 typically handles inspections
  const actionLink = `/jobs?highlight=${jobId}&service=${serviceId}`;

  if (inspectorUserId) {
    // Send to specific assigned inspector
    return createNotification({
      companyId,
      locationId,
      userId: inspectorUserId,
      targetTierLevels: [2, 3],
      type: NOTIFICATION_TYPES.MID_SERVICE_INSPECTION,
      message,
      severity,
      actionLink,
      jobId,
    });
  } else {
    // Broadcast to all T2/T3 staff at this location
    return broadcastToTiers({
      companyId,
      locationId,
      targetTierLevels: [2, 3],
      type: NOTIFICATION_TYPES.MID_SERVICE_INSPECTION,
      message,
      severity,
      actionLink,
      jobId,
    });
  }
}

/**
 * Schedule a MID service inspection record (called when first step of a service starts)
 * @param {Object} options - Options
 * @param {string} options.companyId - Company UUID
 * @param {string} options.locationId - Location UUID
 * @param {number} options.jobId - Job ID
 * @param {string} options.serviceId - Service UUID
 * @param {string} options.serviceName - Service name
 * @param {number} options.idealDurationMinutes - Ideal duration from services.duration_minutes
 * @param {Date} options.serviceStartedAt - When the service started
 * @param {number|null} options.inspectorUserId - Optional assigned inspector user_id
 * @param {number|null} options.inspectorTier - Optional inspector tier level
 * @returns {Object} Created record or existing record (idempotent)
 */
async function scheduleMidServiceInspection(options) {
  try {
    const {
      companyId,
      locationId,
      jobId,
      serviceId,
      serviceName,
      idealDurationMinutes,
      serviceStartedAt,
      inspectorUserId = null,
      inspectorTier = null,
    } = options;

    // Fall back to 30-minute default when no ideal duration is configured
    const DEFAULT_MID_INSPECTION_MINUTES = 30;
    if (!idealDurationMinutes || idealDurationMinutes <= 0) {
      console.log(`MID Inspection: No ideal duration for ${serviceName} - using default ${DEFAULT_MID_INSPECTION_MINUTES} min`);
      idealDurationMinutes = DEFAULT_MID_INSPECTION_MINUTES;
    }

    // Calculate trigger time: started_at + (ideal_duration * 0.5) minutes
    const triggerAt = new Date(serviceStartedAt);
    triggerAt.setMinutes(triggerAt.getMinutes() + Math.floor(idealDurationMinutes * 0.5));

    // Use upsert to ensure idempotency (only one record per job+service)
    const { data, error } = await upsert(
      "job_service_mid_inspections",
      {
        company_id: companyId,
        location_id: locationId,
        job_id: jobId,
        service_id: serviceId,
        service_name: serviceName,
        service_started_at: serviceStartedAt,
        ideal_duration_minutes: idealDurationMinutes,
        trigger_at: triggerAt.toISOString(),
        mid_inspector_user_id: inspectorUserId,
        mid_inspector_tier: inspectorTier,
        updated_at: new Date().toISOString(),
      },
      ["job_id", "service_id"]
    );

    if (error) {
      // If unique constraint violation, record already exists (that's fine)
      if (error.code === '23505') {
        console.log(`MID Inspection: Record already exists for job ${jobId}, service ${serviceName}`);
        return { success: true, exists: true };
      }
      console.error('Error scheduling MID inspection:', error);
      return { success: false, error: error.message };
    }

    console.log(`MID Inspection: Scheduled for ${serviceName} in job ${jobId} at ${triggerAt.toISOString()}`);
    return { success: true, record: data };
  } catch (err) {
    console.error('scheduleMidServiceInspection error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Process pending MID service inspections (called by cron job)
 * Finds all inspections where trigger_at has passed and notification hasn't been sent
 * @returns {Object} Result with count of notifications sent
 */
async function processPendingMidInspections() {
  try {
    const now = new Date().toISOString();

    // Find all pending MID inspections that are due
    const { data: pendingInspections, error: fetchError } = await query(
      `SELECT id, company_id, location_id, job_id, service_id, service_name,
              trigger_at, mid_inspector_user_id, mid_inspector_tier
       FROM job_service_mid_inspections
       WHERE trigger_at <= $1
         AND notification_sent_at IS NULL
         AND service_completed_at IS NULL`,
      [now]
    );

    if (fetchError) {
      return transientSchedulerFailure(
        "Error fetching pending MID inspections:",
        fetchError
      );
    }

    if (!pendingInspections || pendingInspections.length === 0) {
      return { success: true, processed: 0, message: 'No pending MID inspections' };
    }

    console.log(`MID Inspection: Processing ${pendingInspections.length} pending inspection(s)`);

    let sentCount = 0;
    let errorCount = 0;

    for (const inspection of pendingInspections) {
      try {
        // Get job code for the notification message
        const { data: job, error: jobError } = await queryOne(
          `SELECT job_code, status FROM jobs WHERE id = $1 LIMIT 1`,
          [inspection.job_id]
        );

        if (jobError || !job) {
          console.error(`MID Inspection: Job ${inspection.job_id} not found, skipping`);
          errorCount++;
          continue;
        }

        // Skip if job is already completed or cancelled
        if (job.status === 'completed' || job.status === 'cancelled') {
          console.log(`MID Inspection: Job ${inspection.job_id} is ${job.status}, marking inspection as skipped`);
          await update(
            "job_service_mid_inspections",
            {
              service_completed_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            "id = $1",
            [inspection.id]
          );
          continue;
        }

        // Send the notification
        const notifResult = await notifyMidServiceInspection(
          inspection.company_id,
          inspection.location_id,
          inspection.mid_inspector_user_id,
          job.job_code,
          inspection.service_name,
          inspection.job_id,
          inspection.service_id
        );

        if (notifResult.success) {
          // Mark notification as sent
          await update(
            "job_service_mid_inspections",
            {
              notification_sent_at: new Date().toISOString(),
              notification_id: notifResult.notification?.id || null,
              updated_at: new Date().toISOString(),
            },
            "id = $1",
            [inspection.id]
          );

          sentCount++;
          console.log(`MID Inspection: Notification sent for ${inspection.service_name} in job ${inspection.job_id}`);
        } else {
          console.error(`MID Inspection: Failed to send notification for job ${inspection.job_id}:`, notifResult.error);
          errorCount++;
        }
      } catch (inspectionError) {
        console.error(`MID Inspection: Error processing inspection ${inspection.id}:`, inspectionError);
        errorCount++;
      }
    }

    return {
      success: true,
      processed: pendingInspections.length,
      sent: sentCount,
      errors: errorCount,
    };
  } catch (err) {
    console.error('processPendingMidInspections error:', err);
    return { success: false, error: err.message };
  }
}

/** Hours before delivery when reminders fire (first at 3h, then hourly for remaining window). */
const JOB_DELIVERY_REMINDER_SLOTS_HOURS = [3, 2, 1];
const JOB_DELIVERY_REMINDER_TARGET_TIERS = [1, 2, 3, 4, 5, 11];

/**
 * In-app reminders for jobs with requested_delivery_at.
 * Notifies tiers 1–5 (and 1A) at 3h, 2h, and 1h before delivery.
 */
async function processJobDeliveryReminders() {
  try {
    const now = new Date();
    const nowMs = now.getTime();

    const { data: jobs, error: fetchError } = await query(
      `SELECT id, company_id, location_id, job_code, human_code, customer_name, vehicle,
              status, requested_delivery_at, delivery_reminder_sent_slots
       FROM jobs
       WHERE requested_delivery_at IS NOT NULL
         AND requested_delivery_at >= $1
       LIMIT 200`,
      [new Date(nowMs - 60 * 60 * 1000).toISOString()]
    );

    if (fetchError) {
      if (fetchError.code === "42703") {
        return {
          success: true,
          processed: 0,
          sent: 0,
          message: "requested_delivery_at columns missing; run migration",
        };
      }
      return transientSchedulerFailure("Job delivery reminders: fetch", fetchError);
    }

    if (!jobs || jobs.length === 0) {
      return { success: true, processed: 0, sent: 0 };
    }

    let sent = 0;
    let errors = 0;

    for (const job of jobs) {
      try {
        const statusLc = String(job.status || "").toLowerCase();
        if (statusLc === "completed" || statusLc === "cancelled") continue;

        const deliveryMs = new Date(job.requested_delivery_at).getTime();
        if (!Number.isFinite(deliveryMs) || deliveryMs <= nowMs) continue;

        let sentSlots = job.delivery_reminder_sent_slots;
        if (!Array.isArray(sentSlots)) {
          try {
            sentSlots =
              typeof sentSlots === "string" ? JSON.parse(sentSlots) : [];
          } catch {
            sentSlots = [];
          }
        }
        if (!Array.isArray(sentSlots)) sentSlots = [];

        const jobCode = job.job_code || job.human_code || `JOB-${job.id}`;
        const customer = (job.customer_name || "Customer").trim();
        const vehicle = (job.vehicle || "").trim();
        const deliveryLabel = new Date(job.requested_delivery_at).toLocaleString();
        let slotsUpdated = false;

        for (const hoursBefore of JOB_DELIVERY_REMINDER_SLOTS_HOURS) {
          if (sentSlots.includes(hoursBefore)) continue;

          const triggerMs = deliveryMs - hoursBefore * 60 * 60 * 1000;
          if (nowMs < triggerMs) continue;

          const hourWord = hoursBefore === 1 ? "1 hour" : `${hoursBefore} hours`;
          const jobLabel = formatJobVehicleLabel(jobCode, vehicle, job.id);
          const message = `Delivery reminder: ${jobLabel} for ${customer} — requested delivery in ${hourWord} (${deliveryLabel}).`;

          const result = await broadcastToTiersWithPerUserJobLink({
            companyId: job.company_id,
            locationId: job.location_id,
            targetTierLevels: JOB_DELIVERY_REMINDER_TARGET_TIERS,
            type: NOTIFICATION_TYPES.REQUESTED_DELIVERY_REMINDER,
            message,
            severity: SEVERITY.HIGH,
            jobId: job.id,
          });

          if (result.success) {
            sentSlots.push(hoursBefore);
            slotsUpdated = true;
            sent += result.count || 0;
          } else if (!result.transient) {
            errors++;
          }
        }

        if (slotsUpdated) {
          await update(
            "jobs",
            {
              delivery_reminder_sent_slots: sentSlots,
              updated_at: new Date().toISOString(),
            },
            "id = $1",
            [job.id]
          );
        }
      } catch (rowErr) {
        console.error("Job delivery reminder row error:", rowErr);
        errors++;
      }
    }

    if (sent > 0) {
      console.log(`Job delivery reminders: ${sent} notification(s) to tier 1–5`);
    }

    return { success: true, processed: jobs.length, sent, errors };
  } catch (err) {
    console.error("processJobDeliveryReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Due lead follow-up reminders (assignee in-app notification).
 * Requires followups.reminder_at / reminder_notified_at (see migrations/followups_meeting_link_reminder.sql).
 */
async function processLeadFollowupReminders() {
  try {
    const nowIso = new Date().toISOString();
    const { tierLevelToLeadsAllottedPath } = require("./tierWebPath");

    const { data: rows, error: fetchError } = await query(
      `SELECT id, company_id, due_at, meeting_link, lead_id, reminder_at, created_by
       FROM followups
       WHERE status = 'pending'
         AND reminder_at IS NOT NULL
         AND reminder_notified_at IS NULL
         AND reminder_at <= $1
       LIMIT 150`,
      [nowIso]
    );

    if (fetchError) {
      if (
        fetchError.message?.includes("reminder_notified_at") ||
        fetchError.message?.includes("reminder_at") ||
        fetchError.code === "42703"
      ) {
        return {
          success: true,
          processed: 0,
          sent: 0,
          message: "Lead follow-up reminder columns missing; run migrations",
        };
      }
      return transientSchedulerFailure(
        "Lead follow-up reminders: fetch error",
        fetchError
      );
    }

    if (!rows || rows.length === 0) {
      return { success: true, processed: 0, sent: 0 };
    }

    let sent = 0;
    let errors = 0;

    for (const fu of rows) {
      try {
        const { data: lead, error: leadErr } = await queryOne(
          `SELECT id, name, assigned_to, company_id FROM leads
           WHERE id = $1 AND company_id = $2 LIMIT 1`,
          [fu.lead_id, fu.company_id]
        );

        if (leadErr || !lead) {
          errors++;
          continue;
        }

        const targetUserId = lead.assigned_to || fu.created_by;
        if (!targetUserId) {
          await update("followups", { reminder_notified_at: nowIso }, "id = $1", [fu.id]);
          continue;
        }

        const { data: assignee } = await queryOne(
          `SELECT tier_level FROM users WHERE id = $1 LIMIT 1`,
          [targetUserId]
        );

        const tierPath = tierLevelToLeadsAllottedPath(assignee?.tier_level ?? 3);
        const dueStr = fu.due_at
          ? new Date(fu.due_at).toLocaleString()
          : "";
        const nameBit = lead.name ? ` — ${lead.name}` : "";
        const linkBit = fu.meeting_link ? ` Link: ${fu.meeting_link}` : "";

        const msg = `Follow-up reminder${nameBit}. Scheduled: ${dueStr}.${linkBit}`;

        const notif = await createNotification({
          companyId: fu.company_id,
          userId: targetUserId,
          type: NOTIFICATION_TYPES.LEAD_FOLLOWUP_REMINDER,
          message: msg,
          severity: SEVERITY.MEDIUM,
          actionLink: tierPath,
        });

        if (notif.success) {
          await update("followups", { reminder_notified_at: nowIso }, "id = $1", [fu.id]);
          sent++;
        } else {
          errors++;
        }
      } catch (loopErr) {
        console.error("Lead follow-up reminder row error:", loopErr);
        errors++;
      }
    }

    if (sent > 0) {
      console.log(`Lead follow-up reminders: sent ${sent} notification(s)`);
    }

    return { success: true, processed: rows.length, sent, errors };
  } catch (err) {
    console.error("processLeadFollowupReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Mark a service as completed (to skip MID inspection if not yet sent)
 * Called when all steps of a service are completed
 * @param {number} jobId - Job ID
 * @param {string} serviceId - Service UUID
 */
async function markServiceCompletedForMidInspection(jobId, serviceId) {
  try {
    await update(
      "job_service_mid_inspections",
      {
        service_completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      "job_id = $1 AND service_id = $2 AND notification_sent_at IS NULL",
      [jobId, serviceId]
    );

    return { success: true };
  } catch (err) {
    console.error('markServiceCompletedForMidInspection error:', err);
    return { success: false, error: err.message };
  }
}

// ============================================
// CLEANUP FUNCTIONS
// ============================================

const NOTIFICATION_RETENTION_DAYS = 2;

function getNotificationRetentionCutoff(days = NOTIFICATION_RETENTION_DAYS) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return cutoff;
}

/**
 * Delete all notifications older than the retention window (default 2 days).
 * Applies to read and unread notifications across all tiers.
 * @param {number} days - Number of days to retain notifications
 * @returns {Object} Result with count of deleted notifications
 */
async function cleanupOldNotifications(days = NOTIFICATION_RETENTION_DAYS) {
  try {
    const cutoff = getNotificationRetentionCutoff(days);

    const { data, error } = await remove(
      "notifications",
      "created_at < $1",
      [cutoff.toISOString()]
    );

    if (error) {
      console.error("Error cleaning up old notifications:", error);
      throw error;
    }

    const deletedCount = data?.length || 0;
    console.log(`Cleaned up ${deletedCount} notifications older than ${days} days`);

    return { success: true, deletedCount };
  } catch (err) {
    console.error("cleanupOldNotifications error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Delete read notifications older than specified hours
 * @param {number} hours - Number of hours after which to delete read notifications
 */
async function cleanupReadNotifications(hours = 24) {
  try {
    const cutoffDate = new Date();
    cutoffDate.setHours(cutoffDate.getHours() - hours);

    const { data, error } = await remove(
      "notifications",
      "is_read = true AND created_at < $1",
      [cutoffDate.toISOString()]
    );

    if (error) {
      console.error("Error cleaning up read notifications:", error);
      throw error;
    }

    const deletedCount = data ? data.length : 0;
    console.log(`🧹 Cleaned up ${deletedCount} read notifications older than ${hours} hours`);

    return { success: true, deletedCount };
  } catch (err) {
    console.error("cleanupReadNotifications error:", err);
    return { success: false, error: err.message };
  }
}

// ============================================
// JOB MEDIA NOTIFICATIONS
// ============================================

/**
 * Check if a job has pre-job images uploaded
 * @param {number} jobId - Job ID
 * @param {string} companyId - Company UUID
 * @returns {Object} { hasImages: boolean, count: number }
 */
async function checkReceivingImages(jobId, companyId) {
  try {
    const { data: countRow, error } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM job_media
       WHERE job_id = $1 AND company_id = $2 AND step_type = 'receiving'`,
      [jobId, companyId]
    );
    const count = countRow?.count || 0;

    if (error) {
      console.error('Error checking receiving images:', error);
      return { hasImages: false, count: 0, error: error.message };
    }

    return { hasImages: count > 0, count: count || 0 };
  } catch (err) {
    console.error('checkReceivingImages error:', err);
    return { hasImages: false, count: 0, error: err.message };
  }
}

async function checkPreJobImages(jobId, companyId) {
  try {
    const { data: countRow, error } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM job_media
       WHERE job_id = $1 AND company_id = $2 AND step_type IN ('receiving', 'pre_inspection')`,
      [jobId, companyId]
    );
    const count = countRow?.count || 0;

    if (error) {
      console.error('Error checking pre-job images:', error);
      return { hasImages: false, count: 0, error: error.message };
    }

    return { hasImages: count > 0, count: count || 0 };
  } catch (err) {
    console.error('checkPreJobImages error:', err);
    return { hasImages: false, count: 0, error: err.message };
  }
}

/**
 * Check if a job has post-job images uploaded
 * @param {number} jobId - Job ID
 * @param {string} companyId - Company UUID
 * @returns {Object} { hasImages: boolean, count: number }
 */
async function checkPostJobImages(jobId, companyId) {
  try {
    const { data: countRow, error } = await queryOne(
      `SELECT COUNT(*)::int AS count FROM job_media
       WHERE job_id = $1 AND company_id = $2 AND step_type IN ('ready_for_pickup', 'after_job')`,
      [jobId, companyId]
    );
    const count = countRow?.count || 0;

    if (error) {
      console.error('Error checking post-job images:', error);
      return { hasImages: false, count: 0, error: error.message };
    }

    return { hasImages: count > 0, count: count || 0 };
  } catch (err) {
    console.error('checkPostJobImages error:', err);
    return { hasImages: false, count: 0, error: err.message };
  }
}

/**
 * Get assigned staff for a specific step type (pre-job or recheck)
 * @param {number} jobId - Job ID
 * @param {string} companyId - Company UUID  
 * @param {string} stepType - 'pre_job' or 'recheck'
 * @returns {Array} Array of user IDs assigned to the step
 */
async function getAssignedStaffForStepType(jobId, companyId, stepType) {
  try {
    // Get job stages to find assigned staff
    const { data: job, error: jobError } = await queryOne(
      `SELECT stages FROM jobs WHERE id = $1 AND company_id = $2 LIMIT 1`,
      [jobId, companyId]
    );

    if (jobError || !job || !job.stages) {
      return [];
    }

    const isPreJobStep = (name) => {
      const n = (name || '').toUpperCase();
      return n.startsWith('RECEIVED') || n.startsWith('INSPECTION');
    };

    const isRecheckStep = (name) => {
      const n = (name || '').toUpperCase();
      return n.startsWith('READY FOR PICKUP') || n.startsWith('PICKUP') || n.includes('PAYMENT');
    };

    const assignedStaffIds = [];
    const assignedGroupIds = [];

    for (const stage of job.stages) {
      const stageName = stage.name || '';
      const isTargetStep = stepType === 'pre_job' ? isPreJobStep(stageName) : isRecheckStep(stageName);

      if (isTargetStep) {
        if (stage.staffId) {
          assignedStaffIds.push(stage.staffId);
        }
        if (stage.groupId) {
          assignedGroupIds.push(stage.groupId);
        }
      }
    }

    // Get user IDs from staff IDs
    const userIds = [];

    if (assignedStaffIds.length > 0) {
      const sph = assignedStaffIds.map((_, i) => `$${i + 1}`).join(", ");
      const { data: staffData } = await query(
        `SELECT user_id FROM staff WHERE id IN (${sph}) AND user_id IS NOT NULL`,
        assignedStaffIds
      );

      if (staffData) {
        userIds.push(...staffData.map(s => s.user_id));
      }
    }

    // Get user IDs from group members
    if (assignedGroupIds.length > 0) {
      const gph = assignedGroupIds.map((_, i) => `$${i + 1}`).join(", ");
      const { data: groupMemberRows } = await query(
        `SELECT sgm.staff_id, s.user_id AS staff_user_id
         FROM staff_group_members sgm
         JOIN staff s ON s.id = sgm.staff_id
         WHERE sgm.group_id IN (${gph})`,
        assignedGroupIds
      );
      const groupMembers = mapGroupMembersRows(groupMemberRows);

      if (groupMembers) {
        for (const member of groupMembers) {
          if (member.staff && member.staff.user_id) {
            userIds.push(member.staff.user_id);
          }
        }
      }
    }

    // Remove duplicates
    return [...new Set(userIds)];
  } catch (err) {
    console.error('getAssignedStaffForStepType error:', err);
    return [];
  }
}

/**
 * Notify when a job is started without pre-job images
 * @param {string} companyId - Company UUID
 * @param {string} locationId - Location UUID
 * @param {string} jobCode - Job code
 * @param {string} vehicleInfo - Vehicle information
 * @param {number} jobId - Job ID
 * @param {string} staffName - Name of staff who started the job
 */
async function notifyMissingPreJobImages(companyId, locationId, jobCode, vehicleInfo, jobId, staffName) {
  try {
    const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
    const message = `⚠️ ${jobLabel} started WITHOUT pre-job images! Started by: ${staffName}`;

    // Get assigned staff for pre-job steps
    const assignedUserIds = await getAssignedStaffForStepType(jobId, companyId, 'pre_job');

    // Create notifications for assigned staff
    const notifications = [];
    for (const userId of assignedUserIds) {
      const result = await createNotification({
        companyId,
        locationId,
        userId,
        targetTierLevels: [4, 5],
        type: NOTIFICATION_TYPES.MISSING_PRE_JOB_IMAGES,
        message,
        severity: SEVERITY.HIGH,
        actionLink: `/jobs?jobId=${jobId}`,
        jobId,
      });
      notifications.push(result);
    }

    // Also broadcast to tier 3 and 4 supervisors/managers
    const broadcastResult = await broadcastToTiers({
      companyId,
      locationId,
      targetTierLevels: [3, 4],
      type: NOTIFICATION_TYPES.MISSING_PRE_JOB_IMAGES,
      message,
      severity: SEVERITY.HIGH,
      actionLink: `/jobs?jobId=${jobId}`,
      jobId,
    });

    return { success: true, notifications, broadcastResult };
  } catch (err) {
    console.error('notifyMissingPreJobImages error:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify when a job is completed without post-job images
 * @param {string} companyId - Company UUID
 * @param {string} locationId - Location UUID
 * @param {string} jobCode - Job code
 * @param {string} vehicleInfo - Vehicle information
 * @param {number} jobId - Job ID
 * @param {string} staffName - Name of staff who completed the step
 */
async function notifyMissingPostJobImages(companyId, locationId, jobCode, vehicleInfo, jobId, staffName) {
  try {
    const jobLabel = formatJobVehicleLabel(jobCode, vehicleInfo, jobId);
    const message = `⚠️ ${jobLabel} marked ready WITHOUT post-job images/videos! Completed by: ${staffName}`;

    // Get assigned staff for recheck steps
    const assignedUserIds = await getAssignedStaffForStepType(jobId, companyId, 'recheck');

    // Create notifications for assigned staff
    const notifications = [];
    for (const userId of assignedUserIds) {
      const result = await createNotification({
        companyId,
        locationId,
        userId,
        targetTierLevels: [4, 5],
        type: NOTIFICATION_TYPES.MISSING_POST_JOB_IMAGES,
        message,
        severity: SEVERITY.HIGH,
        actionLink: `/jobs?jobId=${jobId}`,
        jobId,
      });
      notifications.push(result);
    }

    // Also broadcast to tier 3 and 4 supervisors/managers
    const broadcastResult = await broadcastToTiers({
      companyId,
      locationId,
      targetTierLevels: [3, 4],
      type: NOTIFICATION_TYPES.MISSING_POST_JOB_IMAGES,
      message,
      severity: SEVERITY.HIGH,
      actionLink: `/jobs?jobId=${jobId}`,
      jobId,
    });

    return { success: true, notifications, broadcastResult };
  } catch (err) {
    console.error('notifyMissingPostJobImages error:', err);
    return { success: false, error: err.message };
  }
}

// ============================================
// DAILY OPERATIONS NOTIFICATIONS
// ============================================

/**
 * Get unique user IDs for tier 2 & 3 for a company (across all locations).
 * Used to send one opening/closing reminder per user, not per location.
 */
async function getUniqueTier2And3UserIdsForCompany(companyId) {
  const userIds = new Set();

  // Staff at any location in this company with tier 2 or 3
  const { data: staff, error: staffError } = await query(
    `SELECT user_id FROM staff
     WHERE company_id = $1 AND tier_level IN (2, 3) AND user_id IS NOT NULL`,
    [companyId]
  );

  if (!staffError && staff) {
    staff.forEach((s) => userIds.add(s.user_id));
  }

  // Company-level users tier 2 (same as broadcastToTiers for [2,3]: only tier 2)
  const { data: upperUsers, error: upperError } = await query(
    `SELECT id FROM users WHERE company_id = $1 AND tier_level = 2`,
    [companyId]
  );

  if (!upperError && upperUsers) {
    upperUsers.forEach((u) => userIds.add(u.id));
  }

  return [...userIds];
}

/**
 * Notify about Opening Sheet reminder (daily 9:50-10:00 AM)
 * Targets Tiers 2 & 3 — one notification per user per company (no per-location duplicates).
 */
async function notifyOpeningSheetReminder(companyId, locationId) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    type: NOTIFICATION_TYPES.OPENING_SHEET_REMINDER,
    message: `📋 Opening Sheet Reminder: Please complete today's opening sheet checklist.`,
    severity: SEVERITY.HIGH,
    actionLink: "/opening-sheet",
  });
}

/**
 * Notify about Closing Sheet reminder (daily 9:50-10:00 AM next day or evening)
 * Targets Tiers 2 & 3 — one notification per user per company (no per-location duplicates).
 */
async function notifyClosingSheetReminder(companyId, locationId) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    type: NOTIFICATION_TYPES.CLOSING_SHEET_REMINDER,
    message: `📋 Closing Sheet Reminder: Please complete today's closing sheet checklist.`,
    severity: SEVERITY.HIGH,
    actionLink: "/closing-sheet",
  });
}

/**
 * Notify Clock In event (popup for all tiers).
 * Stores a {{at:ISO}} placeholder so the frontend renders in the browser's timezone.
 * @param {string} isoTimestamp - UTC ISO timestamp of the clock-in event
 */
async function notifyClockIn(companyId, locationId, userId, staffName, isoTimestamp) {
  const tag = isoTimestamp ? `{{at:${isoTimestamp}}}` : "—";

  // Notify the specific user
  await createNotification({
    companyId,
    locationId,
    userId,
    targetTierLevels: null,
    type: NOTIFICATION_TYPES.CLOCK_IN,
    message: `✅ Clock In successful at ${tag}. Have a productive day!`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });

  // Also broadcast to managers (Tier 1, 2, 3) for visibility
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.CLOCK_IN,
    message: `${staffName} clocked in at ${tag}`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });
}

/**
 * Notify Clock Out event (popup for all tiers).
 * Stores a {{at:ISO}} placeholder so the frontend renders in the browser's timezone.
 * @param {string} isoTimestamp - UTC ISO timestamp of the clock-out event
 */
async function notifyClockOut(companyId, locationId, userId, staffName, isoTimestamp) {
  const tag = isoTimestamp ? `{{at:${isoTimestamp}}}` : "—";

  // Notify the specific user
  await createNotification({
    companyId,
    locationId,
    userId,
    targetTierLevels: null,
    type: NOTIFICATION_TYPES.CLOCK_OUT,
    message: `👋 Clock Out successful at ${tag}. See you tomorrow!`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });

  // Also broadcast to managers (Tier 1, 2, 3) for visibility
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.CLOCK_OUT,
    message: `${staffName} clocked out at ${tag}`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });
}

/**
 * Notify the employee that their attendance was approved.
 */
async function notifyAttendanceApproved({
  companyId,
  locationId,
  employeeUserId,
  approverName,
  dateLabel,
}) {
  if (!employeeUserId) return { success: false, error: "employeeUserId required" };
  const when = dateLabel ? ` for ${dateLabel}` : "";
  return createNotification({
    companyId,
    locationId: locationId || null,
    userId: employeeUserId,
    targetTierLevels: null,
    type: NOTIFICATION_TYPES.ATTENDANCE_APPROVED,
    message: `Your attendance${when} was approved by ${approverName || "a manager"}.`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });
}

/**
 * Notify the employee that their attendance was rejected.
 */
async function notifyAttendanceRejected({
  companyId,
  locationId,
  employeeUserId,
  approverName,
  dateLabel,
  reason,
}) {
  if (!employeeUserId) return { success: false, error: "employeeUserId required" };
  const when = dateLabel ? ` for ${dateLabel}` : "";
  const reasonPart = reason ? ` Reason: ${String(reason).slice(0, 200)}` : "";
  return createNotification({
    companyId,
    locationId: locationId || null,
    userId: employeeUserId,
    targetTierLevels: null,
    type: NOTIFICATION_TYPES.ATTENDANCE_REJECTED,
    message: `Your attendance${when} was rejected by ${approverName || "a manager"}.${reasonPart}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/attendance",
  });
}

/**
 * Notify the employee that a manager marked their attendance (and optionally managers for visibility).
 */
async function notifyAttendanceMarkedByManager({
  companyId,
  locationId,
  employeeUserId,
  staffName,
  markerName,
  dateLabel,
  status,
}) {
  const when = dateLabel ? ` for ${dateLabel}` : "";
  const statusLabel = (status || "present").replace(/_/g, " ");

  if (employeeUserId) {
    await createNotification({
      companyId,
      locationId: locationId || null,
      userId: employeeUserId,
      targetTierLevels: null,
      type: NOTIFICATION_TYPES.ATTENDANCE_MARKED,
      message: `${markerName || "A manager"} marked your attendance as ${statusLabel}${when}.`,
      severity: SEVERITY.LOW,
      actionLink: "/attendance",
    });
  }

  return broadcastToTiers({
    companyId,
    locationId: locationId || null,
    targetTierLevels: [1, 2, 11],
    type: NOTIFICATION_TYPES.ATTENDANCE_MARKED,
    message: `${markerName || "A manager"} marked attendance for ${staffName || "staff"} as ${statusLabel}${when}.`,
    severity: SEVERITY.LOW,
    actionLink: "/attendance",
  });
}

/**
 * Notify managers that a leave/absentee request was submitted (pending).
 */
async function notifyLeaveSubmitted({
  companyId,
  locationId,
  staffName,
  category,
  dateLabel,
  excludeUserId = null,
}) {
  const kind = category === "absentee" ? "absentee" : "leave";
  const when = dateLabel ? ` for ${dateLabel}` : "";
  const message = `${staffName || "A staff member"} submitted a ${kind} request${when} (pending approval).`;

  // Fan out per recipient so we can skip the submitter (e.g. Tier 2 leave → pending for T1).
  const collected = await collectTierRecipients(
    companyId,
    locationId || null,
    [1, 2, 3, 11],
    false
  );
  if (!collected.success) return collected;

  const recipients = (collected.recipients || []).filter(
    (r) => excludeUserId == null || String(r.id) !== String(excludeUserId)
  );
  if (recipients.length === 0) return { success: true, count: 0 };

  const notificationsToInsert = recipients.map((r) => ({
    company_id: companyId,
    location_id: locationId || null,
    user_id: r.id,
    target_tier_levels: [1, 2, 3, 11],
    type: NOTIFICATION_TYPES.LEAVE_SUBMITTED,
    message,
    severity: SEVERITY.MEDIUM,
    action_link: resolveNotificationActionLink("/attendance?tab=pending", r.tier_level),
    job_id: null,
    time_display: getRelativeTimeDisplay(new Date()),
    is_read: false,
    created_at: new Date().toISOString(),
  }));

  const { data: inserted, error: insertError } = await insertMany("notifications", notificationsToInsert);
  if (insertError) {
    console.error("notifyLeaveSubmitted insert:", insertError);
    return { success: false, error: insertError.message };
  }

  void sendPushToUsers(
    recipients.map((r) => r.id),
    {
      title: formatNotificationTypeForPush(NOTIFICATION_TYPES.LEAVE_SUBMITTED),
      body: message,
      tag: `crm-leave-submitted-${Date.now()}`,
      url: "/attendance?tab=pending",
    }
  );

  return { success: true, count: inserted ? inserted.length : 0 };
}

/**
 * Notify the employee about leave approve/reject.
 */
async function notifyLeaveDecision({
  companyId,
  locationId,
  employeeUserId,
  approved,
  approverName,
  dateLabel,
}) {
  if (!employeeUserId) return { success: false, error: "employeeUserId required" };
  const when = dateLabel ? ` for ${dateLabel}` : "";
  return createNotification({
    companyId,
    locationId: locationId || null,
    userId: employeeUserId,
    targetTierLevels: null,
    type: NOTIFICATION_TYPES.LEAVE_DECISION,
    message: approved
      ? `Your leave/absentee request${when} was approved by ${approverName || "a manager"}.`
      : `Your leave/absentee request${when} was rejected by ${approverName || "a manager"}.`,
    severity: approved ? SEVERITY.LOW : SEVERITY.MEDIUM,
    actionLink: "/attendance?tab=leaves",
  });
}

/**
 * Tier 3–5 checked out with day rating ≤ 3 — notify Tier 1 and Tier 2 (separate action links per tier).
 */
async function notifyAttendanceLowDayRatingToTier12({
  companyId,
  locationId,
  staffName,
  staffTierLevel,
  rating,
  ratingFeedback,
}) {
  const snippet = (ratingFeedback || "").trim();
  const tierLabel = staffTierLevel != null ? ` (Tier ${staffTierLevel})` : "";
  const feedbackPart = snippet
    ? ` Feedback: "${snippet.length > 400 ? `${snippet.slice(0, 400)}…` : snippet}"`
    : "";
  const message = `⚠️ Low day rating (${rating}/5): ${staffName}${tierLabel} checked out.${feedbackPart}`;

  const base = {
    companyId,
    locationId,
    message,
    type: NOTIFICATION_TYPES.ATTENDANCE_LOW_DAY_RATING,
    severity: SEVERITY.HIGH,
  };

  await broadcastToTiers({
    ...base,
    targetTierLevels: [1],
    actionLink: "/attendance",
  });
  await broadcastToTiers({
    ...base,
    targetTierLevels: [2],
    actionLink: "/attendance",
  });
}

/**
 * Notify Late Arrival/Late Punch In (daily conditional check)
 * Targets Tiers 1 & 2
 */
async function notifyLateArrival(companyId, locationId, staffName, expectedTime, actualTime, delayMinutes) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.LATE_ARRIVAL,
    message: `⚠️ Late Arrival Alert: ${staffName} clocked in ${delayMinutes} minutes late (Expected: ${expectedTime}, Actual: ${actualTime})`,
    severity: delayMinutes > 30 ? SEVERITY.HIGH : SEVERITY.MEDIUM,
    actionLink: "/attendance",
  });
}

/**
 * Notify when a person has worked 6 consecutive days (7th day warning)
 * Targets Tiers 2 & 3
 */
async function notifyConsecutiveDaysWorked(companyId, locationId, staffName, consecutiveDays) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    type: NOTIFICATION_TYPES.CONSECUTIVE_DAYS_WORKED,
    message: `⚠️ Overtime Alert: ${staffName} has worked ${consecutiveDays} consecutive days. Consider scheduling a day off.`,
    severity: SEVERITY.HIGH,
    actionLink: "/attendance",
  });
}

// ============================================
// REVIEW & QUALITY NOTIFICATIONS
// ============================================

/**
 * Notify Low Review Alert (≤3 stars)
 * Targets Tiers 1, 2, 3
 */
async function notifyLowReview(companyId, locationId, customerName, rating, jobCode, feedback, jobId = null, vehicleInfo = null) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, vehicleInfo, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.LOW_REVIEW_ALERT,
    message: `⭐ Low Review Alert: ${customerName} gave ${rating} star${rating > 1 ? 's' : ''} for ${jobLabel}. ${feedback ? `Feedback: "${feedback.substring(0, 100)}..."` : ''}`,
    severity: rating <= 2 ? SEVERITY.CRITICAL : SEVERITY.HIGH,
    actionLink: "/reviews",
  });
}

/**
 * Notify Washroom Cleanliness check (every 4 hours)
 * Targets Tiers 2 & 3
 */
async function notifyWashroomCleanliness(companyId, locationId) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    locationScopedOnly: true,
    type: NOTIFICATION_TYPES.WASHROOM_CLEANLINESS,
    message: `🚿 Washroom Cleanliness Check: Time for the scheduled washroom cleanliness inspection.`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/facilities",
  });
}

/**
 * Notify Travel Path check (every 2 hours)
 * Targets Tiers 2 & 3
 * Routine check reminder to follow assigned route and visit all covered areas/stores
 */
async function notifyTravelPathCheck(companyId, locationId) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    locationScopedOnly: true,
    type: NOTIFICATION_TYPES.TRAVEL_PATH_CHECK,
    message: `🛤️ Travel Path Check: Follow your assigned route and visit all covered areas/stores to verify that everything is okay in each store. Check for any problems or issues that need attention.`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/facilities",
  });
}

/**
 * Notify Yellow Towels Expiry
 * Targets Tiers 2, 3, 4
 * Weekly reminder on Friday at 10:00 AM to change towels and all related items
 */
async function notifyYellowTowelsExpiry(companyId, locationId, expiryDetails) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3, 4],
    type: NOTIFICATION_TYPES.YELLOW_TOWELS_EXPIRY,
    message: `🟡 Yellow Towels Reminder: Please change the yellow towels and all related items. This is your weekly reminder to ensure all towels and related items are replaced.`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/inventory",
  });
}

// ============================================
// VENDOR & PAYMENT NOTIFICATIONS
// ============================================

/**
 * Notify Vendor Payment Due
 * Targets Tiers 2 & 3
 */
async function notifyVendorPaymentDue(companyId, locationId, vendorName, amount, dueDate, daysUntilDue) {
  const urgency = daysUntilDue <= 0 ? 'OVERDUE' : daysUntilDue <= 3 ? 'Due Soon' : 'Upcoming';
  const severity = daysUntilDue <= 0 ? SEVERITY.CRITICAL : daysUntilDue <= 3 ? SEVERITY.HIGH : SEVERITY.MEDIUM;

  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    type: NOTIFICATION_TYPES.VENDOR_PAYMENT_DUE,
    message: `💰 Vendor Payment ${urgency}: ${vendorName} - $${amount.toLocaleString()} due on ${dueDate}${daysUntilDue <= 0 ? ' (OVERDUE!)' : ` (${daysUntilDue} days left)`}`,
    severity,
    actionLink: "/vendors",
  });
}

// ============================================
// MAINTENANCE REMINDER NOTIFICATIONS (Customer Services)
// ============================================

/**
 * Notify PPF Maintenance Wash Due (every 6 months)
 * Targets Tiers 2 & 3 (+ customer notification if supported)
 */
async function notifyPPFMaintenanceDue(companyId, locationId, customerName, vehicleInfo, lastServiceDate, dueDate) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    type: NOTIFICATION_TYPES.PPF_MAINTENANCE_DUE,
    message: `🛡️ PPF Maintenance Due: ${customerName}'s ${vehicleInfo} is due for PPF maintenance wash. Last service: ${lastServiceDate}, Due: ${dueDate}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/customers",
  });
}

/**
 * Notify Ceramic Coating Wash Due (yearly)
 * Targets Tiers 2 & 3 (+ customer notification if supported)
 */
async function notifyCeramicCoatingDue(companyId, locationId, customerName, vehicleInfo, lastServiceDate, dueDate) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3],
    type: NOTIFICATION_TYPES.CERAMIC_COATING_DUE,
    message: `✨ Ceramic Coating Maintenance Due: ${customerName}'s ${vehicleInfo} is due for ceramic coating maintenance. Last service: ${lastServiceDate}, Due: ${dueDate}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/customers",
  });
}

// ============================================
// SERVICE TIME ESCALATION NOTIFICATIONS
// ============================================

/**
 * Notify Service Time Exceeded - Level 1 (5 minutes)
 * Targets Tier 2
 */
async function notifyServiceTimeExceeded5Min(companyId, locationId, jobCode, serviceName, expectedTime, actualTime, jobId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2],
    type: NOTIFICATION_TYPES.SERVICE_TIME_EXCEEDED_5MIN,
    message: `⏱️ Service Delay (5 min): ${jobLabel} — ${serviceName} is exceeding expected time. Expected: ${expectedTime} min, Current: ${actualTime} min`,
    severity: SEVERITY.MEDIUM,
    actionLink: `/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * Notify Service Time Exceeded - Level 2 (10 minutes)
 * Targets Tier 2
 */
async function notifyServiceTimeExceeded10Min(companyId, locationId, jobCode, serviceName, expectedTime, actualTime, jobId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2],
    type: NOTIFICATION_TYPES.SERVICE_TIME_EXCEEDED_10MIN,
    message: `⏱️⏱️ Service Delay (10 min): ${jobLabel} — ${serviceName} significantly exceeded expected time! Expected: ${expectedTime} min, Current: ${actualTime} min`,
    severity: SEVERITY.HIGH,
    actionLink: `/jobs?jobId=${jobId}`,
    jobId,
  });
}

/**
 * Notify Service Time Exceeded - Level 3 (15 minutes)
 * Targets Tier 2
 */
async function notifyServiceTimeExceeded15Min(companyId, locationId, jobCode, serviceName, expectedTime, actualTime, jobId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2],
    type: NOTIFICATION_TYPES.SERVICE_TIME_EXCEEDED_15MIN,
    message: `🚨 CRITICAL Service Delay (15+ min): ${jobLabel} — ${serviceName} is critically delayed! Immediate attention required. Expected: ${expectedTime} min, Current: ${actualTime} min`,
    severity: SEVERITY.CRITICAL,
    actionLink: `/jobs?jobId=${jobId}`,
    jobId,
  });
}

// ============================================
// STOCK & CASH MANAGEMENT NOTIFICATIONS
// ============================================

/**
 * Notify Stock Mismatch (Opening vs Closing electrical components)
 * Targets Tiers 1 & 2
 */
async function notifyStockMismatch(companyId, locationId, itemName, openingQty, closingQty, discrepancy) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.STOCK_MISMATCH,
    message: `📦 Stock Mismatch Alert: ${itemName} - Opening: ${openingQty}, Closing: ${closingQty}, Discrepancy: ${discrepancy} units. Please investigate.`,
    severity: SEVERITY.HIGH,
    actionLink: "/inventory",
  });
}

/**
 * Notify Cash Discrepancy (>$10 difference between cash in hand and punched)
 * Targets Tiers 1 & 2
 */
async function notifyCashDiscrepancy(companyId, locationId, cashInHand, cashPunched, discrepancy) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.CASH_DISCREPANCY,
    message: `💵 Cash Discrepancy Alert: CASH IN HAND (${cashInHand.toLocaleString()}) vs CASH PUNCHED (${cashPunched.toLocaleString()}) - Discrepancy: ${Math.abs(discrepancy).toLocaleString()}. Any discrepancy more than 10 requires attention.`,
    severity: Math.abs(discrepancy) > 50 ? SEVERITY.CRITICAL : SEVERITY.HIGH,
    actionLink: "/billing",
  });
}

/**
 * Notify Cash Skim Alert ($10,000+ cash in store needs to be skimmed)
 * Targets Tiers 1, 2, 3
 */
async function notifyCashSkimAlert(companyId, locationId, totalCash, threshold = 10000) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.CASH_SKIM_ALERT,
    message: `🏦 Cash Skim Required: Store has $${totalCash.toLocaleString()} cash on hand (threshold: $${threshold.toLocaleString()}). Please enter the skimmed amount in the "Cash Collection (Skim)" tab in Billing.`,
    severity: SEVERITY.HIGH,
    actionLink: "/billing",
  });
}

/**
 * Notify Cash Skim Reminder (Evening reminder to ensure entry is completed)
 * Targets Tiers 1, 2, 3
 */
async function notifyCashSkimReminder(companyId, locationId, totalCash, threshold = 10000) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2, 3],
    type: NOTIFICATION_TYPES.CASH_SKIM_ALERT,
    message: `⏰ Reminder: Store has $${totalCash.toLocaleString()} cash on hand (exceeds $${threshold.toLocaleString()} threshold). Please ensure cash collection entry is completed in the "Cash Collection (Skim)" tab in Billing.`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/billing",
  });
}

/**
 * Process Cash Skim Evening Reminders
 * Called by scheduler every evening to remind about pending cash skim entries
 */
async function processCashSkimReminders() {
  try {
    console.log("💰 Processing Cash Skim Evening Reminders...");

    const today = new Date().toISOString().split('T')[0];
    const threshold = 10000;

    // Get all locations with cash exceeding threshold today
    const { data: cashReports, error: cashError } = await query(
      `SELECT dcr.company_id, dcr.location_id, dcr.report_date, dcr.cash_in_hand,
              l.id AS location_id, l.name AS location_name, l.company_id AS location_company_id
       FROM daily_cash_reports dcr
       INNER JOIN locations l ON l.id = dcr.location_id
       WHERE dcr.report_date = $1 AND dcr.cash_in_hand > $2`,
      [today, threshold]
    );

    if (cashError) throw cashError;

    if (!cashReports || cashReports.length === 0) {
      return { success: true, sentCount: 0, message: "No locations with cash exceeding threshold" };
    }

    let sentCount = 0;

    for (const report of cashReports) {
      // Check if cash collection entry already exists for today
      const { data: existingEntry, error: checkError } = await query(
        `SELECT id FROM cash_collection_skim
         WHERE company_id = $1 AND location_id = $2 AND collection_date = $3
         LIMIT 1`,
        [report.company_id, report.location_id, today]
      );

      if (checkError) {
        console.error(`Error checking existing entry for location ${report.location_id}:`, checkError);
        continue;
      }

      // Only send reminder if entry doesn't exist
      if (!existingEntry || existingEntry.length === 0) {
        await notifyCashSkimReminder(
          report.company_id,
          report.location_id,
          parseFloat(report.cash_in_hand) || 0,
          threshold
        );
        sentCount++;
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processCashSkimReminders error:", err);
    return { success: false, error: err.message };
  }
}

// ============================================
// EQUIPMENT & MAINTENANCE NOTIFICATIONS
// ============================================

/**
 * Notify Electrical Maintenance Check (every 2 months)
 * Targets Tiers 1 & 2
 */
async function notifyElectricalMaintenanceDue(companyId, locationId, lastCheckDate) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.ELECTRICAL_MAINTENANCE_DUE,
    message: `🔌 Electrical Maintenance Due: Scheduled electrical maintenance and equipment check is due.${lastCheckDate ? ` Last check: ${lastCheckDate}` : ''} Please schedule inspection.`,
    severity: SEVERITY.HIGH,
    actionLink: "/maintenance",
  });
}

// ============================================
// SCHEDULED NOTIFICATION PROCESSORS
// ============================================

/**
 * Process Opening/Closing Sheet reminders for all companies
 * Called by scheduler at 9:50-10:00 AM.
 * Sends one Opening and one Closing reminder per user per company (no per-location duplicates).
 */
async function processOpeningClosingSheetReminders() {
  try {
    console.log("📋 Processing Opening/Closing Sheet reminders...");

    const { data: companies, error } = await query(
      `SELECT id FROM companies WHERE is_active = true`
    );

    if (error) throw error;

    const today = new Date().toISOString().split("T")[0];
    const todayStart = new Date(today + "T00:00:00.000Z").toISOString();
    const todayEnd = new Date(today + "T23:59:59.999Z").toISOString();
    let sentCount = 0;

    for (const company of companies || []) {
      const userIds = await getUniqueTier2And3UserIdsForCompany(company.id);
      if (userIds.length === 0) continue;

      // Find users who already have opening/closing reminder today (avoid duplicates)
      const { data: existingToday } = await query(
        `SELECT user_id, type FROM notifications
         WHERE company_id = $1
           AND type = ANY($2::text[])
           AND created_at >= $3 AND created_at <= $4`,
        [
          company.id,
          [NOTIFICATION_TYPES.OPENING_SHEET_REMINDER, NOTIFICATION_TYPES.CLOSING_SHEET_REMINDER],
          todayStart,
          todayEnd,
        ]
      );

      const hasOpening = new Set(
        (existingToday || [])
          .filter((n) => n.type === NOTIFICATION_TYPES.OPENING_SHEET_REMINDER)
          .map((n) => n.user_id)
      );
      const hasClosing = new Set(
        (existingToday || [])
          .filter((n) => n.type === NOTIFICATION_TYPES.CLOSING_SHEET_REMINDER)
          .map((n) => n.user_id)
      );

      const now = new Date().toISOString();
      const timeDisplay = getRelativeTimeDisplay(new Date());
      const toInsert = [];

      for (const userId of userIds) {
        if (!hasOpening.has(userId)) {
          toInsert.push({
            company_id: company.id,
            location_id: null,
            user_id: userId,
            target_tier_levels: [2, 3],
            type: NOTIFICATION_TYPES.OPENING_SHEET_REMINDER,
            message: "📋 Opening Sheet Reminder: Please complete today's opening sheet checklist.",
            severity: SEVERITY.HIGH,
            action_link: "/opening-sheet",
            time_display: timeDisplay,
            is_read: false,
            created_at: now,
          });
        }
        if (!hasClosing.has(userId)) {
          toInsert.push({
            company_id: company.id,
            location_id: null,
            user_id: userId,
            target_tier_levels: [2, 3],
            type: NOTIFICATION_TYPES.CLOSING_SHEET_REMINDER,
            message: "📋 Closing Sheet Reminder: Please complete today's closing sheet checklist.",
            severity: SEVERITY.HIGH,
            action_link: "/closing-sheet",
            time_display: timeDisplay,
            is_read: false,
            created_at: now,
          });
        }
      }

      if (toInsert.length > 0) {
        const openingClosingInsert = await insertMany("notifications", toInsert);
        const { error: insertErr } = openingClosingInsert;
        if (!insertErr) sentCount += toInsert.length;
        else console.error("Opening/Closing reminder insert error:", insertErr);
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processOpeningClosingSheetReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Late Arrival checks
 * Called by scheduler after expected start time
 */
async function processLateArrivalChecks(expectedStartHour = 9, graceMinutes = 15) {
  try {
    console.log("⏰ Processing Late Arrival checks...");

    const today = new Date();
    const todayStart = new Date(today.toISOString().split('T')[0] + 'T00:00:00.000Z');
    const todayEnd = new Date(today.toISOString().split('T')[0] + 'T23:59:59.999Z');

    // Expected time with grace period
    const expectedTime = new Date(todayStart);
    expectedTime.setHours(expectedStartHour, graceMinutes, 0, 0);

    // Get attendance records marked after grace period
    const { data: lateAttendance, error } = await query(
      `SELECT a.*,
        json_build_object(
          'first_name', s.first_name,
          'last_name', s.last_name,
          'company_id', s.company_id,
          'location_id', s.location_id
        ) AS staff
       FROM attendance a
       LEFT JOIN staff s ON s.id = a.employee_id
       WHERE a.created_at >= $1 AND a.created_at <= $2 AND a.in_time IS NOT NULL`,
      [todayStart.toISOString(), todayEnd.toISOString()]
    );

    if (error) throw error;

    let notificationCount = 0;
    for (const record of (lateAttendance || [])) {
      if (!record.in_time || !record.staff) continue;

      const inTime = new Date(record.in_time);
      if (inTime > expectedTime) {
        const delayMinutes = Math.round((inTime - expectedTime) / 60000);
        const staffName = `${record.staff.first_name} ${record.staff.last_name}`;

        // Check if notification already sent for this person today
        const { data: existing } = await queryOne(
          `SELECT id FROM notifications
           WHERE company_id = $1 AND type = $2
             AND message ILIKE $3 AND created_at >= $4
           LIMIT 1`,
          [record.company_id, NOTIFICATION_TYPES.LATE_ARRIVAL, `%${staffName}%`, todayStart.toISOString()]
        );

        if (!existing) {
          await notifyLateArrival(
            record.company_id,
            record.location_id,
            staffName,
            `${expectedStartHour}:${String(graceMinutes).padStart(2, '0')}`,
            inTime.toLocaleTimeString(),
            delayMinutes
          );
          notificationCount++;
        }
      }
    }

    return { success: true, notificationCount };
  } catch (err) {
    console.error("processLateArrivalChecks error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process late check-ins and send notifications to T1/T2
 * Called after check-in or periodically
 */
async function processLateCheckinNotifications(companyId = null) {
  try {
    let lateCheckinSql = `
      SELECT lc.*,
        json_build_object(
          'id', s.id,
          'first_name', s.first_name,
          'last_name', s.last_name,
          'tier_level', s.tier_level,
          'user_id', s.user_id
        ) AS staff,
        json_build_object('id', l.id, 'name', l.name) AS locations
      FROM late_checkins lc
      LEFT JOIN staff s ON s.id = lc.staff_id
      LEFT JOIN locations l ON l.id = lc.location_id
      WHERE lc.notification_sent = false
      ORDER BY lc.created_at ASC`;
    const lateCheckinParams = [];
    if (companyId) {
      lateCheckinSql = lateCheckinSql.replace(
        "WHERE lc.notification_sent = false",
        "WHERE lc.notification_sent = false AND lc.company_id = $1"
      );
      lateCheckinParams.push(companyId);
    }
    const { data: lateCheckins, error } = await query(lateCheckinSql, lateCheckinParams);

    if (error) throw error;

    let notificationCount = 0;
    for (const lateCheckin of (lateCheckins || [])) {
      if (!lateCheckin.staff) continue;

      const staffName = `${lateCheckin.staff.first_name} ${lateCheckin.staff.last_name}`;
      const scheduledTime = lateCheckin.scheduled_check_in_time;
      const actualTime = new Date(lateCheckin.actual_check_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const delayMinutes = lateCheckin.late_by_minutes;

      // Send notification to T1/T2
      await notifyLateArrival(
        lateCheckin.company_id,
        lateCheckin.location_id,
        staffName,
        scheduledTime,
        actualTime,
        delayMinutes
      );

      // Mark notification as sent
      await update(
        "late_checkins",
        {
          notification_sent: true,
          notification_sent_at: new Date().toISOString(),
        },
        "id = $1",
        [lateCheckin.id]
      );

      notificationCount++;
    }

    return { success: true, notificationCount };
  } catch (err) {
    console.error("processLateCheckinNotifications error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Check for absent status and send alerts to T1/T2
 * Called daily to check for staff who didn't check in
 */
async function processAbsentStatusAlerts(companyId = null) {
  try {
    const today = new Date().toISOString().split('T')[0];
    const todayStart = new Date(today + 'T00:00:00.000Z').toISOString();
    const todayEnd = new Date(today + 'T23:59:59.999Z').toISOString();

    // Get all active schedules for today
    let scheduleSql = `
      SELECT ss.*,
        json_build_object(
          'id', s.id,
          'first_name', s.first_name,
          'last_name', s.last_name,
          'tier_level', s.tier_level,
          'company_id', s.company_id,
          'location_id', s.location_id
        ) AS staff
      FROM staff_schedules ss
      LEFT JOIN staff s ON s.id = ss.staff_id
      WHERE ss.schedule_date = $1 AND ss.is_active = true`;
    const scheduleParams = [today];
    if (companyId) {
      scheduleSql += ` AND ss.company_id = $2`;
      scheduleParams.push(companyId);
    }
    const { data: schedules, error: scheduleError } = await query(scheduleSql, scheduleParams);

    if (scheduleError) throw scheduleError;

    let alertCount = 0;
    const currentTime = new Date();
    const currentTimeStr = currentTime.toTimeString().slice(0, 5);

    for (const schedule of (schedules || [])) {
      if (!schedule.staff) continue;

      // Check if staff has checked in today
      const { data: attendance } = await queryOne(
        `SELECT id, in_time FROM attendance
         WHERE company_id = $1 AND employee_id = $2
           AND created_at >= $3 AND created_at <= $4
         LIMIT 1`,
        [schedule.company_id, schedule.staff_id, todayStart, todayEnd]
      );

      // If no attendance and it's past the scheduled time + grace period
      if (!attendance || !attendance.in_time) {
        const scheduledTime = new Date(`2000-01-01T${schedule.check_in_time}`);
        const gracePeriod = (schedule.grace_period_minutes || 15) * 60000;
        const deadlineTime = new Date(scheduledTime.getTime() + gracePeriod);
        const deadlineTimeStr = deadlineTime.toTimeString().slice(0, 5);

        // Only send alert if current time is past deadline
        if (currentTimeStr > deadlineTimeStr) {
          const staffName = `${schedule.staff.first_name} ${schedule.staff.last_name}`;

          // Check if alert already sent today
          const { data: existingAlert } = await queryOne(
            `SELECT id FROM notifications
             WHERE company_id = $1 AND type = $2
               AND message ILIKE $3 AND created_at >= $4
             LIMIT 1`,
            [schedule.company_id, NOTIFICATION_TYPES.LATE_ARRIVAL, `%${staffName}%Absent%`, todayStart]
          );

          if (!existingAlert) {
            await broadcastToTiers({
              companyId: schedule.company_id,
              locationId: schedule.location_id || schedule.staff.location_id,
              targetTierLevels: [1, 2],
              type: NOTIFICATION_TYPES.LATE_ARRIVAL,
              message: `⚠️ Absent Alert: ${staffName} has not checked in today (Scheduled: ${schedule.check_in_time})`,
              severity: SEVERITY.HIGH,
              actionLink: "/attendance",
            });

            alertCount++;
          }
        }
      }
    }

    return { success: true, alertCount };
  } catch (err) {
    console.error("processAbsentStatusAlerts error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Consecutive Days Worked checks (7th day alert)
 * Called by scheduler daily
 */
async function processConsecutiveDaysWorkedChecks() {
  try {
    console.log("📅 Processing Consecutive Days Worked checks...");

    // Get all active staff
    const { data: allStaff, error: staffError } = await query(
      `SELECT id, first_name, last_name, company_id, location_id FROM staff WHERE status = 'active'`
    );

    if (staffError) throw staffError;

    let notificationCount = 0;

    for (const staff of (allStaff || [])) {
      // Check attendance for last 7 days
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const { data: attendance, error: attError } = await query(
        `SELECT id, created_at, status FROM attendance
         WHERE employee_id = $1 AND company_id = $2
           AND created_at >= $3 AND status = ANY($4::text[])`,
        [staff.id, staff.company_id, sevenDaysAgo.toISOString(), ['present', 'late', 'half_day']]
      );

      if (attError) continue;

      // Count consecutive days
      if (attendance && attendance.length >= 6) {
        const uniqueDays = new Set(attendance.map(a =>
          new Date(a.created_at).toISOString().split('T')[0]
        ));

        if (uniqueDays.size >= 6) {
          // Check if already notified
          const today = new Date().toISOString().split('T')[0];
          const { data: existing } = await queryOne(
            `SELECT id FROM notifications
             WHERE company_id = $1 AND type = $2
               AND message ILIKE $3 AND created_at >= $4
             LIMIT 1`,
            [staff.company_id, NOTIFICATION_TYPES.CONSECUTIVE_DAYS_WORKED, `%${staff.first_name}%`, today + 'T00:00:00.000Z']
          );

          if (!existing) {
            await notifyConsecutiveDaysWorked(
              staff.company_id,
              staff.location_id,
              `${staff.first_name} ${staff.last_name}`,
              uniqueDays.size
            );
            notificationCount++;
          }
        }
      }
    }

    return { success: true, notificationCount };
  } catch (err) {
    console.error("processConsecutiveDaysWorkedChecks error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Washroom Cleanliness reminders
 * Called by scheduler every 4 hours - with day-level dedup per location
 */
async function processWashroomCleanlinessReminders() {
  try {
    console.log("🚿 Processing Washroom Cleanliness reminders...");

    const { data: companies, error } = await query(
      `SELECT id FROM companies WHERE is_active = true`
    );

    if (error) throw error;

    const today = new Date().toISOString().split('T')[0];
    const todayStart = new Date(today + 'T00:00:00.000Z').toISOString();

    let sentCount = 0;
    for (const company of (companies || [])) {
      const { data: locations } = await query(
        `SELECT id FROM locations WHERE company_id = $1 AND is_active = true`,
        [company.id]
      );

      for (const location of (locations || [])) {
        // Check if already sent today for this location
        const { data: existing } = await query(
          `SELECT id FROM notifications
           WHERE company_id = $1 AND location_id = $2 AND type = $3
             AND created_at >= $4
           LIMIT 1`,
          [company.id, location.id, NOTIFICATION_TYPES.WASHROOM_CLEANLINESS, todayStart]
        );

        if (existing && existing.length > 0) {
          continue;
        }

        await notifyWashroomCleanliness(company.id, location.id);
        sentCount++;
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processWashroomCleanlinessReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Travel Path Check reminders
 * Called by scheduler every 2 hours - with day-level dedup per location
 */
async function processTravelPathCheckReminders() {
  try {
    console.log("🛤️ Processing Travel Path Check reminders...");

    const { data: companies, error } = await query(
      `SELECT id FROM companies WHERE is_active = true`
    );

    if (error) throw error;

    const today = new Date().toISOString().split('T')[0];
    const todayStart = new Date(today + 'T00:00:00.000Z').toISOString();

    let sentCount = 0;
    for (const company of (companies || [])) {
      const settings = await getNotificationSettings(company.id);
      if (!settings.travel_path?.enabled) {
        continue;
      }

      const { data: locations } = await query(
        `SELECT id FROM locations WHERE company_id = $1 AND is_active = true`,
        [company.id]
      );

      for (const location of (locations || [])) {
        // Check if already sent today for this location
        const { data: existing } = await query(
          `SELECT id FROM notifications
           WHERE company_id = $1 AND location_id = $2 AND type = $3
             AND created_at >= $4
           LIMIT 1`,
          [company.id, location.id, NOTIFICATION_TYPES.TRAVEL_PATH_CHECK, todayStart]
        );

        if (existing && existing.length > 0) {
          continue;
        }

        await notifyTravelPathCheck(company.id, location.id);
        sentCount++;
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processTravelPathCheckReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify customer payment due
 */
async function notifyCustomerPaymentDue(companyId, locationId, customerName, jobCode, amount, dueDate, invoiceId, jobId) {
  const jobLabel = await resolveJobVehicleLabel(jobId, jobCode, null, companyId);
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [2, 3], // Notify tier 2 and 3
    type: NOTIFICATION_TYPES.CUSTOMER_PAYMENT_DUE,
    message: `💰 Customer Payment Due: ${customerName} - ${amount.toLocaleString()} due on ${dueDate} for ${jobLabel}`,
    severity: SEVERITY.MEDIUM,
    actionLink: "/billing",
    jobId: jobId
  });
}

/**
 * Process Customer Payment Due reminders
 * Called by scheduler daily
 */
async function processCustomerPaymentReminders() {
  try {
    console.log("💰 Processing Customer Payment Due reminders...");

    // Get all invoices with due dates that are due today
    const today = new Date().toISOString().split('T')[0];

    const { data: dueInvoices, error } = await query(
      `SELECT i.id, i.company_id, i.location_id, i.total, i.due_date,
              j.id AS job_id, j.job_code, j.customer_name AS job_customer_name,
              c.id AS customer_id, c.name AS customer_name
       FROM invoices i
       INNER JOIN jobs j ON j.id = i.job_id
       LEFT JOIN customers c ON c.id = i.customer_id
       WHERE i.status IN ('pending', 'partial')
         AND i.due_date = $1
         AND i.due_date IS NOT NULL`,
      [today]
    );

    if (error) throw error;

    let sentCount = 0;

    for (const invoice of (dueInvoices || [])) {
      if (!invoice.due_date || !invoice.job_id) continue;

      const customerName = invoice.customer_name || invoice.job_customer_name || 'Customer';
      const jobCode = invoice.job_code || `Job #${invoice.job_id}`;
      const amount = parseFloat(invoice.total) || 0;
      const dueDate = new Date(invoice.due_date).toLocaleDateString();

      await notifyCustomerPaymentDue(
        invoice.company_id,
        invoice.location_id,
        customerName,
        jobCode,
        amount,
        dueDate,
        invoice.id,
        invoice.job_id
      );
      sentCount++;
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processCustomerPaymentReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Vendor Payment Due reminders
 * Called by scheduler daily
 */
async function processVendorPaymentReminders() {
  try {
    console.log("💰 Processing Vendor Payment Due reminders...");

    // Get all purchase orders with due dates
    const { data: pendingPOs, error } = await query(
      `SELECT po.id, po.company_id, po.total, po.due_date, v.name AS vendor_name
       FROM purchase_orders po
       LEFT JOIN vendors v ON v.id = po.vendor_id
       WHERE po.status IN ('approved', 'pending', 'partially_paid')
         AND po.due_date IS NOT NULL`
    );

    if (error) throw error;

    const today = new Date();
    let sentCount = 0;

    for (const po of (pendingPOs || [])) {
      if (!po.due_date || !po.vendor_name) continue;

      const dueDate = new Date(po.due_date);
      const daysUntilDue = Math.ceil((dueDate - today) / (1000 * 60 * 60 * 24));

      // Notify if due within 7 days or overdue
      if (daysUntilDue <= 7) {
        await notifyVendorPaymentDue(
          po.company_id,
          null,
          po.vendor_name,
          po.total || 0,
          dueDate.toLocaleDateString(),
          daysUntilDue
        );
        sentCount++;
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processVendorPaymentReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Electrical Maintenance reminders
 * Called by scheduler (check every day, notify if 2 months since last)
 */
async function processElectricalMaintenanceReminders() {
  try {
    console.log("🔌 Processing Electrical Maintenance reminders...");

    const { data: companies, error } = await query(
      `SELECT id FROM companies WHERE is_active = true`
    );

    if (error) throw error;

    const twoMonthsAgo = new Date();
    twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);

    let sentCount = 0;

    for (const company of (companies || [])) {
      const { data: locations } = await query(
        `SELECT id, last_electrical_check FROM locations
         WHERE company_id = $1 AND is_active = true`,
        [company.id]
      );

      for (const location of (locations || [])) {
        // Check if due (no last check or last check > 2 months ago)
        const lastCheck = location.last_electrical_check ? new Date(location.last_electrical_check) : null;

        if (!lastCheck || lastCheck < twoMonthsAgo) {
          // Check if already notified this month
          const thisMonth = new Date();
          thisMonth.setDate(1);
          thisMonth.setHours(0, 0, 0, 0);

          const { data: existing } = await queryOne(
            `SELECT id FROM notifications
             WHERE company_id = $1 AND location_id = $2 AND type = $3
               AND created_at >= $4
             LIMIT 1`,
            [company.id, location.id, NOTIFICATION_TYPES.ELECTRICAL_MAINTENANCE_DUE, thisMonth.toISOString()]
          );

          if (!existing) {
            await notifyElectricalMaintenanceDue(
              company.id,
              location.id,
              lastCheck ? lastCheck.toLocaleDateString() : null
            );
            sentCount++;
          }
        }
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processElectricalMaintenanceReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Service Time Exceeded checks (escalation)
 * Called by scheduler every minute
 */
async function processServiceTimeExceededChecks() {
  try {
    // Get all in-progress jobs
    const { data: inProgressJobs, error } = await query(
      `SELECT id, job_code, company_id, location_id, services, stages, details
       FROM jobs WHERE status = 'in_progress'`
    );

    if (error) {
      return transientSchedulerFailure(
        "processServiceTimeExceededChecks error:",
        error
      );
    }

    let notificationCount = 0;
    const now = new Date();

    for (const job of (inProgressJobs || [])) {
      // Check each active service/stage
      const stages = job.stages || [];

      for (const stage of stages) {
        if (stage.status !== 'In Progress' || !stage.startedAt) continue;

        const startTime = new Date(stage.startedAt);
        const elapsedMinutes = Math.round((now - startTime) / 60000);
        const expectedMinutes = stage.estimatedDuration || 30; // Default 30 min

        const exceededBy = elapsedMinutes - expectedMinutes;

        if (exceededBy <= 0) continue;

        // Determine escalation level
        let notificationType = null;
        if (exceededBy >= 15) {
          notificationType = '15min';
        } else if (exceededBy >= 10) {
          notificationType = '10min';
        } else if (exceededBy >= 5) {
          notificationType = '5min';
        }

        if (!notificationType) continue;

        // Check if already notified at this level
        const notifTypeMap = {
          '5min': NOTIFICATION_TYPES.SERVICE_TIME_EXCEEDED_5MIN,
          '10min': NOTIFICATION_TYPES.SERVICE_TIME_EXCEEDED_10MIN,
          '15min': NOTIFICATION_TYPES.SERVICE_TIME_EXCEEDED_15MIN
        };

        const today = new Date().toISOString().split('T')[0];
        const { data: existing } = await queryOne(
          `SELECT id FROM notifications
           WHERE company_id = $1 AND job_id = $2 AND type = $3
             AND created_at >= $4
           LIMIT 1`,
          [job.company_id, job.id, notifTypeMap[notificationType], today + 'T00:00:00.000Z']
        );

        if (!existing) {
          if (notificationType === '5min') {
            await notifyServiceTimeExceeded5Min(job.company_id, job.location_id, job.job_code, stage.name, expectedMinutes, elapsedMinutes, job.id);
          } else if (notificationType === '10min') {
            await notifyServiceTimeExceeded10Min(job.company_id, job.location_id, job.job_code, stage.name, expectedMinutes, elapsedMinutes, job.id);
          } else if (notificationType === '15min') {
            await notifyServiceTimeExceeded15Min(job.company_id, job.location_id, job.job_code, stage.name, expectedMinutes, elapsedMinutes, job.id);
          }
          notificationCount++;
        }
      }
    }

    return { success: true, notificationCount };
  } catch (err) {
    return transientSchedulerFailure("processServiceTimeExceededChecks error:", err);
  }
}

/**
 * Process PPF and Ceramic Coating maintenance reminders
 * Called by scheduler daily
 */
async function processMaintenanceServiceReminders() {
  try {
    console.log("🛡️ Processing PPF/Ceramic Coating maintenance reminders...");

    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();

    // PPF: 6 months interval
    const ppfCheckDate = new Date();
    ppfCheckDate.setMonth(ppfCheckDate.getMonth() - 6);

    // Ceramic: 12 months interval
    const ceramicCheckDate = new Date();
    ceramicCheckDate.setMonth(ceramicCheckDate.getMonth() - 12);

    // Get completed jobs with PPF or Ceramic services
    const { data: pastJobs, error } = await query(
      `SELECT j.id, j.job_code, j.company_id, j.location_id, j.services, j.completed_at,
              j.customer_id, c.name AS customer_name,
              v.make AS vehicle_make, v.model AS vehicle_model, v.registration_number AS vehicle_registration
       FROM jobs j
       LEFT JOIN customers c ON c.id = j.customer_id
       LEFT JOIN vehicles v ON v.id = j.vehicle_id
       WHERE j.status = 'completed' AND j.completed_at IS NOT NULL`
    );

    if (error) throw error;

    let sentCount = 0;

    for (const job of (pastJobs || [])) {
      if (!job.services || !job.completed_at) continue;

      const completedAt = new Date(job.completed_at);
      const vehicleInfo = (job.vehicle_make || job.vehicle_model || job.vehicle_registration)
        ? `${job.vehicle_make || ''} ${job.vehicle_model || ''} (${job.vehicle_registration || ''})`.trim()
        : 'Vehicle';
      const customerName = job.customer_name || 'Customer';

      // Check for PPF services
      const hasPPF = (job.services || []).some(s =>
        (s.name || '').toLowerCase().includes('ppf') ||
        (s.name || '').toLowerCase().includes('paint protection')
      );

      if (hasPPF) {
        const monthsSinceService = Math.floor((now - completedAt) / (1000 * 60 * 60 * 24 * 30));
        const dueMonth = new Date(completedAt);
        dueMonth.setMonth(dueMonth.getMonth() + 6);

        // Notify if due this month (within 5 notifications throughout the month)
        if (dueMonth.getMonth() === thisMonth && dueMonth.getFullYear() === thisYear) {
          // Check if already notified 5 times this month
          const monthStart = new Date(thisYear, thisMonth, 1).toISOString();
          const { data: countRow } = await queryOne(
            `SELECT COUNT(*)::int AS count FROM notifications
             WHERE company_id = $1 AND type = $2
               AND message ILIKE $3 AND created_at >= $4`,
            [job.company_id, NOTIFICATION_TYPES.PPF_MAINTENANCE_DUE, `%${customerName}%`, monthStart]
          );
          const count = countRow?.count || 0;

          if ((count || 0) < 5) {
            await notifyPPFMaintenanceDue(
              job.company_id,
              job.location_id,
              customerName,
              vehicleInfo,
              completedAt.toLocaleDateString(),
              dueMonth.toLocaleDateString()
            );
            sentCount++;
          }
        }
      }

      // Check for Ceramic Coating services
      const hasCeramic = (job.services || []).some(s =>
        (s.name || '').toLowerCase().includes('ceramic') ||
        (s.name || '').toLowerCase().includes('coating')
      );

      if (hasCeramic) {
        const dueMonth = new Date(completedAt);
        dueMonth.setMonth(dueMonth.getMonth() + 12);

        // Notify if due this month (within 5 notifications throughout the month)
        if (dueMonth.getMonth() === thisMonth && dueMonth.getFullYear() === thisYear) {
          const monthStart = new Date(thisYear, thisMonth, 1).toISOString();
          const { data: countRow } = await queryOne(
            `SELECT COUNT(*)::int AS count FROM notifications
             WHERE company_id = $1 AND type = $2
               AND message ILIKE $3 AND created_at >= $4`,
            [job.company_id, NOTIFICATION_TYPES.CERAMIC_COATING_DUE, `%${customerName}%`, monthStart]
          );
          const count = countRow?.count || 0;

          if ((count || 0) < 5) {
            await notifyCeramicCoatingDue(
              job.company_id,
              job.location_id,
              customerName,
              vehicleInfo,
              completedAt.toLocaleDateString(),
              dueMonth.toLocaleDateString()
            );
            sentCount++;
          }
        }
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processMaintenanceServiceReminders error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Notify Schedule Expiring (1-2 days before last schedule ends)
 * Targets Tiers 1 & 2
 */
async function notifyScheduleExpiring(companyId, locationId, staffName, lastScheduleDate, daysUntilExpiry) {
  return broadcastToTiers({
    companyId,
    locationId,
    targetTierLevels: [1, 2],
    type: NOTIFICATION_TYPES.SCHEDULE_EXPIRING,
    message: `📅 Schedule Expiring Alert: ${staffName} has schedules ending on ${lastScheduleDate}. ${daysUntilExpiry === 1 ? 'Last schedule is tomorrow!' : `Schedules expire in ${daysUntilExpiry} days.`} Please add new schedules.`,
    severity: daysUntilExpiry === 1 ? SEVERITY.HIGH : SEVERITY.MEDIUM,
    actionLink: "/staff?tab=schedule",
  });
}

function formatScheduleTimeLabel(t) {
  if (!t) return "—";
  const s = String(t).slice(0, 5);
  return s || "—";
}

function formatScheduleDateLabel(dateStr) {
  if (!dateStr) return "—";
  try {
    return new Date(`${String(dateStr).slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(dateStr).slice(0, 10);
  }
}

/**
 * Notify a staff member that their work schedule was assigned, updated, or cleared.
 * `entries` = [{ schedule_date, check_in_time, check_out_time, location_name, grace_period_minutes }]
 * `action` = "created" | "updated" | "cleared" | "saved"
 */
async function notifyStaffScheduleChange({
  companyId,
  locationId = null,
  staffUserId,
  updatedByName = "Administrator",
  action = "updated",
  entries = [],
}) {
  if (!companyId || !staffUserId) {
    return { success: false, error: "companyId and staffUserId are required" };
  }

  const lines = (Array.isArray(entries) ? entries : [])
    .map((e) => {
      const dateLabel = formatScheduleDateLabel(e.schedule_date);
      if (action === "cleared" || e.cleared) {
        return `• ${dateLabel} — schedule cleared`;
      }
      const loc = (e.location_name || "").trim() || "No location";
      const cin = formatScheduleTimeLabel(e.check_in_time);
      const cout = formatScheduleTimeLabel(e.check_out_time);
      const grace =
        e.grace_period_minutes != null && e.grace_period_minutes !== ""
          ? ` · grace ${e.grace_period_minutes}m`
          : "";
      return `• ${dateLabel} — ${loc} — ${cin}–${cout}${grace}`;
    })
    .filter(Boolean);

  let headline;
  if (action === "created") {
    headline = `📅 Your work schedule was assigned by ${updatedByName}.`;
  } else if (action === "cleared") {
    headline = `📅 Your work schedule was cleared by ${updatedByName}.`;
  } else if (action === "saved") {
    headline = `📅 Your work schedule was saved by ${updatedByName}.`;
  } else {
    headline = `📅 Your work schedule was updated by ${updatedByName}.`;
  }

  const message = lines.length > 0 ? `${headline}\n${lines.join("\n")}` : headline;

  return createNotification({
    companyId,
    locationId,
    userId: staffUserId,
    type: NOTIFICATION_TYPES.STAFF_SCHEDULE_UPDATED,
    message,
    severity: SEVERITY.MEDIUM,
    actionLink: "/attendance",
  });
}

/**
 * Process Schedule Expiry checks
 * Checks for staff whose schedules are expiring in 1-2 days
 * Called by scheduler daily
 */
async function processScheduleExpiryAlerts(companyId = null) {
  try {
    console.log("📅 Processing Schedule Expiry checks...");

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];

    // Get all active schedules (only future schedules or today)
    let expiryScheduleSql = `
      SELECT ss.*,
        json_build_object(
          'id', s.id,
          'first_name', s.first_name,
          'last_name', s.last_name,
          'tier_level', s.tier_level,
          'company_id', s.company_id,
          'location_id', s.location_id
        ) AS staff
      FROM staff_schedules ss
      LEFT JOIN staff s ON s.id = ss.staff_id
      WHERE ss.is_active = true AND ss.schedule_date >= $1
      ORDER BY ss.schedule_date ASC`;
    const expiryScheduleParams = [todayStr];
    if (companyId) {
      expiryScheduleSql = expiryScheduleSql.replace(
        "WHERE ss.is_active = true",
        "WHERE ss.is_active = true AND ss.company_id = $2"
      );
      expiryScheduleParams.push(companyId);
    }
    const { data: schedules, error: scheduleError } = await query(expiryScheduleSql, expiryScheduleParams);

    if (scheduleError) throw scheduleError;

    if (!schedules || schedules.length === 0) {
      return { success: true, alertCount: 0, message: 'No active schedules found' };
    }

    // Group schedules by staff_id to find the last (furthest future) schedule date for each staff
    const staffLastSchedule = new Map();

    for (const schedule of schedules) {
      if (!schedule.staff) continue;

      const staffId = schedule.staff_id;
      const scheduleDate = new Date(schedule.schedule_date);

      if (!staffLastSchedule.has(staffId)) {
        staffLastSchedule.set(staffId, {
          staff: schedule.staff,
          companyId: schedule.company_id,
          locationId: schedule.location_id || schedule.staff.location_id,
          lastScheduleDate: scheduleDate,
          scheduleDateStr: schedule.schedule_date
        });
      } else {
        const existing = staffLastSchedule.get(staffId);
        if (scheduleDate > existing.lastScheduleDate) {
          existing.lastScheduleDate = scheduleDate;
          existing.scheduleDateStr = schedule.schedule_date;
        }
      }
    }

    let alertCount = 0;

    // Check each staff member's last schedule date
    for (const [staffId, staffInfo] of staffLastSchedule.entries()) {
      const lastScheduleDate = staffInfo.lastScheduleDate;
      const daysUntilExpiry = Math.ceil((lastScheduleDate - today) / (1000 * 60 * 60 * 24));

      // Only alert if schedule expires in 1-2 days (1 day = tomorrow, 2 days = day after tomorrow)
      if (daysUntilExpiry >= 1 && daysUntilExpiry <= 2) {
        const staffName = `${staffInfo.staff.first_name} ${staffInfo.staff.last_name}`;
        const lastScheduleDateStr = lastScheduleDate.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        });

        // Check if notification already sent today for this staff
        const todayStart = new Date(todayStr + 'T00:00:00.000Z').toISOString();
        const todayEnd = new Date(todayStr + 'T23:59:59.999Z').toISOString();

        const { data: existingAlert } = await queryOne(
          `SELECT id FROM notifications
           WHERE company_id = $1 AND type = $2
             AND message ILIKE $3
             AND created_at >= $4 AND created_at <= $5
           LIMIT 1`,
          [staffInfo.companyId, NOTIFICATION_TYPES.SCHEDULE_EXPIRING, `%${staffName}%`, todayStart, todayEnd]
        );

        if (!existingAlert) {
          await notifyScheduleExpiring(
            staffInfo.companyId,
            staffInfo.locationId,
            staffName,
            lastScheduleDateStr,
            daysUntilExpiry
          );

          alertCount++;
        }
      }
    }

    return { success: true, alertCount };
  } catch (err) {
    console.error("processScheduleExpiryAlerts error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Process Yellow Towels Expiry checks
 * Called by scheduler on Friday at 10:00 AM
 * Sends weekly reminder to all locations for tier 2, 3, 4 to change towels and related items
 */
async function processYellowTowelsExpiryChecks() {
  try {
    console.log("🟡 Processing Yellow Towels weekly reminder (Friday 10:00 AM)...");

    const { data: companies, error } = await query(
      `SELECT id FROM companies WHERE status = 'active'`
    );

    if (error) throw error;

    let sentCount = 0;

    for (const company of (companies || [])) {
      const { data: locations } = await query(
        `SELECT id FROM locations WHERE company_id = $1 AND status = 'active'`,
        [company.id]
      );

      for (const location of (locations || [])) {
        // Check if already notified today (to prevent duplicates)
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const { data: existing } = await queryOne(
          `SELECT id FROM notifications
           WHERE company_id = $1 AND location_id = $2 AND type = $3
             AND created_at >= $4 AND created_at < $5
           LIMIT 1`,
          [company.id, location.id, NOTIFICATION_TYPES.YELLOW_TOWELS_EXPIRY, today.toISOString(), tomorrow.toISOString()]
        );

        if (!existing) {
          await notifyYellowTowelsExpiry(company.id, location.id);
          sentCount++;
        }
      }
    }

    return { success: true, sentCount };
  } catch (err) {
    console.error("processYellowTowelsExpiryChecks error:", err);
    return { success: false, error: err.message };
  }
}

// ============================================
// NOTIFICATION SETTINGS HELPERS
// ============================================

/**
 * Get notification settings for a company
 */
async function getNotificationSettings(companyId) {
  try {
    const { data: settings, error } = await query(
      `SELECT * FROM settings
       WHERE company_id = $1 AND type = 'notification_timing' AND is_active = true`,
      [companyId]
    );

    if (error) throw error;

    // Default settings
    const defaults = {
      yellow_towels: {
        enabled: true,
        day_of_week: 5, // Friday
        time: "10:00",
        target_tiers: [2, 3, 4]
      },
      travel_path: {
        enabled: true,
        interval_hours: 2,
        target_tiers: [2, 3]
      }
    };

    // Parse settings from database
    const parsed = {};
    if (settings && settings.length > 0) {
      settings.forEach(setting => {
        try {
          const content = typeof setting.content === 'string'
            ? JSON.parse(setting.content)
            : setting.content;
          parsed[setting.title] = content;
        } catch (e) {
          console.error(`Error parsing setting ${setting.title}:`, e);
        }
      });
    }

    return {
      yellow_towels: parsed.yellow_towels || defaults.yellow_towels,
      travel_path: parsed.travel_path || defaults.travel_path
    };
  } catch (err) {
    console.error("getNotificationSettings error:", err);
    // Return defaults on error
    return {
      yellow_towels: {
        enabled: true,
        day_of_week: 5,
        time: "10:00",
        target_tiers: [2, 3, 4]
      },
      travel_path: {
        enabled: true,
        interval_hours: 2,
        target_tiers: [2, 3]
      }
    };
  }
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

/**
 * Get relative time display string
 */
function getRelativeTimeDisplay(date) {
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? "s" : ""} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
  return date.toLocaleDateString();
}

module.exports = {
  // Constants
  NOTIFICATION_TYPES,
  SEVERITY,

  // Job notification label helpers
  parseVehicleInfo,
  formatJobVehicleLabel,
  resolveJobVehicleLabel,

  // Core functions
  createNotification,
  broadcastToTiers,
  notifyTierAudience,
  broadcastToTiersWithPerUserJobLink,

  // Event-specific notifications
  notifyNewBooking,
  notifyNewBookingReceivingBranchManagers,
  notifyJobCreated,
  notifyDriverJobCompleted,
  notifyJobAssigned,
  notifyStaffJobMarkedPriority,
  notifyGroupJobAssigned,
  notifyStepAssigned,
  notifyGroupStepAssigned,
  notifyAssigneesStepTimerStartedByLead,
  notifyNextStepReady,
  notifyGroupNextStepReady,
  notifyUserJobStepReplacedOnJobEdit,
  notifyUserJobStepAssignedOnJobEdit,
  notifyJobStarted,
  notifyJobCompleted,
  notifyJobCompletionDetail,
  notifyVehicleReady,
  notifyCustomerHandoffStepComplete,
  notifyPickupWorkflowIfApplicable,
  notifyReadyForPickupAssigneeWhenServiceWorkComplete,
  processServiceStepEndNotifications,
  areAllJobServiceStepsComplete,
  isSameStepAssignee,
  notifyJobStepDelayed,
  notifyJobStepDurationOverrun,
  notifyLowStock,
  notifyPOApprovalNeeded,
  notifyPOApproved,
  notifyStockTransferRequest,
  notifyStockReceived,
  notifyStockAddon,
  notifyStaffApprovalNeeded,
  notifyStaffDirectUpdateToOversightTiers,
  notifyStaffProfileUpdated,
  notifyStaffProfileUpdatedFromSources,
  resolveStaffChangeDisplayOptions,
  buildStaffProfileChangeLinesWithDisplayNames,
  enrichNotificationMessages,
  replaceUuidsInTextWithNames,
  notifyPaymentReceived,
  notifyStaffAttendance,
  notifyNewCustomer,
  notifyCustomerUpdated,
  createSystemAlert,

  // Billing notifications
  notifyJobReadyForBilling,
  notifyJobRefundProcessed,

  // Job Media notifications
  checkReceivingImages,
  checkPreJobImages,
  checkPostJobImages,
  notifyMissingPreJobImages,
  notifyMissingPostJobImages,

  // MID Service Inspection (50% task pending notification)
  notifyMidServiceInspection,
  scheduleMidServiceInspection,
  processPendingMidInspections,
  processLeadFollowupReminders,
  processJobDeliveryReminders,
  markServiceCompletedForMidInspection,

  // Cleanup functions
  NOTIFICATION_RETENTION_DAYS,
  getNotificationRetentionCutoff,
  cleanupOldNotifications,
  cleanupReadNotifications,

  // Utilities
  getRelativeTimeDisplay,

  // ============================================
  // NEW NOTIFICATION FUNCTIONS (per spec)
  // ============================================

  // Daily Operations
  notifyOpeningSheetReminder,
  notifyClosingSheetReminder,
  notifyClockIn,
  notifyClockOut,
  notifyAttendanceApproved,
  notifyAttendanceRejected,
  notifyAttendanceMarkedByManager,
  notifyLeaveSubmitted,
  notifyLeaveDecision,
  notifyAttendanceLowDayRatingToTier12,
  notifyLateArrival,
  notifyConsecutiveDaysWorked,

  // Reviews & Quality
  notifyLowReview,
  notifyWashroomCleanliness,
  notifyTravelPathCheck,
  notifyYellowTowelsExpiry,

  // Vendor & Payments
  notifyVendorPaymentDue,
  notifyCustomerPaymentDue,
  processCustomerPaymentReminders,

  // Maintenance Reminders (Customer Services)
  notifyPPFMaintenanceDue,
  notifyCeramicCoatingDue,

  // Service Time Escalations
  notifyServiceTimeExceeded5Min,
  notifyServiceTimeExceeded10Min,
  notifyServiceTimeExceeded15Min,

  // Stock & Cash Management
  notifyStockMismatch,
  notifyCashDiscrepancy,
  notifyCashSkimAlert,
  notifyCashSkimReminder,
  processCashSkimReminders,

  // Equipment & Maintenance
  notifyElectricalMaintenanceDue,

  // Scheduled Notification Processors
  processOpeningClosingSheetReminders,
  processLateArrivalChecks,
  processLateCheckinNotifications,
  processAbsentStatusAlerts,
  processConsecutiveDaysWorkedChecks,
  processWashroomCleanlinessReminders,
  processTravelPathCheckReminders,
  processVendorPaymentReminders,
  processElectricalMaintenanceReminders,
  processServiceTimeExceededChecks,
  processMaintenanceServiceReminders,
  processYellowTowelsExpiryChecks,
  processScheduleExpiryAlerts,
  notifyScheduleExpiring,
  notifyStaffScheduleChange,
  getNotificationSettings,
};







