import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiAlertTriangle,
  FiCalendar,
  FiCheck,
  FiChevronDown,
  FiChevronRight,
  FiClock,
  FiCopy,
  FiDownload,
  FiMail,
  FiMapPin,
  FiMoreVertical,
  FiSearch,
  FiSlash,
  FiUser,
} from "react-icons/fi";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { getApiPrefix } from "../../utils/apiPrefix";
import api from "../../services/api";
import { showError, showSuccess } from "./NotificationContainer";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "./TablePagination";
import {
  staffStickyTh,
  staffTableLayout,
  staffTableScrollWrap,
  staffTableSurface,
  staffTdFixed,
} from "./staffTableUi";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { isStaffEmploymentInactive } from "../../utils/staffEmploymentStatus";
import FloatingSelectMenu, { useDismissFloatingMenu } from "./FloatingSelectMenu";

const ACCENT = "#FF7A00";
const POPULAR_TIMES = ["09:00", "09:30", "10:00", "18:00", "18:30"];
const DEFAULT_CHECK_IN = "09:00";
const DEFAULT_CHECK_OUT = "18:00";
const DEFAULT_GRACE = 15;
const LOOKBACK_DAYS = 60;

function toDateInputValue(d) {
  const x = d instanceof Date ? d : new Date(d);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, "0");
  const day = String(x.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getNextDayDate() {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return toDateInputValue(d);
}

function formatDayLabel(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function sliceTime(t) {
  if (!t) return "";
  return String(t).slice(0, 5);
}

function normalizeTimeForApi(t) {
  if (!t) return null;
  const s = String(t).slice(0, 5);
  return s.length === 5 ? `${s}:00` : s;
}

function formatDisplayTime(t) {
  const s = sliceTime(t);
  if (!s) return "—";
  const [hh, mm] = s.split(":").map(Number);
  if (Number.isNaN(hh)) return s;
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 || 12;
  return `${String(h12).padStart(2, "0")}:${String(mm || 0).padStart(2, "0")} ${ampm}`;
}

function locName(locations, id) {
  if (!id) return "";
  const loc = locations.find((l) => String(l.id) === String(id));
  return loc?.name || loc?.branch_code || "";
}

function isWeekend(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  const day = d.getDay();
  return day === 0 || day === 6;
}

function enumerateDates(start, end, includeWeeklyOff) {
  if (!start) return [];
  const out = [];
  const s = new Date(`${start}T12:00:00`);
  const e = new Date(`${(end || start)}T12:00:00`);
  for (let d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) {
    const iso = toDateInputValue(d);
    if (!includeWeeklyOff && isWeekend(iso)) continue;
    out.push(iso);
  }
  return out;
}

function lookbackDate(fromDateStr, days) {
  const d = new Date(`${fromDateStr}T12:00:00`);
  d.setDate(d.getDate() - days);
  return toDateInputValue(d);
}

function staffInitials(s) {
  const a = (s?.first_name || "").charAt(0);
  const b = (s?.last_name || "").charAt(0);
  return `${a}${b}`.toUpperCase() || "?";
}

function isOnLeave(staff) {
  return String(staff?.status || "").toLowerCase() === "on_leave";
}

function draftKey(staffId) {
  return String(staffId);
}

/** Tiers allowed to edit/publish schedules: 1, 1A (11), 2. Tier 3+ is view-only. */
function viewerCanEditSchedule() {
  try {
    const user = JSON.parse(localStorage.getItem("userData") || "{}");
    const tier = Number(user.tier_level ?? user.tierLevel ?? 0);
    return [1, 2, 11].includes(tier);
  } catch {
    return false;
  }
}

// `carried` supplies the effective time/location/grace (may come from a prior
// day so the schedule persists until edited). `exact` is the row for the target
// day itself — only its id is used, so saving never overwrites a prior day's row.
function buildBaselineFromSchedule(carried, staff, exact) {
  return {
    scheduleId: exact?.id || null,
    location_id: carried?.location_id != null ? String(carried.location_id) : staff?.location_id != null ? String(staff.location_id) : "",
    check_in_time: sliceTime(carried?.check_in_time) || "",
    check_out_time: sliceTime(carried?.check_out_time) || "",
    grace_period_minutes: carried?.grace_period_minutes ?? DEFAULT_GRACE,
  };
}

function isDirty(draft) {
  if (!draft) return false;
  const b = draft.baseline || {};
  return (
    String(draft.location_id || "") !== String(b.location_id || "") ||
    String(draft.check_in_time || "") !== String(b.check_in_time || "") ||
    String(draft.check_out_time || "") !== String(b.check_out_time || "") ||
    Number(draft.grace_period_minutes || 0) !== Number(b.grace_period_minutes || 0) ||
    Boolean(draft.cleared) !== Boolean(b.cleared)
  );
}

function hasConflict(draft) {
  const a = sliceTime(draft?.check_in_time);
  const b = sliceTime(draft?.check_out_time);
  if (!a || !b) return false;
  return b <= a;
}

function rowStatus(draft, staff) {
  if (isOnLeave(staff)) return "on_leave";
  if (hasConflict(draft)) return "conflict";
  if (isDirty(draft)) return "updated";
  const hasTimes = Boolean(sliceTime(draft?.check_in_time));
  if (!hasTimes && !draft?.scheduleId) return "not_scheduled";
  return "no_changes";
}

function StatusBadge({ status }) {
  const map = {
    updated: { color: "#15803D", bg: "#ECFDF5", label: "Updated", Icon: FiCheck },
    no_changes: { color: "#6B7280", bg: "#F3F4F6", label: "No changes", Icon: FiClock },
    conflict: { color: "#DC2626", bg: "#FEF2F2", label: "Conflict", Icon: FiAlertTriangle },
    not_scheduled: { color: "#C2410C", bg: "#FFF7ED", label: "Not Scheduled", Icon: FiSlash },
    on_leave: { color: "#7C3AED", bg: "#F5F3FF", label: "On Leave", Icon: FiCalendar },
  };
  const cfg = map[status] || map.no_changes;
  const Icon = cfg.Icon;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontSize: 11,
        fontWeight: 600,
        color: cfg.color,
        background: cfg.bg,
        border: `1px solid ${cfg.color}33`,
        borderRadius: 999,
        padding: "3px 8px",
        whiteSpace: "nowrap",
      }}
    >
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

function TimeField({ value, onChange, disabled, onPickPopular }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  useDismissFloatingMenu(open, setOpen, anchorRef, menuRef);

  return (
    <div style={{ minWidth: 118 }}>
      <div
        ref={anchorRef}
        style={styles.timeWrap}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
      >
        <FiClock size={12} style={{ color: "#0369A1", flexShrink: 0 }} />
        <input
          type="time"
          value={value || ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => !disabled && setOpen(true)}
          style={styles.timeInput}
        />
      </div>
      <FloatingSelectMenu
        open={open && !disabled}
        anchorRef={anchorRef}
        menuRef={menuRef}
        minWidth={200}
        maxHeight={280}
        zIndex={10050}
      >
        <div style={{ padding: 6 }}>
          <div style={styles.timeMenuLabel}>Popular Times</div>
          {POPULAR_TIMES.map((t) => (
            <button
              key={t}
              type="button"
              style={{
                ...styles.timeMenuItem,
                ...(value === t ? styles.timeMenuItemActive : {}),
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(t);
                setOpen(false);
              }}
            >
              {formatDisplayTime(t)}
            </button>
          ))}
          {onPickPopular && (
            <>
              <div style={{ ...styles.timeMenuLabel, marginTop: 6 }}>Quick Options</div>
              <button
                type="button"
                style={styles.timeMenuItem}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPickPopular("current");
                  setOpen(false);
                }}
              >
                Same as current schedule
              </button>
              <button
                type="button"
                style={styles.timeMenuItem}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPickPopular("default");
                  setOpen(false);
                }}
              >
                Use employee default
              </button>
            </>
          )}
        </div>
      </FloatingSelectMenu>
    </div>
  );
}

function RowActionsMenu({ disabled, onAction }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  useDismissFloatingMenu(open, setOpen, anchorRef, menuRef);

  const run = (action) => {
    setOpen(false);
    onAction(action);
  };

  return (
    <div style={{ display: "flex", justifyContent: "flex-end", paddingRight: 4 }}>
      <button
        ref={anchorRef}
        type="button"
        style={styles.iconBtn}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-label="Row actions"
        aria-expanded={open}
      >
        <FiMoreVertical size={16} />
      </button>
      <FloatingSelectMenu
        open={open && !disabled}
        anchorRef={anchorRef}
        menuRef={menuRef}
        minWidth={220}
        maxHeight={280}
        align="end"
        zIndex={10050}
      >
        <div style={{ padding: 4 }}>
          <button type="button" style={styles.rowMenuItem} onClick={() => run("copy_to_selected")}>
            <FiCopy size={13} /> Copy schedule to selected
          </button>
          <button type="button" style={styles.rowMenuItem} onClick={() => run("use_default")}>
            <FiClock size={13} /> Use default schedule
          </button>
          <button type="button" style={styles.rowMenuItem} onClick={() => run("clear")}>
            <FiSlash size={13} /> Clear schedule
          </button>
          <button type="button" style={styles.rowMenuItem} onClick={() => run("view_current")}>
            <FiUser size={13} /> View current schedule
          </button>
        </div>
      </FloatingSelectMenu>
    </div>
  );
}

export default function ManageScheduleTab({ staff = [], locations = [] }) {
  const scheduleApiBase = getApiPrefix() === "tier3" ? "staff-schedules" : "schedule";
  const canEdit = useMemo(() => viewerCanEditSchedule(), []);

  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dateMode, setDateMode] = useState("next_day"); // next_day | range
  const [nextDay, setNextDay] = useState(getNextDayDate);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [includeWeeklyOff, setIncludeWeeklyOff] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterLocation, setFilterLocation] = useState("");
  const [filterRole, setFilterRole] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [drafts, setDrafts] = useState({});
  const [selected, setSelected] = useState(() => new Set());
  const [bulkLocation, setBulkLocation] = useState("");
  const [bulkCheckIn, setBulkCheckIn] = useState("");
  const [bulkCheckOut, setBulkCheckOut] = useState("");
  const [page, setPage] = useState(1);
  const [draftEpoch, setDraftEpoch] = useState(0);
  /** Location group keys that are expanded (staff rows visible). Expanded by default. */
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());
  /** Groups the user explicitly collapsed — stay closed until they re-open them. */
  const collapsedGroupsRef = useRef(new Set());

  const schedulableStaff = useMemo(
    () =>
      (staff || []).filter(
        (s) => [3, 4, 5, 8].includes(Number(s.tier_level)) && !isStaffEmploymentInactive(s)
      ),
    [staff]
  );

  const roles = useMemo(() => {
    const set = new Set();
    schedulableStaff.forEach((s) => {
      if (s.role) set.add(s.role);
    });
    return Array.from(set).sort();
  }, [schedulableStaff]);

  const activeDates = useMemo(() => {
    if (dateMode === "next_day") return enumerateDates(nextDay, nextDay, true);
    if (!rangeStart) return [];
    return enumerateDates(rangeStart, rangeEnd || rangeStart, includeWeeklyOff);
  }, [dateMode, nextDay, rangeStart, rangeEnd, includeWeeklyOff]);

  const primaryDate = activeDates[0] || nextDay;

  const fetchWindow = useMemo(() => {
    // Look back far enough to find each staff's most recent schedule so it can
    // carry forward to the target day when no explicit row exists yet.
    if (dateMode === "next_day") {
      return { start: lookbackDate(nextDay, LOOKBACK_DAYS), end: nextDay };
    }
    if (!rangeStart) return { start: "", end: "" };
    return { start: lookbackDate(rangeStart, LOOKBACK_DAYS), end: rangeEnd || rangeStart };
  }, [dateMode, nextDay, rangeStart, rangeEnd]);

  const fetchSchedules = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (fetchWindow.start) params.start_date = fetchWindow.start;
      if (fetchWindow.end) params.end_date = fetchWindow.end;
      // Persist carried-forward times as real rows for the day being managed,
      // so Publish and the table both see the same schedules.
      // View-only tiers must not materialize rows.
      if (canEdit && primaryDate) params.ensure_date = primaryDate;
      const res = await api.get(`/${getApiPrefix()}/${scheduleApiBase}`, { params });
      if (res.data.success) {
        setSchedules(res.data.schedules || []);
      }
    } catch (err) {
      console.error("Fetch schedules error:", err);
      showError("Error", "Failed to fetch schedules. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [fetchWindow.start, fetchWindow.end, scheduleApiBase, primaryDate, canEdit]);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const scheduleByStaffDate = useMemo(() => {
    const map = new Map();
    (schedules || []).forEach((sch) => {
      const d = String(sch.schedule_date || "").slice(0, 10);
      map.set(`${sch.staff_id}_${d}`, sch);
    });
    return map;
  }, [schedules]);

  // Most recent schedule per staff on-or-before the target day. Used so a time
  // assigned once keeps applying to future days until someone edits it.
  const carryForwardByStaff = useMemo(() => {
    const map = new Map();
    (schedules || []).forEach((sch) => {
      const d = String(sch.schedule_date || "").slice(0, 10);
      if (!d || d > primaryDate) return;
      const sid = String(sch.staff_id);
      const cur = map.get(sid);
      if (!cur || d > String(cur.schedule_date || "").slice(0, 10)) {
        map.set(sid, sch);
      }
    });
    return map;
  }, [schedules, primaryDate]);

  // Rebuild drafts when staff / schedules / primary date change (preserve dirty rows unless epoch bumped)
  useEffect(() => {
    setDrafts((prev) => {
      const next = {};
      schedulableStaff.forEach((s) => {
        const key = draftKey(s.id);
        const existingDraft = prev[key];
        if (existingDraft && isDirty(existingDraft) && draftEpoch === existingDraft._epoch) {
          next[key] = existingDraft;
          return;
        }
        const exact = scheduleByStaffDate.get(`${s.id}_${primaryDate}`);
        const carried = exact || carryForwardByStaff.get(String(s.id));
        const baseline = buildBaselineFromSchedule(carried, s, exact);
        next[key] = {
          staffId: s.id,
          ...baseline,
          baseline: { ...baseline },
          cleared: false,
          _epoch: draftEpoch,
        };
      });
      return next;
    });
  }, [schedulableStaff, scheduleByStaffDate, carryForwardByStaff, primaryDate, draftEpoch]);

  const updateDraft = (staffId, patch) => {
    const key = draftKey(staffId);
    setDrafts((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return {
        ...prev,
        [key]: {
          ...cur,
          ...patch,
          cleared: false,
        },
      };
    });
  };

  const discardChanges = () => {
    setDrafts((prev) => {
      const next = {};
      Object.keys(prev).forEach((key) => {
        const d = prev[key];
        const b = d.baseline || {};
        next[key] = {
          ...d,
          location_id: b.location_id || "",
          check_in_time: b.check_in_time || "",
          check_out_time: b.check_out_time || "",
          grace_period_minutes: b.grace_period_minutes ?? DEFAULT_GRACE,
          scheduleId: b.scheduleId || null,
          cleared: false,
        };
      });
      return next;
    });
    setSelected(new Set());
  };

  const filteredStaff = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return schedulableStaff.filter((s) => {
      const draft = drafts[draftKey(s.id)];
      const status = rowStatus(draft, s);
      if (filterLocation && String(s.location_id || "") !== String(filterLocation)) {
        if (String(draft?.location_id || "") !== String(filterLocation)) return false;
      }
      if (filterRole && String(s.role || "") !== filterRole) return false;
      if (filterStatus && status !== filterStatus) return false;
      if (!q) return true;
      const name = `${s.first_name || ""} ${s.last_name || ""}`.toLowerCase();
      const role = String(s.role || "").toLowerCase();
      const loc = locName(locations, s.location_id).toLowerCase();
      return name.includes(q) || role.includes(q) || loc.includes(q);
    });
  }, [schedulableStaff, drafts, searchTerm, filterLocation, filterRole, filterStatus, locations]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, filterLocation, filterRole, filterStatus, dateMode, nextDay, rangeStart, rangeEnd]);

  const filteredTotal = filteredStaff.length;

  // Full location groups (not page-sliced) so each branch is one collapsible section
  const locationGroups = useMemo(() => {
    const groups = new Map();
    filteredStaff.forEach((s) => {
      const groupKey = s.location_id != null ? String(s.location_id) : "__none__";
      const label = locName(locations, s.location_id) || "No default location";
      if (!groups.has(groupKey)) groups.set(groupKey, { groupKey, label, rows: [] });
      groups.get(groupKey).rows.push(s);
    });
    return Array.from(groups.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredStaff, locations]);

  const {
    slice: pagedLocationGroups,
    safePage,
  } = usePagedSlice(locationGroups, page, STAFF_TABLE_PAGE_SIZE);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  // Location groups open by default; respect manual collapses; force-open on filter/search
  useEffect(() => {
    if (filterLocation) {
      collapsedGroupsRef.current.delete(String(filterLocation));
      setExpandedGroups(new Set([String(filterLocation)]));
      return;
    }
    if (searchTerm.trim()) {
      const keys = locationGroups.map((g) => g.groupKey);
      keys.forEach((k) => collapsedGroupsRef.current.delete(k));
      setExpandedGroups(new Set(keys));
      return;
    }
    setExpandedGroups(
      new Set(
        locationGroups
          .map((g) => g.groupKey)
          .filter((k) => !collapsedGroupsRef.current.has(k))
      )
    );
  }, [locationGroups, filterLocation, searchTerm]);

  const selectableStaffOnPage = useMemo(
    () => pagedLocationGroups.flatMap((g) => g.rows),
    [pagedLocationGroups]
  );

  const updatedCount = useMemo(
    () =>
      Object.values(drafts).filter((d) => {
        const s = schedulableStaff.find((x) => String(x.id) === String(d.staffId));
        return s && rowStatus(d, s) === "updated";
      }).length,
    [drafts, schedulableStaff]
  );

  const conflictCount = useMemo(
    () => Object.values(drafts).filter((d) => hasConflict(d)).length,
    [drafts]
  );

  const leaveCount = useMemo(
    () => schedulableStaff.filter((s) => isOnLeave(s)).length,
    [schedulableStaff]
  );

  const noChangeCount = Math.max(0, schedulableStaff.length - updatedCount - conflictCount - leaveCount);

  const allPageSelected =
    selectableStaffOnPage.length > 0 &&
    selectableStaffOnPage.every((s) => selected.has(String(s.id)));

  const toggleSelectAllPage = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        selectableStaffOnPage.forEach((s) => next.delete(String(s.id)));
      } else {
        selectableStaffOnPage.forEach((s) => {
          if (!isOnLeave(s)) next.add(String(s.id));
        });
      }
      return next;
    });
  };

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const k = String(id);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const applyBulk = () => {
    if (selected.size === 0) {
      showError("Error", "Select at least one employee first.");
      return;
    }
    if (!bulkLocation && !bulkCheckIn && !bulkCheckOut) {
      showError("Error", "Choose a location or time to apply.");
      return;
    }
    setDrafts((prev) => {
      const next = { ...prev };
      selected.forEach((id) => {
        const cur = next[id];
        if (!cur) return;
        next[id] = {
          ...cur,
          ...(bulkLocation ? { location_id: bulkLocation } : {}),
          ...(bulkCheckIn ? { check_in_time: bulkCheckIn } : {}),
          ...(bulkCheckOut ? { check_out_time: bulkCheckOut } : {}),
          cleared: false,
        };
      });
      return next;
    });
  };

  const saveSchedule = async () => {
    if (!canEdit) return;
    if (conflictCount > 0) {
      showError("Error", "Fix conflict rows (check-out must be after check-in) before saving.");
      return;
    }
    if (activeDates.length === 0) {
      showError("Error", "Select a schedule date or date range.");
      return;
    }
    if (activeDates.length > 31) {
      showError("Error", "Date range cannot exceed 31 days.");
      return;
    }

    const dirty = Object.values(drafts).filter((d) => {
      const s = schedulableStaff.find((x) => String(x.id) === String(d.staffId));
      return s && !isOnLeave(s) && isDirty(d);
    });

    if (dirty.length === 0) {
      showError("Error", "No changes to save.");
      return;
    }

    const payloads = [];
    const cleared = [];

    for (const d of dirty) {
      const isCleared = Boolean(d.cleared) || !sliceTime(d.check_in_time);
      if (isCleared) {
        for (const dateStr of activeDates) {
          const existing = scheduleByStaffDate.get(`${d.staffId}_${dateStr}`);
          const id = existing?.id || (dateStr === primaryDate ? d.scheduleId : null);
          if (id || existing) {
            cleared.push({
              id: id || undefined,
              staff_id: Number(d.staffId),
              schedule_date: dateStr,
            });
          }
        }
        continue;
      }
      for (const dateStr of activeDates) {
        const existing = scheduleByStaffDate.get(`${d.staffId}_${dateStr}`);
        payloads.push({
          id: existing?.id || (dateStr === primaryDate ? d.scheduleId : null) || undefined,
          staff_id: Number(d.staffId),
          schedule_date: dateStr,
          check_in_time: normalizeTimeForApi(d.check_in_time),
          check_out_time: normalizeTimeForApi(d.check_out_time),
          grace_period_minutes: Number(d.grace_period_minutes) || DEFAULT_GRACE,
          location_id: d.location_id ? Number(d.location_id) || d.location_id : null,
        });
      }
    }

    if (payloads.length === 0 && cleared.length === 0) {
      showError("Error", "Nothing to save. Cleared rows with no existing schedule were skipped.");
      return;
    }

    if (payloads.length + cleared.length > 200) {
      showError("Error", "Too many schedule rows to save at once. Narrow the date range or fewer updates.");
      return;
    }

    try {
      setSaving(true);
      const res = await api.post(`/${getApiPrefix()}/${scheduleApiBase}/bulk`, {
        schedules: payloads,
        cleared,
        upsert: true,
      });
      if (res.data?.errors?.length) {
        showError("Partial save", res.data.message || "Some schedules could not be saved.");
      } else {
        showSuccess("Success", res.data?.message || "Schedule saved.");
      }
      setSelected(new Set());
      setDraftEpoch((n) => n + 1);
      await fetchSchedules();
    } catch (err) {
      console.error("Save schedule error:", err);
      showError("Error", err.response?.data?.message || "Failed to save schedule.");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadAttendancePdf = async () => {
    try {
      setLoading(true);

      const dates =
        dateMode === "next_day"
          ? [nextDay]
          : activeDates.length > 0
            ? activeDates
            : [];

      if (dates.length === 0) {
        showError(
          "Error",
          dateMode === "range"
            ? "Select a date range before downloading the attendance sheet."
            : "Select a schedule date before downloading."
        );
        return;
      }
      if (dates.length > 31) {
        showError("Error", "Please select a date range of 31 days or less.");
        return;
      }

      // Fresh fetch for the exact PDF date window (not just in-memory table state)
      let pdfSchedules = schedules || [];
      try {
        const res = await api.get(`/${getApiPrefix()}/${scheduleApiBase}`, {
          params: {
            start_date: dates[0],
            end_date: dates[dates.length - 1],
          },
        });
        if (res.data?.success) {
          pdfSchedules = res.data.schedules || [];
        }
      } catch (fetchErr) {
        console.error("PDF schedule fetch error:", fetchErr);
        showError("Error", "Failed to load schedules for the PDF. Please try again.");
        return;
      }

      let logoBase64 = null;
      try {
        const logoRes = await api.get(`/${getApiPrefix()}/integration-settings/company-logo/file`, {
          responseType: "arraybuffer",
        });
        if (logoRes.data && logoRes.data.byteLength > 0) {
          const blob = new Blob([logoRes.data], { type: logoRes.headers["content-type"] || "image/png" });
          const dataUrl = await new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(blob);
            img.onload = () => {
              try {
                const canvas = document.createElement("canvas");
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0);
                const id = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const px = id.data;
                for (let i = 0; i < px.length; i += 4) {
                  const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
                  px[i] = px[i + 1] = px[i + 2] = g;
                }
                ctx.putImageData(id, 0, 0);
                resolve(canvas.toDataURL("image/png"));
              } finally {
                URL.revokeObjectURL(url);
              }
            };
            img.onerror = () => {
              URL.revokeObjectURL(url);
              reject();
            };
            img.src = url;
          });
          logoBase64 = dataUrl;
        }
      } catch {
        // continue without watermark
      }

      const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const getWeekNumber = (date) => {
        const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
        const dayNum = d.getUTCDay() || 7;
        d.setUTCDate(d.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
      };

      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

      dates.forEach((dateStr, pageIndex) => {
        if (pageIndex > 0) doc.addPage("a4", "landscape");
        const dateObj = new Date(`${dateStr}T12:00:00`);
        const dayName = dayNames[dateObj.getDay()];
        const weekNum = getWeekNumber(dateObj);
        const dateFormatted = dateObj.toLocaleDateString("en-CA", {
          year: "numeric",
          month: "short",
          day: "numeric",
        });
        const schedulesOnDate = (pdfSchedules || []).filter(
          (s) => String(s.schedule_date || "").slice(0, 10) === dateStr
        );
        const seen = new Set();
        const staffRows = [];
        schedulesOnDate.forEach((s) => {
          if (seen.has(s.staff_id)) return;
          seen.add(s.staff_id);
          const name = [s.staff?.first_name, s.staff?.last_name].filter(Boolean).join(" ") || "—";
          const loc = s.locations?.name || s.locations?.branch_code || "";
          staffRows.push([
            name,
            dateFormatted,
            s.check_in_time ? String(s.check_in_time).slice(0, 5) : "—",
            s.check_out_time ? String(s.check_out_time).slice(0, 5) : "—",
            loc,
            "",
          ]);
        });
        while (staffRows.length < 20) staffRows.push(["", "", "", "", "", ""]);
        autoTable(doc, {
          startY: 14,
          head: [
            [
              {
                content: `DAY : ${dayName}    WEEK : ${weekNum}    DATE : ${dateFormatted}`,
                colSpan: 6,
                styles: { fillColor: [200, 200, 200], fontSize: 8, cellPadding: 2, textColor: [20, 20, 20] },
              },
            ],
            ["Name", "Date", "CheckIn time", "CheckOut time", "Location", "Sign"],
          ],
          body: staffRows,
          theme: "grid",
          styles: { fontSize: 8, cellPadding: 2, textColor: [40, 40, 40] },
          headStyles: { fillColor: [200, 200, 200], fontSize: 8, cellPadding: 2, textColor: [20, 20, 20] },
          alternateRowStyles: { fillColor: [248, 248, 248] },
          margin: { left: 14, right: 14 },
          tableWidth: "auto",
          showHead: "everyPage",
        });
      });

      if (logoBase64) {
        const imgW = 100;
        const imgH = 50;
        const totalPages = doc.internal.getNumberOfPages();
        for (let p = 1; p <= totalPages; p++) {
          doc.setPage(p);
          const pw = doc.internal.pageSize.getWidth();
          const ph = doc.internal.pageSize.getHeight();
          try {
            if (typeof doc.setGState === "function" && doc.GState) {
              doc.setGState(doc.GState({ opacity: 0.2 }));
              doc.addImage(logoBase64, "PNG", (pw - imgW) / 2, (ph - imgH) / 2, imgW, imgH);
              doc.setGState(doc.GState({ opacity: 1 }));
            } else {
              doc.addImage(logoBase64, "PNG", (pw - imgW) / 2, (ph - imgH) / 2, imgW, imgH);
            }
          } catch {
            doc.addImage(logoBase64, "PNG", (pw - imgW) / 2, (ph - imgH) / 2, imgW, imgH);
          }
        }
      }

      const fileName =
        dates.length === 1
          ? `Attendance sheet ${dates[0]}.pdf`
          : `Attendance sheet ${dates[0]} to ${dates[dates.length - 1]}.pdf`;
      doc.save(fileName);
      const scheduledCount = dates.reduce((sum, dateStr) => {
        const n = new Set(
          (pdfSchedules || [])
            .filter((s) => String(s.schedule_date || "").slice(0, 10) === dateStr)
            .map((s) => s.staff_id)
        ).size;
        return sum + n;
      }, 0);
      if (scheduledCount === 0) {
        showSuccess(
          "Downloaded",
          "Attendance sheet PDF downloaded. No saved schedules for the selected date(s) — save schedules first to fill the sheet."
        );
      } else {
        showSuccess("Success", "Attendance sheet PDF downloaded.");
      }
    } catch (err) {
      console.error("Download attendance PDF error:", err);
      showError("Error", err?.message || "Failed to download attendance sheet PDF.");
    } finally {
      setLoading(false);
    }
  };

  const publishSchedule = async () => {
    if (!canEdit) return;
    const targetDate = nextDay;
    if (!targetDate) {
      showError("Error", "Select a date to publish.");
      return;
    }
    try {
      setPublishing(true);
      const res = await api.post(`/${getApiPrefix()}/${scheduleApiBase}/publish`, {
        schedule_date: targetDate,
      });
      const data = res.data || {};
      if (!data.success) {
        showError("Error", data.message || "Failed to publish schedule.");
        return;
      }
      if ((data.total || 0) === 0) {
        showError("Nothing to publish", data.message || "No schedules found for the selected day.");
      } else if ((data.sent || 0) === 0) {
        showError("Publish failed", data.message || "No schedule emails could be sent.");
      } else {
        showSuccess("Published", data.message || "Schedule emails sent.");
      }
      // Refresh so newly materialized / emailed rows show as exact-day schedules.
      await fetchSchedules();
    } catch (err) {
      console.error("Publish schedule error:", err);
      showError("Error", err.response?.data?.message || "Failed to publish schedule emails.");
    } finally {
      setPublishing(false);
    }
  };

  const currentScheduleLabel = (staffMember, draft) => {
    const sch = scheduleByStaffDate.get(`${staffMember.id}_${primaryDate}`);
    if (!sch && !sliceTime(draft?.baseline?.check_in_time)) return "Not scheduled";
    const loc =
      locName(locations, sch?.location_id || draft?.baseline?.location_id) ||
      locName(locations, staffMember.location_id) ||
      "—";
    const cin = formatDisplayTime(sch?.check_in_time || draft?.baseline?.check_in_time);
    const cout = formatDisplayTime(sch?.check_out_time || draft?.baseline?.check_out_time);
    return `${loc} ${cin} – ${cout}`;
  };

  const runRowAction = (action, staffMember) => {
    const key = draftKey(staffMember.id);
    const draft = drafts[key];
    if (!draft) return;

    if (action === "copy_to_selected") {
      if (selected.size === 0) {
        showError("Error", "Select employees to copy this schedule to.");
        return;
      }
      setDrafts((prev) => {
        const next = { ...prev };
        selected.forEach((id) => {
          if (String(id) === key) return;
          const cur = next[id];
          if (!cur) return;
          next[id] = {
            ...cur,
            location_id: draft.location_id,
            check_in_time: draft.check_in_time,
            check_out_time: draft.check_out_time,
            grace_period_minutes: draft.grace_period_minutes,
            cleared: false,
          };
        });
        return next;
      });
      return;
    }

    if (action === "use_default") {
      updateDraft(staffMember.id, {
        location_id: staffMember.location_id != null ? String(staffMember.location_id) : "",
        check_in_time: DEFAULT_CHECK_IN,
        check_out_time: DEFAULT_CHECK_OUT,
        grace_period_minutes: DEFAULT_GRACE,
      });
      return;
    }

    if (action === "clear") {
      setDrafts((prev) => {
        const cur = prev[key];
        if (!cur) return prev;
        return {
          ...prev,
          [key]: {
            ...cur,
            check_in_time: "",
            check_out_time: "",
            cleared: true,
          },
        };
      });
      return;
    }

    if (action === "view_current") {
      showSuccess("Current schedule", currentScheduleLabel(staffMember, draft));
    }
  };

  const busy = loading || saving;
  const dateRangeInvalid = dateMode === "range" && !rangeStart;

  const toggleLocationGroup = (groupKey) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
        collapsedGroupsRef.current.add(groupKey);
      } else {
        next.add(groupKey);
        collapsedGroupsRef.current.delete(groupKey);
      }
      return next;
    });
  };

  return (
    <div style={styles.wrap}>
      <div style={styles.topBar}>
        <div>
          <h2 style={styles.pageTitle}>Manage Employee Schedule</h2>
          <p style={styles.pageSub}>
            {canEdit
              ? "Assign work location, check-in time, and check-out time for multiple employees. Work location applies to the scheduled day only (home branch stays unchanged)."
              : "View work location, check-in time, and check-out time for scheduled employees. Editing is limited to Tier 1, 1A, and Tier 2."}
          </p>
        </div>
        {canEdit && (
          <div style={styles.topActions}>
            <button
              type="button"
              style={styles.secondaryBtn}
              onClick={publishSchedule}
              disabled={busy || publishing}
              title={`Email the next-day schedule (${formatDayLabel(nextDay)}) to all scheduled staff now`}
            >
              <FiMail size={13} />
              {publishing ? "Publishing…" : "Publish (email)"}
            </button>
          </div>
        )}
      </div>

      <div style={styles.card}>
        <div style={styles.scheduleForRow}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#4B4B4B", marginBottom: 8 }}>
            Schedule For
          </div>
          <div style={styles.modeRow}>
            <button
              type="button"
              style={{
                ...styles.modeBtn,
                ...(dateMode === "next_day" ? styles.modeBtnActive : {}),
              }}
              onClick={() => setDateMode("next_day")}
              disabled={busy}
            >
              <FiCalendar size={16} />
              <span style={styles.modeText}>
                <strong style={{ display: "block", fontSize: 12 }}>Next Day</strong>
                <small style={{ display: "block", fontSize: 10, fontWeight: 500, opacity: 0.85 }}>
                  {formatDayLabel(nextDay)}
                </small>
              </span>
            </button>
            <button
              type="button"
              style={{
                ...styles.modeBtn,
                ...(dateMode === "range" ? styles.modeBtnActive : {}),
              }}
              onClick={() => setDateMode("range")}
              disabled={busy}
            >
              <FiCalendar size={16} />
              <span style={styles.modeText}>
                <strong style={{ display: "block", fontSize: 12 }}>Date Range</strong>
                <small style={{ display: "block", fontSize: 10, fontWeight: 500, opacity: 0.85 }}>
                  Custom period
                </small>
              </span>
            </button>
            {dateMode === "next_day" ? (
              <input
                type="date"
                value={nextDay}
                onChange={(e) => setNextDay(e.target.value)}
                style={styles.dateInput}
                disabled={busy}
              />
            ) : (
              <div style={styles.rangeInputs}>
                <input
                  type="date"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  style={styles.dateInput}
                  disabled={busy}
                />
                <span style={{ color: "#6B7280", fontSize: 12 }}>to</span>
                <input
                  type="date"
                  value={rangeEnd}
                  min={rangeStart || undefined}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  style={styles.dateInput}
                  disabled={busy}
                />
              </div>
            )}
            <label style={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={includeWeeklyOff}
                onChange={(e) => setIncludeWeeklyOff(e.target.checked)}
                disabled={busy || dateMode !== "range"}
              />
              Include weekly off days
            </label>
          </div>
        </div>

        <div style={styles.toolbarRow}>
          <div style={styles.filtersRow}>
            <div style={styles.searchWrap}>
              <FiSearch size={14} style={{ color: "#9CA3AF" }} />
              <input
                type="text"
                placeholder="Search employee by name, role…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={styles.searchInput}
                disabled={busy}
              />
            </div>
            <select
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
              style={styles.select}
              disabled={busy}
            >
              <option value="">All Locations</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name || loc.branch_code || `Location ${loc.id}`}
                </option>
              ))}
            </select>
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              style={styles.select}
              disabled={busy}
            >
              <option value="">All Roles</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              style={styles.select}
              disabled={busy}
            >
              <option value="">All Status</option>
              <option value="updated">Updated</option>
              <option value="no_changes">No changes</option>
              <option value="conflict">Conflict</option>
              <option value="not_scheduled">Not Scheduled</option>
              <option value="on_leave">On Leave</option>
            </select>
          </div>
          <div style={styles.utilityActions}>
            {canEdit && (
              <button
                type="button"
                style={styles.ghostBtn}
                onClick={handleDownloadAttendancePdf}
                disabled={busy}
                title="Download attendance sheet PDF"
              >
                <FiDownload size={13} />
                Download PDF
              </button>
            )}
          </div>
        </div>

        {canEdit && selected.size > 0 && (
          <div style={styles.bulkPanel}>
            <div style={styles.bulkLeft}>
              <strong style={{ color: ACCENT }}>{selected.size} Selected</strong>
              <button type="button" style={styles.linkBtn} onClick={() => setSelected(new Set())}>
                Clear Selection
              </button>
            </div>
            <div style={styles.bulkFields}>
              <select
                value={bulkLocation}
                onChange={(e) => setBulkLocation(e.target.value)}
                style={styles.select}
              >
                <option value="">Location</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name || loc.branch_code}
                  </option>
                ))}
              </select>
              <input
                type="time"
                value={bulkCheckIn}
                onChange={(e) => setBulkCheckIn(e.target.value)}
                style={styles.dateInput}
                title="Check-in"
              />
              <input
                type="time"
                value={bulkCheckOut}
                onChange={(e) => setBulkCheckOut(e.target.value)}
                style={styles.dateInput}
                title="Check-out"
              />
              <button type="button" style={styles.primaryBtn} onClick={applyBulk} disabled={busy}>
                Apply to Selected
              </button>
            </div>
          </div>
        )}
      </div>

      <div style={{ ...staffTableSurface, overflow: "hidden", padding: 0 }}>
        <div className={TIER1_TABLE_SCROLL} style={staffTableScrollWrap}>
          <table style={{ ...styles.table, ...staffTableLayout, minWidth: canEdit ? 980 : 860 }}>
            <thead>
              <tr>
                {canEdit && (
                  <th style={staffStickyTh({ width: "3%", textAlign: "center" })}>
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleSelectAllPage}
                      disabled={busy || selectableStaffOnPage.length === 0}
                      aria-label="Select all on page"
                    />
                  </th>
                )}
                <th style={staffStickyTh({ width: canEdit ? "18%" : "20%" })}>Employee</th>
                <th style={staffStickyTh({ width: canEdit ? "16%" : "18%" })}>Current Schedule</th>
                <th style={staffStickyTh({ width: canEdit ? "16%" : "18%" })}>Work Location</th>
                <th style={staffStickyTh({ width: "12%" })}>Check-in</th>
                <th style={staffStickyTh({ width: "12%" })}>Check-out</th>
                <th style={staffStickyTh({ width: "8%" })}>Grace</th>
                <th style={staffStickyTh({ width: canEdit ? "11%" : "12%" })}>Change Status</th>
                {canEdit && (
                  <th style={staffStickyTh({ width: "5%", textAlign: "right", paddingRight: 10 })} />
                )}
              </tr>
            </thead>
            <tbody>
              {filteredTotal === 0 && !loading ? (
                <tr>
                  <td colSpan={canEdit ? 9 : 7} style={styles.emptyCell}>
                    <FiCalendar size={28} style={{ color: "#9CA3AF", marginBottom: 8 }} />
                    <div style={{ fontWeight: 600, color: "#4B4B4B" }}>No schedulable staff found</div>
                    <div style={{ fontSize: 12, color: "#9CA3AF" }}>
                      Schedules are for active Tier 3, 4, 5, and Tier 8 (Driver) staff
                    </div>
                  </td>
                </tr>
              ) : (
                pagedLocationGroups.map(({ groupKey, label, rows }) => {
                  const isExpanded = expandedGroups.has(groupKey);
                  return (
                  <React.Fragment key={groupKey}>
                    <tr>
                      <td colSpan={canEdit ? 9 : 7} style={styles.groupHeaderCell}>
                        <button
                          type="button"
                          style={styles.groupHeaderBtn}
                          onClick={() => toggleLocationGroup(groupKey)}
                          aria-expanded={isExpanded}
                          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${label}`}
                        >
                          {isExpanded ? <FiChevronDown size={14} /> : <FiChevronRight size={14} />}
                          <FiMapPin size={12} />
                          <span style={styles.groupHeaderLabel}>{label}</span>
                          <span style={styles.groupHeaderCount}>
                            {rows.length} {rows.length === 1 ? "employee" : "employees"}
                          </span>
                        </button>
                      </td>
                    </tr>
                    {isExpanded &&
                      rows.map((s, idx) => {
                      const draft = drafts[draftKey(s.id)] || {};
                      const disabled = !canEdit || busy || isOnLeave(s);
                      const status = rowStatus(draft, s);
                      const selectedRow = selected.has(String(s.id));
                      return (
                        <tr
                          key={s.id}
                          style={{
                            background: selectedRow
                              ? "#FFF7ED"
                              : idx % 2 === 0
                                ? "#fff"
                                : "#f9f9f9",
                            opacity: isOnLeave(s) ? 0.72 : 1,
                          }}
                        >
                          {canEdit && (
                            <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center" }}>
                              <input
                                type="checkbox"
                                checked={selectedRow}
                                disabled={disabled}
                                onChange={() => toggleSelect(s.id)}
                                aria-label={`Select ${s.first_name}`}
                              />
                            </td>
                          )}
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            <div style={styles.employeeCell}>
                              <div style={styles.avatar}>{staffInitials(s)}</div>
                              <div style={{ minWidth: 0 }}>
                                <div style={styles.empName}>
                                  {s.first_name} {s.last_name}
                                </div>
                                <div style={styles.empMeta}>
                                  {s.role || "—"} · T{s.tier_level}
                                </div>
                                <div style={styles.empDefault}>
                                  Default: {locName(locations, s.location_id) || "—"}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), fontSize: 11, color: "#4B5563" }}>
                            {currentScheduleLabel(s, draft)}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {canEdit ? (
                              <select
                                value={draft.location_id || ""}
                                disabled={disabled}
                                onChange={(e) => updateDraft(s.id, { location_id: e.target.value })}
                                style={styles.rowSelect}
                                title="Work location for this schedule day (does not change staff home branch)"
                              >
                                <option value="">Select work location</option>
                                {locations.map((loc) => (
                                  <option key={loc.id} value={loc.id}>
                                    {loc.name || loc.branch_code}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span style={styles.readOnlyCell}>
                                {locName(locations, draft.location_id) || "—"}
                              </span>
                            )}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {canEdit ? (
                              <TimeField
                                value={draft.check_in_time || ""}
                                disabled={disabled}
                                onChange={(v) => updateDraft(s.id, { check_in_time: v })}
                                onPickPopular={(kind) => {
                                  if (kind === "current") {
                                    updateDraft(s.id, {
                                      check_in_time: draft.baseline?.check_in_time || DEFAULT_CHECK_IN,
                                    });
                                  } else {
                                    updateDraft(s.id, { check_in_time: DEFAULT_CHECK_IN });
                                  }
                                }}
                              />
                            ) : (
                              <span style={styles.readOnlyCell}>
                                {formatDisplayTime(draft.check_in_time) || "—"}
                              </span>
                            )}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {canEdit ? (
                              <TimeField
                                value={draft.check_out_time || ""}
                                disabled={disabled}
                                onChange={(v) => updateDraft(s.id, { check_out_time: v })}
                                onPickPopular={(kind) => {
                                  if (kind === "current") {
                                    updateDraft(s.id, {
                                      check_out_time: draft.baseline?.check_out_time || DEFAULT_CHECK_OUT,
                                    });
                                  } else {
                                    updateDraft(s.id, { check_out_time: DEFAULT_CHECK_OUT });
                                  }
                                }}
                              />
                            ) : (
                              <span style={styles.readOnlyCell}>
                                {formatDisplayTime(draft.check_out_time) || "—"}
                              </span>
                            )}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {canEdit ? (
                              <input
                                type="number"
                                min={0}
                                max={60}
                                disabled={disabled}
                                value={draft.grace_period_minutes ?? DEFAULT_GRACE}
                                onChange={(e) =>
                                  updateDraft(s.id, {
                                    grace_period_minutes: parseInt(e.target.value, 10) || 0,
                                  })
                                }
                                style={styles.graceInput}
                              />
                            ) : (
                              <span style={styles.readOnlyCell}>
                                {draft.grace_period_minutes ?? DEFAULT_GRACE}
                              </span>
                            )}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            <StatusBadge status={status} />
                          </td>
                          {canEdit && (
                            <td style={{ ...styles.td, ...staffTdFixed(), overflow: "visible" }}>
                              <RowActionsMenu
                                disabled={disabled}
                                onAction={(action) => runRowAction(action, s)}
                              />
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {locationGroups.length > 0 && (
          <TablePagination
            page={page}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={locationGroups.length}
            onPageChange={setPage}
            itemLabel="locations"
          />
        )}
      </div>

      <div style={styles.footerBar}>
        <div style={styles.footerStats}>
          <span style={styles.statPill}>
            <FiCheck color="#15803D" size={14} /> {updatedCount} Employees updated
          </span>
          <span style={styles.statPill}>
            <FiClock color="#6B7280" size={14} /> {noChangeCount} No changes
          </span>
          <span style={styles.statPill}>
            <FiAlertTriangle color="#DC2626" size={14} /> {conflictCount} Conflicts
          </span>
          <span style={styles.statPill}>
            <FiCalendar color="#7C3AED" size={14} /> {leaveCount} On leave / Unavailable
          </span>
        </div>
        {canEdit && (
          <div style={styles.topActions}>
            <button
              type="button"
              style={styles.secondaryBtn}
              onClick={discardChanges}
              disabled={busy || updatedCount === 0}
            >
              Discard Changes
            </button>
            <button
              type="button"
              style={{
                ...styles.primaryBtn,
                opacity: updatedCount === 0 || conflictCount > 0 ? 0.55 : 1,
              }}
              onClick={saveSchedule}
              disabled={busy || updatedCount === 0 || conflictCount > 0 || dateRangeInvalid}
            >
              {saving ? "Saving…" : `Save Schedule${updatedCount ? ` (${updatedCount})` : ""}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  wrap: {
    marginTop: 12,
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  topBar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    flexWrap: "wrap",
  },
  pageTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 700,
    color: "#1A1A1A",
  },
  pageSub: {
    margin: "4px 0 0",
    fontSize: 12,
    color: "#6B7280",
  },
  topActions: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    flexWrap: "wrap",
  },
  primaryBtn: {
    background: ACCENT,
    color: "#fff",
    border: "none",
    borderRadius: 6,
    padding: "8px 14px",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  },
  secondaryBtn: {
    background: "#fff",
    color: "#374151",
    border: "1px solid #D1D5DB",
    borderRadius: 6,
    padding: "8px 14px",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  },
  ghostBtn: {
    background: "#fff",
    color: "#4B5563",
    border: "1px solid #E5E7EB",
    borderRadius: 6,
    padding: "7px 10px",
    fontSize: 11,
    fontWeight: 600,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  },
  card: {
    background: "#fff",
    border: "1px solid #E5E5E5",
    borderRadius: 8,
    padding: 12,
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  },
  scheduleForRow: {
    marginBottom: 12,
    paddingBottom: 12,
    borderBottom: "1px solid #F3F4F6",
  },
  modeRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  modeBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    borderRadius: 8,
    border: "1px solid #E5E7EB",
    background: "#fff",
    cursor: "pointer",
    minWidth: 150,
    textAlign: "left",
    color: "#4B5563",
  },
  modeBtnActive: {
    border: `1.5px solid ${ACCENT}`,
    background: "#FFF7ED",
    color: "#9A3412",
  },
  modeText: {
    display: "flex",
    flexDirection: "column",
    gap: 1,
  },
  dateInput: {
    border: "1px solid #E5E7EB",
    borderRadius: 6,
    padding: "7px 8px",
    fontSize: 12,
    background: "#F9FAFB",
  },
  rangeInputs: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  },
  checkboxLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: "#4B5563",
    marginLeft: 4,
  },
  toolbarRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
    justifyContent: "space-between",
  },
  filtersRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    flex: 1,
    minWidth: 280,
  },
  utilityActions: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    flexShrink: 0,
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    flex: 1,
    minWidth: 200,
    border: "1px solid #E5E7EB",
    borderRadius: 6,
    padding: "6px 10px",
    background: "#F9FAFB",
  },
  searchInput: {
    border: "none",
    outline: "none",
    background: "transparent",
    width: "100%",
    fontSize: 12,
  },
  select: {
    border: "1px solid #E5E7EB",
    borderRadius: 6,
    padding: "7px 8px",
    fontSize: 12,
    background: "#fff",
    minWidth: 130,
  },
  bulkPanel: {
    marginTop: 10,
    border: "1px solid #FED7AA",
    background: "#FFF7ED",
    borderRadius: 8,
    padding: 10,
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
    justifyContent: "space-between",
  },
  bulkLeft: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 12,
  },
  linkBtn: {
    background: "none",
    border: "none",
    color: "#6B7280",
    cursor: "pointer",
    fontSize: 12,
    textDecoration: "underline",
  },
  bulkFields: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
  },
  td: {
    padding: "8px 6px",
    fontSize: 11,
    color: "#1A1A1A",
    verticalAlign: "middle",
    borderBottom: "1px solid #F3F4F6",
  },
  groupHeader: {
    background: "#F3F4F6",
    padding: "6px 10px",
    fontSize: 11,
    fontWeight: 700,
    color: "#4B5563",
    borderBottom: "1px solid #E5E7EB",
  },
  groupHeaderCell: {
    background: "#F3F4F6",
    padding: 0,
    borderBottom: "1px solid #E5E7EB",
  },
  groupHeaderBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 10px",
    margin: 0,
    border: "none",
    background: "transparent",
    cursor: "pointer",
    fontSize: 11,
    fontWeight: 700,
    color: "#4B5563",
    textAlign: "left",
  },
  groupHeaderLabel: {
    flex: 1,
    minWidth: 0,
  },
  groupHeaderCount: {
    fontWeight: 600,
    color: "#9CA3AF",
    fontSize: 10,
  },
  emptyCell: {
    textAlign: "center",
    padding: "40px 16px",
    color: "#6B7280",
  },
  employeeCell: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: "50%",
    background: "#FFF3E6",
    color: ACCENT,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 11,
    fontWeight: 700,
    flexShrink: 0,
  },
  empName: {
    fontWeight: 700,
    fontSize: 12,
    color: "#111827",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  empMeta: {
    fontSize: 10,
    color: "#6B7280",
  },
  empDefault: {
    fontSize: 10,
    color: "#9CA3AF",
  },
  readOnlyCell: {
    fontSize: 12,
    fontWeight: 600,
    color: "#374151",
  },
  rowSelect: {
    width: "100%",
    border: "1px solid #E5E7EB",
    borderRadius: 6,
    padding: "6px 6px",
    fontSize: 11,
    background: "#fff",
  },
  timeWrap: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "4px 6px",
    background: "#F0F9FF",
    border: "1px solid #BAE6FD",
    borderRadius: 4,
    width: "100%",
  },
  timeInput: {
    border: "none",
    outline: "none",
    background: "transparent",
    fontSize: 11,
    fontWeight: 600,
    color: "#0369A1",
    width: "100%",
  },
  timeMenuLabel: {
    fontSize: 10,
    fontWeight: 700,
    color: "#9CA3AF",
    textTransform: "uppercase",
    padding: "4px 6px",
  },
  timeMenuItem: {
    display: "block",
    width: "100%",
    textAlign: "left",
    border: "none",
    background: "transparent",
    padding: "6px 8px",
    borderRadius: 4,
    fontSize: 12,
    cursor: "pointer",
    color: "#374151",
  },
  timeMenuItemActive: {
    background: "#FFF7ED",
    color: ACCENT,
    fontWeight: 700,
  },
  graceInput: {
    width: 56,
    border: "1px solid #FDE68A",
    background: "#FFFBEB",
    borderRadius: 4,
    padding: "4px 6px",
    fontSize: 11,
    fontWeight: 600,
    color: "#92400E",
  },
  iconBtn: {
    border: "none",
    background: "transparent",
    cursor: "pointer",
    color: "#6B7280",
    padding: 6,
    borderRadius: 4,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  rowMenuItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    border: "none",
    background: "transparent",
    padding: "8px 10px",
    fontSize: 12,
    color: "#374151",
    cursor: "pointer",
    borderRadius: 4,
    textAlign: "left",
  },
  footerBar: {
    position: "sticky",
    bottom: 0,
    zIndex: 5,
    background: "#fff",
    border: "1px solid #E5E5E5",
    borderRadius: 8,
    padding: "10px 12px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
    boxShadow: "0 -2px 8px rgba(0,0,0,0.04)",
  },
  footerStats: {
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
  },
  statPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 11,
    fontWeight: 600,
    color: "#4B5563",
  },
};
