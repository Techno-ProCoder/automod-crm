/**
 * Build human-readable summaries of staff profile field changes for notifications.
 */

const { insert } = require("./pg");

const FIELD_LABELS = {
  first_name: "First name",
  last_name: "Last name",
  role: "Role",
  mobile: "Mobile",
  email: "Email",
  sin_number: "SIN",
  wage_type: "Wage type",
  wage_rate: "Wage rate",
  monthly_allotted_days_off: "Monthly allotted days off",
  monthly_apply_attendance_salary: "Apply attendance to monthly salary",
  tier_level: "Tier level",
  services: "Services",
  expertise_tags: "Expertise tags",
  location_id: "Location",
  is_franchise_staff: "Franchise staff",
  franchise_location_id: "Franchise location",
  password: "Login password",
};

const SENSITIVE_KEYS = new Set(["password", "sin_number"]);

function getMixedField(obj, snakeKey, camelKey) {
  if (!obj || typeof obj !== "object") return undefined;
  if (Object.prototype.hasOwnProperty.call(obj, snakeKey)) return obj[snakeKey];
  if (camelKey && Object.prototype.hasOwnProperty.call(obj, camelKey)) return obj[camelKey];
  return undefined;
}

function normalizeServices(val) {
  if (Array.isArray(val)) {
    return val
      .map((s) => String(s || "").trim())
      .filter(Boolean)
      .sort()
      .join(", ");
  }
  if (val == null) return "";
  return String(val)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .sort()
    .join(", ");
}

function normalizeLookupId(id) {
  return String(id || "").trim().toLowerCase();
}

function normalizeExpertiseTags(val) {
  if (!Array.isArray(val)) return [];
  return val
    .map((v) => String(v || "").trim())
    .filter(Boolean)
    .sort();
}

function normalizeBool(val) {
  if (val === true || val === "true" || val === 1 || val === "1") return true;
  if (val === false || val === "false" || val === 0 || val === "0") return false;
  return null;
}

/** Treat null/undefined the same as false for approval diff checks. */
function normalizeBoolForCompare(val) {
  return normalizeBool(val) === true;
}

function normalizeTierLevel(val) {
  if (val === undefined || val === null || val === "") return null;
  const n = typeof val === "number" ? val : parseInt(val, 10);
  return Number.isFinite(n) ? n : null;
}

function formatTierLevel(val) {
  if (val === 11) return "Tier 1A";
  if (val == null) return "(empty)";
  return `Tier ${val}`;
}

function formatDisplayValue(key, val, { locationNames = null, expertiseNames = null } = {}) {
  if (SENSITIVE_KEYS.has(key)) {
    return val ? "(updated)" : "(empty)";
  }
  if (val == null || val === "") return "(empty)";
  if (key === "monthly_apply_attendance_salary" || key === "is_franchise_staff") {
    return val ? "Yes" : "No";
  }
  if (key === "tier_level") return formatTierLevel(val);
  if (key === "location_id" || key === "franchise_location_id") {
    const id = String(val).trim();
    if (locationNames) {
      const name =
        locationNames[id] ||
        locationNames[normalizeLookupId(id)] ||
        locationNames[String(id).toUpperCase()];
      if (name) return name;
    }
    return id;
  }
  if (key === "expertise_tags") {
    const arr = normalizeExpertiseTags(val);
    if (!arr.length) return "(empty)";
    if (expertiseNames) {
      const names = arr
        .map(
          (id) =>
            expertiseNames[id] ||
            expertiseNames[normalizeLookupId(id)] ||
            expertiseNames[String(id).toUpperCase()] ||
            id
        )
        .sort((a, b) => String(a).localeCompare(String(b)));
      return names.join(", ");
    }
    return arr.join(", ");
  }
  if (key === "services") {
    const text = normalizeServices(val);
    return text || "(empty)";
  }
  if (key === "wage_rate") {
    const n = typeof val === "number" ? val : parseFloat(val);
    return Number.isFinite(n) ? String(n) : String(val).trim();
  }
  return String(val).trim();
}

function valuesEqual(key, beforeVal, afterVal) {
  if (key === "services") {
    return normalizeServices(beforeVal) === normalizeServices(afterVal);
  }
  if (key === "expertise_tags") {
    return (
      JSON.stringify(normalizeExpertiseTags(beforeVal)) ===
      JSON.stringify(normalizeExpertiseTags(afterVal))
    );
  }
  if (key === "monthly_apply_attendance_salary" || key === "is_franchise_staff") {
    return normalizeBoolForCompare(beforeVal) === normalizeBoolForCompare(afterVal);
  }
  if (key === "tier_level") {
    return normalizeTierLevel(beforeVal) === normalizeTierLevel(afterVal);
  }
  if (key === "wage_rate") {
    const b = parseFloat(beforeVal);
    const a = parseFloat(afterVal);
    if (Number.isFinite(b) && Number.isFinite(a)) return b === a;
  }
  const b = beforeVal == null ? "" : String(beforeVal).trim();
  const a = afterVal == null ? "" : String(afterVal).trim();
  return b === a;
}

/**
 * Normalize a DB staff row or proposed_data object into comparable snake_case fields.
 */
function normalizeStaffSnapshot(source, { passwordChanged = false } = {}) {
  if (!source || typeof source !== "object") return {};

  const wageTypeRaw =
    getMixedField(source, "wage_type", "wageType") ??
    source.wageType ??
    source.wage_type;
  const wageRateRaw =
    getMixedField(source, "wage_rate", "wageRate") ??
    source.wageRate ??
    source.wage_rate;

  const tierRaw =
    getMixedField(source, "tier_level", "tierLevel") ??
    source.tierLevel ??
    source.tier_level;

  const monthlyApplyRaw =
    getMixedField(source, "monthly_apply_attendance_salary", "monthlyApplyAttendanceSalary") ??
    source.monthlyApplyAttendanceSalary ??
    source.monthly_apply_attendance_salary;

  const monthlyDaysRaw =
    getMixedField(source, "monthly_allotted_days_off", "monthlyAllottedDaysOff") ??
    source.monthlyAllottedDaysOff ??
    source.monthly_allotted_days_off;

  const locationRaw =
    getMixedField(source, "location_id", "locationId") ??
    source.locationId ??
    source.location_id;

  const franchiseStaffRaw =
    getMixedField(source, "is_franchise_staff", "isFranchiseStaff") ??
    source.isFranchiseStaff ??
    source.is_franchise_staff;

  const franchiseLocRaw =
    getMixedField(source, "franchise_location_id", "franchiseLocationId") ??
    source.franchiseLocationId ??
    source.franchise_location_id;

  const sinRaw =
    getMixedField(source, "sin_number", "sin") ?? source.sin ?? source.sin_number;

  const expertiseRaw =
    getMixedField(source, "expertise_tags", "expertiseTags") ??
    source.expertiseTags ??
    source.expertise_tags;

  const plainPassword = source.password;

  return {
    first_name: getMixedField(source, "first_name", "firstName"),
    last_name: getMixedField(source, "last_name", "lastName"),
    role: source.role,
    mobile: source.mobile,
    email: source.email,
    sin_number: sinRaw,
    wage_type: wageTypeRaw != null ? String(wageTypeRaw).trim() : null,
    wage_rate: wageRateRaw,
    monthly_allotted_days_off: monthlyDaysRaw,
    monthly_apply_attendance_salary: normalizeBool(monthlyApplyRaw),
    tier_level: normalizeTierLevel(tierRaw),
    services: getMixedField(source, "services", "services"),
    expertise_tags: expertiseRaw,
    location_id:
      locationRaw != null && String(locationRaw).trim() ? String(locationRaw).trim() : null,
    is_franchise_staff: normalizeBool(franchiseStaffRaw),
    franchise_location_id:
      franchiseLocRaw != null && String(franchiseLocRaw).trim()
        ? String(franchiseLocRaw).trim()
        : null,
    password:
      passwordChanged || (plainPassword && String(plainPassword).trim())
        ? true
        : null,
  };
}

/**
 * Merge an applied update payload onto a before snapshot (for fields not in updateData).
 */
function mergeAppliedUpdate(beforeSnapshot, updateData, options = {}) {
  const after = { ...beforeSnapshot, ...normalizeStaffSnapshot(updateData, options) };
  if (updateData && typeof updateData === "object") {
    if (Object.prototype.hasOwnProperty.call(updateData, "first_name")) {
      after.first_name = updateData.first_name;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "last_name")) {
      after.last_name = updateData.last_name;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "sin_number")) {
      after.sin_number = updateData.sin_number;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "wage_type")) {
      after.wage_type = updateData.wage_type;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "wage_rate")) {
      after.wage_rate = updateData.wage_rate;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "monthly_allotted_days_off")) {
      after.monthly_allotted_days_off = updateData.monthly_allotted_days_off;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "monthly_apply_attendance_salary")) {
      after.monthly_apply_attendance_salary = normalizeBool(
        updateData.monthly_apply_attendance_salary
      );
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "tier_level")) {
      after.tier_level = normalizeTierLevel(updateData.tier_level);
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "services")) {
      after.services = updateData.services;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "expertise_tags")) {
      after.expertise_tags = updateData.expertise_tags;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "location_id")) {
      after.location_id =
        updateData.location_id != null && String(updateData.location_id).trim()
          ? String(updateData.location_id).trim()
          : null;
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "is_franchise_staff")) {
      after.is_franchise_staff = normalizeBool(updateData.is_franchise_staff);
    }
    if (Object.prototype.hasOwnProperty.call(updateData, "franchise_location_id")) {
      after.franchise_location_id =
        updateData.franchise_location_id != null &&
        String(updateData.franchise_location_id).trim()
          ? String(updateData.franchise_location_id).trim()
          : null;
    }
  }
  if (options.passwordChanged) {
    after.password = true;
  }
  return after;
}

/**
 * @returns {string[]} lines like `First name: John → Jane`
 */
function diffSnapshots(before, after, options = {}) {
  const lines = [];
  for (const key of Object.keys(FIELD_LABELS)) {
    const beforeVal = before[key];
    const afterVal = after[key];
    if (valuesEqual(key, beforeVal, afterVal)) continue;

    const label = FIELD_LABELS[key];
    const oldDisplay = formatDisplayValue(key, beforeVal, options);
    const newDisplay = formatDisplayValue(key, afterVal, options);

    if (SENSITIVE_KEYS.has(key)) {
      lines.push(`${label} updated`);
    } else {
      lines.push(`${label}: ${oldDisplay} → ${newDisplay}`);
    }
  }
  return lines;
}

function buildStaffProfileChangeLines(beforeSource, afterSource, options = {}) {
  const before = normalizeStaffSnapshot(beforeSource, options);
  const after = normalizeStaffSnapshot(afterSource, options);
  return diffSnapshots(before, after, options);
}

function buildStaffProfileChangeLinesFromUpdate(beforeSource, updateData, options = {}) {
  const before = normalizeStaffSnapshot(beforeSource, options);
  const after = mergeAppliedUpdate(before, updateData, options);
  return diffSnapshots(before, after, options);
}

function collectExpertiseTagIds(beforeSource, afterSource) {
  const before = normalizeStaffSnapshot(beforeSource);
  const after = mergeAppliedUpdate(before, afterSource);
  return [
    ...new Set([
      ...normalizeExpertiseTags(before.expertise_tags),
      ...normalizeExpertiseTags(after.expertise_tags),
    ]),
  ];
}

function collectLocationIds(beforeSource, afterSource) {
  const before = normalizeStaffSnapshot(beforeSource);
  const after = mergeAppliedUpdate(before, afterSource);
  const ids = new Set();
  for (const id of [
    before.location_id,
    after.location_id,
    before.franchise_location_id,
    after.franchise_location_id,
  ]) {
    if (id) ids.add(String(id).trim());
  }
  return [...ids];
}

function buildStaffProfileUpdateMessage(changeLines, updatedByName) {
  if (!Array.isArray(changeLines) || changeLines.length === 0) return null;
  const by = (updatedByName && String(updatedByName).trim()) || "an administrator";
  const maxLines = 8;
  const shown = changeLines.slice(0, maxLines);
  let detail = shown.join("; ");
  if (changeLines.length > maxLines) {
    detail += `; and ${changeLines.length - maxLines} more change(s)`;
  }
  return `Your staff profile was updated by ${by}. Changes: ${detail}`;
}

function buildStaffOversightUpdateMessage(staffName, updatedByName, changeLines) {
  if (!Array.isArray(changeLines) || changeLines.length === 0) return null;
  const name = (staffName && String(staffName).trim()) || "Staff member";
  const by = (updatedByName && String(updatedByName).trim()) || "an administrator";
  const maxLines = 6;
  const shown = changeLines.slice(0, maxLines);
  let detail = shown.join("; ");
  if (changeLines.length > maxLines) {
    detail += `; and ${changeLines.length - maxLines} more change(s)`;
  }
  return `Staff profile updated: ${name} by ${by}. Changes: ${detail}`;
}

/**
 * Write audit trail for staff profile changes (visible to Tier 1 / Tier 1A).
 */
async function insertStaffProfileActivityLog({
  userId,
  companyId,
  locationId = null,
  staffId,
  requesterTier,
  action = "update",
  updatedByName,
  staffName,
  changeLines = [],
  beforeSource = null,
  afterSource = null,
}) {
  if (!companyId || staffId == null) return;

  const oldValues =
    beforeSource && typeof beforeSource === "object"
      ? normalizeStaffSnapshot(beforeSource)
      : null;
  const newValues =
    afterSource && typeof afterSource === "object"
      ? {
          ...normalizeStaffSnapshot(afterSource),
          staff_name: staffName,
          updated_by: updatedByName,
          changes: changeLines,
        }
      : {
          staff_name: staffName,
          updated_by: updatedByName,
          changes: changeLines,
        };

  await insert("user_activity_log", {
    user_id: userId || null,
    company_id: companyId,
    location_id: locationId || null,
    staff_id: staffId,
    activity_type: "UPDATE",
    module: "staff",
    action,
    record_id: staffId,
    old_values: oldValues,
    new_values: newValues,
    tier_level: requesterTier ?? null,
  });
}

/** Tier 1 / Tier 2 may apply these without Tier 1A approval (same as Tier 1A direct edit). */
const DIRECT_UPDATE_WITHOUT_APPROVAL_KEYS = new Set([
  "location_id",
  "expertise_tags",
  "is_franchise_staff",
  "franchise_location_id",
]);

/**
 * Build proposed staff snapshot from an update request, keeping current values
 * for fields omitted from the body (avoids false diffs e.g. franchise flags).
 */
function buildProposedSnapshotFromRequest(currentStaff, body, options = {}) {
  const proposed = normalizeStaffSnapshot(currentStaff, options);

  if (body && typeof body === "object") {
    if (body.firstName !== undefined) proposed.first_name = String(body.firstName || "").trim();
    if (body.lastName !== undefined) proposed.last_name = String(body.lastName || "").trim();
    if (body.role !== undefined) proposed.role = String(body.role || "").trim();
    if (body.mobile !== undefined) proposed.mobile = String(body.mobile || "").trim();
    if (body.email !== undefined) {
      proposed.email = String(body.email || "").trim().toLowerCase();
    }
    if (body.sin !== undefined) proposed.sin_number = body.sin ? String(body.sin).trim() : null;

    if (body.wageType !== undefined) {
      proposed.wage_type = String(body.wageType || "").trim() || null;
    }
    if (
      body.wageRate !== undefined &&
      body.wageRate !== null &&
      String(body.wageRate).trim() !== ""
    ) {
      proposed.wage_rate = parseFloat(body.wageRate);
    }

    if (body.monthlyAllottedDaysOff !== undefined) {
      proposed.monthly_allotted_days_off = body.monthlyAllottedDaysOff;
    }
    if (body.monthlyApplyAttendanceSalary !== undefined) {
      proposed.monthly_apply_attendance_salary = normalizeBool(
        body.monthlyApplyAttendanceSalary
      );
    }

    if (body.tierLevel !== undefined && body.tierLevel !== null && body.tierLevel !== "") {
      proposed.tier_level = normalizeTierLevel(body.tierLevel);
    }

    if (body.services !== undefined) proposed.services = body.services;
    if (body.expertiseTags !== undefined) {
      proposed.expertise_tags = Array.isArray(body.expertiseTags) ? body.expertiseTags : [];
    }

    if (Object.prototype.hasOwnProperty.call(body, "locationId")) {
      proposed.location_id =
        body.locationId != null && String(body.locationId).trim()
          ? String(body.locationId).trim()
          : null;
    }

    if (Object.prototype.hasOwnProperty.call(body, "isFranchiseStaff")) {
      proposed.is_franchise_staff = normalizeBool(body.isFranchiseStaff);
      proposed.franchise_location_id =
        body.isFranchiseStaff && body.franchiseLocationId
          ? String(body.franchiseLocationId).trim()
          : null;
    }

    if (body.password && String(body.password).trim()) {
      proposed.password = true;
    }
  }

  return proposed;
}

/**
 * True when any field other than location / expertise (and franchise location flags) changed.
 */
function staffUpdateRequiresTier1AApproval(beforeSource, body, options = {}) {
  const before = normalizeStaffSnapshot(beforeSource, options);
  const after = buildProposedSnapshotFromRequest(beforeSource, body, options);

  for (const key of Object.keys(FIELD_LABELS)) {
    if (DIRECT_UPDATE_WITHOUT_APPROVAL_KEYS.has(key)) continue;
    if (!valuesEqual(key, before[key], after[key])) return true;
  }
  return false;
}

module.exports = {
  FIELD_LABELS,
  DIRECT_UPDATE_WITHOUT_APPROVAL_KEYS,
  normalizeStaffSnapshot,
  mergeAppliedUpdate,
  buildProposedSnapshotFromRequest,
  collectExpertiseTagIds,
  collectLocationIds,
  normalizeLookupId,
  buildStaffProfileChangeLines,
  buildStaffProfileChangeLinesFromUpdate,
  buildStaffProfileUpdateMessage,
  buildStaffOversightUpdateMessage,
  insertStaffProfileActivityLog,
  staffUpdateRequiresTier1AApproval,
};
