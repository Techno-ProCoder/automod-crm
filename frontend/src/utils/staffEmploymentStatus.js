/** @param {number|string|null|undefined} requesterTier */
export function getDeactivatableStaffTierLevels(requesterTier) {
  const tier = Number(requesterTier);
  // Strictly lower-privilege targets only (never self / peers / higher).
  if (tier === 11) return [1, 2, 3, 4, 5, 6, 7, 8];
  if (tier === 1) return [2, 3, 4, 5, 6, 7, 8];
  if (tier === 2) return [3, 4, 5, 6, 7, 8];
  if (tier === 3) return [4, 5, 6, 7, 8];
  return [];
}

export function isStaffEmploymentInactive(staff) {
  const status = String(staff?.status || "active").toLowerCase();
  return status === "inactive" || status === "deactivated";
}

export function canManageStaffEmploymentStatus(requesterTier, staffMember, requesterUserId) {
  if (!staffMember) return false;
  const allowedTiers = getDeactivatableStaffTierLevels(requesterTier);
  if (!allowedTiers.length) return false;
  const targetTier = Number(staffMember.tier_level);
  if (!allowedTiers.includes(targetTier)) return false;
  if (
    requesterUserId &&
    staffMember.user_id &&
    String(staffMember.user_id) === String(requesterUserId)
  ) {
    return false;
  }
  return true;
}

export function getStaffEmploymentLabel(staff) {
  return isStaffEmploymentInactive(staff) ? "Inactive" : "Active";
}

/** @param {'all'|'active'|'inactive'|string|null|undefined} filter */
export function matchesStaffEmploymentFilter(staff, filter) {
  const mode = String(filter || "all").toLowerCase();
  if (mode === "all") return true;
  const inactive = isStaffEmploymentInactive(staff);
  if (mode === "inactive") return inactive;
  if (mode === "active") return !inactive;
  return true;
}

/** Staff id currently on a job step may stay visible when editing; new picks must be active. */
export function filterStaffForJobAssignment(staffList, keepStaffId = null) {
  const keepNum =
    keepStaffId != null &&
    keepStaffId !== "" &&
    !String(keepStaffId).startsWith("group_")
      ? Number(keepStaffId)
      : NaN;
  const keepId = Number.isInteger(keepNum) ? keepNum : null;

  return (staffList || []).filter((s) => {
    const sid = typeof s.id === "string" ? parseInt(s.id, 10) : Number(s.id);
    if (keepId != null && sid === keepId) return true;
    return !isStaffEmploymentInactive(s);
  });
}

export function isStaffIdInactive(staffList, staffId) {
  if (staffId == null || staffId === "") return false;
  const num = Number(staffId);
  if (!Number.isInteger(num)) return false;
  const member = (staffList || []).find((s) => {
    const sid = typeof s.id === "string" ? parseInt(s.id, 10) : Number(s.id);
    return sid === num;
  });
  return member ? isStaffEmploymentInactive(member) : false;
}
