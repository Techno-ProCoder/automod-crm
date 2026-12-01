const { query, queryOne, queryMaybeOne, insert, update, updateOne, remove } = require("../../utils/pg");
const notificationHelper = require("../../utils/notificationHelper");
const {
  parseTierLevelFromUser,
  isNotificationUnread,
  isNotificationVisibleToUser,
  filterNotificationsForUser,
  notificationRecipientSql,
} = require("../../utils/notificationVisibility");

function userNotificationContext(req) {
  const { companyId, id: userId, locationId } = req.user;
  const tierLevel = parseTierLevelFromUser(req.user);
  return { companyId, userId, tierLevel, locationId };
}

async function fetchVisibleNotifications(req, { unreadOnly = false, columns = "*" } = {}) {
  const { companyId, userId, tierLevel, locationId } = userNotificationContext(req);
  const retentionCutoff = notificationHelper.getNotificationRetentionCutoff();

  const params = [companyId, retentionCutoff.toISOString()];
  const where = [
    "company_id = $1",
    "created_at >= $2",
    notificationRecipientSql(userId, params),
  ];
  if (unreadOnly) {
    where.push("is_read = false");
  }

  const { data, error } = await query(
    `SELECT ${columns} FROM notifications WHERE ${where.join(" AND ")} ORDER BY created_at DESC`,
    params
  );
  if (error) throw error;

  return filterNotificationsForUser(data, { userId, tierLevel, locationId });
}

// 📌 Get all notifications for current user (with tier-based filtering)
exports.getNotifications = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const { companyId, id: userId, locationId } = req.user;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID not found in user session"
      });
    }

    const tierLevel = parseTierLevelFromUser(req.user);
    const { status, type, severity, limit = 100, offset = 0 } = req.query;

    const retentionCutoff = notificationHelper.getNotificationRetentionCutoff();

    const params = [companyId, retentionCutoff.toISOString()];
    const where = [
      "company_id = $1",
      "created_at >= $2",
      notificationRecipientSql(userId, params),
    ];

    if (status === 'read') {
      where.push("is_read = true");
    } else if (status === 'unread') {
      where.push("is_read = false");
    }

    if (type) {
      params.push(type);
      where.push(`type = $${params.length}`);
    }

    if (severity) {
      params.push(severity);
      where.push(`severity = $${params.length}`);
    }

    const { data: candidateNotifications, error } = await query(
      `SELECT * FROM notifications WHERE ${where.join(" AND ")} ORDER BY created_at DESC`,
      params
    );

    if (error) throw error;

    const filteredNotifications = filterNotificationsForUser(candidateNotifications, {
      userId,
      tierLevel,
      locationId,
    }).slice(parseInt(offset, 10), parseInt(offset, 10) + parseInt(limit, 10));

    let notificationsWithTime = filteredNotifications.map(n => ({
      ...n,
      time_display: notificationHelper.getRelativeTimeDisplay(new Date(n.created_at)),
      read: n.is_read
    }));

    try {
      notificationsWithTime = await notificationHelper.enrichNotificationMessages(
        notificationsWithTime,
        companyId
      );
    } catch (enrichErr) {
      console.warn("getNotifications: message enrichment failed:", enrichErr?.message || enrichErr);
    }

    res.json({
      success: true,
      count: notificationsWithTime.length,
      notifications: notificationsWithTime
    });
  } catch (err) {
    console.error("Error in getNotifications:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch notifications",
      error: err.message
    });
  }
};

// 📌 Create new notification
exports.createNotification = async (req, res) => {
  try {
    const { companyId, id: userId, locationId } = req.user;
    const {
      message,
      type = 'info',
      severity = 'medium',
      target_user_id = null,
      target_tier_levels = null,
      action_link = null,
      job_id = null,
      location_id = locationId
    } = req.body;

    if (!message) {
      return res.status(400).json({
        success: false,
        message: "Message is required"
      });
    }

    const result = await notificationHelper.createNotification({
      companyId,
      locationId: location_id,
      userId: target_user_id,
      targetTierLevels: target_tier_levels,
      type,
      message,
      severity,
      actionLink: action_link,
      jobId: job_id
    });

    if (!result.success) {
      throw new Error(result.error);
    }

    res.status(201).json({
      success: true,
      message: "Notification created successfully",
      notification: result.notification
    });
  } catch (err) {
    console.error("Error in createNotification:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create notification",
      error: err.message
    });
  }
};

// 📌 Mark notification as read
exports.markAsRead = async (req, res) => {
  try {
    const { companyId, id: userId, tier_level: tierLevel } = req.user;
    const { id } = req.params;

    const params = [id, companyId];
    let where = "id = $1 AND company_id = $2";

    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;
    if (effectiveTier > 1) {
      params.push(userId);
      where += ` AND (user_id = $${params.length} OR user_id IS NULL)`;
    }

    const { data: notification, error } = await updateOne(
      "notifications",
      { is_read: true },
      where,
      params
    );

    if (error) throw error;

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: "Notification not found or access denied"
      });
    }

    let enrichedNotification = notification;
    try {
      [enrichedNotification] = await notificationHelper.enrichNotificationMessages(
        [notification],
        companyId
      );
    } catch (enrichErr) {
      console.warn("markAsRead: message enrichment failed:", enrichErr?.message || enrichErr);
    }

    res.json({
      success: true,
      message: "Notification marked as read",
      notification: enrichedNotification
    });
  } catch (err) {
    console.error("Error in markAsRead:", err);
    res.status(500).json({
      success: false,
      message: "Failed to mark notification as read",
      error: err.message
    });
  }
};

// 📌 Mark all notifications as read
exports.markAllAsRead = async (req, res) => {
  try {
    const { companyId } = req.user;

    const visibleUnread = await fetchVisibleNotifications(req, {
      unreadOnly: true,
      columns: "id",
    });
    const visibleIds = visibleUnread.map((n) => n.id);

    if (visibleIds.length > 0) {
      const placeholders = visibleIds.map((_, i) => `$${i + 2}`).join(", ");
      const { error: updateError } = await update(
        "notifications",
        { is_read: true },
        `id IN (${placeholders}) AND company_id = $1`,
        [companyId, ...visibleIds]
      );

      if (updateError) throw updateError;
    }

    res.json({
      success: true,
      message: "All notifications marked as read"
    });
  } catch (err) {
    console.error("Error in markAllAsRead:", err);
    res.status(500).json({
      success: false,
      message: "Failed to mark all notifications as read",
      error: err.message
    });
  }
};

// 📌 Delete notification
exports.deleteNotification = async (req, res) => {
  try {
    const { companyId, tier_level: tierLevel } = req.user;
    const { id } = req.params;

    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;
    if (effectiveTier > 1) {
      return res.status(403).json({
        success: false,
        message: "Insufficient permissions to delete notifications"
      });
    }

    const { error } = await remove(
      "notifications",
      "id = $1 AND company_id = $2",
      [id, companyId]
    );

    if (error) throw error;

    res.json({
      success: true,
      message: "Notification deleted successfully"
    });
  } catch (err) {
    console.error("Error in deleteNotification:", err);
    res.status(500).json({
      success: false,
      message: "Failed to delete notification",
      error: err.message
    });
  }
};

// 📌 Get notification statistics
exports.getNotificationStats = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const { companyId, id: userId, locationId } = req.user;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID not found in user session"
      });
    }

    const tierLevel = parseTierLevelFromUser(req.user);
    const retentionCutoff = notificationHelper.getNotificationRetentionCutoff();

    const params = [companyId, retentionCutoff.toISOString()];
    const where = [
      "company_id = $1",
      "created_at >= $2",
      notificationRecipientSql(userId, params),
    ];

    const { data: allNotifications, error } = await query(
      `SELECT is_read, type, severity, user_id, target_tier_levels, location_id
       FROM notifications WHERE ${where.join(" AND ")}`,
      params
    );

    if (error) throw error;

    const notifications = filterNotificationsForUser(allNotifications, {
      userId,
      tierLevel,
      locationId,
    });

    const stats = {
      total: notifications.length,
      unread: notifications.filter(isNotificationUnread).length,
      read: notifications.filter((n) => !isNotificationUnread(n)).length,
      by_type: {},
      by_severity: {
        low: notifications.filter(n => n.severity === 'low').length,
        medium: notifications.filter(n => n.severity === 'medium').length,
        high: notifications.filter(n => n.severity === 'high').length,
        critical: notifications.filter(n => n.severity === 'critical').length
      }
    };

    notifications.forEach(n => {
      if (n.type) {
        stats.by_type[n.type] = (stats.by_type[n.type] || 0) + 1;
      }
    });

    res.json({
      success: true,
      stats
    });
  } catch (err) {
    console.error("Error in getNotificationStats:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch notification statistics",
      error: err.message
    });
  }
};

// 📌 Create system notification (for automated notifications)
exports.createSystemNotification = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;
    const {
      message,
      severity = 'medium',
      target_tier_levels = [1, 2, 3],
      action_link = null,
      location_id = null
    } = req.body;

    if (!message) {
      return res.status(400).json({
        success: false,
        message: "Message is required"
      });
    }

    const result = await notificationHelper.createNotification({
      companyId,
      locationId: location_id || locationId,
      userId: null,
      targetTierLevels: target_tier_levels,
      type: notificationHelper.NOTIFICATION_TYPES.SYSTEM_ALERT,
      message,
      severity,
      actionLink: action_link
    });

    if (!result.success) {
      throw new Error(result.error);
    }

    res.status(201).json({
      success: true,
      message: "System notification created successfully",
      notification: result.notification
    });
  } catch (err) {
    console.error("Error in createSystemNotification:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create system notification",
      error: err.message
    });
  }
};

// 📌 Cleanup old notifications (older than 2 days)
exports.cleanupNotifications = async (req, res) => {
  try {
    const { tier_level: tierLevel } = req.user;

    const effectiveTier = tierLevel === 11 ? 1 : tierLevel;
    if (effectiveTier > 1) {
      return res.status(403).json({
        success: false,
        message: "Insufficient permissions to run cleanup"
      });
    }

    const days = parseInt(req.query.days) || 2;
    const result = await notificationHelper.cleanupOldNotifications(days);

    if (!result.success) {
      throw new Error(result.error);
    }

    res.json({
      success: true,
      message: `Cleanup completed. Deleted ${result.deletedCount} notifications older than ${days} days.`,
      deletedCount: result.deletedCount
    });
  } catch (err) {
    console.error("Error in cleanupNotifications:", err);
    res.status(500).json({
      success: false,
      message: "Failed to cleanup notifications",
      error: err.message
    });
  }
};

// 📌 Get notification types (for frontend reference)
exports.getNotificationTypes = async (req, res) => {
  try {
    res.json({
      success: true,
      types: Object.values(notificationHelper.NOTIFICATION_TYPES),
      severities: Object.values(notificationHelper.SEVERITY)
    });
  } catch (err) {
    console.error("Error in getNotificationTypes:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch notification types",
      error: err.message
    });
  }
};

// 📌 Get unread count
exports.getUnreadCount = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required"
      });
    }

    const { companyId } = req.user;

    if (!companyId) {
      return res.status(400).json({
        success: false,
        message: "Company ID not found in user session"
      });
    }

    const visibleUnread = await fetchVisibleNotifications(req, {
      unreadOnly: true,
      columns: "id, user_id, type, target_tier_levels, location_id, is_read",
    });

    const unreadCount = visibleUnread.filter(isNotificationUnread).length;

    res.json({
      success: true,
      unreadCount
    });
  } catch (err) {
    console.error("Error in getUnreadCount:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch unread count",
      error: err.message
    });
  }
};

// 📌 Create test notifications (for development/testing)
exports.createTestNotifications = async (req, res) => {
  try {
    const { companyId, locationId } = req.user;

    if (req.user.tier_level > 1 && req.user.tier_level !== 11) {
      return res.status(403).json({
        success: false,
        message: "Insufficient permissions"
      });
    }

    const testNotifications = [
      {
        type: notificationHelper.NOTIFICATION_TYPES.JOB_COMPLETED,
        message: "Job #20251204-001 completed — Full body wash & interior cleaning finished.",
        severity: notificationHelper.SEVERITY.LOW,
        targetTierLevels: [1, 2, 3],
        actionLink: "/tier1/jobs"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.NEW_BOOKING,
        message: "Customer Aryan booked a Ceramic Coating service for Saturday, 3 PM.",
        severity: notificationHelper.SEVERITY.MEDIUM,
        targetTierLevels: [1, 2, 3],
        actionLink: "/tier1/schedule"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.LOW_STOCK,
        message: "Glass cleaner (2 units left). Restock recommended immediately.",
        severity: notificationHelper.SEVERITY.HIGH,
        targetTierLevels: [1, 2, 3],
        actionLink: "/tier1/inventory"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.PAYMENT_RECEIVED,
        message: "₹3,499 received for PPF detailing job from customer Ravi.",
        severity: notificationHelper.SEVERITY.LOW,
        targetTierLevels: [1, 2],
        actionLink: "/tier1/billing"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.VEHICLE_READY,
        message: "BMW M5 (MH 01 AB 1234) is ready for pickup at Bay 2.",
        severity: notificationHelper.SEVERITY.MEDIUM,
        targetTierLevels: [1, 2, 3],
        actionLink: "/tier1/jobs"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.STAFF_ATTENDANCE,
        message: "Worker Rahul marked present at 8:12 AM.",
        severity: notificationHelper.SEVERITY.LOW,
        targetTierLevels: [1, 2, 3],
        actionLink: "/tier1/attendance"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.PO_APPROVAL_NEEDED,
        message: "Purchase Order pending approval: ABC Suppliers - ₹15,000",
        severity: notificationHelper.SEVERITY.HIGH,
        targetTierLevels: [1, 11],
        actionLink: "/tier1/inventory"
      },
      {
        type: notificationHelper.NOTIFICATION_TYPES.JOB_ASSIGNED,
        message: "New job assigned: SUV Deep Clean for Honda CR-V",
        severity: notificationHelper.SEVERITY.MEDIUM,
        targetTierLevels: [4, 5],
        actionLink: "/tier5/my-jobs"
      }
    ];

    const createdNotifications = [];
    for (const notif of testNotifications) {
      const result = await notificationHelper.createNotification({
        companyId,
        locationId,
        userId: null,
        targetTierLevels: notif.targetTierLevels,
        type: notif.type,
        message: notif.message,
        severity: notif.severity,
        actionLink: notif.actionLink
      });
      if (result.success) {
        createdNotifications.push(result.notification);
      }
    }

    res.status(201).json({
      success: true,
      message: `Created ${createdNotifications.length} test notifications`,
      notifications: createdNotifications
    });
  } catch (err) {
    console.error("Error in createTestNotifications:", err);
    res.status(500).json({
      success: false,
      message: "Failed to create test notifications",
      error: err.message
    });
  }
};

// 📌 Get notification settings
exports.getNotificationSettings = async (req, res) => {
  try {
    const { companyId } = req.user;

    const { data: settings, error } = await query(
      `SELECT * FROM settings
       WHERE company_id = $1 AND type = $2 AND is_active = true`,
      [companyId, 'notification_timing']
    );

    if (error) throw error;

    const defaultSettings = {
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

    const parsedSettings = {};
    if (settings && settings.length > 0) {
      settings.forEach(setting => {
        try {
          const content = typeof setting.content === 'string'
            ? JSON.parse(setting.content)
            : setting.content;
          parsedSettings[setting.title] = content;
        } catch (e) {
          console.error(`Error parsing setting ${setting.title}:`, e);
        }
      });
    }

    const result = {
      yellow_towels: parsedSettings.yellow_towels || defaultSettings.yellow_towels,
      travel_path: parsedSettings.travel_path || defaultSettings.travel_path
    };

    res.json({
      success: true,
      settings: result
    });
  } catch (err) {
    console.error("Error in getNotificationSettings:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch notification settings",
      error: err.message
    });
  }
};

// 📌 Save notification settings
exports.saveNotificationSettings = async (req, res) => {
  try {
    const { companyId } = req.user;
    const { yellow_towels, travel_path } = req.body;

    if (!yellow_towels && !travel_path) {
      return res.status(400).json({
        success: false,
        message: "At least one setting must be provided"
      });
    }

    const updates = [];

    if (yellow_towels) {
      const { data: existing, error: findError } = await queryMaybeOne(
        `SELECT id FROM settings
         WHERE company_id = $1 AND type = $2 AND title = $3`,
        [companyId, 'notification_timing', 'yellow_towels']
      );

      if (findError) throw findError;

      const settingData = {
        company_id: companyId,
        title: 'yellow_towels',
        content: JSON.stringify(yellow_towels),
        type: 'notification_timing',
        is_active: true,
        minimum_tier_to_edit: 1,
        updated_at: new Date().toISOString()
      };

      if (existing) {
        const { error: updateError } = await updateOne(
          "settings",
          settingData,
          "id = $1",
          [existing.id]
        );
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await insert("settings", settingData);
        if (insertError) throw insertError;
      }
      updates.push('yellow_towels');
    }

    if (travel_path) {
      const { data: existing, error: findError } = await queryMaybeOne(
        `SELECT id FROM settings
         WHERE company_id = $1 AND type = $2 AND title = $3`,
        [companyId, 'notification_timing', 'travel_path']
      );

      if (findError) throw findError;

      const settingData = {
        company_id: companyId,
        title: 'travel_path',
        content: JSON.stringify(travel_path),
        type: 'notification_timing',
        is_active: true,
        minimum_tier_to_edit: 1,
        updated_at: new Date().toISOString()
      };

      if (existing) {
        const { error: updateError } = await updateOne(
          "settings",
          settingData,
          "id = $1",
          [existing.id]
        );
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await insert("settings", settingData);
        if (insertError) throw insertError;
      }
      updates.push('travel_path');
    }

    res.json({
      success: true,
      message: `Settings updated: ${updates.join(', ')}`,
      updated: updates
    });
  } catch (err) {
    console.error("Error in saveNotificationSettings:", err);
    res.status(500).json({
      success: false,
      message: "Failed to save notification settings",
      error: err.message
    });
  }
};
