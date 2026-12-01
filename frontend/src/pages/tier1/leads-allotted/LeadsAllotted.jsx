import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useLiveRefresh } from "../../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../../hooks/useTabFromUrl";
import axios from "axios";
import {
  FiSearch,
  FiX,
  FiEye,
  FiEdit,
  FiUserPlus,
  FiPlus,
  FiBarChart2,
  FiChevronLeft,
  FiChevronRight,
  FiChevronDown,
  FiTrendingUp,
  FiRefreshCw,
  FiClock,
  FiMail,
} from "react-icons/fi";
import { getApiUrl } from "../../../utils/apiPrefix";
import { showSuccess, showError } from "../../../components/shared/NotificationContainer";
import { useAuth } from "../../../contexts/AuthContext";
import { useCompanyLocale } from "../../../contexts/CompanyLocaleContext";
import PhoneInput from "../../../components/shared/PhoneInput";
import CrmSkeleton from "../../../components/shared/CrmSkeleton";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
} from "../../../components/shared/staffTableUi";
import { TIER1_TABLE_SCROLL, TIER1_PAGE_HEADER, TIER1_PAGE_ACTIONS } from "../../../utils/tier1Responsive";
import JobDetailsModal from "../../../components/forms/JobDetailsModal";
import { jobsAPI } from "../../../services/api";

const LA = "leads-allotted";
const LEADS_PAGE_SIZE = 25;

const DEFAULT_MEETING_EMAIL_SUBJECT = "Your scheduled call — {{datetime}}";
const DEFAULT_MEETING_EMAIL_BODY =
  "Hi {{name}},\n\nThis confirms our scheduled call on {{datetime}}.\n\nMeeting link: {{meetLink}}\n\nThank you.";

const theme = {
  primary: "#FF7A00",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#6B7280",
  surface: "#F9FAFB",
  success: "#10B981",
  info: "#3B82F6",
};

const CHANNEL_SLUGS = [
  { value: "messenger", label: "Messenger" },
  { value: "instagram", label: "Instagram" },
  { value: "lead_form", label: "Lead form" },
  { value: "other", label: "Other" },
];

function inferSlugFromLead(lead) {
  const typeSlug = String(lead.crm_lead_type || "").toLowerCase();
  if (typeSlug === "lead_form" || typeSlug === "google") return "lead_form";
  const meta = lead.meta && typeof lead.meta === "object" ? lead.meta : {};
  if (meta._crm_kind === "lead_form" || meta.field_data || meta.form_id) return "lead_form";
  const uiType = String(lead.ui_lead_type || "").toLowerCase();
  if (uiType === "lead form") return "lead_form";

  const ch = String(lead.lead_channel || "").toLowerCase();
  if (["messenger", "instagram", "lead_form", "other"].includes(ch)) return ch;
  const u = String(lead.ui_channel || "").toLowerCase();
  if (u.includes("lead form") || u.includes("lead_form")) return "lead_form";
  if (u.includes("instagram")) return "instagram";
  if (u.includes("messenger")) return "messenger";
  return "other";
}

function tierLabel(tierLevel) {
  if (tierLevel === 11) return "1A";
  return String(tierLevel ?? "—");
}

function staffOptionLabel(m) {
  const name = m.name || m.email || `User ${m.id}`;
  return `${name} (Tier ${tierLabel(m.tier_level)})`;
}

const ASSIGNED_ROW_BG = "#FFF4E6";

function isLeadAssigned(lead) {
  return lead.assigned_to != null && lead.assigned_to !== "";
}

function isTier1TierLevel(tierLevel) {
  return tierLevel === 1 || tierLevel === 11;
}

function leadAssigneeTierLevel(lead) {
  return lead.assigned_to_tier_level ?? lead.assigned_user?.tier_level ?? null;
}

function isTier1Assignee(lead) {
  return isTier1TierLevel(leadAssigneeTierLevel(lead));
}

/** Same style as Meta dashboard conversations / form leads tables. */
function fmtLeadDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

/** Table date cell: date on top, time in brackets below (matches lead type + channel layout). */
function fmtLeadDateParts(iso) {
  if (!iso) return { date: "—", time: null };
  try {
    const d = new Date(iso);
    return {
      date: d.toLocaleString("en-US", { month: "short", day: "numeric" }),
      time: d.toLocaleString("en-US", { hour: "2-digit", minute: "2-digit" }),
    };
  } catch {
    return { date: "—", time: null };
  }
}

let _fmtMoney = (n) => {
  if (n == null || n === "") return "—";
  const x = Number(n);
  if (Number.isNaN(x)) return "—";
  return x.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
};
function fmtMoney(n) {
  return _fmtMoney(n);
}

const inputStyle = {
  width: "100%",
  padding: "6px 8px",
  border: `1px solid ${theme.border}`,
  borderRadius: 6,
  fontSize: 12,
};

/** Match jobs table + filter bar: uppercase micro labels on performance tables */
const perfTableHeaderText = {
  fontWeight: 700,
  fontSize: 10,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "#6B7280",
};

const perfFilterLabel = {
  fontSize: 10,
  fontWeight: 700,
  color: theme.textSecondary,
  letterSpacing: "0.04em",
  display: "block",
  marginBottom: 4,
};

const btnPrimary = {
  background: theme.primary,
  color: "#fff",
  border: "none",
  borderRadius: 8,
  padding: "10px 16px",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
};

const btnGhost = {
  background: "#fff",
  color: theme.textPrimary,
  border: `1px solid ${theme.border}`,
  borderRadius: 6,
  padding: "6px 10px",
  fontSize: 11,
  fontWeight: 600,
  cursor: "pointer",
};

/** Icon-only row actions: compact, single line, colored by intent */
const actionIconBtn = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 34,
  height: 34,
  padding: 0,
  borderRadius: 8,
  border: "1px solid",
  cursor: "pointer",
  flexShrink: 0,
  boxSizing: "border-box",
};

const modalOverlay = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.45)",
  zIndex: 1000,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 16,
};

const modalBox = {
  background: "#fff",
  borderRadius: 12,
  maxWidth: 520,
  width: "100%",
  maxHeight: "90vh",
  overflow: "auto",
  boxShadow: "0 20px 50px rgba(0,0,0,0.15)",
};

const leadDetailLabelStyle = {
  fontSize: 11,
  fontWeight: 600,
  color: theme.textSecondary,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  marginBottom: 6,
};

function LeadDetailField({ label, children, hideIfEmpty, multiline }) {
  const isEmpty =
    children == null ||
    children === "" ||
    children === "—" ||
    (typeof children === "string" && children.trim() === "");
  if (hideIfEmpty && isEmpty) return null;
  return (
    <div style={{ minWidth: 0 }}>
      <div style={leadDetailLabelStyle}>{label}</div>
      <div
        style={{
          fontSize: 14,
          color: theme.textPrimary,
          lineHeight: 1.45,
          wordBreak: "break-word",
          whiteSpace: multiline ? "pre-wrap" : undefined,
        }}
      >
        {isEmpty ? "—" : children}
      </div>
    </div>
  );
}

function fmtLeadSourceDisplay(source) {
  if (source == null || source === "") return "—";
  const s = String(source).toLowerCase();
  if (s === "meta") return "Meta";
  return String(source).replace(/_/g, " ");
}

/** One field: type to filter, pick from list (searchable combobox). */
function SearchableStaffCombobox({ staff, value, onValueChange, placeholder = "Search or select staff…" }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const wrapRef = useRef(null);

  useEffect(() => {
    if (value) {
      const m = staff.find((x) => String(x.id) === value);
      if (m) setText(staffOptionLabel(m));
    }
  }, [value, staff]);

  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((m) => staffOptionLabel(m).toLowerCase().includes(q));
  }, [staff, text]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const pick = (m) => {
    onValueChange(String(m.id));
    setText(staffOptionLabel(m));
    setOpen(false);
  };

  return (
    <div ref={wrapRef} style={{ position: "relative", width: "100%" }}>
      <div style={{ position: "relative" }}>
        <input
          aria-label={placeholder}
          aria-expanded={open}
          aria-autocomplete="list"
          role="combobox"
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            setText(v);
            setOpen(true);
            if (value) onValueChange("");
          }}
          onFocus={() => setOpen(true)}
          style={{
            width: "100%",
            padding: "10px 36px 10px 10px",
            fontSize: 13,
            border: `1px solid ${theme.border}`,
            borderRadius: 8,
            boxSizing: "border-box",
          }}
        />
        <FiChevronDown
          size={18}
          color={theme.textSecondary}
          style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
        />
      </div>
      {open && (
        <ul
          role="listbox"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: "100%",
            margin: "4px 0 0",
            padding: 4,
            listStyle: "none",
            maxHeight: 220,
            overflow: "auto",
            background: "#fff",
            border: `1px solid ${theme.border}`,
            borderRadius: 8,
            boxShadow: "0 10px 30px rgba(0,0,0,0.12)",
            zIndex: 20,
          }}
        >
          {filtered.length === 0 ? (
            <li style={{ padding: "10px 12px", fontSize: 13, color: theme.textSecondary }}>No matches</li>
          ) : (
            filtered.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  role="option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(m)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 10px",
                    fontSize: 13,
                    border: "none",
                    borderRadius: 6,
                    background: String(m.id) === value ? theme.surface : "transparent",
                    cursor: "pointer",
                  }}
                >
                  {staffOptionLabel(m)}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export default function LeadsAllotted() {
  const { formatMoney } = useCompanyLocale();
  _fmtMoney = (n) => {
    if (n == null || n === "") return "—";
    const x = Number(n);
    if (Number.isNaN(x)) return "—";
    return formatMoney(x, { maximumFractionDigits: 0 });
  };
  const { user } = useAuth();
  const tierLevel = user?.tierLevel ?? user?.tier_level;
  const currentUserId = user?.id ?? user?.user_id;
  const isTier1Like = tierLevel === 1 || tierLevel === 11;
  /** Tier 2 / 3: only leads assigned to them; limited field edits. */
  const staffAssigneeMode = tierLevel === 2 || tierLevel === 3;
  const canAssignLeads = isTier1Like;
  const allowInlineContact = isTier1Like || staffAssigneeMode;

  /** Match Staff page chrome per tier (tier1/1A/2 share Tier 1 orange UI; tier3 compact layout). */
  const staffUiVariant = tierLevel === 2 ? "tier2" : tierLevel === 3 ? "tier3" : "tier1";
  const accentPrimary = "#FF7A00";

  const chrome = useMemo(() => {
    const baseFlexPage = {
      width: "100%",
      maxWidth: "100%",
      boxSizing: "border-box",
      display: "flex",
      flexDirection: "column",
      flex: 1,
      minHeight: 0,
      alignSelf: "stretch",
    };
    if (staffUiVariant === "tier3") {
      return {
        rowBorder: "#E5E5E5",
        ...baseFlexPage,
        container: {
          background: "#FFFFFF",
          minHeight: "100vh",
          fontFamily: "'Inter', sans-serif",
          padding: "12px",
          boxSizing: "border-box",
          ...baseFlexPage,
        },
        header: {
          background: "#FFFFFF",
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: "1px solid #E5E5E5",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        },
        title: { color: "#1A1A1A", margin: 0, fontSize: 18, fontWeight: 700 },
        subtitle: { margin: "4px 0 0", fontSize: 11, color: "#4B4B4B", fontWeight: 500 },
        headerRight: { display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" },
        statsOuter: {
          display: "flex",
          alignItems: "center",
          gap: 8,
          background: "#FFF5EB",
          border: "1px solid #FF7A00",
          borderRadius: 8,
          padding: "8px 12px",
        },
        refreshIconBtn: {
          background: "#FFFFFF",
          color: "#344054",
          padding: "8px 14px",
          borderRadius: 8,
          border: "1px solid #D0D5DD",
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          cursor: "pointer",
          fontSize: 13,
          minHeight: 36,
          boxSizing: "border-box",
          whiteSpace: "nowrap",
        },
        primaryBtn: {
          background: "#FF7A00",
          color: "#fff",
          padding: "8px 14px",
          borderRadius: 8,
          border: "none",
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          cursor: "pointer",
          fontSize: 13,
          minHeight: 36,
          boxSizing: "border-box",
          whiteSpace: "nowrap",
        },
        secondaryBtn: {
          background: "#FFFFFF",
          color: "#344054",
          padding: "6px 12px",
          borderRadius: 6,
          border: "1px solid #D0D5DD",
          fontWeight: 500,
          cursor: "pointer",
          fontSize: 12,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
        },
        tabsWrap: {
          display: "flex",
          gap: "8px",
          marginBottom: 12,
          borderBottom: "2px solid #E5E5E5",
          background: "#FFFFFF",
          borderRadius: 8,
          padding: "0 12px",
          border: "1px solid #E5E5E5",
          boxSizing: "border-box",
        },
        tab: (active) => ({
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          padding: "12px 24px",
          border: "none",
          background: "transparent",
          color: active ? "#FF7A00" : "#6B7280",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
          borderBottom: active ? "3px solid #FF7A00" : "3px solid transparent",
          marginBottom: "-2px",
        }),
        searchCard: {
          background: "#FFFFFF",
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: "1px solid #E5E5E5",
        },
        searchContainer: { position: "relative", width: "100%" },
        searchIcon: { position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#6B7280", fontSize: 14 },
        searchInput: {
          width: "100%",
          padding: "8px 8px 8px 32px",
          borderRadius: 6,
          border: "1px solid #E5E5E5",
          background: "#FFFFFF",
          fontSize: 12,
          fontWeight: 500,
          outline: "none",
          boxSizing: "border-box",
        },
        filterSurface: {
          marginBottom: 12,
          padding: 12,
          border: "1px solid #E5E5E5",
          borderRadius: 8,
          background: "#FAFAFA",
          boxSizing: "border-box",
          width: "100%",
        },
        perfPanel: {
          background: "#fff",
          border: "1px solid #E5E5E5",
          borderRadius: 8,
          padding: 24,
          width: "100%",
          flex: 1,
          minHeight: 0,
          boxSizing: "border-box",
          overflow: "auto",
        },
        tableCard: { ...staffTableSurface, overflow: "hidden", padding: 0, flex: 1, minHeight: 0, display: "flex", flexDirection: "column" },
        tableScroll: { ...staffTableScrollWrap, overflowX: "auto" },
        footerBar: {
          flexShrink: 0,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "12px 14px",
          borderTop: "1px solid #E5E5E5",
          background: "#fff",
          fontSize: 13,
          color: "#6B7280",
        },
      };
    }
    return {
      rowBorder: "#E5E5E5",
      ...baseFlexPage,
      container: {
        fontFamily: "'Inter', sans-serif",
        padding: "12px",
        background: "#FFFFFF",
        minHeight: "100vh",
        boxSizing: "border-box",
        ...baseFlexPage,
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
        gap: "8px",
      },
      headerText: { flex: 1 },
      title: { color: "#1A1A1A", margin: 0, fontSize: "18px", fontWeight: 700, marginBottom: "2px" },
      subtitle: { margin: 0, color: "#4B4B4B", fontSize: "11px", fontWeight: 500 },
      headerActions: {
        display: "flex",
        gap: "10px",
        flexWrap: "wrap",
        alignItems: "center",
      },
      statsCard: {
        background: "#FFFFFF",
        padding: "12px",
        borderRadius: "8px",
        border: "1px solid #E5E5E5",
        display: "flex",
        alignItems: "center",
        gap: 10,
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
      statsNumber: { fontSize: "16px", fontWeight: 800, color: "#FF7A00", lineHeight: 1, marginBottom: "2px" },
      statsLabel: { fontSize: "11px", color: "#4B4B4B", fontWeight: 600 },
      refreshButton: {
        background: "#FFFFFF",
        color: "#344054",
        padding: "8px 14px",
        borderRadius: "8px",
        border: "1px solid #D0D5DD",
        fontWeight: 600,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        cursor: "pointer",
        fontSize: "13px",
        minHeight: 36,
        boxSizing: "border-box",
        whiteSpace: "nowrap",
      },
      secondaryBtn: {
        background: "#FFFFFF",
        color: "#344054",
        padding: "6px 12px",
        borderRadius: "6px",
        border: "1px solid #D0D5DD",
        fontWeight: 500,
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        cursor: "pointer",
        fontSize: "12px",
      },
      addButton: {
        background: "#FF7A00",
        color: "#fff",
        padding: "8px 14px",
        borderRadius: "8px",
        border: "none",
        fontWeight: 600,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        cursor: "pointer",
        fontSize: "13px",
        minHeight: 36,
        boxSizing: "border-box",
        whiteSpace: "nowrap",
      },
      tabsWrap: { display: "flex", gap: "0.5rem", marginBottom: "12px", borderBottom: "1px solid #E5E5E5" },
      tab: (active) => ({
        padding: "0.5rem 1rem",
        background: "none",
        border: "none",
        borderBottom: active ? "2px solid #FF7A00" : "2px solid transparent",
        fontWeight: 600,
        color: active ? "#FF7A00" : "#4B4B4B",
        cursor: "pointer",
        transition: "all 0.2s",
        display: "flex",
        alignItems: "center",
        gap: "0.5rem",
        fontSize: "13px",
      }),
      controls: {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: "12px",
        flexWrap: "wrap",
        gap: "8px",
      },
      searchContainer: { position: "relative", flex: 1, minWidth: 0, maxWidth: "400px" },
      searchIcon: { position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#4B4B4B", fontSize: "14px" },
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
        boxSizing: "border-box",
      },
      filterSurface: {
        marginBottom: 12,
        padding: 12,
        border: "1px solid #E5E5E5",
        borderRadius: 8,
        background: "#F9FAFB",
        boxSizing: "border-box",
        width: "100%",
      },
      perfPanel: {
        background: "#fff",
        border: "1px solid #E5E5E5",
        borderRadius: 8,
        padding: 24,
        width: "100%",
        flex: 1,
        minHeight: 0,
        boxSizing: "border-box",
        overflow: "auto",
      },
      tableCard: { ...staffTableSurface, overflow: "hidden", padding: 0, flex: 1, minHeight: 0, display: "flex", flexDirection: "column" },
      tableScroll: { ...staffTableScrollWrap, overflowX: "auto" },
      footerBar: {
        flexShrink: 0,
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "12px 14px",
        borderTop: "1px solid #E5E5E5",
        background: "#fff",
        fontSize: 13,
        color: "#6B7280",
      },
    };
  }, [staffUiVariant]);

  const [activeTab, setActiveTab] = useState("leads");
  useTabFromUrl(setActiveTab, ["leads", "assigned", "mine", "followups", "performance"]);
  const [leads, setLeads] = useState([]);
  const [locations, setLocations] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  const [viewLead, setViewLead] = useState(null);
  const [editLead, setEditLead] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [addLeadSubmitting, setAddLeadSubmitting] = useState(false);
  const [addLeadForm, setAddLeadForm] = useState({
    name: "",
    mobile: "",
    email: "",
    location_id: "",
    notes: "",
    heat: "warm",
    service_interest: "",
  });
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  const [assignModalLead, setAssignModalLead] = useState(null);
  const [assignModalStaffId, setAssignModalStaffId] = useState("");
  const [assignModalSerial, setAssignModalSerial] = useState(0);
  const [bulkComboboxSerial, setBulkComboboxSerial] = useState(0);
  const headerSelectAllRef = useRef(null);
  const [viewHistory, setViewHistory] = useState([]);
  const [viewHistoryLoading, setViewHistoryLoading] = useState(false);
  const [perfData, setPerfData] = useState(null);
  const [perfLoading, setPerfLoading] = useState(false);
  const [perfFrom, setPerfFrom] = useState("");
  const [perfTo, setPerfTo] = useState("");
  /** Performance tab: all_time = no conversion date filter; range = use FROM/TO on invoice/conversion metrics. */
  const [perfDateMode, setPerfDateMode] = useState("all_time");
  /** Tier 1 Performance: false = all assigned leads in company; true = current user only. */
  const [perfMineOnly, setPerfMineOnly] = useState(false);
  /** Tier 1 company-wide: empty = all assignees; otherwise filter metrics and table to this user id. */
  const [perfStaffId, setPerfStaffId] = useState("");
  const [performanceJobModal, setPerformanceJobModal] = useState(null);
  const [leadsPage, setLeadsPage] = useState(1);

  /** Only Leads / Assigned / My assigned tabs render the big leads grid (not Follow-ups or Performance). */
  const showLeadsMainGrid =
    activeTab === "leads" || activeTab === "assigned" || activeTab === "mine";

  const [pendingFollowups, setPendingFollowups] = useState([]);
  const [followupsLoading, setFollowupsLoading] = useState(false);
  const [followupsSearch, setFollowupsSearch] = useState("");
  const [leadNoteDraft, setLeadNoteDraft] = useState("");
  const [leadNoteSaving, setLeadNoteSaving] = useState(false);
  const [followUpModalLead, setFollowUpModalLead] = useState(null);
  const [followUpSubmitting, setFollowUpSubmitting] = useState(false);
  const [followUpForm, setFollowUpForm] = useState({
    dueLocal: "",
    channel: "call",
    message: "",
    meeting_link: "",
    remindEnabled: true,
    remindOffsetMin: 30,
  });
  const [emailFollowupModal, setEmailFollowupModal] = useState(null);
  const [emailFollowupSubject, setEmailFollowupSubject] = useState("");
  const [emailFollowupBody, setEmailFollowupBody] = useState("");
  const [emailFollowupHtml, setEmailFollowupHtml] = useState(false);
  const [emailFollowupSending, setEmailFollowupSending] = useState(false);

  /** Tier 1 Assigned tab: when checked, include leads assigned to Tier 1 / 1A staff (hidden by default). */
  const [includeTier1Assigned, setIncludeTier1Assigned] = useState(false);

  /** Structured filters for the leads table (all non-Performance tabs). */
  const [tableFilters, setTableFilters] = useState({
    channel: "",
    leadType: "",
    locationId: "",
    heat: "",
    qualification: "",
    crmActive: "",
    converted: "",
    assignee: "",
    assignmentStatus: "",
    dateFrom: "",
    dateTo: "",
  });

  const setTableFilter = (key, value) => {
    setTableFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearTableFilters = () => {
    setTableFilters({
      channel: "",
      leadType: "",
      locationId: "",
      heat: "",
      qualification: "",
      crmActive: "",
      converted: "",
      assignee: "",
      assignmentStatus: "",
      dateFrom: "",
      dateTo: "",
    });
    setIncludeTier1Assigned(false);
  };

  /** CRM / conversion filters only when those table columns are visible. */
  const crmTableFiltersVisible = !(activeTab === "leads" && !staffAssigneeMode);
  /** Assignee filter only when Assigned to column exists (Tier 1 Assigned tab). */
  const assigneeFilterVisible = canAssignLeads && activeTab === "assigned";
  /** Leads tab: filter by assigned vs unassigned (Tier 1 only). */
  const assignmentStatusFilterVisible = canAssignLeads && activeTab === "leads";
  /** Assigned tab: optional Tier 1 assignee rows (Tier 1 only). */
  const includeTier1FilterVisible = canAssignLeads && activeTab === "assigned";

  const tableFiltersActive = useMemo(() => {
    if (
      tableFilters.channel ||
      tableFilters.leadType ||
      tableFilters.locationId ||
      tableFilters.dateFrom ||
      tableFilters.dateTo
    )
      return true;
    if (crmTableFiltersVisible) {
      if (
        tableFilters.heat ||
        tableFilters.qualification ||
        tableFilters.crmActive ||
        tableFilters.converted
      )
        return true;
    }
    if (assigneeFilterVisible && tableFilters.assignee) return true;
    if (assignmentStatusFilterVisible && tableFilters.assignmentStatus) return true;
    if (includeTier1FilterVisible && includeTier1Assigned) return true;
    return false;
  }, [
    tableFilters,
    crmTableFiltersVisible,
    assigneeFilterVisible,
    assignmentStatusFilterVisible,
    includeTier1FilterVisible,
    includeTier1Assigned,
  ]);

  useEffect(() => {
    const crmOn = !(activeTab === "leads" && !staffAssigneeMode);
    const assignOn = canAssignLeads && activeTab === "assigned";
    const assignmentOn = canAssignLeads && activeTab === "leads";
    setTableFilters((prev) => ({
      ...prev,
      ...(!crmOn ? { heat: "", qualification: "", crmActive: "", converted: "" } : {}),
      ...(!assignOn ? { assignee: "" } : {}),
      ...(!assignmentOn ? { assignmentStatus: "" } : {}),
    }));
    if (activeTab !== "assigned") setIncludeTier1Assigned(false);
  }, [activeTab, staffAssigneeMode, canAssignLeads]);

  useEffect(() => {
    if (perfMineOnly) setPerfStaffId("");
  }, [perfMineOnly]);

  const token = () => localStorage.getItem("accessToken");

  const syncFromMeta = useCallback(async () => {
    const res = await axios.post(
      getApiUrl(`${LA}/leads/sync-from-meta`),
      {},
      { headers: { Authorization: `Bearer ${token()}` }, timeout: 120000 }
    );
    return res.data;
  }, []);

  const fetchLeads = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const res = await axios.get(getApiUrl(`${LA}/leads`), {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (res.data.success) setLeads(res.data.leads || []);
    } catch (e) {
      console.error(e);
      showError(e.response?.data?.message || "Failed to load leads");
    } finally {
      setLoading(false);
    }
  }, []);

  /** Refresh: Tier 1 — Meta sync + reload; Tier 2/3 — reload from DB only. */
  const refreshLeads = useCallback(async () => {
    if (staffAssigneeMode) {
      await fetchLeads();
      return;
    }
    try {
      setLoading(true);
      const data = await syncFromMeta();
      const ins = data?.total_inserted ?? 0;
      showSuccess(ins ? `Imported ${ins} new lead(s) from Meta` : "Already up to date with Meta");
    } catch (e) {
      showError(e.response?.data?.message || e.response?.data?.error || "Meta sync failed (list may be stale)");
    } finally {
      await fetchLeads();
    }
  }, [staffAssigneeMode, syncFromMeta, fetchLeads]);

  const fetchLocations = useCallback(async () => {
    try {
      const res = await axios.get(getApiUrl("locations"), {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (res.data.success) setLocations(res.data.locations || []);
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchStaff = useCallback(async () => {
    if (staffAssigneeMode) return;
    try {
      const res = await axios.get(getApiUrl(`${LA}/team-members`), {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (res.data.success) setStaff(res.data.members || []);
    } catch (e) {
      console.error(e);
    }
  }, [staffAssigneeMode]);

  useEffect(() => {
    fetchLocations();
    fetchStaff();
  }, [fetchLocations, fetchStaff]);

  /** Load from DB only; Meta sync runs when you click Sync leads. */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await fetchLeads();
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchLeads]);

  const refreshPendingFollowups = useCallback(async () => {
    try {
      setFollowupsLoading(true);
      const res = await axios.get(getApiUrl(`${LA}/followups`), {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (res.data?.success) setPendingFollowups(res.data.followups || []);
      else setPendingFollowups([]);
    } catch (e) {
      console.error(e);
      showError(e.response?.data?.message || "Failed to load follow-ups");
      setPendingFollowups([]);
    } finally {
      setFollowupsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== "followups") return;
    refreshPendingFollowups();
  }, [activeTab, refreshPendingFollowups]);

  const patchLead = async (id, body) => {
    const res = await axios.patch(getApiUrl(`${LA}/leads/${id}`), body, {
      headers: { Authorization: `Bearer ${token()}` },
    });
    if (!res.data.success) throw new Error(res.data.message);
    return res.data.lead;
  };

  const fetchPerformance = useCallback(async () => {
    try {
      setPerfLoading(true);
      const res = await axios.get(getApiUrl(`${LA}/performance`), {
        headers: { Authorization: `Bearer ${token()}` },
        params: {
          ...(perfDateMode === "range" && perfFrom ? { date_from: perfFrom } : {}),
          ...(perfDateMode === "range" && perfTo ? { date_to: perfTo } : {}),
          ...(isTier1Like && !staffAssigneeMode ? { mine_only: perfMineOnly ? "1" : "0" } : {}),
          ...(isTier1Like && !staffAssigneeMode && !perfMineOnly && perfStaffId
            ? { staff_id: perfStaffId }
            : {}),
        },
      });
      if (res.data.success) setPerfData(res.data.performance);
    } catch (e) {
      console.error(e);
      showError(e.response?.data?.message || "Failed to load performance");
    } finally {
      setPerfLoading(false);
    }
  }, [perfDateMode, perfFrom, perfTo, isTier1Like, staffAssigneeMode, perfMineOnly, perfStaffId]);

  const openPerformanceJobModal = useCallback(async (jobPkId) => {
    if (jobPkId == null || jobPkId === "") return;
    try {
      const raw = await jobsAPI.getById(jobPkId);
      const fullJob = raw?.data ?? raw;
      setPerformanceJobModal(fullJob);
    } catch (e) {
      console.error(e);
      showError(e.response?.data?.message || e.message || "Could not open job");
    }
  }, []);

  useEffect(() => {
    if (activeTab !== "performance") return;
    fetchPerformance();
  }, [activeTab, fetchPerformance]);

  useEffect(() => {
    if (activeTab !== "performance") setPerformanceJobModal(null);
  }, [activeTab]);

  const handleCrmFieldSave = async (lead, field, raw) => {
    try {
      const body =
        field === "heat"
          ? { heat: raw }
          : field === "qualification_flag"
            ? { qualification_flag: raw }
            : field === "is_crm_active"
              ? { is_crm_active: raw === "true" }
              : {};
      const updated = await patchLead(lead.id, body);
      setLeads((prevL) => prevL.map((l) => (l.id === lead.id ? { ...l, ...updated } : l)));
      showSuccess("Saved");
    } catch (e) {
      showError(e.response?.data?.message || e.message || "Save failed");
      fetchLeads();
    }
  };

  const handleInlineBlur = async (lead, field, value) => {
    const prev =
      field === "mobile"
        ? lead.mobile
        : field === "email"
          ? lead.email
          : field === "location_id"
            ? lead.location_id
            : field === "campaign_name"
              ? lead.campaign_name ?? lead.ui_campaign
              : field === "ad_name"
                ? lead.ad_name ?? lead.ui_ad
                : null;
    if (String(value ?? "") === String(prev ?? "")) return;
    try {
      const body =
        field === "location_id"
          ? { location_id: value || null }
          : { [field]: value === "" ? null : value };
      const updated = await patchLead(lead.id, body);
      setLeads((prevL) => prevL.map((l) => (l.id === lead.id ? { ...l, ...updated } : l)));
      showSuccess("Saved");
    } catch (e) {
      showError(e.response?.data?.message || e.message || "Save failed");
      fetchLeads();
    }
  };

  const filteredAll = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter((l) => {
      const parts = [
        l.name,
        l.mobile,
        l.email,
        l.ui_channel,
        l.ui_lead_type,
        l.ui_campaign,
        l.ui_ad,
        l.assigned_to_name,
        l.location_name,
        fmtLeadDateTime(l.ui_display_at || l.lead_event_at || l.created_at),
      ];
      return parts.some((p) => String(p || "").toLowerCase().includes(q));
    });
  }, [leads, search]);

  const leadTypeOptions = useMemo(() => {
    const s = new Set();
    leads.forEach((l) => {
      if (l.ui_lead_type) s.add(l.ui_lead_type);
    });
    return [...s].sort((a, b) => a.localeCompare(b));
  }, [leads]);

  const filteredByTableFilters = useMemo(() => {
    const f = tableFilters;
    const crmOn = !(activeTab === "leads" && !staffAssigneeMode);
    const assignOn = canAssignLeads && activeTab === "assigned";

    return filteredAll.filter((l) => {
      if (f.channel && inferSlugFromLead(l) !== f.channel) return false;
      if (f.leadType && String(l.ui_lead_type || "") !== f.leadType) return false;
      if (f.locationId && String(l.location_id ?? "") !== f.locationId) return false;
      if (crmOn) {
        if (f.heat && String(l.heat || "warm") !== f.heat) return false;
        if (f.qualification && String(l.qualification_flag || "unset") !== f.qualification) return false;
        if (f.crmActive === "true" && l.is_crm_active === false) return false;
        if (f.crmActive === "false" && l.is_crm_active !== false) return false;
        if (f.converted === "yes" && l.status !== "converted") return false;
        if (f.converted === "no" && l.status === "converted") return false;
      }
      if (assignOn) {
        if (f.assignee && String(l.assigned_to ?? "") !== f.assignee) return false;
      }
      if (assignmentStatusFilterVisible) {
        if (f.assignmentStatus === "assigned" && !isLeadAssigned(l)) return false;
        if (f.assignmentStatus === "not_assigned" && isLeadAssigned(l)) return false;
      }
      const raw = l.ui_display_at || l.lead_event_at || l.created_at;
      if (f.dateFrom || f.dateTo) {
        if (!raw) return false;
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) return false;
        if (f.dateFrom) {
          const from = new Date(`${f.dateFrom}T00:00:00`);
          if (d < from) return false;
        }
        if (f.dateTo) {
          const to = new Date(`${f.dateTo}T23:59:59.999`);
          if (d > to) return false;
        }
      }
      return true;
    });
  }, [filteredAll, tableFilters, activeTab, staffAssigneeMode, canAssignLeads, assignmentStatusFilterVisible]);

  const tabRows = useMemo(() => {
    if (!showLeadsMainGrid) return [];
    if (staffAssigneeMode) return filteredByTableFilters;
    if (activeTab === "assigned") {
      return filteredByTableFilters.filter((l) => {
        if (!isLeadAssigned(l)) return false;
        if (includeTier1Assigned) return true;
        return !isTier1Assignee(l);
      });
    }
    if (activeTab === "mine") return filteredByTableFilters.filter((l) => l.assigned_to === currentUserId);
    return filteredByTableFilters;
  }, [showLeadsMainGrid, staffAssigneeMode, activeTab, filteredByTableFilters, currentUserId, includeTier1Assigned]);

  /** Tier 1 "Leads" tab only: hide CRM summary columns (still in View/Edit). Staff "My leads" keeps them for inline edits. */
  const hideLeadsTabExtraColumns = activeTab === "leads" && !staffAssigneeMode;
  /** Tier 1 assigned/mine + Tier 2/3 My leads: unified column labels (Lead Condition, Lead Quality, etc.). */
  const useAssignedTabColumnLabels =
    staffAssigneeMode || activeTab === "assigned" || activeTab === "mine";
  /** Hide table Edit action on main Leads tab only; Assigned / My assigned keep Edit. */
  const hideEditActionOnLeadsTab = hideLeadsTabExtraColumns;
  const showBulkCheckboxes = canAssignLeads && activeTab === "leads";
  /** Per-row Assign icon only on main Leads tab; hide on Assigned / My assigned leads. */
  const showRowAssignAction = canAssignLeads && !staffAssigneeMode && activeTab === "leads";
  /** Follow-up on Tier 2/3 My leads and Tier 1 My assigned leads (not Tier 1 Assigned leads). */
  const showFollowUpColumn =
    staffAssigneeMode || activeTab === "mine";
  /** Assigned to column only on Tier 1 "Assigned leads" tab (hidden on My leads / My assigned leads). */
  const showAssignedToColumn = !staffAssigneeMode && activeTab === "assigned";
  /** Reserve enough width so view / edit / assign / follow-up icon buttons are not clipped. */
  const actionsColumnMinWidth = useMemo(() => {
    let count = 1;
    if (!hideEditActionOnLeadsTab) count += 1;
    if (showRowAssignAction) count += 1;
    if (showFollowUpColumn) count += 1;
    const btnSize = 34;
    const gap = 6;
    const cellPad = 32;
    const extra = 20;
    return count * btnSize + Math.max(0, count - 1) * gap + cellPad + extra;
  }, [hideEditActionOnLeadsTab, showRowAssignAction, showFollowUpColumn]);
  /** Fixed / proportional column widths — compact date, roomy actions (Tier 1 + Tier 2/3 My leads). */
  const leadsTableCol = useMemo(() => {
    const actions = Math.max(actionsColumnMinWidth, showFollowUpColumn ? 156 : 128);
    if (hideLeadsTabExtraColumns) {
      return {
        date: "68px",
        leadName: "12%",
        leadType: "9%",
        phone: "9%",
        email: "10%",
        location: "9%",
        campaign: "9%",
        ads: "8%",
        actions,
      };
    }
    return {
      date: "68px",
      leadName: "10%",
      leadType: "8%",
      phone: "7.5%",
      email: "8.5%",
      heat: "5.5%",
      qualification: "5.5%",
      active: "5%",
      converted: "4%",
      convRevenue: "5.5%",
      location: "5%",
      campaign: "5%",
      ads: "4.5%",
      assignedTo: "7%",
      actions,
    };
  }, [hideLeadsTabExtraColumns, actionsColumnMinWidth, showFollowUpColumn]);
  const leadsActionsColStyle = {
    width: `${leadsTableCol.actions}px`,
    minWidth: `${leadsTableCol.actions}px`,
    overflow: "visible",
  };
  const leadsDateColStyle = {
    width: leadsTableCol.date,
    minWidth: leadsTableCol.date,
    maxWidth: leadsTableCol.date,
    padding: "8px 4px",
  };

  const filteredFollowups = useMemo(() => {
    const q = followupsSearch.trim().toLowerCase();
    if (!q) return pendingFollowups;
    return pendingFollowups.filter((row) => {
      const l = row.lead || {};
      const blob = [l.name, l.contact_name, l.mobile, l.email, l.ui_campaign, row.message, row.meeting_link]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }, [pendingFollowups, followupsSearch]);

  const canAddNotesOnViewLead = Boolean(
    viewLead?.assigned_to != null &&
      (isTier1Like || Number(viewLead.assigned_to) === Number(currentUserId))
  );

  const perfSelectedStaffShortName = useMemo(() => {
    if (!perfStaffId) return null;
    const m = staff.find((x) => String(x.id) === String(perfStaffId));
    return m ? m.name || m.email || `Staff #${perfStaffId}` : null;
  }, [perfStaffId, staff]);

  /** Performance tab: four lead KPIs (all-time vs in-range comes from API via date_range_applied). */
  const performanceSummaryRows = useMemo(() => {
    if (!perfData) return null;
    let assignedLabel = "Assigned leads";
    if (isTier1Like && !staffAssigneeMode) {
      if (perfMineOnly) {
        assignedLabel = "Assigned leads";
      } else if (perfStaffId) {
        const m = staff.find((x) => String(x.id) === String(perfStaffId));
        assignedLabel = m
          ? `Assigned leads (${staffOptionLabel(m)})`
          : `Assigned leads (staff #${perfStaffId})`;
      } else {
        assignedLabel = "Assigned leads (all staff)";
      }
    }
    const rangeOn = !!perfData.date_range_applied;
    const converted =
      perfData.converted_count ??
      (rangeOn ? perfData.converted_in_period : perfData.converted_all_time);
    const revenue =
      perfData.revenue_from_conversions ??
      (rangeOn ? perfData.revenue_from_conversions_in_period : perfData.revenue_from_conversions_all_time);
    const ratePct =
      perfData.conversion_rate_pct ??
      (rangeOn ? perfData.conversion_rate_in_period_pct : perfData.conversion_rate_all_time_pct);
    return [
      { key: "assigned", label: assignedLabel, value: perfData.total_assigned_leads },
      { key: "converted", label: "Converted leads", value: converted },
      {
        key: "rev",
        label: "Revenue from conversions",
        value: fmtMoney(revenue),
      },
      {
        key: "rate",
        label: "Lead conversion rate",
        value: `${ratePct}%`,
      },
    ];
  }, [perfData, isTier1Like, staffAssigneeMode, perfMineOnly, perfStaffId, staff]);

  const upsellSummaryRows = useMemo(() => {
    if (!perfData) return null;
    const uk = perfData.upsell_kpis || {
      jobs_with_upsell: 0,
      upsell_revenue: 0,
      total_invoiced_jobs: 0,
      upsell_conversion_rate_pct: "0.00",
    };
    return [
      { key: "u_jobs", label: "Jobs with an upsell", value: uk.jobs_with_upsell },
      { key: "u_rev", label: "Upsell revenue", value: fmtMoney(uk.upsell_revenue) },
      { key: "u_total", label: "Jobs invoiced (with job link)", value: uk.total_invoiced_jobs },
      {
        key: "u_rate",
        label: "Upsell conversion rate",
        value: `${uk.upsell_conversion_rate_pct}%`,
      },
    ];
  }, [perfData]);

  /** Human-readable invoice/conversion range for performance section blurbs. */
  const perfAppliedRangeLabel = useMemo(() => {
    if (!perfData?.date_range_applied) return null;
    const from = perfData.date_from ? String(perfData.date_from).split("T")[0] : null;
    const to = perfData.date_to ? String(perfData.date_to).split("T")[0] : null;
    if (from && to) return from === to ? from : `${from} – ${to}`;
    if (from) return `${from} (from)`;
    if (to) return `${to} (to)`;
    return "the selected range";
  }, [perfData?.date_range_applied, perfData?.date_from, perfData?.date_to]);

  const performanceLeads = perfData?.performance_leads ?? [];
  const upsellLines = perfData?.upsell_lines ?? [];

  const leadsTotalPages = Math.max(1, Math.ceil(tabRows.length / LEADS_PAGE_SIZE));
  const leadsPageSafe = Math.min(leadsPage, leadsTotalPages);
  const paginatedTabRows = useMemo(() => {
    const start = (leadsPageSafe - 1) * LEADS_PAGE_SIZE;
    return tabRows.slice(start, start + LEADS_PAGE_SIZE);
  }, [tabRows, leadsPageSafe]);

  useEffect(() => {
    setLeadsPage(1);
  }, [activeTab, search, tableFilters, includeTier1Assigned]);

  useEffect(() => {
    setSelectedLeadIds([]);
  }, [activeTab, search, tableFilters, includeTier1Assigned]);

  useEffect(() => {
    setLeadsPage((p) => {
      const tp = Math.max(1, Math.ceil(tabRows.length / LEADS_PAGE_SIZE));
      return p > tp ? tp : p;
    });
  }, [tabRows.length]);

  const selectablePageLeadIds = useMemo(
    () => paginatedTabRows.filter((l) => !isLeadAssigned(l)).map((l) => l.id),
    [paginatedTabRows]
  );
  const allPageSelected =
    selectablePageLeadIds.length > 0 && selectablePageLeadIds.every((id) => selectedLeadIds.includes(id));
  const somePageSelected =
    selectablePageLeadIds.some((id) => selectedLeadIds.includes(id)) && !allPageSelected;

  useEffect(() => {
    const el = headerSelectAllRef.current;
    if (el) el.indeterminate = somePageSelected;
  }, [somePageSelected]);

  const selectedLeadsForBulk = useMemo(() => {
    const idSet = new Set(selectedLeadIds);
    return leads.filter((l) => idSet.has(l.id));
  }, [leads, selectedLeadIds]);

  const toggleLeadSelected = (id) => {
    const lead = leads.find((l) => l.id === id);
    if (lead && isLeadAssigned(lead)) return;
    setSelectedLeadIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllOnPage = () => {
    if (selectablePageLeadIds.length === 0) return;
    if (allPageSelected) {
      setSelectedLeadIds((prev) => prev.filter((id) => !selectablePageLeadIds.includes(id)));
    } else {
      setSelectedLeadIds((prev) => [...new Set([...prev, ...selectablePageLeadIds])]);
    }
  };

  useEffect(() => {
    if (!viewLead) {
      setViewHistory([]);
      setLeadNoteDraft("");
      return;
    }
    setLeadNoteDraft("");
    let cancelled = false;
    setViewHistoryLoading(true);
    axios
      .get(getApiUrl(`${LA}/leads/${viewLead.id}/history`), {
        headers: { Authorization: `Bearer ${token()}` },
      })
      .then((res) => {
        if (!cancelled && res.data?.success) setViewHistory(res.data.history || []);
      })
      .catch(() => {
        if (!cancelled) setViewHistory([]);
      })
      .finally(() => {
        if (!cancelled) setViewHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [viewLead]);

  const handleRowAssign = async (leadId, assigneeIdStr) => {
    if (!assigneeIdStr) return false;
    const assignee_id = parseInt(assigneeIdStr, 10);
    try {
      await axios.post(
        getApiUrl(`${LA}/leads/assign`),
        { assignments: [{ lead_id: leadId, assignee_id }] },
        { headers: { Authorization: `Bearer ${token()}` } }
      );
      showSuccess("Lead assigned");
      fetchLeads();
      return true;
    } catch (e) {
      showError(e.response?.data?.message || "Assignment failed");
      return false;
    }
  };

  const submitBulk = async () => {
    if (!bulkAssigneeId) {
      showError("Select a staff member");
      return;
    }
    if (!selectedLeadIds.length) {
      showError("No leads selected");
      return;
    }
    const assignee_id = parseInt(bulkAssigneeId, 10);
    const pairs = selectedLeadIds.map((lead_id) => ({ lead_id, assignee_id }));
    try {
      await axios.post(
        getApiUrl(`${LA}/leads/assign`),
        { assignments: pairs },
        { headers: { Authorization: `Bearer ${token()}` } }
      );
      showSuccess(`Assigned ${pairs.length} lead(s)`);
      setBulkOpen(false);
      setBulkAssigneeId("");
      setSelectedLeadIds([]);
      fetchLeads();
    } catch (e) {
      showError(e.response?.data?.message || "Bulk assign failed");
    }
  };

  const openAddLeadModal = useCallback(() => {
    setAddLeadForm({
      name: "",
      mobile: "",
      email: "",
      location_id: "",
      notes: "",
      heat: "warm",
      service_interest: "",
    });
    setAddLeadOpen(true);
  }, []);

  const submitAddLead = async () => {
    const nm = addLeadForm.name?.trim();
    const mob = (addLeadForm.mobile || "").trim();
    if (!nm && !mob) {
      showError("Enter a lead name or phone number");
      return;
    }
    setAddLeadSubmitting(true);
    try {
      await axios.post(
        getApiUrl(`${LA}/leads`),
        {
          ...(nm ? { name: nm } : {}),
          ...(mob ? { mobile: mob } : {}),
          email: addLeadForm.email?.trim() || undefined,
          location_id: addLeadForm.location_id || undefined,
          notes: addLeadForm.notes?.trim() || undefined,
          heat: addLeadForm.heat,
          service_interest: addLeadForm.service_interest?.trim() || undefined,
          source: "manual",
        },
        { headers: { Authorization: `Bearer ${token()}` } }
      );
      showSuccess("Lead added");
      setAddLeadOpen(false);
      fetchLeads();
    } catch (e) {
      showError(e.response?.data?.message || "Could not create lead");
    } finally {
      setAddLeadSubmitting(false);
    }
  };

  const thStyle = (extra = {}) => staffStickyTh(extra);
  const tdStyle = (rowIdx, extra = {}) => ({
    ...staffTdFixed(),
    borderBottom: `1px solid ${chrome.rowBorder}`,
    ...(staffUiVariant === "tier3" && { background: rowIdx % 2 === 0 ? "#FFFFFF" : "#FAFAFA" }),
    ...extra,
  });

  const leadRowHighlight = (lead) => {
    if (activeTab === "leads" && !staffAssigneeMode && isLeadAssigned(lead)) {
      return { background: ASSIGNED_ROW_BG };
    }
    if (
      activeTab === "assigned" &&
      !staffAssigneeMode &&
      Number(lead.assigned_to) === Number(currentUserId)
    ) {
      return { background: ASSIGNED_ROW_BG };
    }
    return {};
  };

  const leadRowTdStyle = (lead, rowIdx, extra = {}) =>
    tdStyle(rowIdx, { ...leadRowHighlight(lead), ...extra });

  const renderEditFormFields = (form, setForm) => (
    <div style={{ display: "grid", gap: 12 }}>
      <PhoneInput
        label="Phone"
        value={form.mobile}
        onChange={(fullPhone) => setForm((f) => ({ ...f, mobile: fullPhone }))}
        inputStyle={inputStyle}
      />
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Email</div>
        <input
          style={inputStyle}
          value={form.email}
          onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
        />
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Location</div>
        <select
          style={inputStyle}
          value={form.location_id || ""}
          onChange={(e) => setForm((f) => ({ ...f, location_id: e.target.value }))}
        >
          <option value="">— None —</option>
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.name}
            </option>
          ))}
        </select>
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Channel</div>
        <select
          style={inputStyle}
          value={form.lead_channel}
          onChange={(e) => setForm((f) => ({ ...f, lead_channel: e.target.value }))}
        >
          {CHANNEL_SLUGS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Campaign</div>
        <input
          style={inputStyle}
          value={form.campaign_name}
          onChange={(e) => setForm((f) => ({ ...f, campaign_name: e.target.value }))}
        />
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Ad</div>
        <input style={inputStyle} value={form.ad_name} onChange={(e) => setForm((f) => ({ ...f, ad_name: e.target.value }))} />
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Heat</div>
        <select style={inputStyle} value={form.heat || "warm"} onChange={(e) => setForm((f) => ({ ...f, heat: e.target.value }))}>
          <option value="cold">Cold</option>
          <option value="warm">Warm</option>
          <option value="hot">Hot</option>
        </select>
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>Qualification</div>
        <select
          style={inputStyle}
          value={form.qualification_flag || "unset"}
          onChange={(e) => setForm((f) => ({ ...f, qualification_flag: e.target.value }))}
        >
          <option value="unset">Unset</option>
          <option value="qualified">Qualified</option>
          <option value="not_qualified">Not qualified</option>
        </select>
      </label>
      <label style={{ fontSize: 12 }}>
        <div style={{ marginBottom: 4, fontWeight: 600 }}>CRM active</div>
        <select
          style={inputStyle}
          value={form.is_crm_active === false ? "false" : "true"}
          onChange={(e) => setForm((f) => ({ ...f, is_crm_active: e.target.value === "true" }))}
        >
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </label>
    </div>
  );

  const [editFormState, setEditFormState] = useState(null);
  useEffect(() => {
    if (editLead) {
      setEditFormState({
        mobile: editLead.mobile ?? "",
        email: editLead.email ?? "",
        location_id: editLead.location_id ?? "",
        lead_channel: editLead.lead_channel || inferSlugFromLead(editLead),
        campaign_name: editLead.campaign_name ?? editLead.ui_campaign ?? "",
        ad_name: editLead.ad_name ?? editLead.ui_ad ?? "",
        heat: editLead.heat || "warm",
        qualification_flag: editLead.qualification_flag || "unset",
        is_crm_active: editLead.is_crm_active !== false,
      });
    } else setEditFormState(null);
  }, [editLead]);

  useLiveRefresh(fetchLeads);

  return (
    <CrmSkeleton name="tier1-leads-allotted" loading={loading || perfLoading} layout="tier1-leads-allotted">
      <div style={chrome.container}>
      {(staffUiVariant === "tier1" || staffUiVariant === "tier2") && (
        <div style={chrome.headerContainer}>
          <div className={TIER1_PAGE_HEADER} style={chrome.headerContent}>
            <div style={chrome.headerText}>
              <h1 className="crm-page-header__title">{staffAssigneeMode ? "My leads" : "Leads Management"}</h1>
              <p className="crm-page-header__subtitle">
                {staffAssigneeMode
                  ? "Leads assigned to you — edit contact fields, campaign, ads, heat, qualification, and CRM active flag."
                  : "Manage leads, assignments, contact details, and CRM flags"}
              </p>
            </div>
            <div className={TIER1_PAGE_ACTIONS} style={chrome.headerActions}>
              <div style={chrome.statsCard}>
                <div style={chrome.statsIcon}>
                  <FiTrendingUp size={14} color="#FF7A00" />
                </div>
                <div>
                  <div style={chrome.statsNumber}>{activeTab === "followups" ? pendingFollowups.length : leads.length}</div>
                  <div style={chrome.statsLabel}>{activeTab === "followups" ? "Scheduled follow-ups" : "Total leads"}</div>
                </div>
              </div>
              <button
                type="button"
                style={{
                  ...chrome.refreshButton,
                  opacity: loading ? 0.65 : 1,
                  cursor: loading ? "not-allowed" : "pointer",
                }}
                onClick={refreshLeads}
                disabled={loading}
                title="Pull new leads from Meta and refresh the list"
              >
                <FiRefreshCw size={14} style={{ flexShrink: 0 }} aria-hidden />
                Sync leads
              </button>
              {canAssignLeads && (
                <>
                  <button type="button" style={chrome.addButton} onClick={openAddLeadModal}>
                    <FiPlus size={14} style={{ flexShrink: 0 }} aria-hidden />
                    Add lead
                  </button>
                  <button
                    type="button"
                    style={{
                      ...chrome.addButton,
                      opacity: selectedLeadIds.length === 0 ? 0.5 : 1,
                      cursor: selectedLeadIds.length === 0 ? "not-allowed" : "pointer",
                    }}
                    disabled={selectedLeadIds.length === 0}
                    onClick={() => {
                      setBulkComboboxSerial((s) => s + 1);
                      setBulkAssigneeId("");
                      setBulkOpen(true);
                    }}
                  >
                    <FiUserPlus size={14} style={{ flexShrink: 0 }} aria-hidden />
                    Assign leads
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {staffUiVariant === "tier3" && (
        <div style={chrome.header}>
          <div>
            <h1 className="crm-page-header__title">{staffAssigneeMode ? "My leads" : "Leads Management"}</h1>
            <p className="crm-page-header__subtitle">
              {staffAssigneeMode
                ? "Leads assigned to you — edit contact fields, campaign, ads, heat, qualification, and CRM active flag."
                : "Manage leads, assignments, contact details, and CRM flags"}
            </p>
          </div>
          <div style={chrome.headerRight}>
            <div style={chrome.statsOuter}>
              <FiTrendingUp size={16} color="#FF7A00" />
              <div>
                  <div style={{ fontSize: "16px", fontWeight: 800, color: "#FF7A00", lineHeight: 1, marginBottom: 2 }}>
                    {activeTab === "followups" ? pendingFollowups.length : leads.length}
                  </div>
                  <div style={{ fontSize: "11px", color: "#4B4B4B", fontWeight: 600 }}>
                    {activeTab === "followups" ? "Follow-ups" : "Total leads"}
                  </div>
              </div>
            </div>
            <button
              type="button"
              style={{
                ...chrome.refreshIconBtn,
                opacity: loading ? 0.65 : 1,
                cursor: loading ? "not-allowed" : "pointer",
              }}
              onClick={refreshLeads}
              disabled={loading}
              title="Pull new leads from Meta and refresh the list"
            >
              <FiRefreshCw size={14} style={{ flexShrink: 0 }} aria-hidden />
              Sync leads
            </button>
            {canAssignLeads && (
              <>
                <button type="button" style={chrome.primaryBtn} onClick={openAddLeadModal}>
                  <FiPlus size={14} style={{ flexShrink: 0 }} aria-hidden />
                  Add lead
                </button>
                <button
                  type="button"
                  style={{
                    ...chrome.primaryBtn,
                    opacity: selectedLeadIds.length === 0 ? 0.5 : 1,
                    cursor: selectedLeadIds.length === 0 ? "not-allowed" : "pointer",
                  }}
                  disabled={selectedLeadIds.length === 0}
                  onClick={() => {
                    setBulkComboboxSerial((s) => s + 1);
                    setBulkAssigneeId("");
                    setBulkOpen(true);
                  }}
                >
                  <FiUserPlus size={14} style={{ flexShrink: 0 }} aria-hidden />
                  Assign leads
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <div style={chrome.tabsWrap} className="tier1-tabs-scroll">
        {(staffAssigneeMode
          ? [
              { id: "leads", label: "My leads" },
              { id: "followups", label: "Follow-ups" },
              { id: "performance", label: "Performance", icon: FiBarChart2 },
            ]
          : [
              { id: "leads", label: "Leads" },
              { id: "assigned", label: "Assigned leads" },
              { id: "mine", label: "My assigned leads" },
              { id: "followups", label: "Follow-ups" },
              { id: "performance", label: "Performance", icon: FiBarChart2 },
            ]
        ).map((t) => {
          const TabIcon = t.icon;
          const iconSize = staffUiVariant === "tier3" ? 16 : 14;
          return (
            <button key={t.id} type="button" onClick={() => setActiveTab(t.id)} style={chrome.tab(activeTab === t.id)}>
              {TabIcon ? <TabIcon size={iconSize} /> : null}
              {t.label}
            </button>
          );
        })}
      </div>

      {showLeadsMainGrid && (
        <>
          {staffUiVariant === "tier3" ? (
            <div style={chrome.searchCard}>
              <div style={chrome.searchContainer} className="tier1-search-field">
                <FiSearch style={chrome.searchIcon} />
                <input
                  placeholder="Search name, phone, email, type, campaign, date…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={chrome.searchInput}
                />
              </div>
            </div>
          ) : (
            <div style={chrome.controls}>
              <div style={chrome.searchContainer} className="tier1-search-field">
                <FiSearch style={chrome.searchIcon} />
                <input
                  placeholder="Search name, phone, email, type, campaign, date…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={chrome.searchInput}
                />
              </div>
            </div>
          )}

          <div style={chrome.filterSurface}>
            <div
              style={{
                overflowX: "auto",
                overflowY: "hidden",
                WebkitOverflowScrolling: "touch",
                margin: 0,
                paddingBottom: 4,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "nowrap",
                  alignItems: "flex-end",
                  gap: 10,
                  width: "max-content",
                  minWidth: "100%",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 136 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>CHANNEL</span>
                  <select
                    style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                    value={tableFilters.channel}
                    onChange={(e) => setTableFilter("channel", e.target.value)}
                  >
                    <option value="">All channels</option>
                    {CHANNEL_SLUGS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 136 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>LEAD TYPE</span>
                  <select
                    style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                    value={tableFilters.leadType}
                    onChange={(e) => setTableFilter("leadType", e.target.value)}
                  >
                    <option value="">All types</option>
                    {leadTypeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 136 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>LOCATION</span>
                  <select
                    style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                    value={tableFilters.locationId}
                    onChange={(e) => setTableFilter("locationId", e.target.value)}
                  >
                    <option value="">All locations</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={String(loc.id)}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 132 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>DATE FROM</span>
                  <input
                    type="date"
                    value={tableFilters.dateFrom}
                    onChange={(e) => setTableFilter("dateFrom", e.target.value)}
                    style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }}
                  />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 132 }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>DATE TO</span>
                  <input
                    type="date"
                    value={tableFilters.dateTo}
                    onChange={(e) => setTableFilter("dateTo", e.target.value)}
                    style={{ ...inputStyle, width: "100%", boxSizing: "border-box" }}
                  />
                </div>
                {assignmentStatusFilterVisible && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 148 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>
                      ASSIGNMENT
                    </span>
                    <select
                      style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                      value={tableFilters.assignmentStatus}
                      onChange={(e) => setTableFilter("assignmentStatus", e.target.value)}
                    >
                      <option value="">All</option>
                      <option value="assigned">Assigned</option>
                      <option value="not_assigned">Not assigned</option>
                    </select>
                  </div>
                )}
                {crmTableFiltersVisible && (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 128 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>
                        {useAssignedTabColumnLabels ? "LEAD CONDITION" : "HEAT"}
                      </span>
                      <select
                        style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                        value={tableFilters.heat}
                        onChange={(e) => setTableFilter("heat", e.target.value)}
                      >
                        <option value="">All</option>
                        <option value="cold">Cold</option>
                        <option value="warm">Warm</option>
                        <option value="hot">Hot</option>
                      </select>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 140 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>
                        {useAssignedTabColumnLabels ? "LEAD QUALITY" : "QUALIFICATION"}
                      </span>
                      <select
                        style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                        value={tableFilters.qualification}
                        onChange={(e) => setTableFilter("qualification", e.target.value)}
                      >
                        <option value="">All</option>
                        <option value="unset">Unset</option>
                        <option value="qualified">Qualified</option>
                        <option value="not_qualified">Not qualified</option>
                      </select>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 128 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>
                        {useAssignedTabColumnLabels ? "LEAD STATUS" : "CRM ACTIVE"}
                      </span>
                      <select
                        style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                        value={tableFilters.crmActive}
                        onChange={(e) => setTableFilter("crmActive", e.target.value)}
                      >
                        <option value="">All</option>
                        <option value="true">Active</option>
                        <option value="false">Inactive</option>
                      </select>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 118 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>CONVERTED</span>
                      <select
                        style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                        value={tableFilters.converted}
                        onChange={(e) => setTableFilter("converted", e.target.value)}
                      >
                        <option value="">All</option>
                        <option value="yes">Yes</option>
                        <option value="no">No</option>
                      </select>
                    </div>
                  </>
                )}
                {assigneeFilterVisible && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", width: 200 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>ASSIGNED TO</span>
                    <select
                      style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                      value={tableFilters.assignee}
                      onChange={(e) => setTableFilter("assignee", e.target.value)}
                    >
                      <option value="">Anyone</option>
                      {staff.map((m) => (
                        <option key={m.id} value={String(m.id)}>
                          {staffOptionLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {includeTier1FilterVisible && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto", minWidth: 220 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: theme.textSecondary, letterSpacing: "0.04em" }}>
                      TIER 1 ASSIGNED
                    </span>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        minHeight: 36,
                        padding: "0 10px",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 6,
                        background: "#fff",
                        cursor: "pointer",
                        fontSize: 12,
                        fontWeight: 500,
                        color: theme.textPrimary,
                        userSelect: "none",
                        whiteSpace: "nowrap",
                        boxSizing: "border-box",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={includeTier1Assigned}
                        onChange={(e) => setIncludeTier1Assigned(e.target.checked)}
                        style={{ width: 15, height: 15, accentColor: accentPrimary, cursor: "pointer", flexShrink: 0 }}
                      />
                      Include Tier 1 assigned
                    </label>
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "0 0 auto" }}>
                  <span style={{ fontSize: 10, fontWeight: 700, color: "transparent", letterSpacing: "0.04em", userSelect: "none" }}>.</span>
                  <button
                    type="button"
                    style={{
                      ...btnGhost,
                      padding: "8px 14px",
                      whiteSpace: "nowrap",
                      opacity: tableFiltersActive ? 1 : 0.55,
                    }}
                    disabled={!tableFiltersActive}
                    onClick={clearTableFilters}
                  >
                    Clear filters
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {activeTab === "performance" && (
        <div style={chrome.perfPanel}>
          <h2 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 700 }}>
            {isTier1Like && !staffAssigneeMode
              ? perfMineOnly
                ? "My lead conversion performance"
                : "Lead conversion performance (company-wide)"
              : "My lead conversion performance"}
          </h2>
          <p style={{ margin: "0 0 16px", fontSize: 12, color: theme.textSecondary, maxWidth: 640 }}>
            {isTier1Like && !staffAssigneeMode ? (
              perfMineOnly ? (
                <>
                  Metrics are for leads <strong>assigned to you</strong>. Lead revenue uses invoice totals when a lead was
                  auto-converted. Choose <strong>All time</strong> or a <strong>custom range</strong> below: ranges apply to{" "}
                  <strong>conversion dates</strong> for lead KPIs and <strong>invoice issue dates</strong> for upsell KPIs. The
                  assigned-lead count does not change with dates.
                </>
              ) : perfStaffId ? (
                <>
                  Metrics include leads <strong>assigned to {perfSelectedStaffShortName || "the selected staff member"}</strong>
                  . Lead revenue uses invoice totals when a lead was auto-converted. Use the period control below for all-time vs
                  date-filtered lead conversions and upsell billing (invoice dates).
                </>
              ) : (
                <>
                  Metrics include <strong>every lead in the company that has an assignee</strong> (all staff / tiers). Lead
                  revenue uses invoice totals when a lead was auto-converted. Use the period control below for all-time vs
                  date-filtered lead conversions and upsell billing (invoice dates).
                </>
              )
            ) : (
              <>
                Metrics are for leads currently assigned to you. Lead revenue uses invoice totals when a lead was auto-converted.
                Use <strong>All time</strong> or a <strong>custom range</strong> for conversion dates (leads) and invoice issue
                dates (upsells).
              </>
            )}
          </p>
          {isTier1Like && !staffAssigneeMode && (
            <div style={{ marginBottom: 16 }}>
              <span style={perfFilterLabel}>SCOPE</span>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 600,
                  color: theme.textPrimary,
                  userSelect: "none",
                }}
              >
                <input
                  type="checkbox"
                  checked={perfMineOnly}
                  onChange={(e) => setPerfMineOnly(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: accentPrimary, cursor: "pointer" }}
                />
                My performance only
                <span style={{ fontWeight: 400, color: theme.textSecondary, fontSize: 12 }}>
                  (off = all staff; on = my assigned leads)
                </span>
              </label>
            </div>
          )}
          <div style={{ marginBottom: 22 }}>
            {/* <span style={perfFilterLabel}>PERIOD, DATES & STAFF</span> */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 160, flex: "0 0 auto" }}>
                <span style={{ ...perfFilterLabel, marginBottom: 0 }}>PERIOD</span>
                <select
                  style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                  value={perfDateMode}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPerfDateMode(v);
                    if (v === "all_time") {
                      setPerfFrom("");
                      setPerfTo("");
                    }
                  }}
                >
                  <option value="all_time">All time</option>
                  <option value="range">Custom date range</option>
                </select>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 150 }}>
                <span style={{ ...perfFilterLabel, marginBottom: 0 }}>FROM</span>
                <input
                  type="date"
                  value={perfFrom}
                  onChange={(e) => setPerfFrom(e.target.value)}
                  style={{
                    ...inputStyle,
                    opacity: perfDateMode === "range" ? 1 : 0.5,
                  }}
                  disabled={perfDateMode !== "range"}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 150 }}>
                <span style={{ ...perfFilterLabel, marginBottom: 0 }}>TO</span>
                <input
                  type="date"
                  value={perfTo}
                  onChange={(e) => setPerfTo(e.target.value)}
                  style={{
                    ...inputStyle,
                    opacity: perfDateMode === "range" ? 1 : 0.5,
                  }}
                  disabled={perfDateMode !== "range"}
                />
              </div>
              {isTier1Like && !staffAssigneeMode && !perfMineOnly && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 220, flex: "1 1 200px", maxWidth: 320 }}>
                  <span style={{ ...perfFilterLabel, marginBottom: 0 }}>STAFF</span>
                  <select
                    style={{ ...inputStyle, width: "100%", cursor: "pointer", boxSizing: "border-box" }}
                    value={perfStaffId}
                    onChange={(e) => setPerfStaffId(e.target.value)}
                  >
                    <option value="">All staff</option>
                    {staff.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {staffOptionLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {staffAssigneeMode && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 160 }}>
                  <span style={{ ...perfFilterLabel, marginBottom: 0 }}>STAFF</span>
                  <div
                    style={{
                      ...inputStyle,
                      boxSizing: "border-box",
                      background: theme.surface,
                      color: theme.textPrimary,
                      fontWeight: 600,
                      fontSize: 12,
                      padding: "6px 8px",
                    }}
                  >
                    {user?.name || user?.email || "You"}
                  </div>
                </div>
              )}
              <button type="button" style={{ ...btnGhost, padding: "8px 14px", marginBottom: 2 }} onClick={() => fetchPerformance()}>
                Apply filters
              </button>
            </div>
          </div>
          {perfLoading ? (
            <CrmSkeleton name="leads-allotted-performance" loading layout="tier1-leads-performance">
              <div style={{ minHeight: 280, width: "100%" }} />
            </CrmSkeleton>
          ) : perfData && performanceSummaryRows && upsellSummaryRows ? (
            <>
              <div style={{ marginBottom: 6 }}>
                <span style={perfFilterLabel}>LEAD PERFORMANCE</span>
                <p style={{ margin: "6px 0 0", fontSize: 12, color: theme.textSecondary, maxWidth: 720 }}>
                  {perfData.date_range_applied
                    ? `Lead KPIs use conversions whose conversion date falls within ${perfAppliedRangeLabel} (assigned pool unchanged).`
                    : "Lead KPIs use all conversions to date (by conversion date). Assigned pool is unchanged by the period control."}
                </p>
              </div>
              <div
                style={{
                  display: "grid",
                  width: "100%",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))",
                  gap: 16,
                  marginBottom: 28,
                }}
              >
                {performanceSummaryRows.map((card) => (
                  <div
                    key={card.key}
                    style={{
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      padding: 14,
                      background: theme.surface,
                      minWidth: 0,
                      boxSizing: "border-box",
                    }}
                  >
                    <div style={{ fontSize: 11, color: theme.textSecondary, fontWeight: 600, marginBottom: 6 }}>
                      {card.label}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: theme.textPrimary }}>{card.value}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginBottom: 6 }}>
                <span style={perfFilterLabel}>UPSELL PERFORMANCE</span>
                <p style={{ margin: "6px 0 0", fontSize: 12, color: theme.textSecondary, maxWidth: 720 }}>
                  {perfData.date_range_applied
                    ? `Upsell KPIs use invoices with issue date within ${perfAppliedRangeLabel}. Totals count distinct jobs linked to those invoices.`
                    : "Upsell KPIs use all invoices in scope (by issue date; same staff / location rules as below). Totals count distinct jobs linked to those invoices."}
                </p>
              </div>
              <div
                style={{
                  display: "grid",
                  width: "100%",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))",
                  gap: 16,
                  marginBottom: 28,
                }}
              >
                {upsellSummaryRows.map((card) => (
                  <div
                    key={card.key}
                    style={{
                      border: `1px solid ${theme.border}`,
                      borderRadius: 8,
                      padding: 14,
                      background: theme.surface,
                      minWidth: 0,
                      boxSizing: "border-box",
                    }}
                  >
                    <div style={{ fontSize: 11, color: theme.textSecondary, fontWeight: 600, marginBottom: 6 }}>
                      {card.label}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: theme.textPrimary }}>{card.value}</div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 28 }}>
                <span style={perfFilterLabel}>PERFORMANCE LEADS</span>
                <h3 style={{ margin: "4px 0 6px", fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>
                  Leads in this performance view
                </h3>
                <p style={{ margin: "0 0 12px", fontSize: 12, color: theme.textSecondary, maxWidth: 720 }}>
                  Same assigned leads as the lead KPIs (including the staff filter when applied). Date range does not change
                  which rows appear here—only the headline conversion counts and revenue. Job code matches the Jobs page; click it
                  to open job details.
                </p>
                <div
                  className={TIER1_TABLE_SCROLL}
                  style={{
                    ...chrome.tableScroll,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 8,
                    background: "#fff",
                    maxHeight: 420,
                    overflow: "auto",
                  }}
                >
                  <table style={{ ...staffTableLayout, width: "100%", margin: 0, minWidth: 720 }}>
                    <thead>
                      <tr>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Lead name</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Location</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Phone</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Email</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Assigned to</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Converted</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Job</th>
                        <th style={{ ...thStyle({ textAlign: "center" }), ...perfTableHeaderText }}>Lead</th>
                      </tr>
                    </thead>
                    <tbody>
                      {performanceLeads.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={tdStyle(0, { fontSize: 13, color: theme.textSecondary })}>
                            No assigned leads in this view.
                          </td>
                        </tr>
                      ) : (
                        performanceLeads.map((lead, rowIdx) => (
                          <tr key={lead.id ?? rowIdx}>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>
                              {lead.name || lead.contact_name || "—"}
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>{lead.location_name || "—"}</td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, whiteSpace: "nowrap" })}>
                              {lead.contact_phone || lead.mobile || "—"}
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, maxWidth: 200 })}>
                              <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>
                                {lead.contact_email || lead.email || "—"}
                              </span>
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>{lead.assigned_to_name || "—"}</td>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>
                              {lead.status === "converted" ? (
                                <span style={{ fontWeight: 700, color: theme.success }}>Yes</span>
                              ) : (
                                <span style={{ color: theme.textSecondary }}>No</span>
                              )}
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, whiteSpace: "nowrap" })}>
                              {lead.converted_job_code ? (
                                <button
                                  type="button"
                                  title="Open job details"
                                  style={{
                                    border: "none",
                                    background: "none",
                                    padding: 0,
                                    cursor: "pointer",
                                    color: theme.info,
                                    fontWeight: 700,
                                    fontSize: 13,
                                    textDecoration: "underline",
                                    textUnderlineOffset: 2,
                                    fontFamily: "inherit",
                                  }}
                                  onClick={() => openPerformanceJobModal(lead.converted_job_id)}
                                >
                                  {lead.converted_job_code}
                                </button>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td style={tdStyle(rowIdx, { textAlign: "center", verticalAlign: "middle" })}>
                              <button
                                type="button"
                                title="View lead details"
                                aria-label="View lead details"
                                style={{
                                  ...actionIconBtn,
                                  borderColor: "#BFDBFE",
                                  background: "#EFF6FF",
                                  color: theme.info,
                                }}
                                onClick={() => setViewLead(lead)}
                              >
                                <FiEye size={16} strokeWidth={2.25} />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              <div style={{ marginTop: 28 }}>
                <span style={perfFilterLabel}>UPSELL BILLING</span>
                <h3 style={{ margin: "4px 0 6px", fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>
                  Upsell line items
                </h3>
                <p style={{ margin: "0 0 12px", fontSize: 12, color: theme.textSecondary, maxWidth: 720 }}>
                  Invoice lines marked as upsell (same scope as the upsell KPIs). With a custom date range, lines match invoice
                  issue dates; in All time, the table shows the most recent lines (up to 500) while KPIs above use full history.
                  {isTier1Like && !staffAssigneeMode && perfMineOnly
                    ? " With “My performance only”, only lines on invoices you created are shown."
                    : null}
                </p>
                <div
                  className={TIER1_TABLE_SCROLL}
                  style={{
                    ...chrome.tableScroll,
                    border: `1px solid ${theme.border}`,
                    borderRadius: 8,
                    background: "#fff",
                    maxHeight: 360,
                    overflow: "auto",
                  }}
                >
                  <table style={{ ...staffTableLayout, width: "100%", margin: 0, minWidth: 640 }}>
                    <thead>
                      <tr>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Invoice</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Issue date</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Description</th>
                        <th style={{ ...thStyle({ textAlign: "right" }), ...perfTableHeaderText }}>Qty</th>
                        <th style={{ ...thStyle({ textAlign: "right" }), ...perfTableHeaderText }}>Unit</th>
                        <th style={{ ...thStyle({ textAlign: "right" }), ...perfTableHeaderText }}>Line total</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Billed by</th>
                        <th style={{ ...thStyle({ textAlign: "left" }), ...perfTableHeaderText }}>Location</th>
                      </tr>
                    </thead>
                    <tbody>
                      {upsellLines.length === 0 ? (
                        <tr>
                          <td colSpan={8} style={tdStyle(0, { fontSize: 13, color: theme.textSecondary })}>
                            No upsell lines in this period. Mark services or additional expenses as upsell when completing job billing.
                          </td>
                        </tr>
                      ) : (
                        upsellLines.map((row, rowIdx) => (
                          <tr key={row.line_id ?? rowIdx}>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>{row.invoice_id ?? "—"}</td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, whiteSpace: "nowrap" })}>
                              {row.issue_date ? String(row.issue_date).split("T")[0] : "—"}
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>{row.description || "—"}</td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, textAlign: "right" })}>{row.qty ?? "—"}</td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, textAlign: "right" })}>
                              {fmtMoney(row.unit_price)}
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13, textAlign: "right", fontWeight: 600 })}>
                              {fmtMoney(row.line_total)}
                            </td>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>{row.billed_by_name || "—"}</td>
                            <td style={tdStyle(rowIdx, { fontSize: 13 })}>{row.location_name || "—"}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div style={{ color: theme.textSecondary, fontSize: 13 }}>No data.</div>
          )}
        </div>
      )}

      {activeTab === "followups" && (
        <div style={chrome.tableCard}>
          <div style={{ padding: "12px 14px", borderBottom: `1px solid ${theme.border}`, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Scheduled follow-ups</h2>
              <p style={{ margin: "6px 0 0", fontSize: 12, color: theme.textSecondary }}>
                Pending calls/meetings across your leads. Reminders notify the assignee in the CRM when due.
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <input
                placeholder="Search lead, note, link…"
                value={followupsSearch}
                onChange={(e) => setFollowupsSearch(e.target.value)}
                style={{ ...inputStyle, minWidth: 200 }}
              />
              <button type="button" style={btnGhost} onClick={() => refreshPendingFollowups()} disabled={followupsLoading}>
                Refresh
              </button>
            </div>
          </div>
          {followupsLoading ? (
            <div style={{ padding: 40, textAlign: "center", color: theme.textSecondary }}>Loading…</div>
          ) : filteredFollowups.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: theme.textSecondary }}>
              {followupsSearch.trim() ? "No follow-ups match your search." : "No pending follow-ups."}
            </div>
          ) : (
            <div className={TIER1_TABLE_SCROLL} style={{ ...chrome.tableScroll, flex: 1, minHeight: 0 }}>
              <table style={{ ...staffTableLayout, width: "100%", minWidth: 920 }}>
                <thead>
                  <tr>
                    <th style={thStyle({ textAlign: "left" })}>Due</th>
                    <th style={thStyle({ textAlign: "left" })}>Lead</th>
                    <th style={thStyle({ textAlign: "left" })}>Channel</th>
                    <th style={thStyle({ textAlign: "left" })}>Meet link</th>
                    <th style={thStyle({ textAlign: "left" })}>Note</th>
                    <th style={thStyle({ textAlign: "left" })}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFollowups.map((fu, rowIdx) => {
                    const l = fu.lead || {};
                    const email = (l.contact_email || l.email || "").trim();
                    return (
                      <tr key={fu.id}>
                        <td style={tdStyle(rowIdx, { whiteSpace: "nowrap", fontSize: 13 })}>{fmtLeadDateTime(fu.due_at)}</td>
                        <td style={tdStyle(rowIdx, { fontSize: 13 })}>
                          <button
                            type="button"
                            style={{
                              border: "none",
                              background: "none",
                              padding: 0,
                              cursor: "pointer",
                              color: theme.info,
                              fontWeight: 600,
                              textAlign: "left",
                            }}
                            onClick={() => setViewLead(l)}
                          >
                            {l.name || l.contact_name || "—"}
                          </button>
                          <div style={{ fontSize: 11, color: theme.textSecondary }}>{l.mobile || "—"}</div>
                        </td>
                        <td style={tdStyle(rowIdx, { fontSize: 13 })}>{fu.channel || "—"}</td>
                        <td style={tdStyle(rowIdx, { fontSize: 12, maxWidth: 200 })}>
                          {fu.meeting_link ? (
                            <a href={fu.meeting_link} target="_blank" rel="noopener noreferrer" style={{ wordBreak: "break-all" }}>
                              Open link
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={tdStyle(rowIdx, { fontSize: 12, maxWidth: 220 })}>
                          <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{fu.message || "—"}</span>
                        </td>
                        <td style={tdStyle(rowIdx)}>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            {email ? (
                              <button
                                type="button"
                                style={{ ...btnPrimary, fontSize: 11, padding: "8px 12px" }}
                                onClick={() => {
                                  setEmailFollowupModal({
                                    leadId: l.id,
                                    followupId: fu.id,
                                    leadEmail: email,
                                    leadName: l.name || l.contact_name || "",
                                  });
                                  setEmailFollowupSubject(DEFAULT_MEETING_EMAIL_SUBJECT);
                                  setEmailFollowupBody(DEFAULT_MEETING_EMAIL_BODY);
                                  setEmailFollowupHtml(false);
                                }}
                              >
                                <FiMail size={13} style={{ marginRight: 4 }} aria-hidden />
                                Send email
                              </button>
                            ) : (
                              <span
                                style={{
                                  fontSize: 11,
                                  color: theme.textSecondary,
                                  padding: "6px 10px",
                                  borderRadius: 6,
                                  border: `1px dashed ${theme.border}`,
                                }}
                                title="Add an email on the lead to send a meeting invite"
                              >
                                No email on lead
                              </span>
                            )}
                            <button
                              type="button"
                              style={{ ...btnGhost, fontSize: 11 }}
                              onClick={async () => {
                                try {
                                  await axios.patch(
                                    getApiUrl(`${LA}/followups/${fu.id}`),
                                    { status: "done", outcome: "Marked done from Follow-ups tab" },
                                    { headers: { Authorization: `Bearer ${token()}` } }
                                  );
                                  showSuccess("Follow-up marked done");
                                  refreshPendingFollowups();
                                  fetchLeads();
                                } catch (e) {
                                  showError(e.response?.data?.message || "Could not update");
                                }
                              }}
                            >
                              Done
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showLeadsMainGrid && (
      <div style={chrome.tableCard}>
        {loading ? (
          <CrmSkeleton name="tier1-leads-allotted-table" loading layout="tier1-table-page">
            <div style={{ padding: 40 }} />
          </CrmSkeleton>
        ) : tabRows.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: theme.textSecondary }}>
            {search.trim() || tableFiltersActive
              ? "No leads match your search or filters."
              : "No leads in this tab."}
          </div>
        ) : (
          <>
            <div className={TIER1_TABLE_SCROLL} style={{ ...chrome.tableScroll, flex: 1, minHeight: 0, WebkitOverflowScrolling: "touch" }}>
              <table
                style={{
                  ...staffTableLayout,
                  minWidth: hideLeadsTabExtraColumns ? 980 : 1180,
                }}
              >
                <thead>
                  <tr>
                    {showBulkCheckboxes && (
                      <th style={thStyle({ width: 40, textAlign: "center", padding: "10px 6px" })}>
                        <input
                          ref={headerSelectAllRef}
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={toggleSelectAllOnPage}
                          aria-label="Select all leads on this page"
                        />
                      </th>
                    )}
                    <th style={thStyle({ ...leadsDateColStyle })}>Date</th>
                    <th style={thStyle({ width: leadsTableCol.leadName })}>Lead name</th>
                    <th style={thStyle({ width: leadsTableCol.leadType })}>Lead type</th>
                    <th style={thStyle({ width: leadsTableCol.phone })}>Phone</th>
                    <th style={thStyle({ width: leadsTableCol.email })}>Email</th>
                    {!hideLeadsTabExtraColumns && (
                      <>
                        <th style={thStyle({ width: leadsTableCol.heat })}>
                          {useAssignedTabColumnLabels ? "Lead Condition" : "Heat"}
                        </th>
                        <th style={thStyle({ width: leadsTableCol.qualification })}>
                          {useAssignedTabColumnLabels ? "Lead Quality" : "Qualification"}
                        </th>
                        <th style={thStyle({ width: leadsTableCol.active })}>
                          {useAssignedTabColumnLabels ? "Lead Status" : "Active"}
                        </th>
                        <th style={thStyle({ width: leadsTableCol.converted })}>Converted</th>
                        <th style={thStyle({ width: leadsTableCol.convRevenue })}>
                          {useAssignedTabColumnLabels ? "Conv. Revenue" : "Conv. revenue"}
                        </th>
                      </>
                    )}
                    <th style={thStyle({ width: leadsTableCol.location })}>Location</th>
                    <th style={thStyle({ width: leadsTableCol.campaign })}>Campaign</th>
                    <th style={thStyle({ width: leadsTableCol.ads })}>Ads</th>
                    {showAssignedToColumn && (
                      <th style={thStyle({ width: leadsTableCol.assignedTo })}>Assigned to</th>
                    )}
                    <th style={thStyle({ whiteSpace: "nowrap", ...leadsActionsColStyle })}>
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedTabRows.map((lead, rowIdx) => {
                const rowAssigned = isLeadAssigned(lead);
                return (
                <tr key={lead.id}>
                  {showBulkCheckboxes && (
                    <td style={leadRowTdStyle(lead, rowIdx, { textAlign: "center", width: 40, padding: "8px 6px" })}>
                      <input
                        type="checkbox"
                        checked={selectedLeadIds.includes(lead.id)}
                        disabled={rowAssigned}
                        onChange={() => toggleLeadSelected(lead.id)}
                        aria-label={`Select lead ${lead.name || lead.id}`}
                        title={rowAssigned ? "Already assigned — cannot bulk-select" : undefined}
                        style={rowAssigned ? { cursor: "not-allowed", opacity: 0.45 } : undefined}
                      />
                    </td>
                  )}
                  <td style={leadRowTdStyle(lead, rowIdx, { whiteSpace: "normal", ...leadsDateColStyle })}>
                    {(() => {
                      const { date, time } = fmtLeadDateParts(
                        lead.ui_display_at || lead.lead_event_at || lead.created_at
                      );
                      return (
                        <>
                          <div>{date}</div>
                          {time ? (
                            <div style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                              ({time})
                            </div>
                          ) : null}
                        </>
                      );
                    })()}
                  </td>
                  <td style={leadRowTdStyle(lead, rowIdx, { whiteSpace: "normal", overflow: "hidden" })}>
                    <div style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{lead.name || "—"}</div>
                  </td>
                  <td style={leadRowTdStyle(lead, rowIdx, { whiteSpace: "normal" })}>
                    <div>{lead.ui_lead_type || "—"}</div>
                    {lead.ui_channel ? (
                      <div style={{ fontSize: 11, color: theme.textSecondary, marginTop: 2 }}>
                        ({lead.ui_channel})
                      </div>
                    ) : null}
                  </td>
                  <td style={leadRowTdStyle(lead, rowIdx)}>
                    {allowInlineContact ? (
                      <input
                        key={`m-${lead.id}-${lead.mobile}-${lead.updated_at || ""}`}
                        defaultValue={lead.mobile ?? ""}
                        style={inputStyle}
                        onBlur={(e) => handleInlineBlur(lead, "mobile", e.target.value)}
                      />
                    ) : (
                      lead.mobile || "—"
                    )}
                  </td>
                  <td style={leadRowTdStyle(lead, rowIdx)}>
                    {allowInlineContact ? (
                      <input
                        key={`e-${lead.id}-${lead.email}-${lead.updated_at || ""}`}
                        defaultValue={lead.email ?? ""}
                        style={inputStyle}
                        onBlur={(e) => handleInlineBlur(lead, "email", e.target.value)}
                      />
                    ) : (
                      lead.email || "—"
                    )}
                  </td>
                  {!hideLeadsTabExtraColumns && (
                    <>
                      <td style={leadRowTdStyle(lead, rowIdx)}>
                        {allowInlineContact ? (
                          <select
                            key={`heat-${lead.id}-${lead.heat}-${lead.updated_at || ""}`}
                            defaultValue={lead.heat || "warm"}
                            style={inputStyle}
                            onChange={(e) => handleCrmFieldSave(lead, "heat", e.target.value)}
                          >
                            <option value="cold">Cold</option>
                            <option value="warm">Warm</option>
                            <option value="hot">Hot</option>
                          </select>
                        ) : (
                          lead.heat || "—"
                        )}
                      </td>
                      <td style={leadRowTdStyle(lead, rowIdx)}>
                        {allowInlineContact ? (
                          <select
                            key={`qf-${lead.id}-${lead.qualification_flag}-${lead.updated_at || ""}`}
                            defaultValue={lead.qualification_flag || "unset"}
                            style={inputStyle}
                            onChange={(e) => handleCrmFieldSave(lead, "qualification_flag", e.target.value)}
                          >
                            <option value="unset">Unset</option>
                            <option value="qualified">Qualified</option>
                            <option value="not_qualified">Not qualified</option>
                          </select>
                        ) : (
                          (lead.qualification_flag || "unset").replace(/_/g, " ")
                        )}
                      </td>
                      <td style={leadRowTdStyle(lead, rowIdx)}>
                        {allowInlineContact ? (
                          <select
                            key={`act-${lead.id}-${lead.is_crm_active}-${lead.updated_at || ""}`}
                            defaultValue={lead.is_crm_active === false ? "false" : "true"}
                            style={inputStyle}
                            onChange={(e) => handleCrmFieldSave(lead, "is_crm_active", e.target.value)}
                          >
                            <option value="true">Active</option>
                            <option value="false">Inactive</option>
                          </select>
                        ) : (
                          lead.is_crm_active === false ? "Inactive" : "Active"
                        )}
                      </td>
                      <td style={leadRowTdStyle(lead, rowIdx)}>{lead.status === "converted" ? "Yes" : "No"}</td>
                      <td style={leadRowTdStyle(lead, rowIdx, { fontSize: 11 })}>{fmtMoney(lead.conversion_invoice_total)}</td>
                    </>
                  )}
                  <td style={leadRowTdStyle(lead, rowIdx)}>
                    {allowInlineContact ? (
                      <select
                        key={`loc-${lead.id}-${lead.location_id}-${lead.updated_at || ""}`}
                        defaultValue={lead.location_id || ""}
                        style={inputStyle}
                        onChange={(e) => handleInlineBlur(lead, "location_id", e.target.value || null)}
                      >
                        <option value="">—</option>
                        {locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      lead.location_name || "—"
                    )}
                  </td>
                  <td style={leadRowTdStyle(lead, rowIdx, { maxWidth: "none" })}>
                    {allowInlineContact ? (
                      <input
                        key={`camp-${lead.id}-${lead.campaign_name}-${lead.updated_at || ""}`}
                        defaultValue={lead.campaign_name ?? lead.ui_campaign ?? ""}
                        style={inputStyle}
                        onBlur={(e) => handleInlineBlur(lead, "campaign_name", e.target.value)}
                      />
                    ) : (
                      <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{lead.ui_campaign || "—"}</span>
                    )}
                  </td>
                  <td style={leadRowTdStyle(lead, rowIdx, { maxWidth: "none" })}>
                    {allowInlineContact ? (
                      <input
                        key={`ad-${lead.id}-${lead.ad_name}-${lead.updated_at || ""}`}
                        defaultValue={lead.ad_name ?? lead.ui_ad ?? ""}
                        style={inputStyle}
                        onBlur={(e) => handleInlineBlur(lead, "ad_name", e.target.value)}
                      />
                    ) : (
                      <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{lead.ui_ad || "—"}</span>
                    )}
                  </td>
                  {showAssignedToColumn && (
                    <td style={leadRowTdStyle(lead, rowIdx)}>{lead.assigned_to_name || "—"}</td>
                  )}
                  <td
                    style={leadRowTdStyle(lead, rowIdx, {
                      whiteSpace: "nowrap",
                      verticalAlign: "middle",
                      ...leadsActionsColStyle,
                    })}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "row",
                        flexWrap: "nowrap",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <button
                        type="button"
                        title="View lead"
                        aria-label="View lead"
                        style={{
                          ...actionIconBtn,
                          borderColor: "#BFDBFE",
                          background: "#EFF6FF",
                          color: theme.info,
                        }}
                        onClick={() => setViewLead(lead)}
                      >
                        <FiEye size={16} strokeWidth={2.25} />
                      </button>
                      {!hideEditActionOnLeadsTab && (
                        <button
                          type="button"
                          title="Edit lead"
                          aria-label="Edit lead"
                          style={{
                            ...actionIconBtn,
                            borderColor: "#FDBA74",
                            background: "#FFF7ED",
                            color: accentPrimary,
                          }}
                          onClick={() => setEditLead(lead)}
                        >
                          <FiEdit size={16} strokeWidth={2.25} />
                        </button>
                      )}
                      {showRowAssignAction && (
                        <button
                          type="button"
                          title="Assign lead"
                          aria-label="Assign lead"
                          style={{
                            ...actionIconBtn,
                            borderColor: "#A7F3D0",
                            background: "#ECFDF5",
                            color: theme.success,
                          }}
                          onClick={() => {
                            setAssignModalSerial((s) => s + 1);
                            setAssignModalStaffId("");
                            setAssignModalLead(lead);
                          }}
                        >
                          <FiUserPlus size={16} strokeWidth={2.25} />
                        </button>
                      )}
                      {showFollowUpColumn && lead.assigned_to ? (
                        <button
                          type="button"
                          title="Schedule follow-up"
                          aria-label="Schedule follow-up"
                          style={{
                            ...actionIconBtn,
                            borderColor: "#DDD6FE",
                            background: "#F5F3FF",
                            color: "#6D28D9",
                          }}
                          onClick={() => {
                            setFollowUpModalLead(lead);
                            setFollowUpForm({
                              dueLocal: "",
                              channel: "call",
                              message: "",
                              meeting_link: "",
                              remindEnabled: true,
                              remindOffsetMin: 30,
                            });
                          }}
                        >
                          <FiClock size={16} strokeWidth={2.25} />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
                );
                  })}
                </tbody>
              </table>
            </div>
            <div style={chrome.footerBar}>
              <span style={{ fontWeight: 600, color: theme.textPrimary }}>
                Total leads: {tabRows.length}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12 }}>
                  Page {leadsPageSafe} of {leadsTotalPages}
                </span>
                <button
                  type="button"
                  style={{
                    ...chrome.secondaryBtn,
                    padding: "8px 12px",
                    opacity: leadsPageSafe <= 1 ? 0.5 : 1,
                  }}
                  disabled={leadsPageSafe <= 1}
                  onClick={() => setLeadsPage((p) => Math.max(1, p - 1))}
                >
                  <FiChevronLeft size={16} /> Previous
                </button>
                <button
                  type="button"
                  style={{
                    ...chrome.secondaryBtn,
                    padding: "8px 12px",
                    opacity: leadsPageSafe >= leadsTotalPages ? 0.5 : 1,
                  }}
                  disabled={leadsPageSafe >= leadsTotalPages}
                  onClick={() => setLeadsPage((p) => Math.min(leadsTotalPages, p + 1))}
                >
                  Next <FiChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      )}

      {/* View modal */}
      {viewLead && (
        <div style={modalOverlay} onClick={() => setViewLead(null)}>
          <div
            className="crm-modal-panel"
            style={{
              maxWidth: "min(960px, calc(100vw - 32px))",
              width: "100%",
              maxHeight: "min(92vh, 920px)",
            }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="lead-detail-title"
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUserPlus size={18} />
                <h2 id="lead-detail-title">Lead Details</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => setViewLead(null)}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: theme.textSecondary, marginBottom: 14, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                Overview
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                  gap: "18px 28px",
                  alignItems: "start",
                }}
              >
                <LeadDetailField label="Date">
                  {fmtLeadDateTime(viewLead.ui_display_at || viewLead.lead_event_at || viewLead.created_at)}
                </LeadDetailField>
                <LeadDetailField label="Name">{viewLead.name || viewLead.contact_name || "—"}</LeadDetailField>
                <LeadDetailField label="Lead type">{viewLead.ui_lead_type || "—"}</LeadDetailField>
                <LeadDetailField label="Channel">{viewLead.ui_channel || "—"}</LeadDetailField>
                <LeadDetailField label="Phone" hideIfEmpty>
                  {viewLead.contact_phone || viewLead.mobile || "—"}
                </LeadDetailField>
                <LeadDetailField label="Email" hideIfEmpty>
                  {viewLead.contact_email || viewLead.email || "—"}
                </LeadDetailField>
                <LeadDetailField label="Location" hideIfEmpty>
                  {viewLead.location_name || "—"}
                </LeadDetailField>
                <LeadDetailField label="Campaign" hideIfEmpty>
                  {viewLead.ui_campaign || "—"}
                </LeadDetailField>
                <LeadDetailField label="Ad" hideIfEmpty>
                  {viewLead.ui_ad || "—"}
                </LeadDetailField>
                <LeadDetailField label="Status">{viewLead.status ? String(viewLead.status).replace(/_/g, " ") : "—"}</LeadDetailField>
                <LeadDetailField label="Heat">{viewLead.heat || "—"}</LeadDetailField>
                <LeadDetailField label="Qualification">{(viewLead.qualification_flag || "unset").replace(/_/g, " ")}</LeadDetailField>
                <LeadDetailField label="CRM active">{viewLead.is_crm_active === false ? "Inactive" : "Active"}</LeadDetailField>
                <LeadDetailField label="Converted (incl. billing)">{viewLead.status === "converted" ? "Yes" : "No"}</LeadDetailField>
                <LeadDetailField label="Conversion revenue" hideIfEmpty>
                  {fmtMoney(viewLead.conversion_invoice_total)}
                </LeadDetailField>
                <LeadDetailField label="Assigned to">{viewLead.assigned_to_name || "Unassigned"}</LeadDetailField>
                {viewLead.notes ? (
                  <div style={{ gridColumn: "1 / -1" }}>
                    <LeadDetailField label="Lead notes" multiline>
                      {viewLead.notes}
                    </LeadDetailField>
                  </div>
                ) : null}
              </div>

              <div
                style={{
                  marginTop: 24,
                  paddingTop: 20,
                  borderTop: `1px solid ${theme.border}`,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: theme.textSecondary, marginBottom: 14, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                  Timeline & conversion
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                    gap: "18px 28px",
                    alignItems: "start",
                  }}
                >
                  <LeadDetailField label="Job (conversion)" hideIfEmpty>
                    {viewLead.converted_job_code ? (
                      <>
                        {viewLead.converted_job_code}
                        {viewLead.converted_job_id != null &&
                        viewLead.converted_job_id !== "" &&
                        String(viewLead.converted_job_id) !== String(viewLead.converted_job_code) ? (
                          <span style={{ color: theme.textSecondary, fontSize: 12, marginLeft: 6 }}>(#{viewLead.converted_job_id})</span>
                        ) : null}
                      </>
                    ) : (
                      "—"
                    )}
                  </LeadDetailField>
                  <LeadDetailField label="Converted at" hideIfEmpty>
                    {fmtLeadDateTime(viewLead.converted_at)}
                  </LeadDetailField>
                  <LeadDetailField label="Source" hideIfEmpty>
                    {fmtLeadSourceDisplay(viewLead.source)}
                  </LeadDetailField>
                  <LeadDetailField label="Service" hideIfEmpty>
                    {viewLead.service_name || "—"}
                  </LeadDetailField>
                  <LeadDetailField label="Service interest" hideIfEmpty>
                    {viewLead.service_interest ?? "—"}
                  </LeadDetailField>
                  <LeadDetailField label="Follow-up">{fmtLeadDateTime(viewLead.followup_at)}</LeadDetailField>
                  <LeadDetailField label="Last interaction">{fmtLeadDateTime(viewLead.last_interaction_at)}</LeadDetailField>
                  <LeadDetailField label="Created">{fmtLeadDateTime(viewLead.created_at)}</LeadDetailField>
                  <LeadDetailField label="Updated">{fmtLeadDateTime(viewLead.updated_at)}</LeadDetailField>
                  {viewLead.created_by_user?.name ? (
                    <LeadDetailField label="Created by">{viewLead.created_by_user.name}</LeadDetailField>
                  ) : null}
                </div>
              </div>
              {canAddNotesOnViewLead && (
                <div style={{ marginTop: 24, paddingTop: 20, borderTop: `1px solid ${theme.border}` }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: theme.textSecondary, marginBottom: 10, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    Notes / comments
                  </div>
                  <p style={{ fontSize: 11, color: theme.textSecondary, margin: "0 0 10px" }}>
                    Add an internal note for this assigned lead. Visible to Tier 1–3 in the activity log.
                  </p>
                  <textarea
                    value={leadNoteDraft}
                    onChange={(e) => setLeadNoteDraft(e.target.value)}
                    placeholder="Type a comment…"
                    rows={3}
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: 10,
                      borderRadius: 8,
                      border: `1px solid ${theme.border}`,
                      fontSize: 13,
                      fontFamily: "inherit",
                      resize: "vertical",
                    }}
                  />
                  <div style={{ marginTop: 10, display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      style={{ ...btnPrimary, opacity: leadNoteSaving ? 0.7 : 1 }}
                      disabled={leadNoteSaving || !leadNoteDraft.trim()}
                      onClick={async () => {
                        const t = leadNoteDraft.trim();
                        if (!t) return;
                        try {
                          setLeadNoteSaving(true);
                          await axios.post(
                            getApiUrl(`${LA}/leads/${viewLead.id}/notes`),
                            { comment: t },
                            { headers: { Authorization: `Bearer ${token()}` } }
                          );
                          setLeadNoteDraft("");
                          showSuccess("Note saved");
                          const res = await axios.get(getApiUrl(`${LA}/leads/${viewLead.id}/history`), {
                            headers: { Authorization: `Bearer ${token()}` },
                          });
                          if (res.data?.success) setViewHistory(res.data.history || []);
                        } catch (e) {
                          showError(e.response?.data?.message || "Could not save note");
                        } finally {
                          setLeadNoteSaving(false);
                        }
                      }}
                    >
                      {leadNoteSaving ? "Saving…" : "Add note"}
                    </button>
                  </div>
                </div>
              )}
              <div style={{ marginTop: 24, paddingTop: 20, borderTop: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: theme.textSecondary, marginBottom: isTier1Like ? 8 : 12, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                  Activity log
                </div>
                {isTier1Like && (
                  <p style={{ fontSize: 11, color: theme.textSecondary, margin: "0 0 10px" }}>
                    Assignment events are visible only to Tier 1 / 1A. Field edits are visible to Tier 1, 2, and 3.
                  </p>
                )}
                {viewHistoryLoading ? (
                  <CrmSkeleton name="leads-allotted-activity-log" loading layout="tier1-activity-log">
                    <div style={{ minHeight: 120, width: "100%" }} />
                  </CrmSkeleton>
                ) : viewHistory.length === 0 ? (
                  <p style={{ fontSize: 12, color: theme.textSecondary }}>No activity yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.55 }}>
                    {viewHistory.map((h) => (
                      <li key={h.id} style={{ marginBottom: 8 }}>
                        <span style={{ color: theme.textSecondary, whiteSpace: "nowrap" }}>
                          {fmtLeadDateTime(h.created_at)}
                        </span>
                        {h.action === "assignment" && isTier1Like && (
                          <span
                            style={{
                              marginLeft: 6,
                              fontSize: 10,
                              fontWeight: 700,
                              color: theme.info,
                              textTransform: "uppercase",
                            }}
                          >
                            Assignment
                          </span>
                        )}
                        <div>{h.display_text || h.comment || h.action}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => setViewLead(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {performanceJobModal && (
        <JobDetailsModal
          job={performanceJobModal}
          onClose={() => setPerformanceJobModal(null)}
          staff={staff}
          onJobUpdate={fetchPerformance}
          onJobUpdated={async (updatedJobId) => {
            await fetchPerformance();
            try {
              const raw = await jobsAPI.getById(updatedJobId);
              const j = raw?.data ?? raw;
              setPerformanceJobModal(j);
            } catch {
              setPerformanceJobModal(null);
            }
          }}
        />
      )}

      {/* Edit modal */}
      {editLead && editFormState && (
        <div style={modalOverlay} onClick={() => setEditLead(null)}>
          <div style={modalBox} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{staffAssigneeMode ? "Edit contact & campaign" : "Edit lead"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setEditLead(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: 20 }}>
              {staffAssigneeMode ? (
                <div style={{ display: "grid", gap: 12 }}>
                  <p style={{ margin: 0, fontSize: 12, color: theme.textSecondary }}>
                    You can update phone, email, location, campaign, ads, heat, qualification, and CRM active status.
                  </p>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Phone</div>
                    <input style={inputStyle} value={editFormState.mobile} onChange={(e) => setEditFormState((f) => ({ ...f, mobile: e.target.value }))} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Email</div>
                    <input style={inputStyle} value={editFormState.email} onChange={(e) => setEditFormState((f) => ({ ...f, email: e.target.value }))} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Location</div>
                    <select
                      style={inputStyle}
                      value={editFormState.location_id || ""}
                      onChange={(e) => setEditFormState((f) => ({ ...f, location_id: e.target.value }))}
                    >
                      <option value="">—</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Campaign</div>
                    <input
                      style={inputStyle}
                      value={editFormState.campaign_name}
                      onChange={(e) => setEditFormState((f) => ({ ...f, campaign_name: e.target.value }))}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Ads</div>
                    <input style={inputStyle} value={editFormState.ad_name} onChange={(e) => setEditFormState((f) => ({ ...f, ad_name: e.target.value }))} />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Heat</div>
                    <select
                      style={inputStyle}
                      value={editFormState.heat || "warm"}
                      onChange={(e) => setEditFormState((f) => ({ ...f, heat: e.target.value }))}
                    >
                      <option value="cold">Cold</option>
                      <option value="warm">Warm</option>
                      <option value="hot">Hot</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>Qualification</div>
                    <select
                      style={inputStyle}
                      value={editFormState.qualification_flag || "unset"}
                      onChange={(e) => setEditFormState((f) => ({ ...f, qualification_flag: e.target.value }))}
                    >
                      <option value="unset">Unset</option>
                      <option value="qualified">Qualified</option>
                      <option value="not_qualified">Not qualified</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    <div style={{ marginBottom: 4, fontWeight: 600 }}>CRM active</div>
                    <select
                      style={inputStyle}
                      value={editFormState.is_crm_active === false ? "false" : "true"}
                      onChange={(e) => setEditFormState((f) => ({ ...f, is_crm_active: e.target.value === "true" }))}
                    >
                      <option value="true">Active</option>
                      <option value="false">Inactive</option>
                    </select>
                  </label>
                </div>
              ) : (
                renderEditFormFields(editFormState, setEditFormState)
              )}
              <div className="crm-modal-footer" style={{ gap: 10, marginTop: 20 }}>
                <button type="button" style={btnGhost} onClick={() => setEditLead(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  style={btnPrimary}
                  onClick={async () => {
                    try {
                      const body = staffAssigneeMode
                        ? {
                            mobile: editFormState.mobile,
                            email: editFormState.email,
                            location_id: editFormState.location_id || null,
                            campaign_name: editFormState.campaign_name,
                            ad_name: editFormState.ad_name,
                            heat: editFormState.heat,
                            qualification_flag: editFormState.qualification_flag,
                            is_crm_active: editFormState.is_crm_active,
                          }
                        : {
                            mobile: editFormState.mobile,
                            email: editFormState.email,
                            location_id: editFormState.location_id || null,
                            lead_channel: editFormState.lead_channel,
                            campaign_name: editFormState.campaign_name,
                            ad_name: editFormState.ad_name,
                            heat: editFormState.heat,
                            qualification_flag: editFormState.qualification_flag,
                            is_crm_active: editFormState.is_crm_active,
                          };
                      const updated = await patchLead(editLead.id, body);
                      setLeads((prev) => prev.map((l) => (l.id === editLead.id ? { ...l, ...updated } : l)));
                      setEditLead(null);
                      showSuccess("Lead updated");
                    } catch (e) {
                      showError(e.response?.data?.message || e.message || "Update failed");
                    }
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign one lead — icon opens modal with searchable staff field */}
      {assignModalLead && (
        <div
          style={modalOverlay}
          onClick={() => {
            setAssignModalLead(null);
            setAssignModalStaffId("");
          }}
        >
          <div
            style={{ ...modalBox, maxWidth: 420, overflow: "visible", maxHeight: "none" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Assign lead</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => {
                  setAssignModalLead(null);
                  setAssignModalStaffId("");
                }}
                aria-label="Close"
              >
                <FiX />
              </button>
            </div>
            <div style={{ padding: 20 }}>
              <p style={{ fontSize: 13, marginTop: 0, marginBottom: 16, fontWeight: 600 }}>
                {assignModalLead.name || assignModalLead.mobile || "Lead"}
              </p>
              <label style={{ fontSize: 12, display: "block", fontWeight: 600, marginBottom: 8 }}>
                Assign to
              </label>
              <SearchableStaffCombobox
                key={assignModalSerial}
                staff={staff}
                value={assignModalStaffId}
                onValueChange={setAssignModalStaffId}
                placeholder="Type to search staff…"
              />
              <button
                type="button"
                style={{ ...btnPrimary, width: "100%", justifyContent: "center", marginTop: 20 }}
                onClick={async () => {
                  if (!assignModalStaffId) {
                    showError("Select a staff member");
                    return;
                  }
                  const ok = await handleRowAssign(assignModalLead.id, assignModalStaffId);
                  if (ok) {
                    setAssignModalLead(null);
                    setAssignModalStaffId("");
                  }
                }}
              >
                Assign
              </button>
            </div>
          </div>
        </div>
      )}

      {followUpModalLead && (
        <div style={modalOverlay} onClick={() => !followUpSubmitting && setFollowUpModalLead(null)}>
          <div style={{ ...modalBox, maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Schedule follow-up</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => !followUpSubmitting && setFollowUpModalLead(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>{followUpModalLead.name || followUpModalLead.mobile || "Lead"}</p>
              <label style={{ fontSize: 12 }}>
                <div style={{ marginBottom: 4, fontWeight: 600 }}>Date &amp; time</div>
                <input
                  type="datetime-local"
                  value={followUpForm.dueLocal}
                  onChange={(e) => setFollowUpForm((f) => ({ ...f, dueLocal: e.target.value }))}
                  style={inputStyle}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ marginBottom: 4, fontWeight: 600 }}>Channel</div>
                <select
                  style={inputStyle}
                  value={followUpForm.channel}
                  onChange={(e) => setFollowUpForm((f) => ({ ...f, channel: e.target.value }))}
                >
                  <option value="call">Call</option>
                  <option value="email">Email</option>
                  <option value="sms">SMS</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="visit">Visit</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ marginBottom: 4, fontWeight: 600 }}>Google Meet / call link (optional)</div>
                <input
                  style={inputStyle}
                  value={followUpForm.meeting_link}
                  onChange={(e) => setFollowUpForm((f) => ({ ...f, meeting_link: e.target.value }))}
                  placeholder="https://meet.google.com/..."
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ marginBottom: 4, fontWeight: 600 }}>Internal note</div>
                <textarea
                  style={{ ...inputStyle, minHeight: 72, resize: "vertical" }}
                  value={followUpForm.message}
                  onChange={(e) => setFollowUpForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder="Agenda or reminder for your team…"
                />
              </label>
              <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={followUpForm.remindEnabled}
                  onChange={(e) => setFollowUpForm((f) => ({ ...f, remindEnabled: e.target.checked }))}
                />
                <span>In-app reminder for assignee before the call</span>
              </label>
              {followUpForm.remindEnabled ? (
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Remind this many minutes before</div>
                  <select
                    style={inputStyle}
                    value={String(followUpForm.remindOffsetMin)}
                    onChange={(e) => setFollowUpForm((f) => ({ ...f, remindOffsetMin: Number(e.target.value) }))}
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </label>
              ) : null}
              <div className="crm-modal-footer" style={{ gap: 10, marginTop: 8 }}>
                <button type="button" style={btnGhost} disabled={followUpSubmitting} onClick={() => setFollowUpModalLead(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  style={btnPrimary}
                  disabled={followUpSubmitting}
                  onClick={async () => {
                    const raw = followUpForm.dueLocal;
                    if (!raw) {
                      showError("Choose date and time");
                      return;
                    }
                    const dueDate = new Date(raw);
                    if (Number.isNaN(dueDate.getTime())) {
                      showError("Invalid date");
                      return;
                    }
                    const dueIso = dueDate.toISOString();
                    let reminder_at;
                    if (followUpForm.remindEnabled) {
                      const off = Number(followUpForm.remindOffsetMin);
                      const mins = Number.isFinite(off) && off > 0 ? off : 30;
                      reminder_at = new Date(dueDate.getTime() - mins * 60000).toISOString();
                    }
                    try {
                      setFollowUpSubmitting(true);
                      await axios.post(
                        getApiUrl(`${LA}/leads/${followUpModalLead.id}/followups`),
                        {
                          due_at: dueIso,
                          channel: followUpForm.channel,
                          message: followUpForm.message.trim() || undefined,
                          meeting_link: followUpForm.meeting_link.trim() || undefined,
                          reminder_at,
                        },
                        { headers: { Authorization: `Bearer ${token()}` } }
                      );
                      showSuccess("Follow-up scheduled");
                      setFollowUpModalLead(null);
                      fetchLeads();
                      refreshPendingFollowups();
                    } catch (e) {
                      showError(e.response?.data?.message || e.message || "Could not schedule");
                    } finally {
                      setFollowUpSubmitting(false);
                    }
                  }}
                >
                  {followUpSubmitting ? "Saving…" : "Save follow-up"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {emailFollowupModal && (
        <div style={modalOverlay} onClick={() => !emailFollowupSending && setEmailFollowupModal(null)}>
          <div style={{ ...modalBox, maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Email meeting to lead</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => !emailFollowupSending && setEmailFollowupModal(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <p style={{ margin: 0, fontSize: 12, color: theme.textSecondary }}>
                To: <strong>{emailFollowupModal.leadEmail}</strong>
                {emailFollowupModal.leadName ? ` (${emailFollowupModal.leadName})` : ""}
              </p>
              <p style={{ margin: 0, fontSize: 11, color: theme.textSecondary }}>
                Placeholders: <code style={{ background: theme.surface, padding: "2px 6px", borderRadius: 4 }}>{"{{name}} {{datetime}} {{meetLink}}"}</code>
              </p>
              <button
                type="button"
                style={{ ...btnGhost, alignSelf: "flex-start", fontSize: 11 }}
                onClick={() => {
                  setEmailFollowupSubject(DEFAULT_MEETING_EMAIL_SUBJECT);
                  setEmailFollowupBody(DEFAULT_MEETING_EMAIL_BODY);
                }}
              >
                Reset to template
              </button>
              <label style={{ fontSize: 12 }}>
                <div style={{ marginBottom: 4, fontWeight: 600 }}>Subject</div>
                <input style={inputStyle} value={emailFollowupSubject} onChange={(e) => setEmailFollowupSubject(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={emailFollowupHtml} onChange={(e) => setEmailFollowupHtml(e.target.checked)} />
                <span>HTML body (advanced)</span>
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ marginBottom: 4, fontWeight: 600 }}>Message</div>
                <textarea
                  style={{ ...inputStyle, minHeight: 180, resize: "vertical", fontFamily: emailFollowupHtml ? "monospace" : "inherit" }}
                  value={emailFollowupBody}
                  onChange={(e) => setEmailFollowupBody(e.target.value)}
                />
              </label>
              <div className="crm-modal-footer" style={{ gap: 10 }}>
                <button type="button" style={btnGhost} disabled={emailFollowupSending} onClick={() => setEmailFollowupModal(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  style={btnPrimary}
                  disabled={emailFollowupSending || !emailFollowupSubject.trim() || !emailFollowupBody.trim()}
                  onClick={async () => {
                    const snapshotLeadId = emailFollowupModal.leadId;
                    const snapshotFuId = emailFollowupModal.followupId;
                    try {
                      setEmailFollowupSending(true);
                      await axios.post(
                        getApiUrl(`${LA}/leads/${snapshotLeadId}/followups/${snapshotFuId}/send-email`),
                        {
                          subject: emailFollowupSubject.trim(),
                          body: emailFollowupBody,
                          isHtml: emailFollowupHtml,
                        },
                        { headers: { Authorization: `Bearer ${token()}` } }
                      );
                      showSuccess("Email sent");
                      setEmailFollowupModal(null);
                      const res = await axios.get(getApiUrl(`${LA}/leads/${snapshotLeadId}/history`), {
                        headers: { Authorization: `Bearer ${token()}` },
                      });
                      if (res.data?.success && viewLead?.id === snapshotLeadId) {
                        setViewHistory(res.data.history || []);
                      }
                    } catch (e) {
                      showError(e.response?.data?.message || e.message || "Send failed");
                    } finally {
                      setEmailFollowupSending(false);
                    }
                  }}
                >
                  {emailFollowupSending ? "Sending…" : "Send email"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {addLeadOpen && (
        <div
          style={modalOverlay}
          onClick={() => !addLeadSubmitting && setAddLeadOpen(false)}
          role="presentation"
        >
          <div
            className="crm-modal-panel"
            style={{ maxWidth: 480, width: "100%" }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-labelledby="add-lead-title"
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUserPlus size={18} />
                <h2 id="add-lead-title">Add manual lead</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                disabled={addLeadSubmitting}
                onClick={() => setAddLeadOpen(false)}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="crm-modal-body-pad">
              <p style={{ fontSize: 12, color: theme.textSecondary, marginTop: 0, marginBottom: 14 }}>
                Creates a CRM lead flagged as manual. Enter at least a name or phone number.
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Lead name</div>
                  <input
                    style={inputStyle}
                    value={addLeadForm.name}
                    onChange={(e) => setAddLeadForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Name"
                  />
                </label>
                <PhoneInput
                  label="Phone"
                  value={addLeadForm.mobile}
                  onChange={(fullPhone) => setAddLeadForm((f) => ({ ...f, mobile: fullPhone }))}
                  inputStyle={inputStyle}
                />
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Email</div>
                  <input
                    style={inputStyle}
                    type="email"
                    value={addLeadForm.email}
                    onChange={(e) => setAddLeadForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="Optional"
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Location</div>
                  <select
                    style={inputStyle}
                    value={addLeadForm.location_id || ""}
                    onChange={(e) => setAddLeadForm((f) => ({ ...f, location_id: e.target.value }))}
                  >
                    <option value="">— None —</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Service interest</div>
                  <input
                    style={inputStyle}
                    value={addLeadForm.service_interest}
                    onChange={(e) => setAddLeadForm((f) => ({ ...f, service_interest: e.target.value }))}
                    placeholder="Optional"
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Heat</div>
                  <select style={inputStyle} value={addLeadForm.heat} onChange={(e) => setAddLeadForm((f) => ({ ...f, heat: e.target.value }))}>
                    <option value="cold">Cold</option>
                    <option value="warm">Warm</option>
                    <option value="hot">Hot</option>
                  </select>
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ marginBottom: 4, fontWeight: 600 }}>Notes</div>
                  <textarea
                    style={{ ...inputStyle, minHeight: 72, resize: "vertical" }}
                    value={addLeadForm.notes}
                    onChange={(e) => setAddLeadForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="Optional"
                  />
                </label>
              </div>
            </div>
            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                disabled={addLeadSubmitting}
                onClick={() => setAddLeadOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-primary"
                disabled={addLeadSubmitting}
                onClick={submitAddLead}
              >
                {addLeadSubmitting ? "Saving…" : "Create lead"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk assign — staff picker + list of checkbox-selected leads */}
      {bulkOpen && (
        <div
          style={modalOverlay}
          onClick={() => {
            setBulkOpen(false);
            setBulkAssigneeId("");
          }}
        >
          <div
            style={{ ...modalBox, maxWidth: 480, overflow: "visible", maxHeight: "min(90vh, 720px)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Assign multiple leads</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => {
                  setBulkOpen(false);
                  setBulkAssigneeId("");
                }}
                aria-label="Close"
              >
                <FiX />
              </button>
            </div>
            <div style={{ padding: 20 }}>
              <p style={{ fontSize: 12, color: theme.textSecondary, marginTop: 0, marginBottom: 14 }}>
                Choose who will receive all {selectedLeadIds.length} selected lead{selectedLeadIds.length === 1 ? "" : "s"}. Use the
                field below to search and select a staff member.
              </p>
              <label style={{ fontSize: 12, display: "block", fontWeight: 600, marginBottom: 8 }}>
                Assign to
              </label>
              <SearchableStaffCombobox
                key={bulkComboboxSerial}
                staff={staff}
                value={bulkAssigneeId}
                onValueChange={setBulkAssigneeId}
                placeholder="Type to search staff…"
              />
              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Selected leads</div>
                <div
                  style={{
                    border: `1px solid ${theme.border}`,
                    borderRadius: 8,
                    maxHeight: 220,
                    overflow: "auto",
                    background: theme.surface,
                  }}
                >
                  {selectedLeadsForBulk.length === 0 ? (
                    <div style={{ padding: 16, fontSize: 12, color: theme.textSecondary }}>No leads selected.</div>
                  ) : (
                    <ul style={{ margin: 0, padding: "8px 0", listStyle: "none" }}>
                      {selectedLeadsForBulk.map((l) => (
                        <li
                          key={l.id}
                          style={{
                            padding: "8px 14px",
                            fontSize: 13,
                            borderBottom: `1px solid ${theme.border}`,
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{l.name || "—"}</span>
                          {[l.mobile, l.email].filter(Boolean).length > 0 && (
                            <span style={{ color: theme.textSecondary, marginLeft: 8, fontSize: 12 }}>
                              {[l.mobile, l.email].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <button type="button" style={{ ...btnPrimary, width: "100%", justifyContent: "center", marginTop: 20 }} onClick={submitBulk}>
                Assign {selectedLeadIds.length} lead{selectedLeadIds.length === 1 ? "" : "s"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      </CrmSkeleton>
  );
}

