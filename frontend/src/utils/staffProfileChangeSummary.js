/**
 * Frontend mirror of backend staffProfileChangeSummary — used for approval UI diffs.
 */

const FIELD_LABELS = {
  first_name: "First name",
  last_name: "Last name",
  role: "Role",
  mobile: "Mobile",
  email: "Email",
  sin_number: "SIN",
  wage_type: "Wage type",
  wage_rate: "Wage rate",
  monthly_allotted_days_off: "Monthly days off",
  monthly_apply_attendance_salary: "Attendance affects monthly pay",
  tier_level: "Tier",
  services: "Services",
  expertise_tags: "Expertise tags",
  location_id: "Location",
  is_franchise_staff: "Franchise staff",
  franchise_location_id: "Franchise location",
  password: "Password",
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

function normalizeBoolForCompare(val) {
  return normalizeBool(val) === true;
}

function normalizeTierLevel(val) {
  if (val === undefined || val === null || val === "") return null;
  const n = typeof val === "number" ? val : parseInt(val, 10);
  return Number.isFinite(n) ? n : null;
}

function normalizeStaffSnapshot(source, { passwordChanged = false } = {}) {
  if (!source || typeof source !== "object") return {};

  const plainPassword = source.password;

  return {
    first_name: getMixedField(source, "first_name", "firstName"),
    last_name: getMixedField(source, "last_name", "lastName"),
    role: source.role,
    mobile: source.mobile,
    email: source.email,
    sin_number: getMixedField(source, "sin_number", "sin") ?? source.sin ?? source.sin_number,
    wage_type:
      getMixedField(source, "wage_type", "wageType") != null
        ? String(getMixedField(source, "wage_type", "wageType")).trim()
        : null,
    wage_rate: getMixedField(source, "wage_rate", "wageRate"),
    monthly_allotted_days_off: getMixedField(
      source,
      "monthly_allotted_days_off",
      "monthlyAllottedDaysOff"
    ),
    monthly_apply_attendance_salary: normalizeBool(
      getMixedField(source, "monthly_apply_attendance_salary", "monthlyApplyAttendanceSalary")
    ),
    tier_level: normalizeTierLevel(getMixedField(source, "tier_level", "tierLevel")),
    services: getMixedField(source, "services", "services"),
    expertise_tags:
      getMixedField(source, "expertise_tags", "expertiseTags") ??
      source.expertiseTags ??
      source.expertise_tags,
    location_id: (() => {
      const raw = getMixedField(source, "location_id", "locationId");
      return raw != null && String(raw).trim() ? String(raw).trim() : null;
    })(),
    is_franchise_staff: normalizeBool(
      getMixedField(source, "is_franchise_staff", "isFranchiseStaff")
    ),
    franchise_location_id: (() => {
      const raw = getMixedField(source, "franchise_location_id", "franchiseLocationId");
      return raw != null && String(raw).trim() ? String(raw).trim() : null;
    })(),
    password:
      passwordChanged || (plainPassword && String(plainPassword).trim()) ? true : null,
  };
}

function buildProposedSnapshotFromRequest(currentStaff, body) {
  const proposed = normalizeStaffSnapshot(currentStaff, {
    passwordChanged: !!(body?.password && String(body.password).trim()),
  });

  if (!body || typeof body !== "object") return proposed;

  if (body.firstName !== undefined) proposed.first_name = String(body.firstName || "").trim();
  if (body.lastName !== undefined) proposed.last_name = String(body.lastName || "").trim();
  if (body.role !== undefined) proposed.role = String(body.role || "").trim();
  if (body.mobile !== undefined) proposed.mobile = String(body.mobile || "").trim();
  if (body.email !== undefined) proposed.email = String(body.email || "").trim().toLowerCase();
  if (body.sin !== undefined) proposed.sin_number = body.sin ? String(body.sin).trim() : null;

  if (body.wageType !== undefined) {
    proposed.wage_type = String(body.wageType || "").trim() || null;
  }
  if (body.wageRate !== undefined && body.wageRate !== null && String(body.wageRate).trim() !== "") {
    proposed.wage_rate = parseFloat(body.wageRate);
  }

  if (body.monthlyAllottedDaysOff !== undefined) {
    proposed.monthly_allotted_days_off = body.monthlyAllottedDaysOff;
  }
  if (body.monthlyApplyAttendanceSalary !== undefined) {
    proposed.monthly_apply_attendance_salary = normalizeBool(body.monthlyApplyAttendanceSalary);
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

  return proposed;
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

function resolveLocationName(id, locations) {
  if (!id) return "(empty)";
  const idStr = String(id).trim();
  const match = (locations || []).find(
    (loc) =>
      String(loc.id) === idStr ||
      normalizeLookupId(loc.id) === normalizeLookupId(idStr)
  );
  return match?.name || match?.branch_code || idStr;
}

function resolveExpertiseNames(tagIds, expertiseList) {
  const ids = normalizeExpertiseTags(tagIds);
  if (!ids.length) return "(empty)";
  const idToName = new Map(
    (expertiseList || []).map((exp) => [String(exp.id), exp.name || String(exp.id)])
  );
  return ids
    .map((id) => idToName.get(String(id)) || id)
    .sort((a, b) => String(a).localeCompare(String(b)))
    .join(", ");
}

function displayWageTypeLabel(wt) {
  if (!wt) return "Monthly";
  const l = String(wt).toLowerCase();
  if (l === "hourly" || l === "hour") return "Per Day";
  return String(wt);
}

function isPerDayWage(wt) {
  const l = String(wt || "").toLowerCase();
  return l === "hourly" || l === "hour" || l === "per day" || l === "perday";
}

function formatTierLevel(val, formatTier) {
  if (formatTier) return formatTier(val);
  if (val === 11) return "1A";
  if (val == null) return "(empty)";
  return String(val);
}

function formatDisplayValue(key, val, options = {}) {
  const { expertiseList = [], locations = [], getCurrSym = () => "$", formatTier } = options;

  if (SENSITIVE_KEYS.has(key)) {
    if (key === "password") {
      return options.side === "proposed" ? "New password set" : "••••••••";
    }
    return val ? "(updated)" : "(empty)";
  }
  if (val == null || val === "") return "(empty)";
  if (key === "monthly_apply_attendance_salary" || key === "is_franchise_staff") {
    if (key === "monthly_apply_attendance_salary") {
      return val === false ? "No (full monthly)" : "Yes";
    }
    return val ? "Yes" : "No";
  }
  if (key === "tier_level") return formatTierLevel(val, formatTier);
  if (key === "location_id" || key === "franchise_location_id") {
    return resolveLocationName(val, locations);
  }
  if (key === "expertise_tags") {
    return resolveExpertiseNames(val, expertiseList);
  }
  if (key === "services") {
    const text = normalizeServices(val);
    return text || "(empty)";
  }
  if (key === "wage_type") return displayWageTypeLabel(val);
  if (key === "wage_rate") {
    const n = typeof val === "number" ? val : parseFloat(val);
    const sym = getCurrSym();
    const wageType = options.wageTypeForRate;
    if (Number.isFinite(n)) {
      return isPerDayWage(wageType) ? `${sym}${n}/day` : `${sym}${n}/month`;
    }
    return String(val).trim();
  }
  if (key === "monthly_allotted_days_off") return String(val);
  return String(val).trim();
}

/**
 * @returns {{ field: string, current: string, proposed: string }[]}
 */
export function buildStaffApprovalChangeRows(originalData, proposedData, options = {}) {
  const before = normalizeStaffSnapshot(originalData);
  const after = buildProposedSnapshotFromRequest(originalData, proposedData);
  const rows = [];

  for (const key of Object.keys(FIELD_LABELS)) {
    if (valuesEqual(key, before[key], after[key])) continue;

    const rowOptions = {
      ...options,
      side: "current",
      wageTypeForRate: key === "wage_rate" ? before.wage_type : undefined,
    };
    const proposedRowOptions = {
      ...options,
      side: "proposed",
      wageTypeForRate: key === "wage_rate" ? after.wage_type : undefined,
    };

    rows.push({
      field: FIELD_LABELS[key],
      current: formatDisplayValue(key, before[key], rowOptions),
      proposed: formatDisplayValue(key, after[key], proposedRowOptions),
    });
  }

  return rows;
}

export function getStaffApprovalChangedFieldNames(originalData, proposedData, options = {}) {
  return buildStaffApprovalChangeRows(originalData, proposedData, options).map((row) => row.field);
}
