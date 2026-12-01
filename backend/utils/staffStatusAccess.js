/**
 * Tier-gated rules for staff employment status (activate / deactivate).
 * Requesters may only manage strictly lower-privilege tiers (never self / peers / higher).
 * - Tier 1A (11): may manage tiers 1–8
 * - Tier 1: may manage tiers 2–8
 * - Tier 2: may manage tiers 3–8
 * - Tier 3: may manage tiers 4–8 (same location only)
 */

function getDeactivatableStaffTierLevels(requesterTier) {
  const tier = Number(requesterTier);
  if (tier === 11) return [1, 2, 3, 4, 5, 6, 7, 8];
  if (tier === 1) return [2, 3, 4, 5, 6, 7, 8];
  if (tier === 2) return [3, 4, 5, 6, 7, 8];
  if (tier === 3) return [4, 5, 6, 7, 8];
  return [];
}

function canManageStaffEmploymentStatus({
  requesterTier,
  requesterUserId,
  requesterLocationId,
  targetStaff,
}) {
  if (!targetStaff) {
    return { allowed: false, reason: "Staff member not found" };
  }

  const allowedTiers = getDeactivatableStaffTierLevels(requesterTier);
  if (!allowedTiers.length) {
    return { allowed: false, reason: "You are not allowed to change staff employment status" };
  }

  const targetTier = Number(targetStaff.tier_level);
  if (!allowedTiers.includes(targetTier)) {
    return {
      allowed: false,
      reason: `You cannot change employment status for Tier ${targetTier} staff`,
    };
  }

  if (Number(requesterTier) === 3) {
    if (!requesterLocationId) {
      return {
        allowed: false,
        reason: "Your location could not be determined",
      };
    }
    if (String(targetStaff.location_id) !== String(requesterLocationId)) {
      return {
        allowed: false,
        reason: "You can only change employment status for staff at your location",
      };
    }
  }

  if (
    requesterUserId &&
    targetStaff.user_id &&
    String(targetStaff.user_id) === String(requesterUserId)
  ) {
    return { allowed: false, reason: "You cannot deactivate your own account" };
  }

  return { allowed: true };
}

module.exports = {
  getDeactivatableStaffTierLevels,
  canManageStaffEmploymentStatus,
};
