import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import {
  FiUserPlus,
  FiEdit,
  FiCircle,
  FiSearch,
  FiX,
  FiUser,
  FiPhone,
  FiMail,
  FiBriefcase,
  FiCreditCard,
  FiDollarSign,
  FiEye,
  FiEyeOff,
  FiAward,
  FiUsers,
  FiPlus,
  FiCheck,
  FiClock,
  FiShield,
  FiMapPin,
  FiCalendar,
  FiDownload,
  FiClipboard,
  FiMessageSquare,
  FiUserX,
  FiUserCheck,
  FiUpload,
  FiFile,
  FiLock,
} from "react-icons/fi";
import SearchableSelectTrigger from "../../components/shared/SearchableSelectTrigger";
import FloatingSelectMenu, { useDismissFloatingMenu } from "../../components/shared/FloatingSelectMenu";
import { getApiUrl, getApiPrefix } from "../../utils/apiPrefix";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import SalaryTab from "../../components/shared/SalaryTab";
import StaffEmployeeFeedbackTab from "../../components/shared/StaffEmployeeFeedbackTab";
import ManageScheduleTab from "../../components/shared/ManageScheduleTab";
import JobDetailsModal from "../../components/forms/JobDetailsModal";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffTableLayoutAuto,
  staffStickyTh,
  staffTdFixed,
  wageTypeBadgeStyle,
  daysOffPillStyle,
  expertisePillStyle,
} from "../../components/shared/staffTableUi";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import api, { jobsAPI } from "../../services/api";
import {
  canManageStaffEmploymentStatus,
  getStaffEmploymentLabel,
  isStaffEmploymentInactive,
  matchesStaffEmploymentFilter,
} from "../../utils/staffEmploymentStatus";
import { normalizeEmail } from "../../utils/emailNormalize";
import {
  buildStaffApprovalChangeRows,
  getStaffApprovalChangedFieldNames,
} from "../../utils/staffProfileChangeSummary";

function displayWageTypeLabel(wt) {
  if (!wt) return "Monthly";
  const l = String(wt).toLowerCase();
  if (l === "hourly" || l === "hour") return "Per Day";
  return wt;
}

function isPerDayWage(wt) {
  const l = String(wt || "").toLowerCase();
  return l === "hourly" || l === "hour" || l === "per day" || l === "perday";
}

function isMonthlyWage(wt) {
  return String(wt || "").toLowerCase() === "monthly";
}

function formatStaffTierDisplay(tierLevel) {
  if (tierLevel == null || tierLevel === "") return "—";
  const n = Number(tierLevel);
  if (Number.isNaN(n)) return "—";
  if (n === 11) return "1A";
  return String(n);
}

/** Tier 2 cannot view salary for same tier (2) or above (1 / 1A). Lower tiers stay visible. */
function tierLevelHidesCompensationFromTier2Viewer(tierLevel) {
  const n = Number(tierLevel);
  if (Number.isNaN(n)) return false;
  return n === 1 || n === 2 || n === 11;
}

/** Tier 1 / 1A family tiers whose wages are peer-confidential to other Tier 1 viewers (not Tier 1A). */
function isTier1FamilyTier(tierLevel) {
  const n = Number(tierLevel);
  return n === 1 || n === 11;
}

/**
 * Tier 1 only: hide salary for other Tier 1 and 1A staff (own record stays visible).
 * Tier 1A may see all salaries. Lower tiers (2+) remain visible to Tier 1.
 */
function shouldHideCompensationForTier1Viewer(
  subjectTier,
  { viewerIsTier1, subjectUserId, viewerUserId } = {}
) {
  if (!viewerIsTier1) return false;
  if (!isTier1FamilyTier(subjectTier)) return false;
  if (
    viewerUserId != null &&
    subjectUserId != null &&
    String(viewerUserId) === String(subjectUserId)
  ) {
    return false;
  }
  return true;
}

/** SIN masked like a password; hover eye reveals digits (Tier 2). */
function SinMaskedField({
  value,
  onChange,
  disabled = false,
  placeholder = "Enter SIN number (numbers only, optional)",
  inputStyle = {},
  maxLength = 9,
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div style={{ position: "relative", width: "100%" }}>
      <input
        type={revealed ? "text" : "password"}
        inputMode="numeric"
        autoComplete="off"
        value={value || ""}
        onChange={onChange}
        style={{ ...inputStyle, paddingRight: 40 }}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={maxLength}
      />
      <span
        role="img"
        aria-label={revealed ? "Hide SIN" : "Show SIN on hover"}
        title="Hover to reveal SIN"
        onMouseEnter={() => setRevealed(true)}
        onMouseLeave={() => setRevealed(false)}
        style={{
          position: "absolute",
          right: 10,
          top: "50%",
          transform: "translateY(-50%)",
          color: "#64748b",
          cursor: "default",
          display: "inline-flex",
          alignItems: "center",
          lineHeight: 1,
        }}
      >
        {revealed ? <FiEyeOff size={16} /> : <FiEye size={16} />}
      </span>
    </div>
  );
}

function SinMaskedDisplay({ value, emptyLabel = "—" }) {
  const [revealed, setRevealed] = useState(false);
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return <span>{emptyLabel}</span>;
  const masked = "•".repeat(Math.min(digits.length, 9));
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span style={{ fontFamily: "ui-monospace, monospace", letterSpacing: revealed ? "0.02em" : "0.12em" }}>
        {revealed ? digits : masked}
      </span>
      <span
        role="img"
        aria-label="Hover to reveal SIN"
        title="Hover to reveal SIN"
        onMouseEnter={() => setRevealed(true)}
        onMouseLeave={() => setRevealed(false)}
        style={{ color: "#64748b", display: "inline-flex", cursor: "default" }}
      >
        {revealed ? <FiEyeOff size={14} /> : <FiEye size={14} />}
      </span>
    </span>
  );
}

/** Tiers 2–8 on Staff Assignment form; Tier 2/3 logged-in users see a filtered subset. */
const STAFF_TIER_ROLE_OPTIONS = [
  { value: "2", label: "Tier 2 - Area Manager" },
  { value: "3", label: "Tier 3 - Store Manager" },
  { value: "4", label: "Tier 4 - Sales Rep" },
  { value: "5", label: "Tier 5 - Operations Staff" },
  { value: "6", label: "Tier 6 - Store Owner / Warehouse Manager" },
  { value: "7", label: "Tier 7 - Command Station" },
  { value: "8", label: "Tier 8 - Driver / SKH" },
];

/** Tier dropdown options for the staff listing filters (includes Tier 1 / 1A). */
const STAFF_LIST_TIER_FILTER_OPTIONS = [
  { value: "1", label: "Tier 1" },
  { value: "11", label: "Tier 1A" },
  ...STAFF_TIER_ROLE_OPTIONS,
];

/** Tier 1 / 2 staff can be company- or region-scoped; location is optional (other tiers require a location). */
function isStaffTierWithOptionalLocation(tierLevelStr) {
  const n = parseInt(String(tierLevelStr), 10);
  return n === 1 || n === 2;
}

/** Tier 6 staff are assigned to warehouse locations. */
function isWarehouseStaffTier(tierLevelStr) {
  const n = parseInt(String(tierLevelStr), 10);
  return n === 6;
}

/** Tier 7 is a Command Station — view-only access to job details at a branch location. */
function isCommandStationTier(tierLevelStr) {
  const n = parseInt(String(tierLevelStr), 10);
  return n === 7;
}

const DEFAULT_STAFF_UPLOAD_PASSWORD = "Crm@1234";

const bulkStaffCardStyles = {
  card: {
    border: "1px solid #E5E5E5",
    borderRadius: "10px",
    background: "#fff",
    boxShadow: "0 2px 10px rgba(0,0,0,0.05)",
    overflow: "visible",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 16px",
    background: "linear-gradient(90deg, #FFF5EB 0%, #fff 100%)",
    borderBottom: "1px solid #FFD4A8",
  },
  headerTitle: {
    margin: 0,
    fontSize: "0.9rem",
    fontWeight: 700,
    color: "#1A1A1A",
  },
  headerMeta: {
    fontSize: "0.75rem",
    color: "#64748b",
    marginTop: "2px",
  },
  body: {
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "14px",
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    paddingBottom: "12px",
    borderBottom: "1px solid #f1f5f9",
  },
  sectionTitle: {
    fontWeight: 600,
    fontSize: "14px",
    color: "#1A1A1A",
    margin: 0,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "12px",
  },
  label: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "#64748b",
    marginBottom: "4px",
  },
  input: {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    fontSize: "0.875rem",
    boxSizing: "border-box",
    color: "#2E2E2E",
    background: "#fff",
  },
  expertiseBox: {
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    background: "#f9f9f9",
    maxHeight: "160px",
    overflowY: "auto",
  },
};

function resolveBulkExpertiseTags(rawText, expertiseList) {
  if (!rawText) return [];
  const names = String(rawText)
    .split(/[,|]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const ids = [];
  names.forEach((name) => {
    const match = (expertiseList || []).find(
      (exp) => String(exp.name || "").toLowerCase() === name
    );
    if (match?.id && !ids.includes(match.id)) ids.push(match.id);
  });
  return ids;
}

/** Compare staff ids from API / groups / assignments (number vs string). */
function staffIdEq(a, b) {
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

function normalizeStaffListPayload(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.staff)) return data.staff;
  return [];
}

/** Main staff listing table: extra horizontal padding between columns (tabs use default staffStickyTh). */
function staffListingStickyTh(extra = {}) {
  return { ...staffStickyTh(), padding: "9px 12px", ...extra };
}
function staffListingTdFixed() {
  return { ...staffTdFixed(), padding: "9px 12px" };
}

function staffInAssignedList(assignedIds, staffId) {
  const sid = String(staffId);
  if (!Array.isArray(assignedIds)) return false;
  return assignedIds.some((id) => id != null && String(id) === sid);
}

/** Roster / direct step / group memberships for tabular job history (group names only, no step text). */
function collectStaffJobAssociations(job, staffId, staffGroups) {
  const sid = String(staffId);
  const groupNames = new Set();
  let hasRoster = false;
  let hasDirectStep = false;

  if (staffInAssignedList(job.assigned_staff_ids, staffId)) {
    hasRoster = true;
  }

  const stages = Array.isArray(job.stages) ? job.stages : [];
  stages.forEach((st) => {
    const raw = st.staffId ?? st.staff_id;
    if (raw === undefined || raw === null || raw === "") return;
    const key = String(raw);
    if (key === sid) {
      hasDirectStep = true;
      return;
    }
    if (typeof raw === "string" && raw.startsWith("group_")) {
      const gid = raw.slice("group_".length);
      const grp = (staffGroups || []).find((g) => String(g.id) === String(gid));
      const mids =
        grp && Array.isArray(grp.memberIds) ? grp.memberIds.map((m) => String(m)) : [];
      if (mids.includes(sid)) {
        groupNames.add(grp?.name || `Group #${gid}`);
      }
    }
  });

  return {
    groupNames: Array.from(groupNames),
    hasRoster,
    hasDirectStep,
  };
}

function staffJobRowRelevant(assoc) {
  return assoc.hasRoster || assoc.hasDirectStep || assoc.groupNames.length > 0;
}

function listJobsForStaff(staffId, allJobs, staffGroups) {
  const rows = [];
  for (const job of allJobs || []) {
    const assoc = collectStaffJobAssociations(job, staffId, staffGroups);
    if (!staffJobRowRelevant(assoc)) continue;
    const t = job.updated_at || job.created_at;
    rows.push({
      job,
      groupNames: assoc.groupNames,
      sort: t ? new Date(t).getTime() : 0,
    });
  }
  rows.sort((a, b) => b.sort - a.sort);
  return rows;
}

function formatJobStatusLabel(status) {
  if (status == null || status === "") return "—";
  return String(status)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizeStaffUploadHeaderKey(key) {
  return String(key || "")
    .trim()
    .toLowerCase()
    .replace(/\*/g, "")
    .replace(/\s+/g, " ");
}

function getStaffUploadCell(row, ...aliases) {
  const normalized = {};
  Object.keys(row || {}).forEach((k) => {
    normalized[normalizeStaffUploadHeaderKey(k)] = row[k];
  });
  for (const alias of aliases) {
    const val = normalized[normalizeStaffUploadHeaderKey(alias)];
    if (val != null && String(val).trim() !== "") return String(val).trim();
  }
  return "";
}

function mapParsedStaffUploadRow(raw, rowIndex) {
  const wageTypeRaw = getStaffUploadCell(raw, "wage type", "wage_type");
  const tierRaw = getStaffUploadCell(raw, "tier level", "tier_level", "tier");
  const tierMatch = tierRaw.match(/\d+/);
  const tierLevel = tierMatch ? tierMatch[0] : tierRaw;
  return {
    id: `bulk-staff-${Date.now()}-${rowIndex}`,
    firstName: getStaffUploadCell(raw, "first name", "first_name", "firstname"),
    lastName: getStaffUploadCell(raw, "last name", "last_name", "lastname"),
    role: getStaffUploadCell(raw, "role"),
    mobile: getStaffUploadCell(raw, "phone", "mobile", "phone number").replace(/\D/g, "").slice(0, 10),
    email: getStaffUploadCell(raw, "email", "email address"),
    tierLevel,
    locationId: "",
    wageType: wageTypeRaw || "Monthly",
    wageRate: getStaffUploadCell(raw, "wage rate", "wage_rate"),
    sin: getStaffUploadCell(raw, "sin number", "sin_number", "sin").replace(/\D/g, "").slice(0, 9),
    monthlyAllottedDaysOff:
      getStaffUploadCell(raw, "monthly allotted days off", "monthly_allotted_days_off") || "0",
    monthlyApplyAttendanceSalary: true,
    password: getStaffUploadCell(raw, "password"),
    services: getStaffUploadCell(raw, "services")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    expertiseRaw: getStaffUploadCell(raw, "expertise", "expertise tags", "expertise_tags"),
    expertiseTags: [],
    isFranchiseStaff: false,
  };
}

function getBulkStaffTierOptions({ isRestrictedTierEditor, allowedMainTierValues }) {
  const options = [];
  if (!isRestrictedTierEditor) {
    options.push({ value: "1", label: "Tier 1 - Company Admin" });
  }
  STAFF_TIER_ROLE_OPTIONS.filter(
    (o) => !allowedMainTierValues || allowedMainTierValues.has(o.value)
  ).forEach((o) => options.push({ value: o.value, label: o.label }));
  return options;
}

function getBulkStaffLocationOptions(tierLevel, locations, userCompanyId) {
  if (!tierLevel) return [];
  return locations
    .filter((loc) => {
      if (userCompanyId && String(loc.company_id) !== String(userCompanyId)) return false;
      if (isWarehouseStaffTier(tierLevel)) return loc.is_warehouse === true;
      return loc.is_warehouse !== true;
    })
    .map((loc) => ({
      value: String(loc.id),
      label: `${loc.name || "Location"}${loc.branch_code ? ` (${loc.branch_code})` : ""}${
        loc.is_warehouse ? " (Warehouse)" : ""
      }${loc.is_franchise ? " (Franchise)" : ""}`,
    }));
}

function BulkStaffSearchSelect({
  options = [],
  value,
  onChange,
  placeholder = "Search…",
  disabled = false,
  minWidth = 140,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const blurTimerRef = useRef(null);

  const selected = options.find((o) => String(o.value) === String(value));
  const selectedLabel = selected?.label ?? "";

  useEffect(() => {
    if (!open) setQuery(selectedLabel);
  }, [open, selectedLabel]);

  useDismissFloatingMenu(open, setOpen, anchorRef, menuRef);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const pick = (next) => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    onChange(next);
    setOpen(false);
  };

  const handleBlur = () => {
    blurTimerRef.current = setTimeout(() => {
      setOpen(false);
      setQuery(selectedLabel);
    }, 180);
  };

  return (
    <div ref={anchorRef} style={{ minWidth, width: "100%", opacity: disabled ? 0.6 : 1 }}>
      <SearchableSelectTrigger
        open={open && !disabled}
        onOpenChange={(next) => {
          if (!disabled) setOpen(next);
        }}
        query={query}
        onQueryChange={(text) => {
          setQuery(text);
          if (value && text !== selectedLabel) onChange("");
        }}
        placeholder={placeholder}
        selectedPlainText={selectedLabel}
        hasSelection={!!selected}
        style={{ minHeight: 32, fontSize: 12, padding: "6px 24px 6px 8px" }}
        onBlur={handleBlur}
      />
      <FloatingSelectMenu open={open && !disabled} anchorRef={anchorRef} menuRef={menuRef} minWidth={minWidth}>
        <button
          type="button"
          role="option"
          aria-selected={!value}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pick("")}
          style={{
            display: "block",
            width: "100%",
            padding: "8px 10px",
            border: "none",
            background: !value ? "#FFF7ED" : "transparent",
            textAlign: "left",
            fontSize: 12,
            color: "#9CA3AF",
            cursor: "pointer",
          }}
        >
          {placeholder}
        </button>
        {filtered.length === 0 ? (
          <div style={{ padding: "8px 10px", fontSize: 12, color: "#9CA3AF" }}>No matches</div>
        ) : (
          filtered.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={String(opt.value) === String(value)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(opt.value)}
              style={{
                display: "block",
                width: "100%",
                padding: "8px 10px",
                border: "none",
                background: String(opt.value) === String(value) ? "#FFF7ED" : "transparent",
                textAlign: "left",
                fontSize: 12,
                color: "#2E2E2E",
                cursor: "pointer",
              }}
            >
              {opt.label}
            </button>
          ))
        )}
      </FloatingSelectMenu>
    </div>
  );
}

function BulkStaffRowCard({
  row,
  rowIndex,
  loading,
  bulkStaffTierOptions,
  locations,
  userCompanyId,
  expertiseList,
  onUpdate,
  onRemove,
  hideCompensation = false,
  isTier2StaffUser = false,
  isTier1StaffUser = false,
}) {
  const [expertiseSearch, setExpertiseSearch] = useState("");
  const isTier7 = isCommandStationTier(row.tierLevel);
  const compensationLocked =
    hideCompensation ||
    (isTier2StaffUser && tierLevelHidesCompensationFromTier2Viewer(row.tierLevel)) ||
    (isTier1StaffUser && isTier1FamilyTier(row.tierLevel));
  const maskSinField = (isTier2StaffUser || isTier1StaffUser) && !hideCompensation;
  const locationOptions = getBulkStaffLocationOptions(row.tierLevel, locations, userCompanyId);
  const selectedLocation = locations.find((l) => String(l.id) === String(row.locationId));
  const isFranchiseLocation = !!selectedLocation?.is_franchise;
  const locationRequired = row.tierLevel && !isStaffTierWithOptionalLocation(row.tierLevel);
  const locationPlaceholder = !row.tierLevel
    ? "Select tier first"
    : isWarehouseStaffTier(row.tierLevel)
      ? "Search warehouse…"
      : isStaffTierWithOptionalLocation(row.tierLevel)
        ? "Search location (optional)…"
        : "Search location…";

  const filteredExpertise = useMemo(() => {
    const q = expertiseSearch.trim().toLowerCase();
    const list = expertiseList || [];
    if (!q) return list;
    return list.filter((exp) => {
      const n = (exp.name || "").toLowerCase();
      const c = (exp.category || "").toLowerCase();
      return n.includes(q) || c.includes(q);
    });
  }, [expertiseList, expertiseSearch]);

  const displayName =
    [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || `Employee ${rowIndex + 1}`;

  return (
    <div style={bulkStaffCardStyles.card}>
      <div style={bulkStaffCardStyles.header}>
        <div>
          <h4 style={bulkStaffCardStyles.headerTitle}>
            {rowIndex + 1}. {displayName}
          </h4>
          <div style={bulkStaffCardStyles.headerMeta}>
            {row.email || "No email yet"}
            {row.role ? ` · ${row.role}` : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRemove(row.id)}
          disabled={loading}
          style={{
            border: "none",
            background: "#FEE2E2",
            color: "#dc2626",
            borderRadius: "6px",
            padding: "6px 10px",
            fontSize: "12px",
            fontWeight: 600,
            cursor: loading ? "not-allowed" : "pointer",
            display: "flex",
            alignItems: "center",
            gap: "4px",
          }}
        >
          <FiX size={14} /> Remove
        </button>
      </div>

      <div style={bulkStaffCardStyles.body}>
        {!isTier7 && (
          <div style={bulkStaffCardStyles.section}>
            <h3 style={bulkStaffCardStyles.sectionTitle}>Personal Information</h3>
            <div style={bulkStaffCardStyles.row}>
              <div>
                <label style={bulkStaffCardStyles.label}>
                  <FiUser size={13} /> First Name *
                </label>
                <input
                  type="text"
                  value={row.firstName}
                  onChange={(e) => onUpdate(row.id, { firstName: e.target.value.slice(0, 50) })}
                  style={bulkStaffCardStyles.input}
                  disabled={loading}
                  placeholder="First name"
                />
              </div>
              <div>
                <label style={bulkStaffCardStyles.label}>
                  <FiUser size={13} /> Last Name
                </label>
                <input
                  type="text"
                  value={row.lastName}
                  onChange={(e) => onUpdate(row.id, { lastName: e.target.value.slice(0, 50) })}
                  style={bulkStaffCardStyles.input}
                  disabled={loading}
                  placeholder="Last name (optional)"
                />
              </div>
              <div>
                <label style={bulkStaffCardStyles.label}>
                  <FiBriefcase size={13} /> Role *
                </label>
                <input
                  type="text"
                  value={row.role}
                  onChange={(e) => onUpdate(row.id, { role: e.target.value.slice(0, 50) })}
                  style={bulkStaffCardStyles.input}
                  disabled={loading}
                  placeholder="Job role"
                />
              </div>
              <div>
                <label style={bulkStaffCardStyles.label}>
                  <FiCreditCard size={13} /> SIN Number
                </label>
                {hideCompensation ? (
                  <input
                    type="text"
                    value="Confidential"
                    style={{
                      ...bulkStaffCardStyles.input,
                      background: "#F3F4F6",
                      color: "#9CA3AF",
                      cursor: "not-allowed",
                      filter: "blur(2px)",
                    }}
                    disabled
                    readOnly
                    placeholder="Confidential"
                    tabIndex={-1}
                  />
                ) : maskSinField ? (
                  <SinMaskedField
                    value={row.sin}
                    onChange={(e) =>
                      onUpdate(row.id, { sin: e.target.value.replace(/\D/g, "").slice(0, 9) })
                    }
                    disabled={loading}
                    inputStyle={bulkStaffCardStyles.input}
                    placeholder="Optional"
                  />
                ) : (
                  <input
                    type="text"
                    value={row.sin}
                    onChange={(e) =>
                      onUpdate(row.id, { sin: e.target.value.replace(/\D/g, "").slice(0, 9) })
                    }
                    style={bulkStaffCardStyles.input}
                    disabled={loading}
                    placeholder="Optional"
                    maxLength={9}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        <div style={bulkStaffCardStyles.section}>
          <h3 style={bulkStaffCardStyles.sectionTitle}>Contact Information</h3>
          <div style={bulkStaffCardStyles.row}>
            {!isTier7 && (
              <div>
                <label style={bulkStaffCardStyles.label}>
                  <FiPhone size={13} /> Phone Number *
                </label>
                <input
                  type="tel"
                  value={row.mobile}
                  onChange={(e) =>
                    onUpdate(row.id, { mobile: e.target.value.replace(/\D/g, "").slice(0, 10) })
                  }
                  style={bulkStaffCardStyles.input}
                  disabled={loading}
                  placeholder="10 digits"
                  maxLength={10}
                />
              </div>
            )}
            <div>
              <label style={bulkStaffCardStyles.label}>
                <FiMail size={13} /> Email Address *
              </label>
              <input
                type="email"
                value={row.email}
                onChange={(e) => onUpdate(row.id, { email: e.target.value.slice(0, 100) })}
                style={bulkStaffCardStyles.input}
                disabled={loading}
                placeholder="Email address"
              />
            </div>
          </div>
        </div>

        <div style={bulkStaffCardStyles.section}>
          <h3 style={bulkStaffCardStyles.sectionTitle}>Staff Assignment</h3>
          <div style={bulkStaffCardStyles.row}>
            <div>
              <label style={bulkStaffCardStyles.label}>
                <FiShield size={13} /> Tier Level *
              </label>
              <BulkStaffSearchSelect
                options={bulkStaffTierOptions}
                value={String(row.tierLevel || "")}
                onChange={(val) => onUpdate(row.id, { tierLevel: val, locationId: "" })}
                placeholder="Search tier…"
                disabled={loading}
                minWidth={200}
              />
            </div>
            <div>
              <label style={bulkStaffCardStyles.label}>
                <FiMapPin size={13} />{" "}
                {isWarehouseStaffTier(row.tierLevel)
                  ? "Warehouse Location *"
                  : isStaffTierWithOptionalLocation(row.tierLevel)
                    ? "Location (optional)"
                    : "Location *"}
              </label>
              <BulkStaffSearchSelect
                options={locationOptions}
                value={String(row.locationId || "")}
                onChange={(val) => {
                  const newLoc = locations.find((l) => String(l.id) === String(val));
                  onUpdate(row.id, {
                    locationId: val,
                    isFranchiseStaff: newLoc?.is_franchise ? !!row.isFranchiseStaff : false,
                  });
                }}
                placeholder={locationPlaceholder}
                disabled={loading || !row.tierLevel}
                minWidth={200}
              />
              {locationRequired && !row.locationId && (
                <div style={{ fontSize: "11px", color: "#dc2626", marginTop: "4px" }}>Required</div>
              )}
            </div>
            {isFranchiseLocation && (
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <label
                  style={{
                    ...bulkStaffCardStyles.label,
                    marginBottom: 0,
                    cursor: loading ? "not-allowed" : "pointer",
                    color: "#7C3AED",
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!!row.isFranchiseStaff}
                    onChange={(e) => onUpdate(row.id, { isFranchiseStaff: e.target.checked })}
                    disabled={loading}
                    style={{ width: 16, height: 16, accentColor: "#7C3AED" }}
                  />
                  <FiShield size={13} /> Franchise Staff
                </label>
              </div>
            )}
          </div>
        </div>

        <div style={bulkStaffCardStyles.section}>
          <h3 style={bulkStaffCardStyles.sectionTitle}>Account Settings</h3>
          <div style={bulkStaffCardStyles.row}>
            <div>
              <label style={bulkStaffCardStyles.label}>Password</label>
              <input
                type="text"
                value={row.password}
                onChange={(e) => onUpdate(row.id, { password: e.target.value.slice(0, 128) })}
                style={bulkStaffCardStyles.input}
                disabled={loading}
                placeholder={`Default: ${DEFAULT_STAFF_UPLOAD_PASSWORD}`}
              />
            </div>
          </div>
        </div>

        {!isTier7 && (
          <>
            <div style={bulkStaffCardStyles.section}>
              <h3 style={bulkStaffCardStyles.sectionTitle}>Compensation & Services</h3>
              {compensationLocked && (
                <p style={{ fontSize: "0.72rem", color: "#64748b", margin: "0 0 8px 0", display: "flex", alignItems: "center", gap: 6 }}>
                  <FiLock size={12} />
                  Confidential — wage and salary fields are disabled for Tier 3
                </p>
              )}
              <div style={bulkStaffCardStyles.row}>
                <div>
                  <label style={bulkStaffCardStyles.label}>
                    <FiDollarSign size={13} /> Wage Type
                  </label>
                  <select
                    value={compensationLocked ? "" : (row.wageType || "Monthly")}
                    onChange={(e) => {
                      if (compensationLocked) return;
                      const v = e.target.value;
                      onUpdate(row.id, {
                        wageType: v,
                        ...(isMonthlyWage(v)
                          ? {}
                          : { monthlyApplyAttendanceSalary: false, monthlyAllottedDaysOff: "0" }),
                      });
                    }}
                    style={{
                      ...bulkStaffCardStyles.input,
                      ...(compensationLocked
                        ? { background: "#F3F4F6", color: "#9CA3AF", cursor: "not-allowed" }
                        : {}),
                    }}
                    disabled={loading || compensationLocked}
                    tabIndex={compensationLocked ? -1 : undefined}
                  >
                    {compensationLocked ? (
                      <option value="">Confidential</option>
                    ) : (
                      <>
                        <option value="Monthly">Monthly</option>
                        <option value="Per Day">Per Day</option>
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label style={bulkStaffCardStyles.label}>
                    <FiDollarSign size={13} /> Wage Rate{compensationLocked ? "" : " *"}
                  </label>
                  <input
                    type={compensationLocked ? "text" : "number"}
                    min="0"
                    max="999999.99"
                    step="0.01"
                    value={compensationLocked ? "••••••" : row.wageRate}
                    onChange={(e) => {
                      if (compensationLocked) return;
                      onUpdate(row.id, { wageRate: e.target.value });
                    }}
                    style={{
                      ...bulkStaffCardStyles.input,
                      ...(compensationLocked
                        ? { background: "#F3F4F6", color: "#9CA3AF", cursor: "not-allowed", filter: "blur(2px)" }
                        : {}),
                    }}
                    disabled={loading || compensationLocked}
                    readOnly={compensationLocked}
                    placeholder={isMonthlyWage(row.wageType) ? "Monthly salary" : "Per day rate"}
                    tabIndex={compensationLocked ? -1 : undefined}
                  />
                </div>
                {!compensationLocked && isMonthlyWage(row.wageType) && (
                  <div>
                    <label style={bulkStaffCardStyles.label}>
                      <FiCalendar size={13} /> Monthly allotted days off
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="31"
                      value={row.monthlyAllottedDaysOff}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "" || /^\d+$/.test(v)) {
                          onUpdate(row.id, { monthlyAllottedDaysOff: v });
                        }
                      }}
                      style={bulkStaffCardStyles.input}
                      disabled={loading || !row.monthlyApplyAttendanceSalary}
                      placeholder="e.g. 5"
                    />
                  </div>
                )}
              </div>
              {!compensationLocked && isMonthlyWage(row.wageType) && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: "8px",
                    cursor: loading ? "not-allowed" : "pointer",
                    fontSize: "0.8rem",
                    color: "#2E2E2E",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={row.monthlyApplyAttendanceSalary !== false}
                    onChange={(e) => {
                      const on = e.target.checked;
                      onUpdate(row.id, {
                        monthlyApplyAttendanceSalary: on,
                        ...(!on ? { monthlyAllottedDaysOff: "0" } : {}),
                      });
                    }}
                    disabled={loading}
                    style={{ marginTop: "2px" }}
                  />
                  <span>Adjust monthly pay for absences (use allotted days off)</span>
                </label>
              )}
              <div>
                <label style={bulkStaffCardStyles.label}>
                  <FiBriefcase size={13} /> Services
                </label>
                <input
                  type="text"
                  value={(row.services || []).join(", ")}
                  onChange={(e) =>
                    onUpdate(row.id, {
                      services: e.target.value
                        .slice(0, 500)
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  style={bulkStaffCardStyles.input}
                  disabled={loading}
                  placeholder="Comma separated e.g. Tinting, Oil Change"
                />
              </div>
            </div>

            <div style={{ ...bulkStaffCardStyles.section, borderBottom: "none", paddingBottom: 0 }}>
              <h3 style={bulkStaffCardStyles.sectionTitle}>Expertise / Skills</h3>
              {expertiseList.length > 0 && (
                <div style={{ position: "relative", marginBottom: "8px" }}>
                  <FiSearch
                    size={14}
                    style={{
                      position: "absolute",
                      left: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "#9ca3af",
                      pointerEvents: "none",
                    }}
                  />
                  <input
                    type="search"
                    value={expertiseSearch}
                    onChange={(e) => setExpertiseSearch(e.target.value)}
                    placeholder="Search expertise…"
                    style={{ ...bulkStaffCardStyles.input, paddingLeft: "2rem" }}
                    disabled={loading}
                  />
                </div>
              )}
              <div style={bulkStaffCardStyles.expertiseBox}>
                {expertiseList.length === 0 ? (
                  <div style={{ padding: "12px", color: "#9ca3af", fontSize: "0.8rem" }}>
                    No expertise available
                  </div>
                ) : filteredExpertise.length === 0 ? (
                  <div style={{ padding: "12px", color: "#9ca3af", fontSize: "0.8rem" }}>
                    No expertise matches search
                  </div>
                ) : (
                  filteredExpertise.map((exp, idx) => {
                    const expIdStr = String(exp.id);
                    const isSelected = (row.expertiseTags || []).some(
                      (id) => String(id) === expIdStr
                    );
                    return (
                      <button
                        key={exp.id}
                        type="button"
                        onClick={() => {
                          const current = row.expertiseTags || [];
                          onUpdate(row.id, {
                            expertiseTags: isSelected
                              ? current.filter((id) => String(id) !== expIdStr)
                              : [...current, exp.id],
                          });
                        }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          width: "100%",
                          textAlign: "left",
                          padding: "8px 12px",
                          border: "none",
                          borderBottom:
                            idx < filteredExpertise.length - 1 ? "1px solid #E5E5E5" : "none",
                          background: isSelected ? "rgba(255, 122, 0, 0.12)" : "transparent",
                          cursor: loading ? "default" : "pointer",
                          fontSize: "0.8rem",
                        }}
                        disabled={loading}
                      >
                        <span>
                          {exp.name}
                          {exp.category ? (
                            <span style={{ color: "#64748b", marginLeft: 6 }}>({exp.category})</span>
                          ) : null}
                        </span>
                        {isSelected ? <FiCheck size={16} color="#FF7A00" /> : null}
                      </button>
                    );
                  })
                )}
              </div>
              <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "6px" }}>
                Selected: {(row.expertiseTags || []).length} expertise tag(s)
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Staff() {
  const { getCurrSym } = useCompanyLocale();
  const [searchParams] = useSearchParams();
  const [staff, setStaff] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  /** 'all' | 'active' | 'inactive' — default shows active and deactivated staff */
  const [employmentStatusFilter, setEmploymentStatusFilter] = useState("all");
  const [staffFilterTier, setStaffFilterTier] = useState("");
  const [staffFilterLocation, setStaffFilterLocation] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [viewStaff, setViewStaff] = useState(null);
  const [viewStaffJobs, setViewStaffJobs] = useState([]);
  const [viewStaffJobsLoading, setViewStaffJobsLoading] = useState(false);
  const [viewStaffJobsError, setViewStaffJobsError] = useState("");
  const [staffJobDetailModal, setStaffJobDetailModal] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    role: "",
    mobile: "",
    email: "",
    sin: "",
    wageType: "Monthly",
    wageRate: "",
    monthlyApplyAttendanceSalary: true,
    monthlyAllottedDaysOff: "0",
    password: "",
    confirmPassword: "",
    services: [],
    expertiseTags: [],
    tierLevel: "", // tiers 2–8 when adding; 1 / 1A when editing on this page
    locationId: "", // Location ID for new staff
    isFranchiseStaff: false, // Whether this is franchise staff
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expertiseList, setExpertiseList] = useState([]);
  const [expertiseFormSearch, setExpertiseFormSearch] = useState("");
  const [locations, setLocations] = useState([]);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [userCompanyId, setUserCompanyId] = useState(null);

  // Group allocation state
  const [activeTab, setActiveTab] = useState('staff'); // 'staff', 'groups', 'schedule', 'employee-feedback', 'salary', or 'approvals'
  useTabFromUrl(setActiveTab, ["staff", "groups", "schedule", "employee-feedback", "salary", "approvals"]);
  const [groups, setGroups] = useState([]);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState(null);
  const [groupFormData, setGroupFormData] = useState({
    name: "",
    description: "",
    expertiseId: "",
    memberIds: [],
  });
  // Staff IDs assigned to the currently selected location via location_staff_assignments
  const [locationAssignedStaffIds, setLocationAssignedStaffIds] = useState(new Set());
  
  // Transfer modal state (for moving staff from one group to another)
  const [transferModalData, setTransferModalData] = useState(null);
  // { staffId, staffName, currentGroupId, currentGroupName, busyOnJob, busyJobCode }
  const [transferMemberIds, setTransferMemberIds] = useState([]);
  // Array of { staffId, fromGroupId } for staff being transferred from other groups

  // View group details + membership history modal
  const [viewGroupModal, setViewGroupModal] = useState(null);
  // { group, history, loading, error }

  // Staff approvals state (for tier 1a)
  const [isTier1A, setIsTier1A] = useState(false);
  const [isTier1StaffUser, setIsTier1StaffUser] = useState(false);
  /** Tier 2 (/tier2/staff) and Tier 3 store managers (/tier3/staff) do not see the salary management tab. */
  const [isTier2StaffUser, setIsTier2StaffUser] = useState(false);
  const [isTier3StaffUser, setIsTier3StaffUser] = useState(false);
  const [requesterTierLevel, setRequesterTierLevel] = useState(null);
  const [requesterUserId, setRequesterUserId] = useState(null);
  const [selectedApproval, setSelectedApproval] = useState(null);
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [approvalLoading, setApprovalLoading] = useState(false);

  // Staff documents modal state
  const [docsModal, setDocsModal] = useState({ open: false, staffId: null, staffName: "", staffTier: null });
  const [staffDocs, setStaffDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsAccess, setDocsAccess] = useState("full");
  const [docsMessage, setDocsMessage] = useState("");
  const [accessRequests, setAccessRequests] = useState([]);
  const [showAccessRequests, setShowAccessRequests] = useState(false);
  const [staffPage, setStaffPage] = useState(1);
  const [groupsPage, setGroupsPage] = useState(1);
  const [staffFormTab, setStaffFormTab] = useState("manual");
  const [bulkStaffRows, setBulkStaffRows] = useState([]);
  const [bulkUploadFileName, setBulkUploadFileName] = useState("");
  const staffUploadInputRef = useRef(null);

  // Confirmation Modal State
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "warning",
    children: null
  });
  const rejectionReasonRef = useRef("");

  const requestConfirmation = (title, message, onConfirm, type = "warning", children = null) => {
    setConfirmationModal({ isOpen: true, title, message, onConfirm, type, children });
  };

  const closeConfirmation = () => {
    setConfirmationModal(prev => ({ ...prev, isOpen: false }));
    rejectionReasonRef.current = "";
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) confirmationModal.onConfirm();
    closeConfirmation();
  };

  useEffect(() => {
    // Get user tier and company/location info
    const userData = localStorage.getItem('userData');
    if (userData) {
      try {
        const user = JSON.parse(userData);
        const tier = user.tier_level || user.tierLevel;
        const isTier1AUser = tier === 11; // Tier 11 is Tier 1A
        setIsTier1A(isTier1AUser);
        setIsTier1StaffUser(Number(tier) === 1);
        setIsTier2StaffUser(Number(tier) === 2);
        setIsTier3StaffUser(Number(tier) === 3);
        setRequesterTierLevel(Number(tier));
        setRequesterUserId(user.id || user.user_id || null);

        // Get company_id from logged-in user
        const companyId = user.company_id || user.companyId || null;
        setUserCompanyId(companyId);

        // Fetch approvals if tier 1a
        if (isTier1AUser) {
          fetchPendingApprovals();
        }
      } catch (err) {
        console.error('Error parsing user data:', err);
      }
    }

    fetchStaff();
    fetchExpertise();
    fetchGroups();
  }, []);

  useEffect(() => {
    // Fetch locations when company_id is available
    if (userCompanyId) {
      fetchLocations();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userCompanyId]);

  useEffect(() => {
    if ((isTier2StaffUser || isTier3StaffUser) && activeTab === "salary") {
      setActiveTab("staff");
    }
  }, [isTier2StaffUser, isTier3StaffUser, activeTab]);

  useEffect(() => {
    if (isTier3StaffUser && activeTab === "employee-feedback") {
      setActiveTab("staff");
    }
  }, [isTier3StaffUser, activeTab]);

  useEffect(() => {
    if (showForm && editingId) {
      setFormData((prev) => ({ ...prev, password: "", confirmPassword: "" }));
      setShowPassword(false);
      setShowConfirmPassword(false);
    }
  }, [showForm, editingId]);

  /** Tier 2 users may assign tiers 2–5 only; Tier 3 users: 3–5 only (Tier 1 / 1A: full 2–8 + company tiers when editing). */
  const allowedMainTierValues = useMemo(() => {
    if (isTier3StaffUser) return new Set(["3", "4", "5"]);
    if (isTier2StaffUser) return new Set(["2", "3", "4", "5"]);
    return null;
  }, [isTier2StaffUser, isTier3StaffUser]);

  const isRestrictedTierEditor = isTier2StaffUser || isTier3StaffUser;
  /** Tier 3 must not view or edit SIN / wage / salary on this shared Staff page. */
  const hideCompensationForTier3 = isTier3StaffUser;
  /** Tier 2: blur salary for peer (2) and above (1 / 1A); lower tiers remain editable. */
  const hideCompensationForTier2Subject =
    isTier2StaffUser && tierLevelHidesCompensationFromTier2Viewer(formData.tierLevel);
  const editingStaffRow = useMemo(
    () => (editingId ? staff.find((s) => String(s.id) === String(editingId)) : null),
    [editingId, staff]
  );
  /** Tier 1 only (not 1A): blur other Tier 1 / 1A wages (own record stays editable/visible). */
  const hideCompensationForTier1Subject = shouldHideCompensationForTier1Viewer(
    formData.tierLevel,
    {
      viewerIsTier1: isTier1StaffUser,
      subjectUserId: editingStaffRow?.user_id,
      viewerUserId: requesterUserId,
    }
  );
  const lockWageFields =
    hideCompensationForTier3 ||
    hideCompensationForTier2Subject ||
    hideCompensationForTier1Subject;
  const maskSinForViewer =
    (isTier1StaffUser || isTier2StaffUser) && !hideCompensationForTier3;

  const rowHidesCompensation = useCallback(
    (s) => {
      if (!s) return false;
      if (isTier2StaffUser && tierLevelHidesCompensationFromTier2Viewer(s.tier_level)) {
        return true;
      }
      return shouldHideCompensationForTier1Viewer(s.tier_level, {
        viewerIsTier1: isTier1StaffUser,
        subjectUserId: s.user_id,
        viewerUserId: requesterUserId,
      });
    },
    [isTier2StaffUser, isTier1StaffUser, requesterUserId]
  );

  useEffect(() => {
    if (!showForm) setExpertiseFormSearch("");
  }, [showForm]);

  useEffect(() => {
    if (!viewStaff?.id) {
      setViewStaffJobs([]);
      setViewStaffJobsLoading(false);
      setViewStaffJobsError("");
      return;
    }
    let cancelled = false;
    setViewStaffJobsLoading(true);
    setViewStaffJobsError("");
    (async () => {
      try {
        const data = await jobsAPI.getAll();
        const arr = Array.isArray(data) ? data : [];
        const rows = listJobsForStaff(viewStaff.id, arr, groups);
        if (!cancelled) setViewStaffJobs(rows);
      } catch (e) {
        console.error("Staff view — job history fetch:", e);
        if (!cancelled) {
          setViewStaffJobsError("Could not load job history.");
          setViewStaffJobs([]);
        }
      } finally {
        if (!cancelled) setViewStaffJobsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [viewStaff?.id, groups]);

  useEffect(() => {
    if (!viewStaff) setStaffJobDetailModal(null);
  }, [viewStaff]);

  const openJobDetailFromStaffView = useCallback(async (job) => {
    if (!job?.id) return;
    try {
      const response = await jobsAPI.getById(job.id);
      setStaffJobDetailModal(response.data || response);
    } catch (e) {
      console.error("Staff view — open job details:", e);
      setStaffJobDetailModal(job);
    }
  }, []);

  const refreshStaffViewJobListSilently = useCallback(async () => {
    if (viewStaff?.id == null) return;
    try {
      const data = await jobsAPI.getAll();
      const arr = Array.isArray(data) ? data : [];
      setViewStaffJobs(listJobsForStaff(viewStaff.id, arr, groups));
    } catch (e) {
      console.error("Staff view — refresh job list:", e);
    }
  }, [viewStaff?.id, groups]);

  const fetchStaff = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const res = await api.get(`/${getApiPrefix()}/staff`);
      const normalizedStaff = normalizeStaffListPayload(res.data).map((employee) => {
        const { password: _password, ...employeeWithoutPassword } = employee;
        return {
          ...employeeWithoutPassword,
          services: Array.isArray(employee.services)
          ? employee.services
          : typeof employee.services === "string"
            ? employee.services
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
            : [],
        expertise_tags: Array.isArray(employee.expertise_tags) ? employee.expertise_tags : []
        };
      });
      setStaff(normalizedStaff);
    } catch (err) {
      console.error("Fetch staff error:", err);
      showError("Error", "Failed to fetch staff. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const fetchExpertise = async () => {
    try {
      const res = await api.get(`/${getApiPrefix()}/expertise?active_only=true`);
      if (res.data.success) {
        setExpertiseList(res.data.expertise || []);
      }
    } catch (err) {
      console.error("Fetch expertise error:", err);
    }
  };

  const fetchLocations = async () => {
    try {
      const res = await api.get(`/${getApiPrefix()}/locations`);
      if (res.data.success) {
        // Filter locations by user's company_id if available
        let filteredLocations = res.data.locations || [];
        if (userCompanyId) {
          filteredLocations = filteredLocations.filter(loc =>
            String(loc.company_id) === String(userCompanyId)
          );
        }
        setLocations(filteredLocations);
      }
    } catch (err) {
      console.error("Fetch locations error:", err);
    }
  };

  const fetchLocationAssignedStaff = async (locationId) => {
    if (!locationId) {
      setLocationAssignedStaffIds(new Set());
      return;
    }
    try {
      const res = await api.get(`/${getApiPrefix()}/locations/${locationId}/staff`);
      if (res.data.success) {
        const ids = new Set(
          (res.data.staff || [])
            .map((a) => {
              const id = a.staff_id ?? a.staff?.id;
              return id != null && id !== "" ? String(id) : null;
            })
            .filter(Boolean)
        );
        setLocationAssignedStaffIds(ids);
      }
    } catch (err) {
      console.error('Error fetching location assigned staff:', err);
      setLocationAssignedStaffIds(new Set());
    }
  };

  const fetchGroups = async () => {
    try {
      const res = await api.get(`/${getApiPrefix()}/staff-groups`);

      if (res.data.success) {
        // Transform API response to match frontend format
        const transformedGroups = (res.data.groups || []).map(group => ({
          id: group.id,
          name: group.name,
          description: group.description,
          expertiseId: group.expertiseId,
          memberIds: group.memberIds || [],
          members: group.members || [],
          createdAt: group.createdAt
        }));
        setGroups(transformedGroups);
      }
    } catch (err) {
      console.error("Fetch groups error:", err);
      // Fallback to localStorage for backward compatibility
      const savedGroups = localStorage.getItem('staffGroups');
      if (savedGroups) {
        setGroups(JSON.parse(savedGroups));
      }
    }
  };

  const isStaffBusyOnActiveJob = (employee) => employee?.busy_on_active_job === true;

  const getStatusColor = (employee) => {
    if (isStaffEmploymentInactive(employee)) return "#6B7280";
    return isStaffBusyOnActiveJob(employee) ? "#FF7A00" : "#15803D";
  };

  const getStaffStatusLabel = (employee) => getStaffAvailabilityLabel(employee);
  const getStaffStatusTitle = (employee) =>
    isStaffEmploymentInactive(employee)
      ? "Inactive — not available for assignment"
      : isStaffBusyOnActiveJob(employee)
        ? "Unavailable"
        : "Available";

  const getStaffAvailabilityLabel = (employee) => {
    if (isStaffEmploymentInactive(employee)) return "—";
    return isStaffBusyOnActiveJob(employee) ? "Unavail" : "Avail";
  };

  const canToggleEmploymentStatus = (employee) =>
    canManageStaffEmploymentStatus(requesterTierLevel, employee, requesterUserId);

  const handleToggleEmploymentStatus = (employee) => {
    const inactive = isStaffEmploymentInactive(employee);
    const name = `${employee.first_name || ""} ${employee.last_name || ""}`.trim() || "this employee";
    requestConfirmation(
      inactive ? "Reactivate Employee" : "Deactivate Employee",
      inactive
        ? `Reactivate ${name}? They will be able to log in again.`
        : `Deactivate ${name}? They will no longer be able to log in, but their record will be kept.`,
      async () => {
        try {
          setLoading(true);
          const res = await api.patch(`/${getApiPrefix()}/staff/${employee.id}/status`, {
            status: inactive ? "active" : "inactive",
          });
          await fetchStaff();
          showSuccess(
            "Success",
            res.data?.message ||
              (inactive ? "Employee reactivated successfully" : "Employee deactivated successfully")
          );
        } catch (err) {
          showError(
            "Error",
            err.response?.data?.error ||
              err.response?.data?.message ||
              "Failed to update employee status"
          );
        } finally {
          setLoading(false);
        }
      },
      inactive ? "info" : "warning"
    );
  };

  const getStaffLocationLabel = (employee) => {
    if (!employee?.location_id) return "—";
    const loc = locations.find((l) => String(l.id) === String(employee.location_id));
    if (!loc) return "—";
    return loc.name || loc.branch_code || "—";
  };

  const approvalChangeOptions = useMemo(
    () => ({
      expertiseList,
      locations,
      getCurrSym,
      formatTier: formatStaffTierDisplay,
    }),
    [expertiseList, locations, getCurrSym]
  );

  const staffSearchQuery = searchTerm.trim().toLowerCase();
  const filteredStaff = useMemo(() => {
    let base = Array.isArray(staff) ? staff : [];

    base = base.filter((employee) => matchesStaffEmploymentFilter(employee, employmentStatusFilter));

    if (staffFilterTier) {
      base = base.filter((employee) => String(employee.tier_level ?? "") === staffFilterTier);
    }

    if (staffFilterLocation) {
      if (staffFilterLocation === "none") {
        base = base.filter((employee) => !employee?.location_id);
      } else {
        base = base.filter(
          (employee) => String(employee.location_id ?? "") === String(staffFilterLocation)
        );
      }
    }

    if (!staffSearchQuery) return base;
    return base.filter((employee) => {
      const first = String(employee.first_name ?? employee.firstName ?? "").toLowerCase();
      const last = String(employee.last_name ?? employee.lastName ?? "").toLowerCase();
      const fullName = `${first} ${last}`.trim();
      const role = String(employee.role ?? "").toLowerCase();
      const email = String(employee.email ?? "").toLowerCase();
      const mobile = String(employee.mobile ?? "").replace(/\s/g, "");
      const q = staffSearchQuery.replace(/\s/g, "");
      const location = getStaffLocationLabel(employee).toLowerCase();
      const tier = formatStaffTierDisplay(employee.tier_level).toLowerCase();
      const expertise =
        Array.isArray(employee.expertise_names) && employee.expertise_names.length
          ? employee.expertise_names.join(" ").toLowerCase()
          : "";
      const idStr = String(employee.id ?? "").toLowerCase();
      return (
        fullName.includes(staffSearchQuery) ||
        first.includes(staffSearchQuery) ||
        last.includes(staffSearchQuery) ||
        role.includes(staffSearchQuery) ||
        email.includes(staffSearchQuery) ||
        (mobile && q && mobile.includes(q)) ||
        location.includes(staffSearchQuery) ||
        (tier !== "—" && staffSearchQuery && tier.includes(staffSearchQuery)) ||
        (expertise && expertise.includes(staffSearchQuery)) ||
        (idStr && idStr.includes(staffSearchQuery))
      );
    });
  }, [staff, employmentStatusFilter, staffFilterTier, staffFilterLocation, staffSearchQuery, locations]);

  const hasStaffListFilters =
    Boolean(staffFilterTier) ||
    Boolean(staffFilterLocation) ||
    employmentStatusFilter !== "all";

  const clearStaffListFilters = () => {
    setStaffFilterTier("");
    setStaffFilterLocation("");
    setEmploymentStatusFilter("all");
  };

  const staffEmploymentCounts = useMemo(() => {
    const list = Array.isArray(staff) ? staff : [];
    const inactive = list.filter((employee) => isStaffEmploymentInactive(employee)).length;
    return { total: list.length, inactive, active: list.length - inactive };
  }, [staff]);

  const {
    slice: pagedStaffRows,
    total: staffFilteredTotal,
    safePage: staffSafePage,
    startIndex: staffStartIndex,
  } = usePagedSlice(filteredStaff, staffPage, STAFF_TABLE_PAGE_SIZE);

  const {
    slice: pagedGroups,
    total: groupsTotal,
    safePage: groupsSafePage,
    startIndex: groupsStartIndex,
  } = usePagedSlice(groups, groupsPage, STAFF_TABLE_PAGE_SIZE);

  useEffect(() => {
    setStaffPage(1);
  }, [searchTerm, employmentStatusFilter, staffFilterTier, staffFilterLocation]);

  useEffect(() => {
    setGroupsPage(1);
  }, [groups.length]);

  useEffect(() => {
    if (staffPage !== staffSafePage) setStaffPage(staffSafePage);
  }, [staffPage, staffSafePage]);

  useEffect(() => {
    if (groupsPage !== groupsSafePage) setGroupsPage(groupsSafePage);
  }, [groupsPage, groupsSafePage]);

  const handleFormSubmit = async (e) => {
    e.preventDefault();

    // Tier level required for create and edit
    if (!formData.tierLevel) {
      showError("Error", "Please select a tier level");
      return;
    }

    if (!isStaffTierWithOptionalLocation(formData.tierLevel) && !formData.locationId) {
      showError("Error", "Please select a location");
      return;
    }

    // Validate company_id
    if (!userCompanyId) {
      showError("Error", "Company information not found. Please login again.");
      return;
    }

    // Validate mobile number - must be exactly 10 digits (not required for Command Station)
    if (!isCommandStationTier(formData.tierLevel) && (!formData.mobile || formData.mobile.length !== 10)) {
      showError("Error", "Phone number must be exactly 10 digits");
      return;
    }

    // Validate passwords only when creating new staff or when password field is filled
    if (!editingId || formData.password) {
      if (formData.password && formData.password.length < 6) {
        showError("Error", "Password must be at least 6 characters long");
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        showError("Error", "Passwords do not match");
        return;
      }
    }

    try {
      setLoading(true);

      // Determine if this is franchise staff based on location selection
      const selectedLocation = locations.find(l => String(l.id) === String(formData.locationId));
      const isFranchiseStaff = formData.isFranchiseStaff && selectedLocation?.is_franchise;

      // Create/update staff payload
      const isTier7 = isCommandStationTier(formData.tierLevel);
      const locationName = selectedLocation?.name || "Command Station";
      const payload = {
        firstName: isTier7 ? locationName : formData.firstName.trim(),
        lastName: isTier7 ? "Command Station" : formData.lastName.trim(),
        role: isTier7 ? "Command Station" : formData.role.trim(),
        mobile: isTier7 ? "0000000000" : formData.mobile.trim(),
        email: normalizeEmail(formData.email),
        services: isTier7 ? [] : formData.services.map((s) => s.trim()).filter(Boolean),
        expertiseTags: isTier7 ? [] : formData.expertiseTags,
        password: formData.password || undefined,
        tierLevel: formData.tierLevel ? parseInt(formData.tierLevel) : undefined,
        locationId: formData.locationId || undefined,
        companyId: userCompanyId,
        isFranchiseStaff: !!isFranchiseStaff,
        franchiseLocationId: isFranchiseStaff ? formData.locationId : null,
      };
      // Tier 3 cannot send SIN. Tier 2 can send SIN but not wage for peer/above.
      if (!hideCompensationForTier3 && !isTier7) {
        payload.sin = formData.sin.trim() || undefined;
      }
      if (!lockWageFields && !isTier7) {
        payload.wageType = formData.wageType;
        payload.wageRate = formData.wageRate;
        payload.monthlyApplyAttendanceSalary = isMonthlyWage(formData.wageType)
          ? formData.monthlyApplyAttendanceSalary
          : false;
        payload.monthlyAllottedDaysOff =
          isMonthlyWage(formData.wageType) && formData.monthlyApplyAttendanceSalary
            ? formData.monthlyAllottedDaysOff
            : 0;
      } else if (isTier7) {
        payload.wageType = "Monthly";
        payload.wageRate = "0";
        payload.monthlyApplyAttendanceSalary = false;
        payload.monthlyAllottedDaysOff = 0;
      }

      let res;
      if (editingId) {
        res = await api.put(
          `/${getApiPrefix()}/staff/${editingId}`,
          payload
        );

        // Check if approval is required (for tier 1 and 2)
        if (res.data.success && res.data.requiresApproval) {
          showSuccess("Submitted", "Staff update request submitted for approval. A Tier 1A approver will review your changes.");
          setShowForm(false);
          resetFormData();
          setEditingId(null);
          return;
        }

        if (res.data.directUpdate) {
          setStaff((prev) =>
            Array.isArray(prev)
              ? prev.map((s) => (s.id === editingId ? res.data : s))
              : [res.data]
          );
          setShowForm(false);
          resetFormData();
          setEditingId(null);
          showSuccess("Updated", "Location and expertise changes applied. Tier 1 and Tier 1A have been notified.");
          return;
        }

        setStaff((prev) =>
          Array.isArray(prev)
            ? prev.map((s) => (s.id === editingId ? res.data : s))
            : [res.data]
        );
      } else {
        res = await api.post(`/${getApiPrefix()}/staff`, payload);
        setStaff((prev) => (Array.isArray(prev) ? [res.data, ...prev] : [res.data]));
      }

      setShowForm(false);
      resetFormData();
      setEditingId(null);

      showSuccess("Success", editingId ? "Employee updated successfully!" : "Employee created successfully!");
    } catch (err) {
      console.error("Save staff error:", err);

      // Handle different error types
      if (err.response) {
        // Server responded with error status
        const errorMessage = err.response.data?.error ||
          err.response.data?.message ||
          (err.response.status === 400 ? "Email already exists. Please use a different email." :
            "Failed to save staff. Please check your input and try again.");
        showError("Error", errorMessage);
      } else if (err.request) {
        // Network error
        showError("Network Error", "Network error. Please check your connection and try again.");
      } else {
        // Other errors
        showError("Error", "An unexpected error occurred. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const resetFormData = () => {
    setFormData({
      firstName: "",
      lastName: "",
      role: "",
      mobile: "",
      email: "",
      sin: "",
      wageType: "Monthly",
      wageRate: "",
      monthlyApplyAttendanceSalary: true,
      monthlyAllottedDaysOff: "0",
      password: "",
      confirmPassword: "",
      services: [],
      expertiseTags: [],
      tierLevel: "",
      locationId: "",
      isFranchiseStaff: false,
    });
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const closeStaffForm = () => {
    setShowForm(false);
    setEditingId(null);
    resetFormData();
    setStaffFormTab("manual");
    setBulkStaffRows([]);
    setBulkUploadFileName("");
  };

  const bulkStaffTierOptions = useMemo(
    () => getBulkStaffTierOptions({ isRestrictedTierEditor, allowedMainTierValues }),
    [isRestrictedTierEditor, allowedMainTierValues]
  );

  const parseStaffUploadCsvText = (text) => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return [];
    const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].match(/("([^"]|"")*"|[^,]*)/g) || [];
      const row = {};
      headers.forEach((header, idx) => {
        let val = values[idx] ?? "";
        val = String(val).trim().replace(/^"|"$/g, "").replace(/""/g, '"');
        row[header] = val;
      });
      const mapped = mapParsedStaffUploadRow(row, i);
      if (mapped.firstName || mapped.email || mapped.mobile) rows.push(mapped);
    }
    return rows;
  };

  const parseStaffUploadExcel = async (file) => {
    let XLSX;
    try {
      XLSX = await import("xlsx");
    } catch {
      throw new Error("Excel parsing requires xlsx library");
    }
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(data), { type: "array" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const jsonRows = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    return jsonRows
      .map((row, idx) => mapParsedStaffUploadRow(row, idx))
      .filter((row) => row.firstName || row.email || row.mobile);
  };

  const handleStaffFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fileName = file.name.toLowerCase();
      let parsed = [];
      if (fileName.endsWith(".csv")) {
        parsed = parseStaffUploadCsvText(await file.text());
      } else if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
        parsed = await parseStaffUploadExcel(file);
      } else {
        throw new Error("Please upload CSV or Excel (.csv, .xlsx, .xls)");
      }
      if (parsed.length === 0) {
        showError("No Data", "No valid staff rows found in file");
        return;
      }
      setBulkStaffRows(
        parsed.map((row) => {
          const { expertiseRaw, ...rest } = row;
          return {
            ...rest,
            expertiseTags: resolveBulkExpertiseTags(expertiseRaw, expertiseList),
          };
        })
      );
      setBulkUploadFileName(file.name);
      showSuccess("File Loaded", `${parsed.length} staff row(s) ready — select location for each row before creating`);
    } catch (err) {
      showError("Upload Failed", err.message || "Could not parse staff file");
    } finally {
      e.target.value = "";
    }
  };

  const downloadStaffUploadTemplate = async () => {
    try {
      const XLSX = await import("xlsx");
      const headers = [
        "First Name*",
        "Last Name",
        "Role*",
        "Phone*",
        "Email*",
        "Tier Level*",
        "Wage Type",
        "Wage Rate*",
        "SIN Number",
        "Monthly Allotted Days Off",
        "Services",
        "Expertise",
        "Password",
      ];
      const sample = [
        "John",
        "Doe",
        "Detailer",
        "9876543210",
        "john.doe@example.com",
        5,
        "Monthly",
        2000,
        "",
        5,
        "Tinting, Detailing",
        "Ceramic Coating",
        "",
      ];
      const ws = XLSX.utils.aoa_to_sheet([headers, sample]);
      ws["!cols"] = headers.map((col) => ({ wch: Math.max(col.length + 4, 16) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Staff");
      XLSX.writeFile(wb, "staff-upload-template.xlsx");
    } catch {
      showError("Error", "Could not generate Excel template");
    }
  };

  const updateBulkStaffRow = (rowId, updates) => {
    setBulkStaffRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const next = { ...row, ...updates };
        if (updates.tierLevel != null && String(updates.tierLevel) !== String(row.tierLevel)) {
          next.locationId = "";
          next.isFranchiseStaff = false;
        }
        return next;
      })
    );
  };

  const removeBulkStaffRow = (rowId) => {
    setBulkStaffRows((prev) => prev.filter((row) => row.id !== rowId));
  };

  const handleBulkStaffSubmit = async () => {
    if (bulkStaffRows.length === 0) {
      showError("Error", "Upload a file or add staff rows first");
      return;
    }
    if (!userCompanyId) {
      showError("Error", "Company information not found. Please login again.");
      return;
    }

    for (let i = 0; i < bulkStaffRows.length; i++) {
      const row = bulkStaffRows[i];
      const rowNum = i + 1;
      const rowLocksWage =
        hideCompensationForTier3 ||
        (isTier2StaffUser && tierLevelHidesCompensationFromTier2Viewer(row.tierLevel)) ||
        (isTier1StaffUser && isTier1FamilyTier(row.tierLevel));
      if (
        !row.firstName?.trim() ||
        !row.role?.trim() ||
        !row.email?.trim() ||
        (!rowLocksWage && !row.wageRate)
      ) {
        showError(
          "Validation Error",
          rowLocksWage
            ? `Row ${rowNum}: First Name, Role, and Email are required`
            : `Row ${rowNum}: First Name, Role, Email, and Wage Rate are required`
        );
        return;
      }
      if (!isCommandStationTier(row.tierLevel) && (!row.mobile || row.mobile.length !== 10)) {
        showError("Validation Error", `Row ${rowNum}: Phone must be exactly 10 digits`);
        return;
      }
      if (!row.tierLevel) {
        showError("Validation Error", `Row ${rowNum}: Please select a tier level`);
        return;
      }
      if (!isStaffTierWithOptionalLocation(row.tierLevel) && !row.locationId) {
        showError("Validation Error", `Row ${rowNum}: Please select a location`);
        return;
      }
    }

    try {
      setLoading(true);
      let ok = 0;
      let failed = 0;
      const created = [];
      const failedRows = [];

      for (const row of bulkStaffRows) {
        try {
          const selectedLocation = locations.find((l) => String(l.id) === String(row.locationId));
          const isTier7 = isCommandStationTier(row.tierLevel);
          const locationName = selectedLocation?.name || "Command Station";
          const payload = {
            firstName: isTier7 ? locationName : row.firstName.trim(),
            lastName: isTier7 ? "Command Station" : (row.lastName || "").trim(),
            role: isTier7 ? "Command Station" : row.role.trim(),
            mobile: isTier7 ? "0000000000" : row.mobile.trim(),
            email: normalizeEmail(row.email),
            services: isTier7 ? [] : (row.services || []).map((s) => s.trim()).filter(Boolean),
            expertiseTags: isTier7 ? [] : row.expertiseTags || [],
            password: row.password?.trim() || DEFAULT_STAFF_UPLOAD_PASSWORD,
            tierLevel: row.tierLevel ? parseInt(row.tierLevel, 10) : undefined,
            locationId: row.locationId || undefined,
            companyId: userCompanyId,
            isFranchiseStaff: !!(row.isFranchiseStaff && selectedLocation?.is_franchise),
            franchiseLocationId:
              row.isFranchiseStaff && selectedLocation?.is_franchise ? row.locationId : null,
          };
          const rowLocksWage =
            hideCompensationForTier3 ||
            (isTier2StaffUser && tierLevelHidesCompensationFromTier2Viewer(row.tierLevel)) ||
            (isTier1StaffUser && isTier1FamilyTier(row.tierLevel));
          if (!hideCompensationForTier3 && !isTier7) {
            payload.sin = row.sin?.trim() || undefined;
          }
          if (!rowLocksWage && !isTier7) {
            payload.wageType = row.wageType || "Monthly";
            payload.wageRate = row.wageRate;
            payload.monthlyApplyAttendanceSalary = isMonthlyWage(row.wageType)
              ? row.monthlyApplyAttendanceSalary !== false
              : false;
            payload.monthlyAllottedDaysOff =
              isMonthlyWage(row.wageType) && row.monthlyApplyAttendanceSalary
                ? row.monthlyAllottedDaysOff || "0"
                : 0;
          } else if (isTier7) {
            payload.wageType = "Monthly";
            payload.wageRate = "0";
            payload.monthlyApplyAttendanceSalary = false;
            payload.monthlyAllottedDaysOff = 0;
          }
          const res = await api.post(`/${getApiPrefix()}/staff`, payload);
          created.push(res.data);
          ok++;
        } catch {
          failedRows.push(row);
          failed++;
        }
      }

      if (ok > 0) {
        setStaff((prev) => (Array.isArray(prev) ? [...created, ...prev] : created));
        showSuccess("Upload Complete", `${ok} employee(s) created successfully`);
      }
      if (failed > 0) {
        setBulkStaffRows(failedRows);
        showError("Partial Upload", `${failed} row(s) failed — fix errors and retry (duplicate emails are common)`);
      }
      if (ok > 0 && failed === 0) {
        closeStaffForm();
      }
    } catch (err) {
      showError("Error", err.response?.data?.error || err.message || "Bulk upload failed");
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (s) => {
    setEditingId(s.id);
    setShowPassword(false);
    setShowConfirmPassword(false);
    const mobileDigits = String(s.mobile || s.phone || "")
      .replace(/\D/g, "")
      .slice(-10);
    setFormData({
      firstName: s.first_name || "",
      lastName: s.last_name || "",
      role: s.role || "",
      mobile: mobileDigits,
      email: s.email || "",
      sin: hideCompensationForTier3 ? "" : (s.sin_number || ""),
      wageType: rowHidesCompensation(s) || hideCompensationForTier3
          ? "Monthly"
          : (displayWageTypeLabel(s.wage_type) || "Monthly"),
      wageRate: rowHidesCompensation(s) || hideCompensationForTier3
          ? ""
          : (s.wage_rate || ""),
      monthlyApplyAttendanceSalary: rowHidesCompensation(s) || hideCompensationForTier3
          ? false
          : s.monthly_apply_attendance_salary !== false,
      monthlyAllottedDaysOff: rowHidesCompensation(s) || hideCompensationForTier3
          ? "0"
          : s.monthly_allotted_days_off != null && s.monthly_allotted_days_off !== ""
            ? String(s.monthly_allotted_days_off)
            : "0",
      password: "",
      confirmPassword: "",
      services: Array.isArray(s.services)
        ? s.services
        : typeof s.services === "string"
          ? s.services.split(",").map((t) => t.trim()).filter(Boolean)
          : [],
      expertiseTags: s.expertise_tags || [],
      tierLevel:
        s.tier_level != null && s.tier_level !== "" ? String(s.tier_level) : "",
      locationId: s.location_id != null ? String(s.location_id) : "",
      isFranchiseStaff: s.is_franchise_staff || false,
    });
    setShowForm(true);
  };

  const handleAddStaff = () => {
    resetFormData();
    setEditingId(null);
    setStaffFormTab("manual");
    setBulkStaffRows([]);
    setBulkUploadFileName("");
    setShowForm(true);
  };

  const handleOpenDocs = async (s) => {
    setDocsModal({ open: true, staffId: s.id, staffName: `${s.first_name} ${s.last_name}`.trim(), staffTier: s.tier_level });
    setDocsLoading(true);
    setStaffDocs([]);
    setDocsAccess("full");
    setDocsMessage("");
    try {
      const prefix = getApiPrefix();
      const response = await api.get(`/${prefix}/staff-documents/staff/${s.id}/documents`);
      if (response.data.success) {
        setStaffDocs(response.data.documents || []);
        setDocsAccess(response.data.access || "full");
        setDocsMessage(response.data.message || "");
      }
    } catch (err) {
      console.error("Error fetching staff documents:", err);
      setDocsMessage(err.response?.data?.message || "Failed to fetch documents");
    } finally {
      setDocsLoading(false);
    }
  };

  const handleDownloadDocsZip = async (staffId, staffName) => {
    try {
      const prefix = getApiPrefix();
      const response = await api.get(`/${prefix}/staff-documents/staff/${staffId}/documents/download-zip`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${staffName.replace(/\s+/g, "_")}_documents.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess("Success", "Documents downloaded as ZIP");
    } catch (err) {
      console.error("Error downloading documents:", err);
      showError("Error", err.response?.data?.message || "Failed to download documents");
    }
  };

  const handleRequestAccess = async (staffId) => {
    try {
      const prefix = getApiPrefix();
      const response = await api.post(`/${prefix}/staff-documents/staff/${staffId}/request-access`, {});
      if (response.data.success) {
        showSuccess("Success", "Document access request submitted");
        setDocsAccess("pending");
        setDocsMessage("Access request pending approval");
      }
    } catch (err) {
      console.error("Error requesting access:", err);
      showError("Error", err.response?.data?.message || "Failed to submit request");
    }
  };

  const fetchAccessRequests = async () => {
    try {
      const prefix = getApiPrefix();
      const response = await api.get(`/${prefix}/staff-documents/access-requests`);
      if (response.data.success) {
        setAccessRequests(response.data.requests || []);
      }
    } catch (err) {
      console.error("Error fetching access requests:", err);
    }
  };

  const handleAccessRequestAction = async (requestId, action, reason) => {
    try {
      const prefix = getApiPrefix();
      const response = await api.put(`/${prefix}/staff-documents/access-requests/${requestId}`, {
        action,
        rejection_reason: reason || undefined,
      });
      if (response.data.success) {
        showSuccess("Success", `Request ${action} successfully`);
        fetchAccessRequests();
      }
    } catch (err) {
      console.error("Error handling request:", err);
      showError("Error", err.response?.data?.message || "Failed to process request");
    }
  };

  // Handle SIN input - only numbers, max 9 digits
  const handleSinChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 9); // Remove non-digits, limit to 9
    setFormData({ ...formData, sin: value });
  };

  // Handle mobile input - only numbers, exactly 10 digits
  const handleMobileChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 10); // Remove non-digits, limit to 10
    setFormData({ ...formData, mobile: value });
  };

  // Group Management Functions
  const handleAddGroup = () => {
    // Force clear editing state
    setEditingGroupId(null);

    // Reset form data
    setGroupFormData({
      name: "",
      description: "",
      expertiseId: "",
      memberIds: [],
    });
    setTransferMemberIds([]);
    setSelectedLocationId("");

    // Small delay to ensure state is updated before showing form
    setTimeout(() => {
      setShowGroupForm(true);
    }, 10);
  };

  const formatGroupDate = (dateStr) => {
    if (!dateStr) return "—";
    try {
      return new Date(dateStr).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return "—";
    }
  };

  const formatHistoryReason = (reason) => {
    const labels = {
      created: "Created",
      transfer: "Transfer",
      removed: "Removed",
      added: "Added",
      group_deleted: "Group deleted",
    };
    return labels[reason] || reason || "—";
  };

  const handleViewGroup = async (group) => {
    setViewGroupModal({ group, history: [], loading: true, error: null });
    try {
      const res = await api.get(`/${getApiPrefix()}/staff-groups/${group.id}/membership-history`);
      setViewGroupModal({
        group,
        history: res.data.history || [],
        loading: false,
        error: null,
      });
    } catch (err) {
      console.error("Error fetching group history:", err);
      setViewGroupModal({
        group,
        history: [],
        loading: false,
        error: err.response?.data?.message || "Failed to load membership history",
      });
    }
  };

  const handleEditGroup = (group) => {
    setEditingGroupId(group.id);
    setGroupFormData({
      name: group.name,
      description: group.description,
      expertiseId: group.expertiseId,
      memberIds: group.memberIds,
    });
    setTransferMemberIds([]);
    // Try to infer location from existing members if available
    const inferredLocationId = (group.members && group.members[0] && group.members[0].location_id)
      || (() => {
        const firstMemberId = (group.memberIds && group.memberIds[0]) || null;
        if (!firstMemberId) return "";
        const m = staff.find((s) => staffIdEq(s.id, firstMemberId));
        return m?.location_id ?? "";
      })();
    const locId = inferredLocationId ? String(inferredLocationId) : "";
    setSelectedLocationId(locId);
    fetchLocationAssignedStaff(locId);
    setShowGroupForm(true);
  };

  const handleGroupFormSubmit = async (e) => {
    e.preventDefault();

    if (!groupFormData.name.trim()) {
      showError("Error", "Group name is required");
      return;
    }

    if (!selectedLocationId) {
      showError("Error", "Please select a location");
      return;
    }

    if (!groupFormData.expertiseId) {
      showError("Error", "Please select an expertise");
      return;
    }

    // For create, require at least 2 members; for edit, require at least 1
    const totalMembers = groupFormData.memberIds.length;
    if (!editingGroupId && totalMembers < 2) {
      showError("Error", "Please select at least two staff members to create a group");
      return;
    }
    if (editingGroupId && totalMembers === 0) {
      showError("Error", "Please select at least one staff member");
      return;
    }

    try {
      setLoading(true);

      // Separate transfer members from regular members for the payload
      const transferStaffIds = new Set(transferMemberIds.map((t) => String(t.staffId)));
      const regularMemberIds = groupFormData.memberIds.filter(
        (id) => !transferStaffIds.has(String(id))
      );

      const payload = {
        name: groupFormData.name.trim(),
        description: groupFormData.description.trim(),
        expertiseId: groupFormData.expertiseId || null,
        memberIds: regularMemberIds,
        transferMemberIds: transferMemberIds.length > 0 ? transferMemberIds : undefined,
        locationId: selectedLocationId ? String(selectedLocationId) : null
      };

      if (editingGroupId) {
        await api.put(
          `/${getApiPrefix()}/staff-groups/${editingGroupId}`,
          payload
        );
        showSuccess("Success", "Group updated successfully!");
      } else {
        await api.post(
          `/${getApiPrefix()}/staff-groups`,
          payload
        );
        showSuccess("Success", "Group created successfully!");
      }

      // Refresh groups list
      await fetchGroups();

      // Reset form state completely
      setGroupFormData({
        name: "",
        description: "",
        expertiseId: "",
        memberIds: [],
      });
      setTransferMemberIds([]);
      setSelectedLocationId("");
      setShowGroupForm(false);
      setEditingGroupId(null);
    } catch (err) {
      console.error("Save group error:", err);
      showError("Error", err.response?.data?.message || "Failed to save group. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const toggleGroupMember = async (staffId) => {
    const staffMember = staff.find((s) => staffIdEq(s.id, staffId));
    const isAlreadySelected = groupFormData.memberIds.some((id) => staffIdEq(id, staffId));

    if (!isAlreadySelected && staffMember && isStaffEmploymentInactive(staffMember)) {
      return;
    }

    if (isAlreadySelected) {
      // Remove from selection
      setGroupFormData((prev) => ({
        ...prev,
        memberIds: prev.memberIds.filter((id) => !staffIdEq(id, staffId)),
      }));
      // Also remove from transferMemberIds if present
      setTransferMemberIds((prev) => prev.filter((t) => !staffIdEq(t.staffId, staffId)));
      return;
    }

    // Check if staff is already allocated to another group
    const allocatedGroup = groups.find(
      (group) =>
        group.id !== editingGroupId &&
        group.memberIds &&
        group.memberIds.some((id) => staffIdEq(id, staffId))
    );

    if (allocatedGroup) {
      // Staff is in another group - check transfer eligibility via API
      try {
        const res = await api.get(`/${getApiPrefix()}/staff-groups/check-transfer/${staffId}`);
        const {
          currentGroupId,
          currentGroupName,
          staffOnJob,
          staffJobCode,
          groupOnJob,
          groupJobCode,
        } = res.data;
        
        // Find the staff name
        const staffMember = staff.find((s) => staffIdEq(s.id, staffId));
        const staffName = staffMember 
          ? `${staffMember.first_name || ''} ${staffMember.last_name || ''}`.trim() || 'Unknown'
          : 'Unknown';
        
        // Open transfer modal
        setTransferModalData({
          staffId,
          staffName,
          currentGroupId: currentGroupId || allocatedGroup.id,
          currentGroupName: currentGroupName || allocatedGroup.name,
          staffOnJob: staffOnJob || false,
          staffJobCode: staffJobCode || null,
          groupOnJob: groupOnJob || false,
          groupJobCode: groupJobCode || null,
        });
      } catch (err) {
        console.error("Error checking transfer eligibility:", err);
        showError("Error", "Failed to check transfer eligibility");
      }
      return;
    }

    // Staff is not in any other group - add directly
    setGroupFormData((prev) => ({
      ...prev,
      memberIds: [...prev.memberIds, staffId],
    }));
  };

  // Staff Approvals Functions (for tier 1a)
  const fetchPendingApprovals = async () => {
    try {
      setApprovalLoading(true);
      const res = await api.get(`/${getApiPrefix()}/staff-approvals/pending`);

      if (res.data.success) {
        setPendingApprovals(res.data.approvals || []);
      }
    } catch (err) {
      console.error("Fetch pending approvals error:", err);
    } finally {
      setApprovalLoading(false);
    }
  };

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "approvals" && isTier1A) {
      fetchPendingApprovals();
    }
  }, [searchParams, isTier1A]);

  useEffect(() => {
    if (activeTab === "approvals" && isTier1A) {
      fetchPendingApprovals();
    }
  }, [activeTab, isTier1A]);

  const handleApprove = (approvalId) => {
    requestConfirmation(
      "Approve Staff Update",
      "Are you sure you want to approve this staff update?",
      async () => {

        try {
          setApprovalLoading(true);
          const res = await api.put(
            `/${getApiPrefix()}/staff-approvals/${approvalId}/approve`,
            {}
          );

          if (res.data.success) {
            showSuccess("Approved", "Staff update approved successfully!");
            setSelectedApproval(null);
            await fetchPendingApprovals();
            await fetchStaff(); // Refresh staff list
          }
        } catch (err) {
          console.error("Approve error:", err);
          showError("Error", err.response?.data?.message || "Failed to approve staff update. Please try again.");
        } finally {
          setApprovalLoading(false);
        }
      },
      "success"
    );
  };

  const handleReject = (approvalId) => {
    rejectionReasonRef.current = "";

    requestConfirmation(
      "Reject Staff Update",
      null,
      async () => {
        const reason = rejectionReasonRef.current;

        try {
          setApprovalLoading(true);
          const res = await api.put(
            `/${getApiPrefix()}/staff-approvals/${approvalId}/reject`,
            { rejectionReason: reason || 'No reason provided' }
          );

          if (res.data.success) {
            showSuccess("Rejected", "Staff update request rejected.");
            setSelectedApproval(null);
            await fetchPendingApprovals();
          }
        } catch (err) {
          console.error("Reject error:", err);
          showError("Error", err.response?.data?.message || "Failed to reject staff update. Please try again.");
        } finally {
          setApprovalLoading(false);
        }
      },
      "danger",
      (
        <div style={{ width: '100%' }}>
          <p style={{ fontSize: '14px', color: '#6B7280', marginBottom: '12px' }}>
            Please provide a reason for rejection:
          </p>
          <textarea
            onChange={(e) => {
              rejectionReasonRef.current = e.target.value;
            }}
            placeholder="Reason..."
            style={{
              width: '100%',
              padding: '8px',
              borderRadius: '6px',
              border: '1px solid #E5E5E5',
              minHeight: '80px',
              fontSize: '13px',
              marginBottom: '10px'
            }}
          />
        </div>
      )
    );
  };

  useLiveRefresh(fetchStaff);

  return (
    <CrmSkeleton name="tier1-staff" loading={loading} layout="tier1-staff-page">
      <div style={styles.container}>
      {/* Compact Header Section - Exactly Matching Jobs Page */}
      <div style={styles.headerContainer}>
        <div style={styles.headerContent}>
          <div style={styles.headerText}>
            <h1 style={styles.title}>Staff Management</h1>
            <p style={styles.subtitle}>Manage and organize your workshop staff efficiently</p>
          </div>
          <div style={styles.headerActions}>
            <div style={styles.statsCard}>
              <div style={styles.statsIcon}>
                <FiUsers size={14} color="#FF7A00" />
              </div>
              <div style={styles.statsContent}>
                <div style={styles.statsNumber}>{staffEmploymentCounts.total}</div>
                <div style={styles.statsLabel}>
                  Total Staff
                  {staffEmploymentCounts.inactive > 0 && (
                    <span style={{ color: "#6B7280", fontWeight: 500 }}>
                      {" "}
                      · {staffEmploymentCounts.inactive} inactive
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              style={styles.refreshButton}
              onClick={fetchStaff}
              disabled={loading}
              title="Refresh"
            >
              ⟳
            </button>
            {isTier1A && activeTab === "staff" && (
              <button
                style={styles.approvalButton}
                onClick={() => {
                  setActiveTab("approvals");
                  fetchPendingApprovals();
                }}
                disabled={loading}
                title="Staff Approvals"
              >
                <FiClock size={12} style={{ marginRight: "4px" }} />
                Approvals {pendingApprovals.length > 0 && `(${pendingApprovals.length})`}
              </button>
            )}
            {activeTab === 'staff' && (
              <button
                style={{ ...styles.addButton, background: "#FFF3E6", color: "#FF7A00", border: "1px solid #FF7A00" }}
                onClick={() => { fetchAccessRequests(); setShowAccessRequests(true); }}
              >
                <FiShield size={12} style={{ marginRight: "4px" }} />
                Doc Requests
              </button>
            )}
            {activeTab === 'staff' && (
              <button
                style={styles.addButton}
                onClick={handleAddStaff}
                disabled={loading}
              >
                <FiPlus size={12} style={{ marginRight: "4px" }} />
                Add Staff
              </button>
            )}
            {activeTab === 'groups' && (
              <button
                style={styles.addButton}
                onClick={handleAddGroup}
                disabled={loading}
              >
                <FiUsers size={12} style={{ marginRight: "4px" }} />
                Create Group
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs Section */}
      <div style={styles.tabs}>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'staff' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('staff')}
        >
          <FiUser size={14} />
          Staff
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'groups' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('groups')}
        >
          <FiUsers size={14} />
          Group Allocation
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'schedule' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('schedule')}
        >
          <FiClock size={14} />
          Manage Schedule
        </button>
        {!isTier3StaffUser && (
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'employee-feedback' ? styles.activeTab : {}),
            }}
            onClick={() => setActiveTab('employee-feedback')}
          >
            <FiMessageSquare size={14} />
            Employee Feedback
          </button>
        )}
        {!isTier2StaffUser && !isTier3StaffUser && (
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'salary' ? styles.activeTab : {}),
            }}
            onClick={() => setActiveTab('salary')}
          >
            <FiDollarSign size={14} />
            Salary
          </button>
        )}
        {isTier1A && (
          <button
            style={{
              ...styles.tab,
              ...(activeTab === 'approvals' ? styles.activeTab : {}),
            }}
            onClick={() => setActiveTab('approvals')}
          >
            <FiShield size={14} />
            Approvals
            {pendingApprovals.length > 0 && (
              <span style={styles.approvalsTabBadge}>{pendingApprovals.length}</span>
            )}
          </button>
        )}
      </div>

      {activeTab === 'staff' && (
        <>
          <div style={styles.controls}>
            <div style={styles.searchContainer} className="tier1-search-field">
              <FiSearch style={styles.searchIcon} />
              <input
                type="text"
                placeholder="Search by name, role, email, phone, location, tier, expertise, or ID..."
                style={styles.searchInput}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                disabled={loading}
              />
            </div>
            <div style={styles.staffFiltersRow}>
              <select
                value={staffFilterTier}
                onChange={(e) => setStaffFilterTier(e.target.value)}
                style={styles.staffFilterSelect}
                disabled={loading}
                aria-label="Filter by tier"
              >
                <option value="">All tiers</option>
                {STAFF_LIST_TIER_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                value={staffFilterLocation}
                onChange={(e) => setStaffFilterLocation(e.target.value)}
                style={styles.staffFilterSelect}
                disabled={loading}
                aria-label="Filter by location"
              >
                <option value="">All locations</option>
                <option value="none">No location</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name || loc.branch_code || `Location ${loc.id}`}
                  </option>
                ))}
              </select>
              <select
                value={employmentStatusFilter}
                onChange={(e) => setEmploymentStatusFilter(e.target.value)}
                style={styles.staffFilterSelect}
                disabled={loading}
                aria-label="Filter by employment status"
              >
                <option value="all">All staff</option>
                <option value="active">Active only</option>
                <option value="inactive">Inactive only</option>
              </select>
              {hasStaffListFilters && (
                <button
                  type="button"
                  onClick={clearStaffListFilters}
                  style={styles.clearStaffFiltersBtn}
                  disabled={loading}
                  title="Clear filters"
                >
                  <FiX size={14} />
                  Clear
                </button>
              )}
            </div>
          </div>

          <div style={{ ...styles.tableContainer, ...staffTableSurface, overflow: "hidden", padding: 0 }}>
            <div className={TIER1_TABLE_SCROLL} style={{ ...staffTableScrollWrap, overflowX: "auto" }}>
            {/* Tier 3 hides wage cols — use fixed % widths so leftover space is not dumped into Employee/Role */}
            <table style={{ ...styles.table, ...(hideCompensationForTier3 ? staffTableLayout : staffTableLayoutAuto) }}>
              <thead>
                <tr>
                  {hideCompensationForTier3 ? (
                    <>
                      <th style={staffListingStickyTh({ width: "4%", textAlign: "center" })}>#</th>
                      <th style={staffListingStickyTh({ width: "16%" })}>Employee</th>
                      <th style={staffListingStickyTh({ width: "14%" })}>Role</th>
                      <th style={staffListingStickyTh({ width: "6%", textAlign: "center" })}>Tier</th>
                      <th style={staffListingStickyTh({ width: "14%" })}>Location</th>
                      <th style={staffListingStickyTh({ width: "14%" })}>Contact</th>
                      <th style={staffListingStickyTh({ width: "14%" })}>Status</th>
                      <th style={staffListingStickyTh({ width: "18%" })}>Actions</th>
                    </>
                  ) : (
                    <>
                      <th style={staffListingStickyTh({ width: "2.5rem", textAlign: "center", maxWidth: "2.75rem" })}>#</th>
                      <th style={staffListingStickyTh({ minWidth: "7rem" })}>Employee</th>
                      <th style={staffListingStickyTh({ minWidth: "5.5rem" })}>Role</th>
                      <th style={staffListingStickyTh({ width: "2.75rem", textAlign: "center" })}>Tier</th>
                      <th style={staffListingStickyTh({ minWidth: "6.5rem" })}>Location</th>
                      <th style={staffListingStickyTh({ width: "1%", whiteSpace: "nowrap", maxWidth: "7rem" })}>Contact</th>
                      <th style={staffListingStickyTh({ minWidth: "5.5rem" })}>Wage Type</th>
                      <th style={staffListingStickyTh({ minWidth: "6.5rem", whiteSpace: "nowrap" })}>Wage Rate</th>
                      <th style={staffListingStickyTh({ minWidth: "4.5rem" })}>Days off</th>
                      <th style={staffListingStickyTh({ minWidth: "4.5rem" })}>Status</th>
                      <th style={staffListingStickyTh({ width: "1%", whiteSpace: "nowrap" })}>Actions</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {pagedStaffRows.map((s, idx) => {
                  const rowNum = staffStartIndex + idx + 1;
                  const hideRowComp = rowHidesCompensation(s);
                  const wageOk = !hideRowComp && s.wage_rate != null && s.wage_rate !== "";
                  const empTitle = `${s.first_name || ""} ${s.last_name || ""}`.trim();
                  const inactiveRow = isStaffEmploymentInactive(s);
                  return (
                  <tr
                    key={s.id}
                    style={{
                      ...styles.tr,
                      background: inactiveRow
                        ? "#F9FAFB"
                        : idx % 2 === 0
                          ? "#ffffff"
                          : "#f9f9f9",
                      opacity: inactiveRow ? 0.88 : 1,
                    }}
                  >
                    <td style={{ ...styles.td, ...staffListingTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{rowNum}</td>
                    <td style={{ ...styles.td, ...staffListingTdFixed() }} title={empTitle}>
                      <span style={{ fontWeight: 600 }}>{s.first_name} {s.last_name}</span>
                    </td>
                    <td style={{ ...styles.td, ...staffListingTdFixed() }} title={s.role || ""}>{s.role || "—"}</td>
                    <td style={{ ...styles.td, ...staffListingTdFixed(), ...(hideCompensationForTier3 ? { textAlign: "center" } : {}) }}>{formatStaffTierDisplay(s.tier_level)}</td>
                    <td style={{ ...styles.td, ...staffListingTdFixed() }} title={getStaffLocationLabel(s)}>{getStaffLocationLabel(s)}</td>
                    <td
                      style={{
                        ...styles.td,
                        ...staffListingTdFixed(),
                        ...(hideCompensationForTier3
                          ? {}
                          : { width: "1%", maxWidth: "7rem", whiteSpace: "nowrap" }),
                      }}
                      title={s.mobile || ""}
                    >
                      {s.mobile ? String(s.mobile).trim() : "—"}
                    </td>
                    {!hideCompensationForTier3 && (
                      <>
                        <td style={{ ...styles.td, ...staffListingTdFixed() }}>
                          {hideRowComp ? (
                            <span style={styles.confidentialCell}>Confidential</span>
                          ) : (
                            <span style={wageTypeBadgeStyle(isMonthlyWage(s.wage_type))}>
                              {displayWageTypeLabel(s.wage_type) || "—"}
                            </span>
                          )}
                        </td>
                        <td style={{ ...styles.td, ...staffListingTdFixed() }}>
                          {hideRowComp ? (
                            <span style={styles.confidentialCellBlur}>••••••</span>
                          ) : wageOk
                            ? (isPerDayWage(s.wage_type)
                                ? `${getCurrSym()}${s.wage_rate}/day`
                                : `${getCurrSym()}${s.wage_rate}/month`)
                            : "—"}
                        </td>
                        <td style={{ ...styles.td, ...staffListingTdFixed() }}>
                          {hideRowComp ? (
                            <span style={styles.confidentialCellBlur}>••</span>
                          ) : isMonthlyWage(s.wage_type)
                            ? s.monthly_apply_attendance_salary === false
                              ? "—"
                              : <span style={daysOffPillStyle()}>{s.monthly_allotted_days_off ?? 0} days</span>
                            : "—"}
                        </td>
                      </>
                    )}
                    <td style={{ ...styles.td, ...staffListingTdFixed() }}>
                      <div style={{ ...styles.statusContainer, minWidth: 0, flexDirection: "column", alignItems: "flex-start", gap: "4px" }}>
                        <span
                          title={getStaffEmploymentLabel(s)}
                          style={{
                            ...styles.statusPill,
                            backgroundColor: isStaffEmploymentInactive(s) ? "#F3F4F6" : "#ECFDF5",
                            border: isStaffEmploymentInactive(s) ? "1px solid #9CA3AF" : "1px solid #15803D",
                            color: isStaffEmploymentInactive(s) ? "#6B7280" : "#15803D",
                            fontSize: "10px",
                            padding: "3px 6px",
                          }}
                        >
                          {getStaffEmploymentLabel(s)}
                        </span>
                        <span
                          title={getStaffStatusTitle(s)}
                          style={{
                            ...styles.statusPill,
                            backgroundColor: getStatusColor(s) === '#FF7A00' ? '#FFF5EB' : getStatusColor(s) === '#6B7280' ? '#F3F4F6' : '#F0FDF4',
                            border: getStatusColor(s) === '#FF7A00' ? '1px solid #FF7A00' : getStatusColor(s) === '#6B7280' ? '1px solid #D1D5DB' : '1px solid #15803D',
                            color: getStatusColor(s),
                            fontSize: "10px",
                            padding: "3px 6px",
                          }}
                        >
                          <FiCircle color={getStatusColor(s)} size={10} />
                          {getStaffStatusLabel(s)}
                        </span>
                      </div>
                    </td>
                    <td
                      style={{
                        ...styles.td,
                        ...staffListingTdFixed(),
                        overflow: "visible",
                        whiteSpace: "nowrap",
                        ...(hideCompensationForTier3 ? {} : { width: "1%" }),
                      }}
                    >
                      <div style={{ ...styles.actionButtons, flexWrap: "nowrap", justifyContent: "flex-start" }}>
                        <button
                          type="button"
                          style={{ ...styles.editButton, background: "#EFF6FF", color: "#2563EB" }}
                          onClick={() => setViewStaff(s)}
                          disabled={loading}
                          title="View details"
                        >
                          <FiEye size={14} />
                        </button>
                        <button
                          type="button"
                          style={styles.editButton}
                          onClick={() => handleEdit(s)}
                          disabled={loading}
                          title="Edit"
                        >
                          <FiEdit size={14} />
                        </button>
                        <button
                          type="button"
                          style={{ ...styles.editButton, background: "#FFF3E6", color: "#FF7A00" }}
                          onClick={() => handleOpenDocs(s)}
                          title="View Documents"
                        >
                          <FiDownload size={14} />
                        </button>
                        {canToggleEmploymentStatus(s) && (
                          <button
                            type="button"
                            style={{
                              ...styles.editButton,
                              background: isStaffEmploymentInactive(s) ? "#ECFDF5" : "#FEF2F2",
                              color: isStaffEmploymentInactive(s) ? "#15803D" : "#DC2626",
                            }}
                            onClick={() => handleToggleEmploymentStatus(s)}
                            disabled={loading}
                            title={isStaffEmploymentInactive(s) ? "Reactivate employee" : "Deactivate employee"}
                          >
                            {isStaffEmploymentInactive(s) ? <FiUserCheck size={14} /> : <FiUserX size={14} />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
                })}
              </tbody>
            </table>
            </div>
            {staffFilteredTotal > 0 && (
              <TablePagination
                page={staffPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={staffFilteredTotal}
                onPageChange={setStaffPage}
                itemLabel="staff"
              />
            )}
            {filteredStaff.length === 0 && !loading && (
              <div style={styles.noData}>No staff members found</div>
            )}
          </div>
        </>
      )}

      {/* Group Allocation Tab */}
      {activeTab === 'groups' && (
        <div style={styles.groupsContainer}>
          {groups.length === 0 ? (
            <div style={{ ...styles.noData, border: "1px solid #E5E5E5", borderRadius: "8px", background: "#fff" }}>
              <FiUsers size={48} style={{ color: "#cbd5e1", marginBottom: "16px" }} />
              <p>No groups created yet</p>
              <p style={{ fontSize: "14px", color: "#94a3b8" }}>
                Create groups of staff with similar expertise for easy job allocation
              </p>
            </div>
          ) : (
            <div style={{ ...staffTableSurface, overflow: "hidden" }}>
              <div className={TIER1_TABLE_SCROLL} style={staffTableScrollWrap}>
                <table style={{ ...styles.table, ...staffTableLayout }}>
                  <thead>
                    <tr>
                      <th style={staffStickyTh({ width: "4%", textAlign: "center" })}>#</th>
                      <th style={staffStickyTh({ width: "14%" })}>Group</th>
                      <th style={staffStickyTh({ width: "18%" })}>Description</th>
                      <th style={staffStickyTh({ width: "12%" })}>Expertise</th>
                      <th style={staffStickyTh({ width: "5%", textAlign: "center" })}>Members</th>
                      <th style={staffStickyTh({ width: "39%" })}>Member names</th>
                      <th style={staffStickyTh({ width: "8%" })}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedGroups.map((group, gIdx) => {
                      const expertise = expertiseList.find(e => e.id === group.expertiseId);
                      const groupMembers = staff.filter((s) =>
                        (group.memberIds || []).some((mid) => staffIdEq(mid, s.id))
                      );
                      const namesJoined = groupMembers.map((m) => `${m.first_name} ${m.last_name}`.trim()).join(", ");
                      const rowNum = groupsStartIndex + gIdx + 1;
                      return (
                        <tr key={group.id} style={{ ...styles.tr, background: gIdx % 2 === 0 ? "#fff" : "#f9f9f9" }}>
                          <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{rowNum}</td>
                          <td style={{ ...styles.td, ...staffTdFixed(), fontWeight: 600 }} title={group.name}>{group.name}</td>
                          <td style={{ ...styles.td, ...staffTdFixed() }} title={group.description || ""}>
                            {group.description || "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {expertise ? (
                              <span style={{ ...expertisePillStyle(), maxWidth: "100%", display: "inline-block", overflow: "hidden", textOverflow: "ellipsis" }}>{expertise.name}</span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", fontWeight: 600 }}>{groupMembers.length}</td>
                          <td style={{ ...styles.td, ...staffTdFixed() }} title={namesJoined}>
                            {namesJoined || "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), overflow: "visible" }}>
                            <div style={styles.groupActions}>
                              <button
                                style={styles.groupViewBtn}
                                onClick={() => handleViewGroup(group)}
                                title="View Group Details"
                                type="button"
                              >
                                <FiEye size={14} />
                              </button>
                              <button
                                style={styles.groupEditBtn}
                                onClick={() => handleEditGroup(group)}
                                title="Edit Group"
                                type="button"
                              >
                                <FiEdit size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <TablePagination
                page={groupsPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={groupsTotal}
                onPageChange={setGroupsPage}
                itemLabel="groups"
              />
            </div>
          )}
        </div>
      )}

      {/* Schedule Management Tab */}
      {activeTab === 'schedule' && (
        <ManageScheduleTab staff={staff} locations={locations} />
      )}

      {activeTab === "employee-feedback" && !isTier3StaffUser && (
        <div style={{ padding: "0 16px 24px" }}>
          <StaffEmployeeFeedbackTab attendanceApiBase={getApiUrl("attendance")} />
        </div>
      )}

      {activeTab === "approvals" && isTier1A && (
        <div style={styles.approvalsTabContent}>
          {approvalLoading && pendingApprovals.length === 0 ? (
            <CrmSkeleton name="tier1-staff-approvals" loading layout="tier1-modal-list">
              <div style={{ minHeight: 200, width: "100%" }} />
            </CrmSkeleton>
          ) : pendingApprovals.length === 0 ? (
            <div style={styles.noData}>
              <FiClock size={48} style={{ color: "#cbd5e1", marginBottom: "16px" }} />
              <p>No pending approvals</p>
              <p style={{ fontSize: "13px", color: "#6B7280", marginTop: "4px" }}>
                Staff update requests from Tier 2 and Tier 3 will appear here.
              </p>
            </div>
          ) : (
            <div style={styles.approvalsCardGrid}>
              {pendingApprovals.map((approval) => {
                const staff = approval.staff || {};
                const original = approval.original_data || {};
                const proposed = approval.proposed_data || {};
                const changedFields = getStaffApprovalChangedFieldNames(
                  original,
                  proposed,
                  approvalChangeOptions
                );

                return (
                  <button
                    key={approval.id}
                    type="button"
                    style={styles.approvalSummaryCard}
                    onClick={() => setSelectedApproval(approval)}
                  >
                    <div style={styles.approvalSummaryCardHeader}>
                      <h3 style={styles.approvalStaffName}>
                        {staff.first_name} {staff.last_name}
                      </h3>
                      <span style={styles.approvalPendingBadge}>Pending</span>
                    </div>
                    <p style={styles.approvalMeta}>
                      Requested by {approval.requested_by_name} (Tier {approval.requested_by_tier}) •{" "}
                      {new Date(approval.created_at).toLocaleDateString()}
                    </p>
                    {changedFields.length > 0 && (
                      <div style={styles.approvalSummaryFields}>
                        {changedFields.map((field) => (
                          <span key={field} style={styles.approvalSummaryFieldPill}>
                            {field}
                          </span>
                        ))}
                      </div>
                    )}
                    <p style={styles.approvalSummaryHint}>Click to review and approve or reject</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Salary Tab (not shown for tier 2 regional users) */}
      {activeTab === 'salary' && !isTier2StaffUser && !isTier3StaffUser && (
        <SalaryTab
          hidePeerCompensation={isTier1StaffUser}
          viewerUserId={requesterUserId}
        />
      )}

      {/* Staff details (read-only) — layout aligned with Customer Details modal */}
      {viewStaff && (
        <div
          style={styles.modalOverlay}
          onClick={() => setViewStaff(null)}
          role="presentation"
        >
            <div
            className="crm-modal-panel"
            style={{
              maxWidth: "800px",
              width: "100%",
              maxHeight: "min(90vh, 720px)",
            }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="staff-detail-title"
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUser size={18} />
                <h2 id="staff-detail-title">Staff Details</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => setViewStaff(null)}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>

            <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
            {(() => {
              const v = viewStaff;
              const wageOk = v.wage_rate != null && v.wage_rate !== "";
              const wageStr = wageOk
                ? isPerDayWage(v.wage_type)
                  ? `${getCurrSym()}${v.wage_rate}/day`
                  : `${getCurrSym()}${v.wage_rate}/month`
                : "—";
              const idToName = new Map(expertiseList.map((e) => [e.id, e.name]));
              const tagIds = Array.isArray(v.expertise_tags) ? v.expertise_tags : [];
              const expertiseNames = tagIds.map((id) => idToName.get(id)).filter(Boolean);
              const staffAvail = !(v.services && v.services.length > 0);
              const jobStatusStyle = (status) => {
                const s = String(status || "").toLowerCase();
                if (["completed", "ready", "done"].includes(s)) {
                  return { background: "#F0FDF4", color: "#15803D", border: "1px solid #15803D" };
                }
                if (s.includes("progress") || s === "active") {
                  return { background: "#EFF6FF", color: "#2563EB", border: "1px solid #BFDBFE" };
                }
                return { background: "#F9FAFB", color: "#4B5563", border: "1px solid #E5E7EB" };
              };
              const empName = [v.first_name, v.last_name].filter(Boolean).join(" ") || "—";
              return (
                <>
                  <div
                    style={{
                      marginBottom: "20px",
                      padding: "16px",
                      backgroundColor: "#F9FAFB",
                      borderRadius: "6px",
                      border: "1px solid #E8E8E8",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: "12px",
                        gap: "12px",
                        flexWrap: "wrap",
                      }}
                    >
                      <h3 style={{ margin: 0, fontSize: "16px", color: "#1A1A1A", fontWeight: 600 }}>{empName}</h3>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          padding: "4px 8px",
                          borderRadius: "6px",
                          backgroundColor: staffAvail ? "#F0FDF4" : "#FFF5EB",
                          color: staffAvail ? "#15803D" : "#FF7A00",
                          border: staffAvail ? "1px solid #15803D" : "1px solid #FF7A00",
                        }}
                      >
                        {staffAvail ? "Available" : "Unavailable"}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                        gap: "12px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <div
                          style={{
                            width: "28px",
                            height: "28px",
                            backgroundColor: "rgba(59, 130, 246, 0.1)",
                            borderRadius: "4px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <FiPhone style={{ fontSize: "14px", color: "#3B82F6" }} />
                        </div>
                        <div>
                          <div
                            style={{
                              fontSize: "11px",
                              color: "#667085",
                              fontWeight: 500,
                              textTransform: "uppercase",
                            }}
                          >
                            Phone
                          </div>
                          <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                            {v.mobile ? String(v.mobile).trim() : "—"}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <div
                          style={{
                            width: "28px",
                            height: "28px",
                            backgroundColor: "rgba(34, 197, 94, 0.1)",
                            borderRadius: "4px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <FiMail style={{ fontSize: "14px", color: "#22C55E" }} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: "11px",
                              color: "#667085",
                              fontWeight: 500,
                              textTransform: "uppercase",
                            }}
                          >
                            Email
                          </div>
                          <div
                            style={{
                              fontSize: "13px",
                              color: "#1A1A1A",
                              fontWeight: 500,
                              wordBreak: "break-all",
                            }}
                          >
                            {v.email || "—"}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <div
                          style={{
                            width: "28px",
                            height: "28px",
                            backgroundColor: "rgba(168, 85, 247, 0.1)",
                            borderRadius: "4px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <FiMapPin style={{ fontSize: "14px", color: "#A855F7" }} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: "11px",
                              color: "#667085",
                              fontWeight: 500,
                              textTransform: "uppercase",
                            }}
                          >
                            Location
                          </div>
                          <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                            {getStaffLocationLabel(v)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div style={{ marginBottom: "20px" }}>
                    <h3
                      style={{
                        margin: "0 0 12px 0",
                        fontSize: "14px",
                        color: "#1A1A1A",
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FiBriefcase style={{ fontSize: "14px" }} /> Role & workplace
                    </h3>
                    <div
                      style={{
                        backgroundColor: "#FFFFFF",
                        border: "1px solid #E8E8E8",
                        borderRadius: "6px",
                        padding: "12px",
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                        gap: "12px",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                          Role
                        </div>
                        <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>{v.role || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                          Tier
                        </div>
                        <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                          {formatStaffTierDisplay(v.tier_level)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                          Staff ID
                        </div>
                        <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                          {v.id != null ? String(v.id) : "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ marginBottom: "20px" }}>
                    <h3
                      style={{
                        margin: "0 0 12px 0",
                        fontSize: "14px",
                        color: "#1A1A1A",
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FiDollarSign style={{ fontSize: "14px" }} /> Compensation
                    </h3>
                    <div
                      style={{
                        backgroundColor: "#FFFFFF",
                        border: "1px solid #E8E8E8",
                        borderRadius: "6px",
                        padding: "12px",
                        display: "grid",
                        gridTemplateColumns: "repeat(2, 1fr)",
                        gap: "12px",
                      }}
                    >
                      {hideCompensationForTier3 ? (
                        <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8, color: "#64748b", fontSize: 13, fontWeight: 600 }}>
                          <FiLock size={14} />
                          Confidential — SIN, wage, and salary details are not available to Tier 3
                        </div>
                      ) : (
                        <>
                          {rowHidesCompensation(v) ? (
                            <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: 8, color: "#64748b", fontSize: 13, fontWeight: 600 }}>
                              <FiLock size={14} />
                              {isTier2StaffUser
                                ? "Confidential — salary for Tier 1 / 1A / 2 is hidden from Tier 2"
                                : "Confidential — salary for other Tier 1 / 1A staff is hidden"}
                            </div>
                          ) : (
                            <>
                              <div>
                                <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                                  Wage type
                                </div>
                                <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                                  {displayWageTypeLabel(v.wage_type) || "—"}
                                </div>
                              </div>
                              <div>
                                <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                                  Wage rate
                                </div>
                                <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>{wageStr}</div>
                              </div>
                              <div>
                                <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                                  Days off (monthly)
                                </div>
                                <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                                  {isMonthlyWage(v.wage_type)
                                    ? v.monthly_apply_attendance_salary === false
                                      ? "—"
                                      : `${v.monthly_allotted_days_off ?? 0} days`
                                    : "—"}
                                </div>
                              </div>
                            </>
                          )}
                          {(v.sin_number || maskSinForViewer) ? (
                            <div>
                              <div style={{ fontSize: "11px", color: "#667085", fontWeight: 500, marginBottom: "2px" }}>
                                SIN
                              </div>
                              <div style={{ fontSize: "13px", color: "#1A1A1A", fontWeight: 500 }}>
                                {maskSinForViewer ? (
                                  <SinMaskedDisplay value={v.sin_number} />
                                ) : (
                                  v.sin_number || "—"
                                )}
                              </div>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>

                  <div style={{ marginBottom: "20px" }}>
                    <h3
                      style={{
                        margin: "0 0 12px 0",
                        fontSize: "14px",
                        color: "#1A1A1A",
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FiAward style={{ fontSize: "14px" }} /> Expertise
                    </h3>
                    {expertiseNames.length === 0 ? (
                      <div
                        style={{
                          textAlign: "center",
                          padding: "24px 16px",
                          color: "#667085",
                          backgroundColor: "#F9FAFB",
                          border: "1px solid #E8E8E8",
                          borderRadius: "6px",
                        }}
                      >
                        <FiAward size={22} style={{ marginBottom: "8px", opacity: 0.5 }} />
                        <p style={{ margin: 0, fontSize: "13px", fontWeight: 500 }}>No expertise tags linked.</p>
                      </div>
                    ) : (
                      <div
                        style={{
                          backgroundColor: "#FFFFFF",
                          border: "1px solid #E8E8E8",
                          borderRadius: "6px",
                          padding: "12px",
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "8px",
                        }}
                      >
                        {expertiseNames.map((name, ei) => (
                          <span key={`${name}-${ei}`} style={expertisePillStyle()}>
                            {name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ marginBottom: "8px" }}>
                    <h3
                      style={{
                        margin: "0 0 12px 0",
                        fontSize: "14px",
                        color: "#1A1A1A",
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FiClipboard style={{ fontSize: "14px" }} /> Job history
                    </h3>
                    {viewStaffJobsLoading ? (
                      <CrmSkeleton name="tier1-staff-job-history" loading layout="tier1-job-history">
                        <div style={{ minHeight: 120, width: "100%" }} />
                      </CrmSkeleton>
                    ) : viewStaffJobsError ? (
                      <div style={{ fontSize: 13, color: "#B91C1C", padding: "12px 0" }}>{viewStaffJobsError}</div>
                    ) : viewStaffJobs.length === 0 ? (
                      <div
                        style={{
                          textAlign: "center",
                          padding: "24px 16px",
                          color: "#667085",
                          backgroundColor: "#F9FAFB",
                          border: "1px solid #E8E8E8",
                          borderRadius: "6px",
                        }}
                      >
                        <FiClipboard size={22} style={{ marginBottom: "8px", opacity: 0.5 }} />
                        <p style={{ margin: 0, fontSize: "13px", fontWeight: 500 }}>
                          No job assignments found for this staff member.
                        </p>
                      </div>
                    ) : (
                      <div
                        style={{
                          overflowX: "auto",
                          border: "1px solid #E8E8E8",
                          borderRadius: "6px",
                          backgroundColor: "#FFFFFF",
                        }}
                      >
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                          <thead>
                            <tr style={{ backgroundColor: "#F9FAFB" }}>
                              <th
                                style={{
                                  padding: "8px 10px",
                                  textAlign: "left",
                                  color: "#667085",
                                  fontWeight: 600,
                                  borderBottom: "1px solid #E8E8E8",
                                }}
                              >
                                Job ID
                              </th>
                              <th
                                style={{
                                  padding: "8px 10px",
                                  textAlign: "left",
                                  color: "#667085",
                                  fontWeight: 600,
                                  borderBottom: "1px solid #E8E8E8",
                                }}
                              >
                                Group
                              </th>
                              <th
                                style={{
                                  padding: "8px 10px",
                                  textAlign: "left",
                                  color: "#667085",
                                  fontWeight: 600,
                                  borderBottom: "1px solid #E8E8E8",
                                }}
                              >
                                Status
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {viewStaffJobs.map(({ job: j, groupNames }) => (
                              <tr key={j.id} style={{ borderBottom: "1px solid #F3F4F6" }}>
                                <td style={{ padding: "8px 10px", verticalAlign: "middle" }}>
                                  <button
                                    type="button"
                                    onClick={() => openJobDetailFromStaffView(j)}
                                    style={{
                                      background: "none",
                                      border: "none",
                                      padding: 0,
                                      margin: 0,
                                      cursor: "pointer",
                                      fontSize: "12px",
                                      fontWeight: 600,
                                      color: "#2563EB",
                                      textDecoration: "underline",
                                      textAlign: "left",
                                    }}
                                  >
                                    {j.job_id || `Job #${j.id}`}
                                  </button>
                                </td>
                                <td style={{ padding: "8px 10px", color: "#374151", verticalAlign: "middle" }}>
                                  {groupNames.length ? groupNames.join(", ") : "—"}
                                </td>
                                <td style={{ padding: "8px 10px", verticalAlign: "middle" }}>
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 6,
                                      flexWrap: "wrap",
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: "10px",
                                        fontWeight: 600,
                                        padding: "3px 8px",
                                        borderRadius: "4px",
                                        display: "inline-block",
                                        ...jobStatusStyle(j.status),
                                      }}
                                    >
                                      {formatJobStatusLabel(j.status)}
                                    </span>
                                    {(() => {
                                      const st = String(j.status || "").toLowerCase();
                                      const ongoing = st !== "completed";
                                      const priorityHigh =
                                        ongoing && String(j.priority || "").toLowerCase() === "high";
                                      if (!priorityHigh) return null;
                                      return (
                                        <span
                                          title="High priority job"
                                          style={{
                                            fontSize: "9px",
                                            fontWeight: 700,
                                            padding: "2px 6px",
                                            borderRadius: "4px",
                                            display: "inline-block",
                                            background: "#FEF2F2",
                                            color: "#B91C1C",
                                            border: "1px solid #FECACA",
                                            textTransform: "uppercase",
                                            letterSpacing: "0.03em",
                                          }}
                                        >
                                          Priority
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
            </div>
            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => setViewStaff(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {staffJobDetailModal && (
        <JobDetailsModal
          job={staffJobDetailModal}
          onClose={() => setStaffJobDetailModal(null)}
          staff={staff}
          overlayZIndex={10050}
          onJobUpdate={refreshStaffViewJobListSilently}
          onJobUpdated={async (updatedJobId) => {
            await refreshStaffViewJobListSilently();
            try {
              const response = await jobsAPI.getById(updatedJobId);
              const updatedJob = response.data || response;
              setStaffJobDetailModal(updatedJob);
            } catch (e) {
              console.error("Staff view — refresh job in modal:", e);
              try {
                const data = await jobsAPI.getAll();
                const arr = Array.isArray(data) ? data : [];
                const found = arr.find((x) => String(x.id) === String(updatedJobId));
                if (found) setStaffJobDetailModal(found);
              } catch (err) {
                console.error(err);
              }
            }
          }}
        />
      )}

      {/* Staff Form Modal */}
      {showForm && (
        <div style={styles.modalOverlay}>
          <div
            className="crm-modal-panel"
            style={{
              ...styles.modal,
              maxWidth: !editingId && staffFormTab === "upload" ? "min(98vw, 1280px)" : "700px",
              width: !editingId && staffFormTab === "upload" ? "98%" : "90%",
            }}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingId ? "Edit Employee" : "Add Employee"}</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={closeStaffForm}
                disabled={loading}
                aria-label="Close"
              >
                <FiX />
              </button>
            </div>

            {!editingId && (
              <div style={{ display: "flex", gap: "8px", padding: "10px 20px", borderBottom: "1px solid #f1f5f9" }}>
                <button
                  type="button"
                  onClick={() => setStaffFormTab("manual")}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #E5E5E5",
                    background: staffFormTab === "manual" ? "#FF7A00" : "#fff",
                    color: staffFormTab === "manual" ? "#fff" : "#2E2E2E",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setStaffFormTab("upload")}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #E5E5E5",
                    background: staffFormTab === "upload" ? "#FF7A00" : "#fff",
                    color: staffFormTab === "upload" ? "#fff" : "#2E2E2E",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Upload Staff
                </button>
              </div>
            )}

            {(editingId || staffFormTab === "manual") ? (
            <form style={styles.formShell} onSubmit={handleFormSubmit}>
            <div style={styles.formBody}>
              {/* Personal Info — hidden for Tier 7 (Command Station) */}
              {!isCommandStationTier(formData.tierLevel) && (
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Personal Information</h3>
                <div style={styles.row}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiUser style={styles.inputIcon} /> First Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.firstName}
                      onChange={(e) => {
                        const value = e.target.value.slice(0, 50);
                        setFormData({ ...formData, firstName: value });
                      }}
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter first name"
                      maxLength={50}
                    />
                  </div>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiUser style={styles.inputIcon} /> Last Name
                    </label>
                    <input
                      type="text"
                      value={formData.lastName}
                      onChange={(e) => {
                        const value = e.target.value.slice(0, 50);
                        setFormData({ ...formData, lastName: value });
                      }}
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter last name (optional)"
                      maxLength={50}
                    />
                  </div>
                </div>
                <div style={styles.row}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiBriefcase style={styles.inputIcon} /> Role *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.role}
                      onChange={(e) => {
                        const value = e.target.value.slice(0, 50);
                        setFormData({ ...formData, role: value });
                      }}
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter job role"
                      maxLength={50}
                    />
                  </div>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiCreditCard style={styles.inputIcon} /> SIN Number
                    </label>
                    {hideCompensationForTier3 ? (
                      <>
                        <input
                          type="text"
                          value="••• ••• •••"
                          style={{ ...styles.input, ...styles.inputDisabledBlur }}
                          disabled
                          readOnly
                          placeholder="Confidential"
                          tabIndex={-1}
                          aria-disabled="true"
                        />
                        <p style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "0.35rem", marginBottom: 0, display: "flex", alignItems: "center", gap: 6 }}>
                          <FiLock size={12} /> Confidential — not editable by Tier 3
                        </p>
                      </>
                    ) : maskSinForViewer ? (
                      <>
                        <SinMaskedField
                          value={formData.sin}
                          onChange={handleSinChange}
                          disabled={loading}
                          inputStyle={styles.input}
                        />
                        <p style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "0.35rem", marginBottom: 0 }}>
                          Hover the eye icon to reveal SIN
                        </p>
                      </>
                    ) : (
                      <input
                        type="text"
                        value={formData.sin}
                        onChange={handleSinChange}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter SIN number (numbers only, optional)"
                        maxLength={9}
                      />
                    )}
                  </div>
                </div>
              </div>
              )}

              {/* Contact Info — phone hidden for Tier 7 (Command Station) */}
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Contact Information</h3>
                <div style={styles.row}>
                  {!isCommandStationTier(formData.tierLevel) && (
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiPhone style={styles.inputIcon} /> Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={formData.mobile}
                      onChange={handleMobileChange}
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter phone number (10 digits)"
                      maxLength={10}
                      pattern="[0-9]{10}"
                    />
                  </div>
                  )}
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiMail style={styles.inputIcon} /> Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => {
                        const value = e.target.value.slice(0, 100);
                        setFormData({ ...formData, email: value });
                      }}
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter email address"
                      maxLength={100}
                    />
                  </div>
                </div>
              </div>

              {/* Staff Assignment: location required except for Tier 1 / 2 staff */}
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Staff Assignment</h3>
                <div style={styles.row}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiShield style={styles.inputIcon} /> Tier Level *
                    </label>
                    <select
                      value={formData.tierLevel}
                      onChange={(e) =>
                        setFormData({ ...formData, tierLevel: e.target.value, locationId: "" })
                      }
                      style={styles.input}
                      disabled={loading}
                      required
                    >
                        <option value="">Select Tier</option>
                        {!isRestrictedTierEditor && (
                          <option value="1">Tier 1 - Company Admin</option>
                        )}
                        {editingId && !isRestrictedTierEditor && isTier1A && (
                          <option value="11">Tier 1A - Approver</option>
                        )}
                        {editingId && !isRestrictedTierEditor && !isTier1A && formData.tierLevel === "11" && (
                          <option value="11" disabled>
                            Tier 1A - Approver
                          </option>
                        )}
                        {STAFF_TIER_ROLE_OPTIONS.filter(
                          (o) => !allowedMainTierValues || allowedMainTierValues.has(o.value)
                        ).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                        {editingId &&
                          isRestrictedTierEditor &&
                          formData.tierLevel &&
                          allowedMainTierValues &&
                          !allowedMainTierValues.has(String(formData.tierLevel)) && (
                            <option value={String(formData.tierLevel)} disabled>
                              {String(formData.tierLevel) === "1"
                                ? "Tier 1 - Company Admin"
                                : String(formData.tierLevel) === "11"
                                  ? "Tier 1A - Approver"
                                  : STAFF_TIER_ROLE_OPTIONS.find(
                                      (o) => o.value === String(formData.tierLevel)
                                    )?.label || `Tier ${formData.tierLevel}`}
                            </option>
                          )}
                      </select>
                    {editingId && !isTier1A && (
                      <p style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "0.35rem", marginBottom: 0 }}>
                        Location and expertise updates apply immediately. Tier, wage, and other profile changes are submitted for Tier 1A approval.
                      </p>
                    )}
                  </div>
                  <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiMapPin style={styles.inputIcon} />{" "}
                        {isWarehouseStaffTier(formData.tierLevel)
                          ? "Warehouse Location *"
                          : isStaffTierWithOptionalLocation(formData.tierLevel)
                            ? "Location (optional)"
                            : "Location *"}
                      </label>
                      <select
                        value={formData.locationId}
                        onChange={(e) =>
                          setFormData({ ...formData, locationId: e.target.value })
                        }
                        style={styles.input}
                        disabled={loading || !userCompanyId || !formData.tierLevel}
                        required={!isStaffTierWithOptionalLocation(formData.tierLevel)}
                      >
                        <option value="">
                          {isWarehouseStaffTier(formData.tierLevel)
                            ? "Select Warehouse"
                            : isStaffTierWithOptionalLocation(formData.tierLevel)
                              ? "No location (optional)"
                              : "Select Location"}
                        </option>
                        {locations
                          .filter(loc => {
                            if (userCompanyId && String(loc.company_id) !== String(userCompanyId)) {
                              return false;
                            }
                            // Tier 6 (warehouse roles) — show only warehouse locations
                            if (isWarehouseStaffTier(formData.tierLevel)) {
                              return loc.is_warehouse === true;
                            }
                            // All other tiers (including Tier 7 Command Station) — show branch locations
                            return loc.is_warehouse !== true;
                          })
                          .map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.name} {loc.branch_code ? `(${loc.branch_code})` : ""} {loc.is_warehouse ? "(Warehouse)" : ""} {loc.is_franchise ? "(Franchise)" : ""}
                            </option>
                          ))}
                      </select>
                      {isWarehouseStaffTier(formData.tierLevel) && locations.filter(loc => loc.is_warehouse === true).length === 0 && (
                        <p style={{ fontSize: "0.75rem", color: "#f59e0b", marginTop: "0.25rem" }}>
                          No warehouse locations found. Please create a warehouse location first.
                        </p>
                      )}
                    </div>

                    {/* Franchise Staff Toggle - shown when a franchise location is selected */}
                    {formData.locationId && locations.find(l => String(l.id) === String(formData.locationId))?.is_franchise && (
                      <div style={styles.inputGroup}>
                        <label style={{
                          ...styles.label,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          cursor: 'pointer',
                          color: '#7C3AED'
                        }}>
                          <input
                            type="checkbox"
                            checked={formData.isFranchiseStaff || false}
                            onChange={(e) => setFormData({ ...formData, isFranchiseStaff: e.target.checked })}
                            style={{ width: '16px', height: '16px', accentColor: '#7C3AED' }}
                          />
                          <FiShield style={styles.inputIcon} />
                          Franchise Staff (Scoped to franchise location only)
                        </label>
                        <p style={{ fontSize: "0.7rem", color: "#9ca3af", marginTop: "0.25rem", lineHeight: 1.4 }}>
                          When enabled, this staff member will only see data from their franchise location, regardless of their tier level. A Franchise T1 operates like a location-scoped admin.
                        </p>
                      </div>
                    )}

                    {!userCompanyId && (
                      <div style={styles.inputGroup}>
                        <p style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
                          Company information not found
                        </p>
                      </div>
                    )}
                </div>
              </div>

              {/* Account */}
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Account Settings</h3>
                <div style={styles.row}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiDollarSign style={styles.inputIcon} />
                      {editingId ? "New Password (leave blank to keep current)" : "Password *"}
                    </label>
                    <div style={styles.passwordContainer}>
                      <input
                        key={`staff-password-${editingId ?? "new"}`}
                        type={showPassword ? "text" : "password"}
                        name="staff-new-password"
                        autoComplete="new-password"
                        value={formData.password}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 128);
                          setFormData({ ...formData, password: value });
                        }}
                        onFocus={(e) => {
                          if (editingId) e.target.readOnly = false;
                        }}
                        readOnly={Boolean(editingId)}
                        style={{ ...styles.input, border: "none", padding: 0 }}
                        disabled={loading}
                        required={!editingId}
                        placeholder={editingId ? "Enter new password" : "Enter password (min 6 characters)"}
                        maxLength={128}
                        minLength={!editingId ? 6 : 0}
                      />
                      <button
                        type="button"
                        style={styles.passwordToggle}
                        onClick={() => setShowPassword(!showPassword)}
                        disabled={loading}
                      >
                        {showPassword ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </div>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiDollarSign style={styles.inputIcon} />
                      {editingId ? "Confirm New Password" : "Confirm Password *"}
                    </label>
                    <div style={styles.passwordContainer}>
                      <input
                        key={`staff-confirm-password-${editingId ?? "new"}`}
                        type={showConfirmPassword ? "text" : "password"}
                        name="staff-confirm-password"
                        autoComplete="new-password"
                        value={formData.confirmPassword}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 128);
                          setFormData({ ...formData, confirmPassword: value });
                        }}
                        onFocus={(e) => {
                          if (editingId) e.target.readOnly = false;
                        }}
                        readOnly={Boolean(editingId)}
                        style={{ ...styles.input, border: "none", padding: 0 }}
                        disabled={loading}
                        required={!editingId}
                        placeholder={editingId ? "Confirm new password" : "Confirm password"}
                        maxLength={128}
                        minLength={!editingId ? 6 : 0}
                      />
                      <button
                        type="button"
                        style={styles.passwordToggle}
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        disabled={loading}
                      >
                        {showConfirmPassword ? <FiEyeOff /> : <FiEye />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Compensation & Services — hidden for Tier 7 (Command Station) */}
              {!isCommandStationTier(formData.tierLevel) && (
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Compensation & Services</h3>
                {lockWageFields ? (
                  <p style={{ fontSize: "0.72rem", color: "#64748b", marginBottom: "0.5rem", marginTop: 0, display: "flex", alignItems: "center", gap: 6 }}>
                    <FiLock size={12} />
                    {hideCompensationForTier3
                      ? "Confidential — these fields are disabled and cannot be viewed or changed by Tier 3"
                      : isTier2StaffUser
                        ? "Confidential — salary for Tier 1 / 1A / same-tier (2) is hidden from Tier 2"
                        : "Confidential — salary for other Tier 1 / 1A staff is hidden"}
                  </p>
                ) : (
                  editingId && !isTier1A && (
                    <p style={{ fontSize: "0.72rem", color: "#64748b", marginBottom: "0.5rem", marginTop: 0 }}>
                      Wage type, rate, attendance-based monthly pay, and allotted days off changes require Tier 1A approval (same as other profile updates).
                    </p>
                  )
                )}
                <div style={styles.row}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiDollarSign style={styles.inputIcon} /> Wage Type
                    </label>
                    <select
                      value={lockWageFields ? "" : formData.wageType}
                      onChange={(e) => {
                        if (lockWageFields) return;
                        const v = e.target.value;
                        setFormData({
                          ...formData,
                          wageType: v,
                          ...(isMonthlyWage(v)
                            ? {}
                            : {
                                monthlyApplyAttendanceSalary: false,
                                monthlyAllottedDaysOff: "0",
                              }),
                        });
                      }}
                      style={{
                        ...styles.input,
                        ...(lockWageFields ? styles.inputDisabled : {}),
                      }}
                      disabled={loading || lockWageFields}
                      tabIndex={lockWageFields ? -1 : undefined}
                      aria-disabled={lockWageFields ? "true" : undefined}
                    >
                      {lockWageFields ? (
                        <option value="">Confidential</option>
                      ) : (
                        <>
                          <option value="Monthly">Monthly</option>
                          <option value="Per Day">Per Day</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiDollarSign style={styles.inputIcon} /> Wage Rate{lockWageFields ? "" : " *"}
                    </label>
                    <input
                      type={lockWageFields ? "text" : "number"}
                      required={!lockWageFields}
                      value={lockWageFields ? "••••••" : formData.wageRate}
                      onChange={(e) => {
                        if (lockWageFields) return;
                        const value = e.target.value;
                        if (value === '' || (parseFloat(value) >= 0 && parseFloat(value) <= 999999.99)) {
                          setFormData({ ...formData, wageRate: value });
                        }
                      }}
                      style={{
                        ...styles.input,
                        ...(lockWageFields ? styles.inputDisabledBlur : {}),
                      }}
                      disabled={loading || lockWageFields}
                      readOnly={lockWageFields}
                      placeholder={
                        isMonthlyWage(formData.wageType)
                          ? "Monthly salary amount"
                          : "Rate per working day"
                      }
                      min="0"
                      max="999999.99"
                      step="0.01"
                      tabIndex={lockWageFields ? -1 : undefined}
                      aria-disabled={lockWageFields ? "true" : undefined}
                    />
                  </div>
                </div>
                {!lockWageFields && isMonthlyWage(formData.wageType) && (
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>
                      <FiCalendar style={styles.inputIcon} /> Monthly pay vs attendance
                    </label>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "0.5rem",
                        cursor: loading ? "not-allowed" : "pointer",
                        fontWeight: 400,
                        fontSize: "0.875rem",
                        color: "#2E2E2E",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={formData.monthlyApplyAttendanceSalary}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setFormData({
                            ...formData,
                            monthlyApplyAttendanceSalary: on,
                            ...(!on ? { monthlyAllottedDaysOff: "0" } : {}),
                          });
                        }}
                        disabled={loading}
                        style={{ marginTop: "0.15rem", flexShrink: 0 }}
                      />
                      <span>
                        Adjust monthly pay for absences (use allotted days off)
                        <span
                          style={{
                            display: "block",
                            fontSize: "0.72rem",
                            color: "#64748b",
                            marginTop: "0.25rem",
                            fontWeight: 400,
                          }}
                        >
                          When unchecked, the full wage rate is paid at month end regardless of attendance.
                        </span>
                      </span>
                    </label>
                  </div>
                )}
                {!lockWageFields && isMonthlyWage(formData.wageType) && formData.monthlyApplyAttendanceSalary && (
                  <div style={styles.row}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiCalendar style={styles.inputIcon} /> Monthly allotted days off
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="31"
                        step="1"
                        value={formData.monthlyAllottedDaysOff}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === "" || /^\d+$/.test(v)) {
                            setFormData({ ...formData, monthlyAllottedDaysOff: v });
                          }
                        }}
                        style={styles.input}
                        disabled={loading}
                        placeholder="e.g. 5 — absences beyond this deduct pay"
                      />
                    </div>
                  </div>
                )}
                <div style={styles.row}>
                  <div style={{ ...styles.inputGroup, flex: "2" }}>
                    <label style={styles.label}>
                      <FiBriefcase style={styles.inputIcon} /> Services
                    </label>
                    <input
                      type="text"
                      value={formData.services.join(", ")}
                      onChange={(e) => {
                        const value = e.target.value.slice(0, 500);
                        setFormData({
                          ...formData,
                          services: value.split(",").map(s => s.trim()).filter(Boolean),
                        });
                      }}
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter services (comma separated) e.g., Tinting, Oil Change, Repairs"
                      maxLength={500}
                    />
                  </div>
                </div>
              </div>
              )}

              {/* Expertise Section — hidden for Tier 7 (Command Station) */}
              {!isCommandStationTier(formData.tierLevel) && (
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Expertise / Skills</h3>
                <div style={styles.row}>
                  <div style={{ ...styles.inputGroup, flex: "2" }}>
                    <label style={styles.label}>
                      <FiAward style={styles.inputIcon} /> Select Expertise
                    </label>
                    {expertiseList.length > 0 && (
                      <div style={{ position: "relative", marginBottom: "0.5rem" }}>
                        <FiSearch
                          size={16}
                          style={{
                            position: "absolute",
                            left: "10px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: "#9ca3af",
                            pointerEvents: "none",
                          }}
                        />
                        <input
                          type="search"
                          value={expertiseFormSearch}
                          onChange={(e) => setExpertiseFormSearch(e.target.value)}
                          placeholder="Search by name or category..."
                          style={{
                            ...styles.input,
                            paddingLeft: "2.25rem",
                            marginBottom: 0,
                          }}
                          disabled={loading}
                          autoComplete="off"
                        />
                      </div>
                    )}
                    <div
                      style={{
                        border: "1px solid #E5E5E5",
                        borderRadius: "6px",
                        background: "#f9f9f9",
                        maxHeight: "280px",
                        overflowY: "auto",
                      }}
                    >
                      {expertiseList.length === 0 ? (
                        <div style={{ padding: "0.75rem", color: "#9ca3af", fontSize: "0.875rem" }}>
                          No expertise available. Create expertise first.
                        </div>
                      ) : (
                        (() => {
                          const q = expertiseFormSearch.trim().toLowerCase();
                          const filtered = q
                            ? expertiseList.filter((exp) => {
                                const n = (exp.name || "").toLowerCase();
                                const c = (exp.category || "").toLowerCase();
                                return n.includes(q) || c.includes(q);
                              })
                            : expertiseList;
                          if (filtered.length === 0) {
                            return (
                              <div style={{ padding: "0.75rem", color: "#9ca3af", fontSize: "0.875rem" }}>
                                No expertise matches your search.
                              </div>
                            );
                          }
                          return filtered.map((exp, idx) => {
                            const expIdStr = String(exp.id);
                            const isSelected = formData.expertiseTags.some(
                              (id) => String(id) === expIdStr
                            );
                            return (
                              <button
                                key={exp.id}
                                type="button"
                                onClick={() => {
                                  setFormData({
                                    ...formData,
                                    expertiseTags: isSelected
                                      ? formData.expertiseTags.filter(
                                          (id) => String(id) !== expIdStr
                                        )
                                      : [...formData.expertiseTags, exp.id],
                                  });
                                }}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "0.5rem",
                                  width: "100%",
                                  textAlign: "left",
                                  padding: "0.5rem 0.75rem",
                                  border: "none",
                                  borderBottom:
                                    idx < filtered.length - 1 ? "1px solid #E5E5E5" : "none",
                                  background: isSelected ? "rgba(255, 122, 0, 0.12)" : "transparent",
                                  color: "#2E2E2E",
                                  fontSize: "0.875rem",
                                  fontWeight: "500",
                                  cursor: loading ? "default" : "pointer",
                                  transition: "background 0.15s",
                                }}
                                disabled={loading}
                              >
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div>{exp.name}</div>
                                  {exp.category && (
                                    <div
                                      style={{
                                        fontSize: "0.75rem",
                                        color: "#64748b",
                                        fontWeight: "400",
                                        marginTop: "2px",
                                      }}
                                    >
                                      {exp.category}
                                    </div>
                                  )}
                                </div>
                                {isSelected ? (
                                  <FiCheck size={18} color="#FF7A00" style={{ flexShrink: 0 }} />
                                ) : (
                                  <span style={{ width: 18, flexShrink: 0 }} aria-hidden />
                                )}
                              </button>
                            );
                          });
                        })()
                      )}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.5rem" }}>
                      Selected: {formData.expertiseTags.length} expertise tag(s)
                    </div>
                  </div>
                </div>
              </div>
              )}

              </div>
              <div className="crm-modal-footer">
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-cancel"
                  onClick={closeStaffForm}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={loading}
                >
                  {loading ? "Processing..." : (editingId ? "Update Employee" : "Create Employee")}
                </button>
              </div>
            </form>
            ) : (
            <div style={styles.formShell}>
              <div style={styles.formBody}>
                <input
                  ref={staffUploadInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleStaffFileUpload}
                  style={{ display: "none" }}
                />
                <div style={{ padding: "12px", border: "1px dashed #E5E5E5", borderRadius: "8px", background: "#f9fafb" }}>
                  <div style={{ display: "flex", gap: "8px", marginBottom: "10px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={downloadStaffUploadTemplate}
                      style={{
                        flex: 1,
                        minWidth: "140px",
                        padding: "8px",
                        borderRadius: "6px",
                        border: "1px solid #FF7A00",
                        background: "#fff",
                        color: "#FF7A00",
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        fontSize: "0.8rem",
                      }}
                    >
                      <FiDownload size={14} /> Download Template
                    </button>
                    <button
                      type="button"
                      onClick={() => staffUploadInputRef.current?.click()}
                      disabled={loading}
                      style={{
                        flex: 1,
                        minWidth: "140px",
                        padding: "8px",
                        borderRadius: "6px",
                        border: "none",
                        background: "#FF7A00",
                        color: "#fff",
                        fontWeight: 600,
                        cursor: loading ? "not-allowed" : "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        fontSize: "0.8rem",
                        opacity: loading ? 0.6 : 1,
                      }}
                    >
                      <FiUpload size={14} /> Upload Excel / CSV
                    </button>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "#64748b", lineHeight: 1.5 }}>
                    <strong>Required columns:</strong> First Name, Role, Phone, Email, Tier Level, Wage Rate<br />
                    <strong>Optional:</strong> Last Name, Wage Type, SIN Number, Monthly Allotted Days Off, Services, Expertise, Password (defaults to Crm@1234 if empty)<br />
                    <strong>Note:</strong> Location is not in the file — select it for each employee card below.
                  </div>
                </div>

                {bulkUploadFileName && (
                  <div
                    style={{
                      padding: "10px 12px",
                      background: "#DCFCE7",
                      borderRadius: "6px",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "13px",
                      color: "#166534",
                    }}
                  >
                    <FiFile size={16} />
                    <span>
                      <strong>{bulkUploadFileName}</strong> — {bulkStaffRows.length} row(s) loaded
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkStaffRows([]);
                        setBulkUploadFileName("");
                      }}
                      style={{ marginLeft: "auto", background: "transparent", border: "none", cursor: "pointer", color: "#166534" }}
                      aria-label="Clear uploaded file"
                    >
                      <FiX size={16} />
                    </button>
                  </div>
                )}

                {bulkStaffRows.length === 0 ? (
                  <div
                    style={{
                      padding: "32px 16px",
                      textAlign: "center",
                      color: "#64748b",
                      fontSize: "13px",
                      background: "#f9fafb",
                      borderRadius: "8px",
                      border: "2px dashed #E5E5E5",
                    }}
                  >
                    Upload a file to preview employees here. Each person appears as a card with the same fields as manual entry — assign tier and location before creating.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                    {bulkStaffRows.map((row, idx) => (
                      <BulkStaffRowCard
                        key={row.id}
                        row={row}
                        rowIndex={idx}
                        loading={loading}
                        bulkStaffTierOptions={bulkStaffTierOptions}
                        locations={locations}
                        userCompanyId={userCompanyId}
                        expertiseList={expertiseList}
                        onUpdate={updateBulkStaffRow}
                        onRemove={removeBulkStaffRow}
                        hideCompensation={hideCompensationForTier3}
                        isTier2StaffUser={isTier2StaffUser}
                        isTier1StaffUser={isTier1StaffUser}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="crm-modal-footer">
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-cancel"
                  onClick={closeStaffForm}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-primary"
                  onClick={handleBulkStaffSubmit}
                  disabled={loading || bulkStaffRows.length === 0}
                >
                  {loading
                    ? "Creating…"
                    : `Create ${bulkStaffRows.length} Employee${bulkStaffRows.length === 1 ? "" : "s"}`}
                </button>
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* Group Form Modal */}
      {showGroupForm && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={styles.modal}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingGroupId ? "Edit Group" : "Create Group"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => {
                  setShowGroupForm(false);
                  setEditingGroupId(null);
                  setGroupFormData({
                    name: "",
                    description: "",
                    expertiseId: "",
                    memberIds: [],
                  });
                  setSelectedLocationId("");
                  setLocationAssignedStaffIds(new Set());
                }}
                disabled={loading} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form style={styles.formShell} onSubmit={handleGroupFormSubmit}>
            <div style={styles.formBody}>
              {/* Group Info */}
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Group Information</h3>
                <div style={styles.row}>
                  <div style={{ ...styles.inputGroup, flex: "2" }}>
                    <label style={styles.label}>
                      <FiUsers style={styles.inputIcon} /> Group Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={groupFormData.name}
                      onChange={(e) =>
                        setGroupFormData({ ...groupFormData, name: e.target.value })
                      }
                      style={styles.input}
                      disabled={loading}
                      placeholder="Enter group name (e.g., Engine Specialists)"
                    />
                  </div>
                </div>
                <div style={styles.row}>
                  <div style={{ ...styles.inputGroup, flex: "2" }}>
                    <label style={styles.label}>
                      <FiBriefcase style={styles.inputIcon} /> Description
                    </label>
                    <textarea
                      value={groupFormData.description}
                      onChange={(e) =>
                        setGroupFormData({ ...groupFormData, description: e.target.value })
                      }
                      style={{ ...styles.input, minHeight: "80px", resize: "vertical" }}
                      disabled={loading}
                      placeholder="Enter group description (optional)"
                    />
                  </div>
                </div>
                <div style={styles.row}>
                  <div style={{ ...styles.inputGroup, flex: "2" }}>
                    <label style={styles.label}>
                      <FiBriefcase style={styles.inputIcon} /> Location *
                    </label>
                    <select
                      value={selectedLocationId}
                      onChange={(e) => {
                        const locId = e.target.value;
                        setSelectedLocationId(locId);
                        // Clear selected members when location changes
                        setGroupFormData(prev => ({ ...prev, memberIds: [] }));
                        fetchLocationAssignedStaff(locId);
                      }}
                      style={styles.input}
                      disabled={loading}
                      required
                    >
                      <option value="">Select location (required)</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} {loc.branch_code ? `(${loc.branch_code})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div style={styles.row}>
                  <div style={{ ...styles.inputGroup, flex: "2" }}>
                    <label style={styles.label}>
                      <FiAward style={styles.inputIcon} /> Primary Expertise *
                    </label>
                    <select
                      value={groupFormData.expertiseId}
                      onChange={(e) => {
                        // Clear selected members when expertise changes
                        setGroupFormData({
                          ...groupFormData,
                          expertiseId: e.target.value,
                          memberIds: []
                        });
                      }}
                      style={styles.input}
                      disabled={loading}
                      required
                    >
                      <option value="">Select expertise (required)</option>
                      {expertiseList.map((exp) => (
                        <option key={exp.id} value={exp.id}>
                          {exp.name} {exp.category && `(${exp.category})`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Staff Selection */}
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Select Staff Members *</h3>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                  gap: "0.75rem",
                  maxHeight: "400px",
                  overflowY: "auto",
                  border: "1px solid #E5E5E5",
                  borderRadius: "6px",
                  padding: "1rem",
                  background: "#f9f9f9"
                }}>
                  {(() => {
                    // Filter staff based on selected location and expertise
                    // Expertise IDs are UUIDs (strings), so compare as strings
                    const filteredStaffForGroup = (groupFormData.expertiseId && selectedLocationId)
                      ? staff.filter(s => {
                        const memberExpertise = s.expertise_tags || [];
                        const selectedExpertiseId = String(groupFormData.expertiseId);
                        // Compare as strings to handle UUIDs properly
                        const hasExpertise = memberExpertise.some(expId =>
                          String(expId) === selectedExpertiseId
                        );
                        // Include staff whose location_id matches OR who are assigned to
                        // this location via location_staff_assignments table
                        const inLocation =
                          String(s.location_id ?? "") === String(selectedLocationId) ||
                          locationAssignedStaffIds.has(String(s.id));
                        return hasExpertise && inLocation;
                      })
                      : [];

                    if (!selectedLocationId || !groupFormData.expertiseId) {
                      return (
                        <div style={{
                          gridColumn: "1 / -1",
                          color: "#9ca3af",
                          fontSize: "0.875rem",
                          textAlign: "center",
                          padding: "2rem"
                        }}>
                          {(!selectedLocationId && !groupFormData.expertiseId) && 'Please select a location and expertise to see available staff.'}
                          {(selectedLocationId && !groupFormData.expertiseId) && 'Please select an expertise to see available staff.'}
                          {(!selectedLocationId && groupFormData.expertiseId) && 'Please select a location to see available staff.'}
                        </div>
                      );
                    }

                    // Get all staff IDs that are already in other groups (excluding current group being edited)
                    const allAllocatedStaffIds = new Set();
                    groups.forEach((group) => {
                      if (group.id !== editingGroupId && group.memberIds) {
                        group.memberIds.forEach((id) => allAllocatedStaffIds.add(String(id)));
                      }
                    });

                    // Separate available and already-allocated staff
                    const availableStaff = filteredStaffForGroup.filter(
                      (s) => !allAllocatedStaffIds.has(String(s.id))
                    );
                    const allocatedStaff = filteredStaffForGroup.filter((s) =>
                      allAllocatedStaffIds.has(String(s.id))
                    );

                    // Combine: available first, then allocated at the end
                    const sortedStaff = [...availableStaff, ...allocatedStaff];

                    if (sortedStaff.length === 0) {
                      return (
                        <div style={{
                          gridColumn: "1 / -1",
                          color: "#9ca3af",
                          fontSize: "0.875rem",
                          textAlign: "center",
                          padding: "2rem"
                        }}>
                          No staff available with the selected expertise at this location.
                        </div>
                      );
                    }

                    return sortedStaff.map((s) => {
                      const isInactiveStaff = isStaffEmploymentInactive(s);
                      const isAlreadyAllocated = allAllocatedStaffIds.has(String(s.id));
                      const isSelected = groupFormData.memberIds.some((id) =>
                        staffIdEq(id, s.id)
                      );
                      const isTransferMember = transferMemberIds.some((t) => staffIdEq(t.staffId, s.id));
                      const memberExpertise = s.expertise_tags || [];
                      const selectedExpertiseId = String(groupFormData.expertiseId);
                      // Compare as strings to handle UUIDs properly
                      const matchingExpertise = memberExpertise.some(expId =>
                        String(expId) === selectedExpertiseId
                      );
                      // Find which group this staff is in (for allocated staff)
                      const allocatedGroup = isAlreadyAllocated ? groups.find(
                        (group) =>
                          group.id !== editingGroupId &&
                          group.memberIds &&
                          group.memberIds.some((id) => staffIdEq(id, s.id))
                      ) : null;

                      return (
                        <div
                          key={s.id}
                          onClick={() => {
                            if (isInactiveStaff && !isSelected) return;
                            toggleGroupMember(s.id);
                          }}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            padding: "0.75rem",
                            borderRadius: "6px",
                            border: `2px ${isAlreadyAllocated && !isSelected ? "dashed" : "solid"} ${isSelected ? "#FF7A00" : (isInactiveStaff ? "#9CA3AF" : (isAlreadyAllocated ? "#f59e0b" : "#E5E5E5"))}`,
                            background: isSelected ? "#FFF5EB" : (isInactiveStaff ? "#F3F4F6" : (isAlreadyAllocated ? "#fffbeb" : "white")),
                            cursor: isInactiveStaff && !isSelected ? "not-allowed" : "pointer",
                            transition: "all 0.2s",
                            position: "relative",
                            minHeight: "120px",
                            justifyContent: "center",
                            opacity: isInactiveStaff && !isSelected ? 0.65 : 1,
                          }}
                        >
                          <div style={{
                            position: "absolute",
                            top: "6px",
                            right: "6px",
                            width: "20px",
                            height: "20px",
                            borderRadius: "4px",
                            border: `2px solid ${isSelected ? "#FF7A00" : (isAlreadyAllocated ? "#f59e0b" : "#cbd5e1")}`,
                            background: isSelected ? "#FF7A00" : "white",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "white",
                            fontSize: "12px",
                            fontWeight: "bold"
                          }}>
                            {isSelected && "✓"}
                          </div>
                          {isAlreadyAllocated && !isSelected && (
                            <div style={{
                              position: "absolute",
                              top: "6px",
                              left: "6px",
                              background: "#f59e0b",
                              color: "white",
                              fontSize: "9px",
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: "4px",
                              textTransform: "uppercase"
                            }}>
                              Transfer
                            </div>
                          )}
                          {isTransferMember && isSelected && (
                            <div style={{
                              position: "absolute",
                              top: "6px",
                              left: "6px",
                              background: "#22c55e",
                              color: "white",
                              fontSize: "9px",
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: "4px",
                              textTransform: "uppercase"
                            }}>
                              Moving
                            </div>
                          )}
                          <div style={{
                            width: "48px",
                            height: "48px",
                            borderRadius: "4px",
                            background: isAlreadyAllocated ? "#9ca3af" : "#f9f9f9",
                            color: isAlreadyAllocated ? "#fff" : "#2E2E2E",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            fontSize: "18px",
                            marginBottom: "8px",
                            border: "1px solid #E5E5E5"
                          }}>
                            {(s.first_name || "U").charAt(0).toUpperCase()}
                          </div>
                          <div style={{
                            textAlign: "center",
                            width: "100%"
                          }}>
                            <div style={{
                              fontWeight: 600,
                              color: isAlreadyAllocated ? "#6b7280" : "#1A1A1A",
                              fontSize: "13px",
                              marginBottom: "4px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap"
                            }}>
                              {s.first_name} {s.last_name}
                            </div>
                            <div style={{
                              fontSize: "11px",
                              color: "#4B4B4B",
                              marginBottom: matchingExpertise ? "4px" : "0"
                            }}>
                              {s.role}
                            </div>
                            {isInactiveStaff && (
                              <div style={{
                                fontSize: "10px",
                                color: "#6B7280",
                                fontWeight: 700,
                                marginTop: "4px",
                                textTransform: "uppercase"
                              }}>
                                Inactive
                              </div>
                            )}
                            {matchingExpertise && !isAlreadyAllocated && !isInactiveStaff && (
                              <div style={{
                                fontSize: "10px",
                                color: "#FF7A00",
                                fontWeight: 600,
                                marginTop: "4px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px"
                              }}>
                                <span>✓</span> Match
                              </div>
                            )}
                            {isAlreadyAllocated && !isSelected && (
                              <div style={{
                                fontSize: "10px",
                                color: "#f59e0b",
                                fontWeight: 600,
                                marginTop: "4px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px",
                                flexDirection: "column"
                              }}>
                                <span>In: {allocatedGroup?.name || 'Another group'}</span>
                                <span style={{ fontSize: "9px", color: "#9ca3af" }}>Click to transfer</span>
                              </div>
                            )}
                            {isTransferMember && isSelected && (
                              <div style={{
                                fontSize: "10px",
                                color: "#22c55e",
                                fontWeight: 600,
                                marginTop: "4px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px"
                              }}>
                                Moving from {allocatedGroup?.name || 'group'}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.5rem" }}>
                  Selected: {groupFormData.memberIds.length} staff member(s)
                </div>
              </div>

              </div>
              <div className="crm-modal-footer">
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-cancel"
                  onClick={() => {
                    setShowGroupForm(false);
                    setEditingGroupId(null);
                    setGroupFormData({
                      name: "",
                      description: "",
                      expertiseId: "",
                      memberIds: [],
                    });
                    setSelectedLocationId("");
                    setLocationAssignedStaffIds(new Set());
                  }}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={loading}
                >
                  {loading ? "Processing..." : (editingGroupId ? "Update Group" : "Create Group")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Group Details Modal */}
      {viewGroupModal && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "720px", width: "95%" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Group Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setViewGroupModal(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "1.5rem", maxHeight: "70vh", overflowY: "auto" }}>
              {(() => {
                const group = viewGroupModal.group;
                const expertise = expertiseList.find((e) => e.id === group.expertiseId);
                const currentMembers = staff.filter((s) =>
                  (group.memberIds || []).some((mid) => staffIdEq(mid, s.id))
                );
                const groupLocation = locations.find(
                  (loc) => String(loc.id) === String(group.location_id || group.locationId)
                );

                return (
                  <>
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "12px",
                      marginBottom: "20px",
                      padding: "16px",
                      background: "#f9fafb",
                      borderRadius: "8px",
                      border: "1px solid #e5e7eb",
                    }}>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Group Name</div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#1f2937", marginTop: "4px" }}>{group.name}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Expertise</div>
                        <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{expertise?.name || group.expertiseName || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Location</div>
                        <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{groupLocation?.name || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Current Members</div>
                        <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{currentMembers.length}</div>
                      </div>
                      {group.createdAt && (
                        <div>
                          <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Created</div>
                          <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{formatGroupDate(group.createdAt)}</div>
                        </div>
                      )}
                    </div>

                    {group.description && (
                      <div style={{ marginBottom: "20px" }}>
                        <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600, marginBottom: "6px" }}>Description</div>
                        <div style={{ fontSize: "14px", color: "#374151", lineHeight: 1.5 }}>{group.description}</div>
                      </div>
                    )}

                    <div style={{ marginBottom: "20px" }}>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#1f2937", marginBottom: "10px" }}>
                        Current Staff
                      </div>
                      {currentMembers.length > 0 ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                          {currentMembers.map((m) => (
                            <span
                              key={m.id}
                              style={{
                                padding: "6px 12px",
                                background: "#FFF5EB",
                                border: "1px solid #FF7A00",
                                borderRadius: "20px",
                                fontSize: "13px",
                                color: "#1f2937",
                              }}
                            >
                              {m.first_name} {m.last_name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: "13px", color: "#9ca3af" }}>No current members</div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#1f2937", marginBottom: "10px" }}>
                        Membership History
                      </div>
                      {viewGroupModal.loading ? (
                        <div style={{ padding: "24px", textAlign: "center", color: "#6b7280" }}>Loading history...</div>
                      ) : viewGroupModal.error ? (
                        <div style={{ padding: "12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "6px", color: "#dc2626", fontSize: "13px" }}>
                          {viewGroupModal.error}
                        </div>
                      ) : viewGroupModal.history.length === 0 ? (
                        <div style={{ fontSize: "13px", color: "#9ca3af", padding: "12px 0" }}>No membership history recorded yet.</div>
                      ) : (
                        <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                            <thead>
                              <tr style={{ background: "#f9fafb" }}>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb", fontWeight: 600 }}>Staff</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb", fontWeight: 600 }}>Joined</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb", fontWeight: 600 }}>Left</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb", fontWeight: 600 }}>Tenure</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb", fontWeight: 600 }}>Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {viewGroupModal.history.map((row, idx) => (
                                <tr key={`${row.staffId}-${row.joinedAt}-${idx}`} style={{ background: idx % 2 === 0 ? "#fff" : "#fafafa" }}>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>{row.staffName}</td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>{formatGroupDate(row.joinedAt)}</td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>
                                    {row.leftAt ? formatGroupDate(row.leftAt) : <span style={{ color: "#22c55e", fontWeight: 600 }}>Active</span>}
                                  </td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>
                                    {row.tenureDays != null ? `${row.tenureDays} day${row.tenureDays !== 1 ? "s" : ""}` : "—"}
                                  </td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>{formatHistoryReason(row.changeReason)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => setViewGroupModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Confirmation Modal */}
      {transferModalData && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "450px" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Transfer Staff Member</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setTransferModalData(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div className="crm-modal-body-pad">
              <p style={{ fontSize: "14px", color: "#374151", marginBottom: "1rem", marginTop: 0 }}>
                <strong>{transferModalData.staffName}</strong> is currently in{" "}
                <strong style={{ color: "#f59e0b" }}>{transferModalData.currentGroupName}</strong>.
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "1rem" }}>
                <div style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  background: transferModalData.staffOnJob ? "#fef2f2" : "#f0fdf4",
                  border: `1px solid ${transferModalData.staffOnJob ? "#fecaca" : "#bbf7d0"}`,
                }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>Staff job status</div>
                  <div style={{ fontSize: "13px", color: transferModalData.staffOnJob ? "#991b1b" : "#166534" }}>
                    {transferModalData.staffOnJob
                      ? <>In active job <strong>{transferModalData.staffJobCode || "N/A"}</strong></>
                      : "Not on any active job"}
                  </div>
                </div>
                <div style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  background: transferModalData.groupOnJob ? "#fef2f2" : "#f0fdf4",
                  border: `1px solid ${transferModalData.groupOnJob ? "#fecaca" : "#bbf7d0"}`,
                }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>Group job status (step assignment)</div>
                  <div style={{ fontSize: "13px", color: transferModalData.groupOnJob ? "#991b1b" : "#166534" }}>
                    {transferModalData.groupOnJob
                      ? <>Group assigned to active job <strong>{transferModalData.groupJobCode || "N/A"}</strong></>
                      : "Group not on any active job"}
                  </div>
                </div>
              </div>

              {transferModalData.groupOnJob ? (
                <div style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "8px",
                  padding: "1rem",
                  marginBottom: "1rem"
                }}>
                  <p style={{ fontSize: "14px", color: "#dc2626", fontWeight: 600, margin: 0 }}>
                    Cannot Transfer
                  </p>
                  <p style={{ fontSize: "13px", color: "#7f1d1d", margin: "0.5rem 0 0 0" }}>
                    This staff member's group is assigned to active job{" "}
                    <strong>{transferModalData.groupJobCode || "N/A"}</strong>.
                    They cannot be moved until the job is completed.
                  </p>
                </div>
              ) : (
                <p style={{ fontSize: "14px", color: "#6b7280", marginBottom: "1rem" }}>
                  Are you sure you want to move them to this group?
                </p>
              )}
            </div>
            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => setTransferModalData(null)}
              >
                Cancel
              </button>
              {!transferModalData.groupOnJob && (
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-primary"
                  onClick={() => {
                    setGroupFormData((prev) => ({
                      ...prev,
                      memberIds: [...prev.memberIds, transferModalData.staffId],
                    }));
                    setTransferMemberIds((prev) => [
                      ...prev,
                      {
                        staffId: transferModalData.staffId,
                        fromGroupId: transferModalData.currentGroupId
                      }
                    ]);
                    setTransferModalData(null);
                  }}
                >
                  Confirm Transfer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Staff Approval Detail Modal (Tier 1A only) */}
      {selectedApproval && isTier1A && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={styles.modal}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Staff Update Approval</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => setSelectedApproval(null)}
                disabled={approvalLoading}
                aria-label="Close"
              >
                <FiX />
              </button>
            </div>
            <div style={{ maxHeight: "70vh", overflowY: "auto", padding: "0 16px 16px" }}>
              {(() => {
                const approval = selectedApproval;
                const staff = approval.staff || {};
                const original = approval.original_data || {};
                const proposed = approval.proposed_data || {};

                const changeRows = buildStaffApprovalChangeRows(
                  original,
                  proposed,
                  approvalChangeOptions
                );

                return (
                  <div style={styles.approvalCard}>
                    <div style={styles.approvalCardHeader}>
                      <div>
                        <h3 style={styles.approvalStaffName}>
                          {staff.first_name} {staff.last_name}
                        </h3>
                        <p style={styles.approvalMeta}>
                          Requested by {approval.requested_by_name} (Tier {approval.requested_by_tier}) •{" "}
                          {new Date(approval.created_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <div style={styles.approvalChanges}>
                      <div style={styles.approvalChangeRow}>
                        <div style={styles.approvalChangeLabel}>Field</div>
                        <div style={styles.approvalChangeLabel}>Current</div>
                        <div style={styles.approvalChangeLabel}>Proposed</div>
                      </div>

                      {changeRows.length === 0 ? (
                        <div style={{ padding: "12px 0", fontSize: "13px", color: "#6B7280" }}>
                          No field changes detected for this request.
                        </div>
                      ) : (
                        changeRows.map((row) => (
                          <div key={row.field} style={styles.approvalChangeRow}>
                            <div style={styles.approvalChangeField}>{row.field}</div>
                            <div style={styles.approvalChangeValue}>{row.current}</div>
                            <div style={{ ...styles.approvalChangeValue, color: "#FF7A00", fontWeight: 600 }}>
                              {row.proposed}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div style={styles.approvalActions}>
                      <button
                        style={styles.approveButton}
                        onClick={() => handleApprove(approval.id)}
                        disabled={approvalLoading}
                      >
                        <FiCheck size={14} style={{ marginRight: "4px" }} />
                        Approve
                      </button>
                      <button
                        style={styles.rejectButton}
                        onClick={() => handleReject(approval.id)}
                        disabled={approvalLoading}
                      >
                        <FiX size={14} style={{ marginRight: "4px" }} />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={closeConfirmation}
        onConfirm={handleConfirmationAction}
        title={confirmationModal.title}
        message={confirmationModal.message}
        type={confirmationModal.type}
      >
        {confirmationModal.children}
      </ConfirmationModal>

      {/* Staff Documents Modal */}
      {docsModal.open && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "600px" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Documents - {docsModal.staffName}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setDocsModal({ open: false, staffId: null, staffName: "", staffTier: null })} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "16px", maxHeight: "60vh", overflowY: "auto" }}>
              {docsLoading ? (
                <CrmSkeleton name="tier1-staff-docs-modal" loading layout="tier1-modal-list">
                  <div style={{ minHeight: 120, width: "100%" }} />
                </CrmSkeleton>
              ) : docsAccess === "restricted" ? (
                <div style={{ textAlign: "center", padding: "24px" }}>
                  <FiShield size={40} style={{ color: "#D1D5DB", marginBottom: "12px" }} />
                  <p style={{ color: "#6B7280", fontSize: "13px", marginBottom: "16px" }}>
                    You need permission to view documents for Tier {docsModal.staffTier} staff.
                  </p>
                  <button
                    onClick={() => handleRequestAccess(docsModal.staffId)}
                    style={{ padding: "10px 20px", background: "#FF7A00", color: "white", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}
                  >
                    Request Access
                  </button>
                </div>
              ) : docsAccess === "pending" ? (
                <div style={{ textAlign: "center", padding: "24px" }}>
                  <FiClock size={40} style={{ color: "#F59E0B", marginBottom: "12px" }} />
                  <p style={{ color: "#6B7280", fontSize: "13px" }}>
                    {docsMessage || "Your access request is pending approval from Tier 1/1A"}
                  </p>
                </div>
              ) : staffDocs.length === 0 ? (
                <p style={{ textAlign: "center", color: "#6B7280", fontSize: "13px", padding: "24px" }}>
                  No documents uploaded by this staff member
                </p>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
                    <button
                      onClick={() => handleDownloadDocsZip(docsModal.staffId, docsModal.staffName)}
                      style={{ display: "flex", alignItems: "center", gap: "6px", padding: "8px 16px", background: "#FF7A00", color: "white", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}
                    >
                      <FiDownload size={14} /> Download All (ZIP)
                    </button>
                  </div>
                  {staffDocs.map((doc) => (
                    <div key={doc.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: 0 }}>
                        <div style={{ width: "32px", height: "32px", borderRadius: "6px", background: "#FFF3E6", color: "#FF7A00", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          {doc.mime_type?.startsWith("image/") ? <FiEye size={14} /> : <FiDownload size={14} />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: "13px", fontWeight: "600", color: "#1A1A1A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.original_file_name}</p>
                          <p style={{ margin: "2px 0 0 0", fontSize: "11px", color: "#6B7280" }}>
                            {doc.document_type} &bull; {(doc.file_size / 1024).toFixed(1)} KB &bull; {new Date(doc.created_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Document Access Requests Modal */}
      {showAccessRequests && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "700px" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Document Access Requests</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setShowAccessRequests(false)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "16px", maxHeight: "60vh", overflowY: "auto" }}>
              {accessRequests.length === 0 ? (
                <p style={{ textAlign: "center", color: "#6B7280", fontSize: "13px", padding: "24px" }}>No access requests</p>
              ) : (
                accessRequests.filter(r => r.status === "pending").map((req) => (
                  <div key={req.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px", background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "8px" }}>
                    <div>
                      <p style={{ margin: 0, fontSize: "13px", fontWeight: "600", color: "#1A1A1A" }}>
                        {req.requested_by_name} (Tier {req.requested_by_tier})
                      </p>
                      <p style={{ margin: "2px 0 0 0", fontSize: "12px", color: "#6B7280" }}>
                        Requesting access to: {req.target_staff_name} (Tier {req.target_staff_tier})
                      </p>
                      <p style={{ margin: "2px 0 0 0", fontSize: "11px", color: "#9CA3AF" }}>
                        {new Date(req.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        onClick={() => handleAccessRequestAction(req.id, "approved")}
                        style={{ padding: "6px 12px", background: "#10B981", color: "white", border: "none", borderRadius: "4px", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}
                      >
                        <FiCheck size={12} /> Approve
                      </button>
                      <button
                        onClick={() => handleAccessRequestAction(req.id, "rejected", "Access denied by admin")}
                        style={{ padding: "6px 12px", background: "#EF4444", color: "white", border: "none", borderRadius: "4px", fontSize: "12px", fontWeight: "600", cursor: "pointer" }}
                      >
                        <FiX size={12} /> Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
    </CrmSkeleton>
  );
}
// Updated compact styles to match Jobs page exactly
const styles = {
  container: {
    fontFamily: "'Inter', sans-serif",
    padding: "12px",
    background: "#FFFFFF",
    minHeight: "100vh",
    boxSizing: "border-box",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  },
  headerContainer: {
    background: "#FFFFFF",
    borderRadius: "8px",
    padding: "12px 16px",
    marginBottom: "12px",
    border: "1px solid #E5E5E5",
  },
  headerContent: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px"
  },
  headerText: {
    flex: 1
  },
  title: {
    color: "#1A1A1A",
    margin: 0,
    fontSize: "18px",
    fontWeight: 700,
    marginBottom: "2px",
  },
  subtitle: {
    margin: 0,
    color: "#4B4B4B",
    fontSize: "11px",
    fontWeight: 500
  },
  headerActions: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    alignItems: "center"
  },
  statsCard: {
    background: "#FFFFFF",
    padding: "12px",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    transition: "all 0.2s ease",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  statsIcon: {
    width: "32px",
    height: "32px",
    background: "#FFF5EB",
    borderRadius: "6px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  statsContent: {
    display: "flex",
    flexDirection: "column"
  },
  statsNumber: {
    fontSize: "16px",
    fontWeight: 800,
    color: "#FF7A00",
    lineHeight: 1,
    marginBottom: "2px"
  },
  statsLabel: {
    fontSize: "11px",
    color: "#4B4B4B",
    fontWeight: 600,
  },
  addButton: {
    background: "#FF7A00",
    color: "#fff",
    padding: "6px 12px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 500,
    display: "flex",
    alignItems: "center",
    gap: "4px",
    cursor: "pointer",
    fontSize: "12px",
    transition: "all 0.2s ease",
    height: "34px"
  },
  refreshButton: {
    background: "#FFFFFF",
    color: "#344054",
    padding: "6px 12px",
    borderRadius: "6px",
    border: "1px solid #D0D5DD",
    fontWeight: 500,
    display: "flex",
    alignItems: "center",
    gap: "4px",
    cursor: "pointer",
    fontSize: "12px",
    transition: "all 0.2s ease",
    height: "34px"
  },
  approvalButton: {
    background: "#FF7A00",
    color: "#fff",
    padding: "6px 12px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 500,
    display: "flex",
    alignItems: "center",
    gap: "4px",
    cursor: "pointer",
    fontSize: "12px",
    transition: "all 0.2s ease",
    height: "34px"
  },
  controls: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
    flexWrap: "wrap",
    gap: "8px"
  },
  searchContainer: {
    position: "relative",
    flex: "1",
    minWidth: "0",
    maxWidth: "400px"
  },
  searchIcon: {
    position: "absolute",
    left: "12px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "#4B4B4B",
    fontSize: "14px"
  },
  searchInput: {
    width: "100%",
    padding: "8px 8px 8px 32px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    background: "#FFFFFF",
    fontSize: "12px",
    fontWeight: 500,
    transition: "all 0.2s ease",
    outline: "none",
    height: "36px",
    boxSizing: "border-box"
  },
  staffFiltersRow: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
  },
  staffFilterSelect: {
    padding: "8px 10px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    background: "#FFFFFF",
    fontSize: "12px",
    fontWeight: 500,
    color: "#1A1A1A",
    minWidth: "132px",
    height: "36px",
    cursor: "pointer",
  },
  clearStaffFiltersBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "8px 10px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    background: "#FFFFFF",
    fontSize: "12px",
    fontWeight: 600,
    color: "#4B4B4B",
    height: "36px",
    cursor: "pointer",
  },
  tableContainer: {
    overflowX: "auto",
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    position: "relative",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: 0
  },
  tableHeader: {
    background: "#f9f9f9",
    position: "sticky",
    top: 0,
    zIndex: 1
  },
  th: {
    textAlign: "left",
    padding: "12px 16px",
    fontSize: "13px",
    color: "#4B4B4B",
    fontWeight: 600,
    borderBottom: "1px solid #E5E5E5"
  },
  tr: {
    borderBottom: "1px solid #E5E5E5",
    transition: "background 0.15s ease"
  },
  td: {
    padding: "12px 16px",
    fontSize: "13px",
    color: "#1A1A1A",
    verticalAlign: "middle"
  },
  employeeInfo: {
    display: "flex",
    alignItems: "center",
    gap: "10px"
  },
  avatar: {
    width: "36px",
    height: "36px",
    borderRadius: "4px",
    background: "#f9f9f9",
    color: "#1A1A1A",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "14px",
    border: "1px solid #E5E5E5"
  },
  name: {
    fontWeight: 600,
    fontSize: "14px",
    color: "#1A1A1A"
  },
  id: {
    fontSize: "12px",
    color: "#4B4B4B",
    marginTop: "2px"
  },
  contact: {
    display: "flex",
    flexDirection: "column"
  },
  email: {
    fontSize: "12px",
    color: "#4B4B4B",
    marginTop: "2px"
  },
  statusContainer: {
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  statusPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "4px 8px",
    borderRadius: "12px",
    fontWeight: 600,
    fontSize: "11px"
  },
  actionButtons: {
    display: "flex",
    gap: "6px"
  },
  editButton: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px 8px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  deleteButton: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px 8px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  badgeWrap: {
    display: "flex",
    flexWrap: "wrap",
    gap: "4px"
  },
  badge: {
    display: "inline-block",
    background: "#f9f9f9",
    color: "#1A1A1A",
    border: "1px solid #E0E0E0",
    padding: "2px 6px",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 500
  },
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.4)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999
  },
  modal: {
    background: "#fff",
    borderRadius: "8px",
    padding: 0,
    width: "90%",
    maxWidth: "700px",
    maxHeight: "90vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "16px"
  },
  closeBtn: {
    border: "none",
    background: "transparent",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  formShell: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    minHeight: 0,
    margin: 0,
  },
  formBody: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    padding: "20px",
  },
  formSection: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    paddingBottom: "12px",
    borderBottom: "1px solid #f1f5f9"
  },
  sectionTitle: {
    fontWeight: 600,
    fontSize: "15px",
    color: "#1A1A1A",
    marginBottom: "4px"
  },
  row: {
    display: "flex",
    gap: "12px",
    flexWrap: "wrap"
  },
  inputGroup: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    minWidth: "200px"
  },
  label: {
    fontSize: "13px",
    fontWeight: 500,
    marginBottom: "4px",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    color: "#1A1A1A"
  },
  inputIcon: {
    color: "#4B4B4B"
  },
  input: {
    padding: "8px 12px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "13px",
    width: "100%",
    boxSizing: "border-box",
    transition: "border-color 0.2s ease",
    background: "#f9f9f9",
    height: "40px"
  },
  inputDisabled: {
    background: "#F3F4F6",
    color: "#9CA3AF",
    cursor: "not-allowed",
    userSelect: "none",
    pointerEvents: "none",
  },
  inputDisabledBlur: {
    background: "#F3F4F6",
    color: "#9CA3AF",
    cursor: "not-allowed",
    userSelect: "none",
    pointerEvents: "none",
    filter: "blur(3px)",
  },
  confidentialCell: {
    color: "#9CA3AF",
    fontSize: "11px",
    fontWeight: 600,
    filter: "blur(2px)",
    userSelect: "none",
  },
  confidentialCellBlur: {
    color: "#9CA3AF",
    letterSpacing: "0.12em",
    filter: "blur(3px)",
    userSelect: "none",
  },
  passwordContainer: {
    display: "flex",
    alignItems: "center",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    padding: "2px 8px",
    background: "#f9f9f9",
    height: "40px"
  },
  passwordToggle: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    color: "#4B4B4B"
  },
  submitBtn: {
    background: "#FF7A00",
    color: "#FFFFFF",
    padding: "10px 16px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 600,
    cursor: "pointer",
    marginTop: "16px",
    fontSize: "14px"
  },
  noData: {
    padding: "40px",
    textAlign: "center",
    color: "#4B4B4B",
    fontSize: "14px"
  },
  tabs: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "12px",
    borderBottom: "1px solid #E5E5E5"
  },
  tab: {
    padding: "0.5rem 1rem",
    background: "none",
    border: "none",
    borderBottom: "2px solid transparent",
    fontWeight: 600,
    color: "#4B4B4B",
    cursor: "pointer",
    transition: "all 0.2s",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "13px"
  },
  activeTab: {
    color: "#FF7A00",
    borderBottom: "2px solid #FF7A00"
  },
  groupsContainer: {
    marginTop: "12px"
  },
  groupsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
    gap: "12px"
  },
  groupCard: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    padding: "16px",
    boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
    transition: "all 0.2s ease",
    cursor: "default"
  },
  groupCardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "12px"
  },
  groupName: {
    fontSize: "16px",
    fontWeight: 700,
    color: "#1A1A1A",
    margin: "0 0 4px 0"
  },
  groupDescription: {
    fontSize: "12px",
    color: "#4B4B4B",
    margin: 0,
    lineHeight: 1.4
  },
  groupActions: {
    display: "flex",
    gap: "6px"
  },
  groupViewBtn: {
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    padding: "6px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#2563eb",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  groupEditBtn: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  groupDeleteBtn: {
    background: "#f9f9f9",
    border: "1px solid #E5E5E5",
    padding: "6px",
    borderRadius: "4px",
    cursor: "pointer",
    color: "#4B4B4B",
    display: "flex",
    alignItems: "center",
    justifyContent: "center"
  },
  groupExpertise: {
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: "4px 8px",
    background: "#f9f9f9",
    color: "#1A1A1A",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 600,
    marginBottom: "12px",
    border: "1px solid #E0E0E0"
  },
  groupMembers: {
    borderTop: "1px solid #f1f5f9",
    paddingTop: "12px"
  },
  groupMembersHeader: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "12px",
    fontWeight: 600,
    color: "#4B4B4B",
    marginBottom: "8px"
  },
  membersList: {
    display: "flex",
    flexDirection: "column",
    gap: "6px"
  },
  memberChip: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 10px",
    background: "#f9f9f9",
    borderRadius: "4px",
    border: "1px solid #E5E5E5"
  },
  memberAvatar: {
    width: "28px",
    height: "28px",
    borderRadius: "4px",
    background: "#f9f9f9",
    color: "#1A1A1A",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "12px",
    flexShrink: 0,
    border: "1px solid #E5E5E5"
  },
  memberName: {
    fontSize: "13px",
    fontWeight: 500,
    color: "#1A1A1A"
  },
  approvalCard: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    padding: "16px",
    marginBottom: "0"
  },
  approvalsTabContent: {
    padding: "0 16px 24px"
  },
  approvalsCardGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
    gap: "12px"
  },
  approvalSummaryCard: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    padding: "16px",
    textAlign: "left",
    cursor: "pointer",
    transition: "all 0.2s ease",
    display: "flex",
    flexDirection: "column",
    gap: "8px"
  },
  approvalSummaryCardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "8px"
  },
  approvalPendingBadge: {
    fontSize: "11px",
    fontWeight: 600,
    padding: "2px 8px",
    borderRadius: "12px",
    background: "#FEF3C7",
    color: "#92400E",
    flexShrink: 0
  },
  approvalSummaryFields: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px"
  },
  approvalSummaryFieldPill: {
    fontSize: "11px",
    fontWeight: 500,
    padding: "3px 8px",
    borderRadius: "4px",
    background: "#FFF3E6",
    color: "#FF7A00",
    border: "1px solid #FFD4A8"
  },
  approvalSummaryHint: {
    fontSize: "12px",
    color: "#6B7280",
    margin: 0,
    marginTop: "4px"
  },
  approvalsTabBadge: {
    marginLeft: "6px",
    fontSize: "11px",
    fontWeight: 700,
    padding: "1px 6px",
    borderRadius: "10px",
    background: "#FF7A00",
    color: "#FFFFFF",
    lineHeight: "1.4"
  },
  approvalCardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "12px",
    paddingBottom: "12px",
    borderBottom: "1px solid #f1f5f9"
  },
  approvalStaffName: {
    fontSize: "16px",
    fontWeight: 700,
    color: "#1A1A1A",
    margin: "0 0 4px 0"
  },
  approvalMeta: {
    fontSize: "12px",
    color: "#4B4B4B",
    margin: 0
  },
  approvalChanges: {
    marginBottom: "12px"
  },
  approvalChangeRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    gap: "12px",
    padding: "8px 0",
    borderBottom: "1px solid #f1f5f9"
  },
  approvalChangeLabel: {
    fontSize: "12px",
    fontWeight: 600,
    color: "#4B4B4B",
    textTransform: "uppercase"
  },
  approvalChangeField: {
    fontSize: "13px",
    fontWeight: 600,
    color: "#1A1A1A"
  },
  approvalChangeValue: {
    fontSize: "13px",
    color: "#4B4B4B"
  },
  approvalActions: {
    display: "flex",
    gap: "8px",
    justifyContent: "flex-end",
    paddingTop: "12px",
    borderTop: "1px solid #f1f5f9"
  },
  approveButton: {
    background: "#15803D",
    color: "#FFFFFF",
    padding: "8px 16px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: "13px",
    display: "flex",
    alignItems: "center",
    gap: "4px",
    transition: "all 0.2s ease"
  },
  rejectButton: {
    background: "#dc2626",
    color: "#FFFFFF",
    padding: "8px 16px",
    borderRadius: "6px",
    border: "none",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: "13px",
    display: "flex",
    alignItems: "center",
    gap: "4px",
    transition: "all 0.2s ease"
  },
};

// Apply invisible scrollbars globally
const globalStyles = `
  ::-webkit-scrollbar {
    display: none;
  }
  * {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
`;

// Inject global styles
const styleSheet = document.createElement("style");
styleSheet.innerText = globalStyles;
document.head.appendChild(styleSheet);
document.head.appendChild(styleSheet);