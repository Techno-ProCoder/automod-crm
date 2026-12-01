/**
 * Labels for staff/group rows enriched with busy_on_active_job + job ref from API.
 */
import { isStaffEmploymentInactive } from "./staffEmploymentStatus";
import { normaliseStaffTierLevel } from "./jobStaffAutoAllocation";

export const ASSIGNMENT_LABEL_STYLES = {
  inactive: { color: "#DC2626", fontWeight: 700 },
  busyOnJob: { color: "#CA8A04", fontWeight: 700 },
  tier: { color: "#6B7280", fontWeight: 500 },
};

export function getBusyOnActiveJobLabelParts(row) {
  if (!row?.busy_on_active_job) {
    return { isBusy: false, suffix: "" };
  }
  const code =
    row.busy_active_job_code != null && String(row.busy_active_job_code).trim() !== ""
      ? String(row.busy_active_job_code).trim()
      : "";
  const id = row.busy_active_job_id != null ? String(row.busy_active_job_id).trim() : "";
  const ref = code || (id ? `#${id}` : "");
  return {
    isBusy: true,
    suffix: ref ? ` — already on job ${ref}` : " — already on a job",
  };
}

export function busyOnActiveJobSuffix(row) {
  return getBusyOnActiveJobLabelParts(row).suffix;
}

export function getStaffDisplayName(staff) {
  if (!staff) return "Staff";
  if (staff.name) return staff.name;
  const full = `${staff.first_name || ""} ${staff.last_name || ""}`.trim();
  return full || `Staff ${staff.id}`;
}

/** Short tier badge for staff allocation dropdowns, e.g. T1, T2, T1A. */
export function getStaffTierBadgeText(staff) {
  const tier = normaliseStaffTierLevel(staff);
  if (tier == null) return "";
  if (tier === 11) return "T1A";
  return `T${tier}`;
}

/** Plain-text staff option (aria / title / search). */
export function formatStaffOptionDropdownLabel(staff, variant = "free-busy") {
  const name = getStaffDisplayName(staff);
  const tierBadge = getStaffTierBadgeText(staff);
  const nameWithTier = tierBadge ? `${name} · ${tierBadge}` : name;
  const { isBusy, suffix } = getBusyOnActiveJobLabelParts(staff);
  if (isBusy) return `${nameWithTier} (Busy)${suffix}`;
  if (variant === "checkmark") return `${nameWithTier} ✓`;
  if (variant === "plain") return nameWithTier;
  return `${nameWithTier} (Free)`;
}

function normalizeStaffRowId(staffRow) {
  if (staffRow == null) return null;
  const raw = staffRow.id ?? staffRow.staff_id;
  if (raw == null) return null;
  const n = typeof raw === "string" ? parseInt(raw, 10) : Number(raw);
  return Number.isInteger(n) ? n : null;
}

/** Count inactive members on a group using staffList (or embedded member.staff rows). */
export function countInactiveGroupMembers(group, staffList = []) {
  const memberIds = group?.memberIds?.length
    ? group.memberIds
    : (group?.members || []).map((m) => m.staff_id ?? m.id).filter(Boolean);

  if (!memberIds.length) return 0;

  const staffById = new Map();
  (staffList || []).forEach((s) => {
    const id = normalizeStaffRowId(s);
    if (id != null) staffById.set(id, s);
  });

  let count = 0;
  memberIds.forEach((memberId) => {
    const id = typeof memberId === "string" ? parseInt(memberId, 10) : Number(memberId);
    const embedded = (group?.members || []).find(
      (m) => Number(m.staff_id ?? m.id) === id
    );
    const staffRow = staffById.get(id) || embedded?.staff || embedded;
    if (staffRow && isStaffEmploymentInactive(staffRow)) count += 1;
  });

  return count;
}

/** Structured parts for rendering group labels with styled inactive segment. */
export function getGroupOptionLabelParts(group, staffList = []) {
  const memberCount = group?.memberIds?.length ?? group?.members?.length ?? 0;
  const membersText = memberCount === 1 ? "1 member" : `${memberCount} members`;
  const inactiveCount = countInactiveGroupMembers(group, staffList);
  const inactiveText =
    inactiveCount > 0
      ? inactiveCount === 1
        ? ", 1 inactive"
        : `, ${inactiveCount} inactive`
      : "";
  return {
    name: group?.name || "Group",
    membersText,
    inactiveText,
    busySuffix: busyOnActiveJobSuffix(group),
    busyParts: getBusyOnActiveJobLabelParts(group),
  };
}

/** Plain-text fallback (e.g. aria-label, native select). */
export function formatGroupOptionDropdownLabel(group, staffList = []) {
  const { name, membersText, inactiveText, busySuffix } = getGroupOptionLabelParts(
    group,
    staffList
  );
  return `${name} (${membersText}${inactiveText})${busySuffix}`;
}

/** Filter staff rows by typed query (name, role, availability label). */
export function staffMatchesSearchQuery(staff, query, variant = "free-busy") {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    getStaffDisplayName(staff),
    getStaffTierBadgeText(staff),
    staff.role,
    staff.email,
    formatStaffOptionDropdownLabel(staff, variant),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

/** Filter group rows by typed query (name, member summary). */
export function groupMatchesSearchQuery(group, staffList = [], query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return formatGroupOptionDropdownLabel(group, staffList).toLowerCase().includes(q);
}
