/**
 * Shared helpers for job-creation staff auto-allocation:
 * - propagate first pre-job step to other pre/post steps
 * - propagate first work step per service to remaining steps in that service
 * - optional assign pre/post to job creator
 * - filter staff/groups by job location
 */

import axios from "axios";
import { getApiUrl } from "./apiPrefix";

/** Normalise staff tier from API row (tier_level, tierLevel, or nested tier object). */
export function normaliseStaffTierLevel(staff) {
  let raw = staff?.tier_level ?? staff?.tierLevel ?? staff?.tier;
  if (raw != null && typeof raw === "object") {
    raw = raw.tier_level ?? raw.tierLevel ?? raw.level;
  }
  if (raw == null || raw === "") return null;
  const n = parseInt(String(raw).trim(), 10);
  return Number.isFinite(n) ? n : null;
}

/** Tier 1 / 2 staff are company-wide (often HO); they may be assigned at any branch. */
export function isStaffTierWithCompanyWideAssignment(staff) {
  const tier = normaliseStaffTierLevel(staff);
  return tier === 1 || tier === 2;
}

/** Tier 1A (tier_level 11) — excluded from job step staff allocation. */
export function isStaffTier1A(staff) {
  return normaliseStaffTierLevel(staff) === 11;
}

function staffMatchesBranchLocation(staff, locationId, locationAssignedStaffIds = null) {
  if (!locationId) return false;

  const locStr = String(locationId);
  const staffId = String(staff?.id);
  const staffLocs = staffPrimaryLocationIds(staff);

  // Home / franchise location matches job location
  if (staffLocs.some((id) => id === locStr)) return true;
  // Explicitly assigned via location_staff_assignments (even if home is elsewhere)
  if (locationAssignedStaffIds?.has?.(staffId)) return true;
  return false;
}

function staffPrimaryLocationIds(staff) {
  const ids = [];
  const home = staff?.location_id ?? staff?.locationId;
  const franchise = staff?.franchise_location_id ?? staff?.franchiseLocationId;
  if (home != null && home !== "") ids.push(String(home));
  if (franchise != null && franchise !== "") ids.push(String(franchise));
  return ids;
}

/** Build staff ID set from GET /locations/:id/staff payload. */
export function locationAssignedStaffIdsFromApiPayload(staffAssignments = []) {
  return new Set(
    staffAssignments
      .map((a) => {
        const id = a.staff_id ?? a.staff?.id;
        return id != null && id !== "" ? String(id) : null;
      })
      .filter(Boolean)
  );
}

/** Fetch staff explicitly assigned to a location (location_staff_assignments + direct/franchise rows). */
export async function fetchLocationAssignedStaffIds(locationId) {
  if (!locationId) return new Set();
  try {
    const token = localStorage.getItem("accessToken");
    const res = await axios.get(getApiUrl(`locations/${locationId}/staff`), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (res.data?.success) {
      return locationAssignedStaffIdsFromApiPayload(res.data.staff || []);
    }
  } catch (err) {
    console.error("Error fetching location assigned staff:", err);
  }
  return new Set();
}

export function getCurrentUserStaffId(staffList = null) {
  try {
    const u = JSON.parse(localStorage.getItem("userData") || "{}");
    const fromUser = u.staff_id ?? u.staffId ?? null;
    if (fromUser != null && fromUser !== "") return fromUser;

    if (!staffList || !Array.isArray(staffList)) return null;

    const userId = u.id;
    const email = u.email ? String(u.email).trim().toLowerCase() : null;

    const match = staffList.find((s) => {
      if (userId != null && s.user_id != null && String(s.user_id) === String(userId)) {
        return true;
      }
      if (email && s.email && String(s.email).trim().toLowerCase() === email) {
        return true;
      }
      return false;
    });

    return match?.id ?? null;
  } catch {
    return null;
  }
}

export function staffMatchesJobLocation(staff, locationId, locationAssignedStaffIds = null) {
  if (isStaffTier1A(staff)) return false;
  if (!locationId) return isStaffTierWithCompanyWideAssignment(staff);
  return (
    isStaffTierWithCompanyWideAssignment(staff) ||
    staffMatchesBranchLocation(staff, locationId, locationAssignedStaffIds)
  );
}

export function filterStaffListByJobLocation(
  staffList,
  locationId,
  locationAssignedStaffIds = null
) {
  const all = staffList || [];
  if (!locationId) {
    return all.filter(
      (s) => isStaffTierWithCompanyWideAssignment(s) && !isStaffTier1A(s)
    );
  }

  const byId = new Map();
  for (const s of all) {
    if (isStaffTier1A(s)) continue;
    if (!staffMatchesJobLocation(s, locationId, locationAssignedStaffIds)) continue;
    byId.set(String(s.id), s);
  }
  return [...byId.values()];
}

export function filterGroupsByJobLocation(
  groups,
  staffList,
  locationId,
  locationAssignedStaffIds = null
) {
  if (!locationId) return [];
  const locStr = String(locationId);
  return (groups || []).filter((group) => {
    const groupLoc = group.location_id ?? group.locationId;
    if (groupLoc != null && groupLoc !== "" && String(groupLoc) === locStr) {
      return true;
    }
    const memberIds =
      group.memberIds ||
      (group.members || []).map((m) => m.staff_id ?? m.id).filter(Boolean);
    return memberIds.some((id) => {
      const member = (staffList || []).find((s) => String(s.id) === String(id));
      return (
        member &&
        staffMatchesJobLocation(member, locationId, locationAssignedStaffIds)
      );
    });
  });
}

function copyStepAssignment(step, { staffId, assignmentMode }) {
  return {
    ...step,
    staffId: staffId ?? null,
    assignmentMode: assignmentMode ?? step.assignmentMode ?? "staff",
  };
}

/** When the first pre-job step is chosen, mirror it on other pre-job and recheck steps. */
export function propagatePrePostFromFirstPreJobStep(
  preJobSteps,
  recheckSteps,
  sourceStepIndex,
  staffId,
  assignmentMode
) {
  if (sourceStepIndex !== 0 || staffId == null || staffId === "") {
    return { preJobSteps, recheckSteps };
  }

  const nextPre = (preJobSteps || []).map((st, i) => {
    if (i === 0) return copyStepAssignment(st, { staffId, assignmentMode });
    return copyStepAssignment(st, { staffId, assignmentMode });
  });

  const nextRecheck = (recheckSteps || []).map((st) =>
    copyStepAssignment(st, { staffId, assignmentMode })
  );

  return { preJobSteps: nextPre, recheckSteps: nextRecheck };
}

/** When the first work step of a service is chosen, mirror it on all other steps in that service. */
export function propagateServiceStepsFromFirstStep(
  stepsAssigned,
  sourceStepIndex,
  staffId,
  assignmentMode
) {
  if (!Array.isArray(stepsAssigned)) return stepsAssigned;

  return stepsAssigned.map((st, i) => {
    if (i === sourceStepIndex) {
      return copyStepAssignment(st, { staffId, assignmentMode });
    }
    if (sourceStepIndex === 0 && staffId != null && staffId !== "") {
      return copyStepAssignment(st, { staffId, assignmentMode });
    }
    return st;
  });
}

/** Assign every pre-job and recheck step to the job creator (individual staff). */
export function assignPrePostStepsToCreator(preJobSteps, recheckSteps, creatorStaffId) {
  if (creatorStaffId == null || creatorStaffId === "") {
    return { preJobSteps, recheckSteps };
  }
  const staffId = String(creatorStaffId);
  return {
    preJobSteps: (preJobSteps || []).map((st) =>
      copyStepAssignment(st, { staffId, assignmentMode: "staff" })
    ),
    recheckSteps: (recheckSteps || []).map((st) =>
      copyStepAssignment(st, { staffId, assignmentMode: "staff" })
    ),
  };
}
