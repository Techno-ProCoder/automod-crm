/**
 * Shared notification visibility helpers used by list, stats, and unread-count endpoints.
 */

function parseTierLevelFromUser(user) {
  const raw = user?.tier_level ?? user?.tierLevel;
  if (raw === undefined || raw === null || raw === "") return 1;
  const parsed = parseInt(raw, 10);
  return Number.isNaN(parsed) ? 1 : parsed;
}

function parseTargetTierLevels(value) {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value
      .map((tier) => parseInt(tier, 10))
      .filter((tier) => !Number.isNaN(tier));
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((tier) => parseInt(tier, 10))
          .filter((tier) => !Number.isNaN(tier));
      }
    } catch (_) {
      // Postgres array literal e.g. "{1,2,3}"
      const inner = trimmed.replace(/^\{|\}$/g, "");
      if (!inner) return [];
      return inner
        .split(",")
        .map((tier) => parseInt(tier.trim(), 10))
        .filter((tier) => !Number.isNaN(tier));
    }
  }
  return [];
}

function isNotificationUnread(notification) {
  return notification?.is_read !== true;
}

/**
 * Whether a notification row should be visible to the current user.
 * Personal rows (user_id set) only show for that user.
 * Broadcast rows (user_id null) require a matching target tier and location rules.
 */
function isNotificationVisibleToUser(n, { userId, tierLevel, locationId }) {
  const effectiveTier = tierLevel === 11 ? 1 : tierLevel;
  const uid = userId != null ? Number(userId) : null;

  if (n.user_id != null) {
    return uid != null && Number(n.user_id) === uid;
  }

  const targetTiers = parseTargetTierLevels(n.target_tier_levels);
  if (targetTiers.length === 0) {
    return false;
  }

  const tierMatches =
    targetTiers.includes(tierLevel) || targetTiers.includes(effectiveTier);
  if (!tierMatches) {
    return false;
  }

  if (n.location_id && locationId) {
    return String(n.location_id) === String(locationId);
  }

  return true;
}

function filterNotificationsForUser(notifications, userContext) {
  return (notifications || []).filter((n) =>
    isNotificationVisibleToUser(n, userContext)
  );
}

/** Returns SQL fragment + appends userId to params when needed. */
function notificationRecipientSql(userId, params) {
  if (userId == null || userId === "") {
    return "user_id IS NULL";
  }
  params.push(userId);
  return `(user_id = $${params.length} OR user_id IS NULL)`;
}

module.exports = {
  parseTierLevelFromUser,
  parseTargetTierLevels,
  isNotificationUnread,
  isNotificationVisibleToUser,
  filterNotificationsForUser,
  notificationRecipientSql,
};
