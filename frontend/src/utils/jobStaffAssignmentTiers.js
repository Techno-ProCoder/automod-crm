import { normaliseStaffTierLevel } from "./jobStaffAutoAllocation";

/** Service work steps: tiers 4–5 and Tier 8 (Driver) may be assigned. */
const JOB_STEP_ASSIGNABLE_TIERS = new Set([4, 5, 8]);

/** Pre-job / recheck steps: tiers 1–3 only (no tier 4–5 / 8). */
const PRE_POST_JOB_STEP_ASSIGNABLE_TIERS = new Set([1, 2, 3]);

/** Re-image steps: tiers 4–5 only. */
const REIMAGE_STEP_ASSIGNABLE_TIERS = new Set([4, 5]);

/** Driver relocation steps: Tier 8 (and managers 1–3 for coverage). */
const DRIVER_STEP_ASSIGNABLE_TIERS = new Set([1, 2, 3, 8]);

function normaliseTier(staffOrGroup) {
  const fromStaff = normaliseStaffTierLevel(staffOrGroup);
  if (fromStaff != null) return fromStaff;
  const t = staffOrGroup?.tier ?? staffOrGroup?.tier_level ?? staffOrGroup?.tierLevel;
  if (t == null || t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function isJobStepAssignableStaff(staff) {
  const tier = normaliseTier(staff);
  if (tier == null) return true;
  return JOB_STEP_ASSIGNABLE_TIERS.has(tier);
}

export function isJobStepAssignableGroup(group) {
  const tier = normaliseTier(group);
  if (tier == null) return true;
  return JOB_STEP_ASSIGNABLE_TIERS.has(tier);
}

/** Pre-job / recheck steps: tiers 1–3 only. */
export function isPreJobStepAssignableStaff(staff) {
  const tier = normaliseTier(staff);
  if (tier == null) return false;
  return PRE_POST_JOB_STEP_ASSIGNABLE_TIERS.has(tier);
}

export function isPreJobStepAssignableGroup(group, staffList = []) {
  const groupTier = normaliseTier(group);
  if (groupTier != null) {
    return PRE_POST_JOB_STEP_ASSIGNABLE_TIERS.has(groupTier);
  }
  const memberIds =
    group?.memberIds ||
    (group?.members || []).map((m) => m.staff_id ?? m.id).filter(Boolean);
  if (!memberIds.length) return false;
  return memberIds.some((id) => {
    const member = (staffList || []).find((s) => String(s.id) === String(id));
    return member && isPreJobStepAssignableStaff(member);
  });
}

/** Re-image steps: tiers 4–5 only. */
export function isReimageStepAssignableStaff(staff) {
  const tier = normaliseTier(staff);
  if (tier == null) return false;
  return REIMAGE_STEP_ASSIGNABLE_TIERS.has(tier);
}

export function isReimageStepAssignableGroup(group, staffList = []) {
  const groupTier = normaliseTier(group);
  if (groupTier != null) {
    return REIMAGE_STEP_ASSIGNABLE_TIERS.has(groupTier);
  }
  const memberIds =
    group?.memberIds ||
    (group?.members || []).map((m) => m.staff_id ?? m.id).filter(Boolean);
  if (!memberIds.length) return false;
  return memberIds.some((id) => {
    const member = (staffList || []).find((s) => String(s.id) === String(id));
    return member && isReimageStepAssignableStaff(member);
  });
}

export function isDriverStepAssignableStaff(staff) {
  const tier = normaliseTier(staff);
  if (tier == null) return false;
  return DRIVER_STEP_ASSIGNABLE_TIERS.has(tier);
}

export function isDriverStepAssignableGroup(group, staffList = []) {
  const groupTier = normaliseTier(group);
  if (groupTier != null) {
    return DRIVER_STEP_ASSIGNABLE_TIERS.has(groupTier);
  }
  const memberIds =
    group?.memberIds ||
    (group?.members || []).map((m) => m.staff_id ?? m.id).filter(Boolean);
  if (!memberIds.length) return false;
  return memberIds.some((id) => {
    const member = (staffList || []).find((s) => String(s.id) === String(id));
    return member && isDriverStepAssignableStaff(member);
  });
}
