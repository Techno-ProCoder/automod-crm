import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import axios from "axios";
import {
  FiRefreshCw,
  FiCheckCircle,
  FiAlertCircle,
  FiUser,
  FiUsers,
  FiFileText,
  FiTarget,
  FiLayers,
  FiEye,
  FiDollarSign,
  FiTrendingUp,
  FiHeart,
  FiMessageSquare,
  FiExternalLink,
  FiSearch,
  FiActivity,
  FiMail,
  FiPhone,
  FiMapPin,
  FiInstagram,
} from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import { readMetaDashboardBundle, writeMetaDashboardBundle } from "../../utils/metaDashboardSessionCache";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import ModalHeader from "../../components/shared/ModalHeader";
import {
  TIER1_TABLE_SCROLL,
  TIER1_STATS_GRID,
  TIER1_PAGE_INNER,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_TABS_SCROLL,
  TIER1_SEARCH_FIELD,
} from "../../utils/tier1Responsive";
import { CRM_PAGE_HEADER_CONTAINER_STYLE } from "../../utils/pageHeaderStyles";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
} from "../../components/shared/staffTableUi";

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  background: "#FFFFFF",
  surface: "#F9FAFB",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#6B7280",
  success: "#10B981",
  error: "#EF4444",
  warning: "#F59E0B",
  info: "#3B82F6",
  meta: "#1877F2",
  purple: "#8B5CF6",
  teal: "#14B8A6",
  rose: "#F43F5E",
};

const TABS = [
  { id: "overview", label: "Overview", icon: FiActivity },
  { id: "ads", label: "Ads & Campaigns", icon: FiTarget },
  { id: "leads", label: "Leads", icon: FiUsers },
];

/** Meta Graph returns lead platform as "ig"/"fb"; conversations use "instagram"/"messenger". */
function normalizeLeadPlatform(p) {
  if (p == null || p === "") return null;
  const s = String(p).toLowerCase().trim();
  if (s === "ig" || s === "instagram") return "instagram";
  if (s === "fb" || s === "facebook" || s === "messenger") return "messenger";
  return null;
}

const META_TABLE_MAX_HEIGHT_PX = 380;
const META_TABLE_PAGE_SIZE = 10;

/** Scroll + max height for Meta tables (wide tables need horizontal scroll). */
const metaTableScrollArea = {
  ...staffTableScrollWrap,
  maxHeight: `min(58vh, ${META_TABLE_MAX_HEIGHT_PX}px)`,
  overflowX: "auto",
};

function rowMatchesQuery(q, parts) {
  const query = (q || "").trim().toLowerCase();
  if (!query) return true;
  return parts.some((p) => String(p ?? "").toLowerCase().includes(query));
}

function slicePage(items, page, pageSize) {
  const total = items.length;
  const totalPages = total === 0 ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const slice = items.slice(startIdx, startIdx + pageSize);
  const start = total === 0 ? 0 : startIdx + 1;
  const end = total === 0 ? 0 : startIdx + slice.length;
  return { slice, total, totalPages, page: safePage, start, end };
}

/** Parse Meta/ISO date for sorting; missing → 0 (sorts last when descending). */
function timeSortMs(value) {
  if (value == null || value === "") return 0;
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** Newest first (highest timestamp first). */
function sortNewestFirst(items, getTime) {
  return [...items].sort((a, b) => timeSortMs(getTime(b)) - timeSortMs(getTime(a)));
}

/** Newest first using primary time; ties broken by secondary (e.g. created → start). */
function sortNewestFirstTieBreak(items, primary, secondary) {
  return [...items].sort((a, b) => {
    const dp = timeSortMs(primary(b)) - timeSortMs(primary(a));
    if (dp !== 0) return dp;
    return timeSortMs(secondary(b)) - timeSortMs(secondary(a));
  });
}

/**
 * Threads from Graph + lead form submissions. Instagram/Messenger instant forms
 * are real Meta leads but do not create /{page-id}/conversations rows.
 */
function buildConversationTabRows(conversationLeads, formLeads) {
  const threads = (conversationLeads || []).map((l) => ({
    ...l,
    rowKind: "thread",
    rowKey: `t-${l.id}`,
  }));
  const forms = (formLeads || []).map((l) => ({
    rowKind: "form",
    rowKey: `f-${l.id}`,
    id: l.id,
    created_time: l.created_time,
    name: l.name,
    platform: l.platform,
    message_count: 0,
    snippet: "Instant form submission",
    facebook_id: l.facebook_id ?? null,
    formLead: l,
  }));
  return sortNewestFirst([...threads, ...forms], (r) => r.created_time);
}

const DATE_PRESETS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7d", label: "Last 7 days" },
  { value: "last_14d", label: "Last 14 days" },
  { value: "last_30d", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
];

function toLocalYMD(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Local calendar range for each ads reporting preset (filters pre-fetched daily rows). */
function getAdsPresetRange(preset) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === "today") {
    const s = toLocalYMD(today);
    return { start: s, end: s };
  }
  if (preset === "yesterday") {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const s = toLocalYMD(y);
    return { start: s, end: s };
  }
  if (preset === "last_7d") {
    const s = new Date(today);
    s.setDate(s.getDate() - 6);
    return { start: toLocalYMD(s), end: toLocalYMD(today) };
  }
  if (preset === "last_14d") {
    const s = new Date(today);
    s.setDate(s.getDate() - 13);
    return { start: toLocalYMD(s), end: toLocalYMD(today) };
  }
  if (preset === "last_30d") {
    const s = new Date(today);
    s.setDate(s.getDate() - 29);
    return { start: toLocalYMD(s), end: toLocalYMD(today) };
  }
  if (preset === "this_month") {
    const s = new Date(today.getFullYear(), today.getMonth(), 1);
    return { start: toLocalYMD(s), end: toLocalYMD(today) };
  }
  if (preset === "last_month") {
    const first = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const last = new Date(today.getFullYear(), today.getMonth(), 0);
    return { start: toLocalYMD(first), end: toLocalYMD(last) };
  }
  return { start: null, end: null };
}

/** Default leads picker: full ~30d window (matches server bundle); user can narrow with quick filters. */
function getDefaultLeadsRangeLast30() {
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { from: toLocalYMD(start), to: toLocalYMD(end) };
}

function filterLeadsByClientDate(leads, dateFrom, dateTo) {
  if (!leads?.length) return [];
  if (!dateFrom && !dateTo) return [...leads];
  return leads.filter((l) => {
    if (!l.created_time) return true;
    const t = new Date(l.created_time).getTime();
    if (dateFrom && t < new Date(dateFrom).getTime()) return false;
    if (dateTo && t > new Date(dateTo).setHours(23, 59, 59, 999)) return false;
    return true;
  });
}

function insightRowDayYMD(row) {
  const ds = row.date_start || row.date_stop;
  if (!ds) return null;
  return String(ds).slice(0, 10);
}

/** Roll up Meta daily insight rows into campaign- or ad-level totals for the selected date range. */
function aggregateDailyInsights(rows, level, startYMD, endYMD) {
  if (!rows?.length) return [];
  const idKey = level === "campaign" ? "campaign_id" : "ad_id";
  const filtered = rows.filter((r) => {
    const d = insightRowDayYMD(r);
    if (!d) return true;
    if (startYMD && d < startYMD) return false;
    if (endYMD && d > endYMD) return false;
    return true;
  });
  const map = new Map();
  for (const row of filtered) {
    const id = row[idKey];
    if (!id) continue;
    let g = map.get(id);
    if (!g) {
      g = {
        campaign_id: row.campaign_id,
        campaign_name: row.campaign_name,
        adset_id: row.adset_id,
        adset_name: row.adset_name,
        ad_id: row.ad_id,
        ad_name: row.ad_name,
        reach: 0,
        impressions: 0,
        clicks: 0,
        spend: 0,
        leads: 0,
      };
      map.set(id, g);
    }
    g.reach += parseInt(row.reach || 0, 10);
    g.impressions += parseInt(row.impressions || 0, 10);
    g.clicks += parseInt(row.clicks || 0, 10);
    g.spend += parseFloat(row.spend || 0);
    g.leads += typeof row.leads === "number" ? row.leads : 0;
  }
  return Array.from(map.values()).map((g) => {
    const { impressions, clicks, spend, leads } = g;
    return {
      ...g,
      ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
      cpc: clicks > 0 ? spend / clicks : 0,
      cpm: impressions > 0 ? (spend / impressions) * 1000 : 0,
      cost_per_lead: leads > 0 ? spend / leads : null,
      frequency: 0,
      link_clicks: 0,
    };
  });
}

/** Tier 1 cards — match Leads / Staff (#E5E5E5, 8px radius). */
const cardStyle = {
  background: "#FFFFFF",
  borderRadius: 8,
  border: `1px solid ${theme.border}`,
  padding: 16,
  boxSizing: "border-box",
};

const tier1TabsWrap = {
  display: "flex",
  gap: "0.5rem",
  marginTop: 12,
  borderBottom: `1px solid ${theme.border}`,
  flexWrap: "wrap",
  overflowX: "auto",
  WebkitOverflowScrolling: "touch",
};
const tier1Tab = (active) => ({
  padding: "0.5rem 1rem",
  background: "none",
  border: "none",
  borderBottom: active ? `2px solid ${theme.primary}` : "2px solid transparent",
  fontWeight: 600,
  color: active ? theme.primary : "#4B4B4B",
  cursor: "pointer",
  transition: "all 0.2s",
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  fontSize: 13,
});

const tier1RefreshBtn = {
  background: "#FFFFFF",
  color: "#344054",
  padding: "6px 12px",
  borderRadius: 6,
  border: "1px solid #D0D5DD",
  fontWeight: 500,
  display: "flex",
  alignItems: "center",
  gap: 4,
  cursor: "pointer",
  fontSize: 12,
  height: 34,
};

const tier1PrimaryBtn = {
  background: theme.primary,
  color: "#fff",
  padding: "6px 12px",
  borderRadius: 6,
  border: "none",
  fontWeight: 500,
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  cursor: "pointer",
  fontSize: 12,
  height: 34,
};

const searchInputTier1 = {
  width: "100%",
  padding: "8px 12px 8px 32px",
  borderRadius: 6,
  border: `1px solid ${theme.border}`,
  background: "#FFFFFF",
  fontSize: 12,
  fontWeight: 500,
  outline: "none",
  height: 36,
  boxSizing: "border-box",
};

const statCard = (label, value, color, icon) => {
  const Icon = icon;
  const display = value != null && value !== "" ? value : "—";
  return (
    <div
      style={{
        ...cardStyle,
        display: "flex",
        alignItems: "center",
        gap: 10,
        minWidth: 0,
        minHeight: 68,
        padding: "12px 14px",
      }}
    >
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 8,
          flexShrink: 0,
          background: `${color}18`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon size={18} color={color} />
      </div>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            fontSize: "clamp(13px, 2.4vw, 16px)",
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
            color,
            lineHeight: 1.25,
            letterSpacing: "-0.01em",
            overflowWrap: "break-word",
            wordBreak: "break-word",
          }}
        >
          {display}
        </div>
        <div
          style={{
            fontSize: 11,
            color: theme.textSecondary,
            fontWeight: 500,
            marginTop: 3,
            lineHeight: 1.25,
          }}
        >
          {label}
        </div>
      </div>
    </div>
  );
};

export default function MetaDashboard() {
  const { formatMoney } = useCompanyLocale();
  const [activeTab, setActiveTab] = useState("overview");
  useTabFromUrl(setActiveTab, ["overview", "ads", "leads"]);
  const [loading, setLoading] = useState({});
  const [errors, setErrors] = useState({});

  // Data states
  const [overview, setOverview] = useState(null);
  const [connectionTest, setConnectionTest] = useState(null);
  const [pageDetails, setPageDetails] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [adsets, setAdsets] = useState([]);
  const [ads, setAds] = useState([]);
  /** Last-30d daily rows from API; reporting preset filters client-side only. */
  const [insightsCampaignDaily, setInsightsCampaignDaily] = useState([]);
  const [insightsAdDaily, setInsightsAdDaily] = useState([]);
  const [leadsData, setLeadsData] = useState(null);
  const [metaFetchWindow, setMetaFetchWindow] = useState(null);

  // Filters (client-side only on pre-fetched last-30d daily insights)
  const [datePreset, setDatePreset] = useState("last_30d");

  const [adsCampaignSearch, setAdsCampaignSearch] = useState("");
  const [adsCampaignPage, setAdsCampaignPage] = useState(1);
  const [adsAdsetSearch, setAdsAdsetSearch] = useState("");
  const [adsAdsetPage, setAdsAdsetPage] = useState(1);
  const [adsDeliverySearch, setAdsDeliverySearch] = useState("");
  const [adsDeliveryPage, setAdsDeliveryPage] = useState(1);

  const [leadsConvSearch, setLeadsConvSearch] = useState("");
  const [leadsConvPage, setLeadsConvPage] = useState(1);
  const [leadsFormSearch, setLeadsFormSearch] = useState("");
  const [leadsFormPage, setLeadsFormPage] = useState(1);

  // Leads date pickers — default full ~30d; same payload filtered client-side (no refetch on change)
  const [leadsDateFrom, setLeadsDateFrom] = useState(() => getDefaultLeadsRangeLast30().from);
  const [leadsDateTo, setLeadsDateTo] = useState(() => getDefaultLeadsRangeLast30().to);
  const [leadsSubTab, setLeadsSubTab] = useState("conversations");
  const [messageModalOpen, setMessageModalOpen] = useState(false);
  const [messageModalData, setMessageModalData] = useState({ conversationId: null, customerName: "", messages: [], loading: false });
  const [formLeadModalOpen, setFormLeadModalOpen] = useState(false);
  const [formLeadModalData, setFormLeadModalData] = useState(null);
  const messageListScrollRef = useRef(null);

  const messageModalMessagesSorted = useMemo(() => {
    const msgs = messageModalData.messages || [];
    return [...msgs].sort((a, b) => new Date(a.created_time) - new Date(b.created_time));
  }, [messageModalData.messages]);

  const token = localStorage.getItem("accessToken");
  const headers = { Authorization: `Bearer ${token}` };

  const thMeta = (extra = {}) => staffStickyTh(extra);
  const tdMeta = (extra = {}) => ({
    ...staffTdFixed(),
    borderBottom: `1px solid ${theme.border}`,
    verticalAlign: "middle",
    ...extra,
  });

  const setLoadingKey = (key, val) => setLoading((p) => ({ ...p, [key]: val }));
  const setErrorKey = (key, val) => setErrors((p) => ({ ...p, [key]: val }));
  const getApiError = (e) => e.response?.data?.error || e.response?.data?.message || e.message;

  const api = useCallback(async (endpoint, params = {}) => {
    const res = await axios.get(getApiUrl(`meta/${endpoint}`), { headers, params, timeout: 45000 });
    return res.data;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sectionErr = (body) => (body && body.success === false ? body.message || body.error : null);

  const applyDashboardPayload = useCallback((b) => {
    if (!b?.success) return false;
    if (b.fetch_window) setMetaFetchWindow(b.fetch_window);
    if (b.overview) setOverview(b.overview);
    if (b.connection_test) setConnectionTest(b.connection_test);
    if (b.page_details?.success && b.page_details.data) {
      setPageDetails(b.page_details.data);
      setErrorKey("page", null);
    } else if (b.page_details && b.page_details.success === false) {
      setErrorKey("page", sectionErr(b.page_details) || "Page details unavailable");
    } else {
      setErrorKey("page", null);
    }
    if (b.campaigns?.success) setCampaigns(b.campaigns.campaigns || []);
    if (b.adsets?.success) setAdsets(b.adsets.adsets || []);
    if (b.ads?.success) setAds(b.ads.ads || []);
    if (b.ad_insights_campaign?.success) setInsightsCampaignDaily(b.ad_insights_campaign.insights || []);
    else setInsightsCampaignDaily([]);
    if (b.ad_insights_ad?.success) setInsightsAdDaily(b.ad_insights_ad.insights || []);
    else setInsightsAdDaily([]);
    setErrorKey(
      "campaigns",
      sectionErr(b.campaigns) ||
        sectionErr(b.adsets) ||
        sectionErr(b.ads) ||
        sectionErr(b.ad_insights_campaign) ||
        sectionErr(b.ad_insights_ad) ||
        null
    );
    if (b.leads?.success) {
      setLeadsData(b.leads);
      setErrorKey("leads", null);
    } else if (b.leads) {
      setLeadsData(null);
      setErrorKey("leads", sectionErr(b.leads) || "Failed to load leads");
    }
    return true;
  }, []);

  const adsPresetRange = useMemo(() => getAdsPresetRange(datePreset), [datePreset]);

  const campaignInsightsRows = useMemo(
    () => aggregateDailyInsights(insightsCampaignDaily, "campaign", adsPresetRange.start, adsPresetRange.end),
    [insightsCampaignDaily, adsPresetRange]
  );

  const adInsightsRows = useMemo(
    () => aggregateDailyInsights(insightsAdDaily, "ad", adsPresetRange.start, adsPresetRange.end),
    [insightsAdDaily, adsPresetRange]
  );

  const fetchDashboardBundle = useCallback(
    async ({ refresh, silent } = {}) => {
      const token = localStorage.getItem("accessToken");
      const hdrs = { Authorization: `Bearer ${token}` };

      if (!refresh) {
        const cached = readMetaDashboardBundle(token);
        if (cached?.success) {
          setErrorKey("page", null);
          setErrorKey("campaigns", null);
          setErrorKey("leads", null);
          applyDashboardPayload(cached);
          return;
        }
      }

      if (!silent) {
        setLoadingKey("overview", true);
        setLoadingKey("page", true);
        setLoadingKey("campaigns", true);
        setLoadingKey("leads", true);
      }
      setErrorKey("page", null);
      setErrorKey("campaigns", null);
      setErrorKey("leads", null);
      try {
        const params = {};
        if (refresh) params.refresh = "1";
        const res = await axios.get(getApiUrl("meta/dashboard-bundle"), { headers: hdrs, params, timeout: 120000 });
        const b = res.data;
        if (!b.success) {
          const msg = b.message || b.error || "Failed to load Meta dashboard";
          setErrorKey("campaigns", msg);
          return;
        }
        applyDashboardPayload(b);
        writeMetaDashboardBundle(token, b);
      } catch (e) {
        console.error("Meta dashboard bundle error:", e);
        const msg = getApiError(e);
        setErrorKey("campaigns", msg);
        setErrorKey("leads", msg);
        setErrorKey("page", msg);
      } finally {
        if (!silent) {
          setLoadingKey("overview", false);
          setLoadingKey("page", false);
          setLoadingKey("campaigns", false);
          setLoadingKey("leads", false);
        }
      }
    },
    [applyDashboardPayload]
  );

  const refetchMetaDashboard = useCallback(() => fetchDashboardBundle({ refresh: true }), [fetchDashboardBundle]);

  /** Force-refresh dashboard bundle from Meta (CRM Leads allotted sync is only from that page’s Refresh). */
  const fetchLeads = useCallback(() => refetchMetaDashboard(), [refetchMetaDashboard]);

  const fetchConversationMessages = async (conversationId, customerName) => {
    setMessageModalData({ conversationId, customerName, messages: [], loading: true, extractedEmail: null, extractedPhone: null });
    setMessageModalOpen(true);
    try {
      const res = await api(`conversations/${conversationId}/messages`);
      if (res.success) {
        setMessageModalData((prev) => ({
          ...prev, messages: res.messages || [], loading: false,
          extractedEmail: res.extracted_email || null,
          extractedPhone: res.extracted_phone || null,
        }));
      } else {
        setMessageModalData((prev) => ({ ...prev, loading: false }));
      }
    } catch (e) {
      console.error("Messages error:", e);
      setMessageModalData((prev) => ({ ...prev, loading: false, error: getApiError(e) }));
    }
  };

  // One network fetch per session (or when Refresh is used). Returning to this page uses in-memory session cache.
  useEffect(() => {
    fetchDashboardBundle();
  }, [fetchDashboardBundle]);

  useLiveRefresh(fetchDashboardBundle);

  useEffect(() => {
    if (activeTab !== "ads") return;
    setAdsCampaignPage(1);
    setAdsAdsetPage(1);
    setAdsDeliveryPage(1);
  }, [datePreset, activeTab]);

  useEffect(() => {
    setLeadsConvPage(1);
    setLeadsFormPage(1);
  }, [leadsDateFrom, leadsDateTo, leadsData]);

  useEffect(() => {
    setLeadsConvPage(1);
    setLeadsFormPage(1);
    if (leadsSubTab === "conversations") setLeadsFormSearch("");
    if (leadsSubTab === "form_leads") setLeadsConvSearch("");
  }, [leadsSubTab]);

  useEffect(() => {
    if (!messageModalOpen || messageModalData.loading) return;
    const el = messageListScrollRef.current;
    if (el) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
  }, [messageModalOpen, messageModalData.loading, messageModalData.messages]);

  const getStatusColor = (status) => {
    const map = { ACTIVE: theme.success, PAUSED: theme.warning, ARCHIVED: theme.textSecondary, DELETED: theme.error };
    return map[status] || map[status?.toUpperCase()] || theme.textSecondary;
  };

  const fmtNum = (n) => (n != null && !isNaN(n) ? Number(n).toLocaleString() : "-");
  const fmtCurrency = (n) => (n != null && !isNaN(n) ? formatMoney(Number(n)) : "-");
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "-");
  const fmtDateTime = (d) => (d ? new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "-");

  const StatusBadge = ({ status }) => {
    const color = getStatusColor(status);
    return (
      <span style={{ padding: "2px 8px", borderRadius: 4, fontSize: 10, fontWeight: 700, background: `${color}18`, color, textTransform: "uppercase" }}>
        {status || "UNKNOWN"}
      </span>
    );
  };

  const Spinner = () => (
    <CrmSkeleton name="tier1-meta-inline" loading layout="tier1-meta-inline">
      <div style={{ padding: 48 }} />
    </CrmSkeleton>
  );

  const ErrorBanner = ({ error, onRetry }) => {
    if (!error) return null;
    const msg = typeof error === "string" ? error : JSON.stringify(error);
    return (
      <div style={{ ...cardStyle, border: `1px solid ${theme.error}40`, background: "#FEF2F2", display: "flex", alignItems: "flex-start", gap: 10 }}>
        <FiAlertCircle size={18} color={theme.error} style={{ marginTop: 2, flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: theme.error, marginBottom: 4 }}>Meta API Error</div>
          <div style={{ fontSize: 11, color: theme.textSecondary, lineHeight: 1.5 }}>{msg}</div>
          {msg.includes("permission") && (
            <div style={{ fontSize: 11, color: theme.textSecondary, marginTop: 6, padding: "6px 8px", background: "#FFF5F5", borderRadius: 4 }}>
              You need to grant the required permission in your Meta App settings at{" "}
              <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer" style={{ color: theme.meta }}>developers.facebook.com</a>
            </div>
          )}
        </div>
        {onRetry && (
          <button onClick={onRetry} style={{ background: "none", border: `1px solid ${theme.error}40`, borderRadius: 4, padding: "4px 10px", fontSize: 11, cursor: "pointer", color: theme.error, whiteSpace: "nowrap" }}>
            Retry
          </button>
        )}
      </div>
    );
  };

  const CheckRow = ({ label, configured, valid, detail }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${theme.border}` }}>
      {!configured ? <FiAlertCircle size={16} color={theme.textSecondary} /> : valid ? <FiCheckCircle size={16} color={theme.success} /> : <FiAlertCircle size={16} color={theme.error} />}
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: theme.textPrimary }}>{label}</div>
        <div style={{ fontSize: 10, color: theme.textSecondary }}>
          {!configured ? "Not configured" : valid ? (typeof detail === "object" ? detail.name || "Connected" : "Connected") : (typeof detail === "string" ? detail : "Failed")}
        </div>
      </div>
      <span style={{ fontSize: 10, fontWeight: 600, color: !configured ? theme.textSecondary : valid ? theme.success : theme.error }}>
        {!configured ? "N/A" : valid ? "OK" : "FAIL"}
      </span>
    </div>
  );

  const metaPagBtn = (disabled) => ({
    background: "#FFFFFF",
    color: "#344054",
    padding: "6px 12px",
    borderRadius: 6,
    border: "1px solid #D0D5DD",
    fontWeight: 500,
    fontSize: 12,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  });

  const MetaTableSearch = ({ value, setValue, setPage, placeholder }) => (
    <div className={TIER1_SEARCH_FIELD} style={{ position: "relative", width: "100%", maxWidth: 400 }}>
      <FiSearch style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "#4B4B4B", pointerEvents: "none" }} size={14} />
      <input
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setPage(1);
        }}
        style={searchInputTier1}
      />
    </div>
  );

  const MetaTablePagination = ({ pag, setPage }) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, flexWrap: "wrap", gap: 8 }}>
      <span style={{ fontSize: 11, color: theme.textSecondary }}>
        {pag.total === 0 ? "No matching rows" : `Showing ${pag.start}–${pag.end} of ${pag.total} · Page ${pag.page} / ${pag.totalPages}`}
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <button type="button" style={metaPagBtn(pag.page <= 1)} disabled={pag.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
          Previous
        </button>
        <button type="button" style={metaPagBtn(pag.page >= pag.totalPages)} disabled={pag.page >= pag.totalPages} onClick={() => setPage((p) => p + 1)}>
          Next
        </button>
      </div>
    </div>
  );

  // ─── RENDER SECTIONS ──────────────────────────────
  const renderOverview = () => {
    if (loading.overview) return <Spinner />;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Connected Page (from Page tab) */}
        {loading.page && !pageDetails ? (
          <div style={{ ...cardStyle, padding: 16 }}>
            <CrmSkeleton name="tier1-meta-page-profile" loading layout="tier1-meta-card">
              <div style={{ minHeight: 120, width: "100%" }} />
            </CrmSkeleton>
          </div>
        ) : errors.page && !pageDetails ? (
          <ErrorBanner error={errors.page} onRetry={refetchMetaDashboard} />
        ) : pageDetails ? (
          <div style={{ ...cardStyle, display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between" }}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", flex: 1, minWidth: 0 }}>
              {pageDetails.picture?.data?.url && (
                <img src={pageDetails.picture.data.url} alt="" style={{ width: 72, height: 72, borderRadius: 12, objectFit: "cover", border: `2px solid ${theme.meta}`, flexShrink: 0 }} />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: theme.textPrimary }}>{pageDetails.name}</div>
                {pageDetails.category && <div style={{ fontSize: 12, color: theme.meta, fontWeight: 500 }}>{pageDetails.category}</div>}
                {pageDetails.about && <div style={{ fontSize: 12, color: theme.textSecondary, marginTop: 6, lineHeight: 1.45 }}>{pageDetails.about}</div>}
                <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap" }}>
                  {pageDetails.website && (
                    <a href={pageDetails.website} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: theme.meta, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <FiExternalLink size={11} /> Website
                    </a>
                  )}
                  {pageDetails.phone && (
                    <a href={`tel:${pageDetails.phone}`} style={{ fontSize: 11, color: theme.meta, display: "inline-flex", alignItems: "center", gap: 4, textDecoration: "none" }}>
                      <FiPhone size={11} /> {pageDetails.phone}
                    </a>
                  )}
                  {pageDetails.single_line_address && (
                    <span style={{ fontSize: 11, color: theme.textSecondary, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <FiMapPin size={11} /> {pageDetails.single_line_address}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {pageDetails.link && (
              <a href={pageDetails.link} target="_blank" rel="noreferrer" style={{ padding: "8px 16px", borderRadius: 8, background: theme.meta, color: "#fff", fontSize: 12, fontWeight: 600, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", flexShrink: 0, alignSelf: "center" }}>
                <FiExternalLink size={14} /> View Page
              </a>
            )}
          </div>
        ) : (
          <div style={{ ...cardStyle, textAlign: "center", color: theme.textSecondary, fontSize: 12 }}>
            Page profile unavailable. Configure <strong>Page ID</strong> and a valid access token in Integration Settings.
          </div>
        )}

        {/* Connection Status */}
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: theme.textPrimary }}>Connection Status</h3>
            <button onClick={refetchMetaDashboard} style={{ background: "none", border: `1px solid ${theme.border}`, borderRadius: 6, padding: "4px 10px", fontSize: 11, cursor: "pointer", display: "flex", alignItems: "center", gap: 4, color: theme.textSecondary }}>
              <FiRefreshCw size={11} /> Recheck
            </button>
          </div>
          {connectionTest?.checks && (
            <div>
              <CheckRow label="User Access Token" {...connectionTest.checks.user_token} />
              <CheckRow label="Page Access Token" {...connectionTest.checks.page_token} />
              <CheckRow label="Ad Account" {...connectionTest.checks.ad_account} />
              <CheckRow label="Pixel" {...connectionTest.checks.pixel} />
            </div>
          )}
          {!connectionTest && <p style={{ fontSize: 12, color: theme.textSecondary }}>No connection data yet. Click Recheck.</p>}
        </div>

        {/* Quick Stats */}
        <div className={TIER1_STATS_GRID}>
          {overview?.user && statCard("User Profile", overview.user.name, theme.meta, FiUser)}
          {overview?.page && statCard("Page Followers", fmtNum(overview.page.followers_count), theme.purple, FiUsers)}
          {overview?.page && statCard("Page Likes", fmtNum(overview.page.fan_count), theme.rose, FiHeart)}
          {overview?.adAccount && statCard("Amount Spent", (parseFloat(overview.adAccount.amount_spent || 0) / 100).toLocaleString("en-US", { style: "currency", currency: overview.adAccount.currency || "USD" }), theme.teal, FiDollarSign)}
          {overview?.adAccount && statCard("Ad Account", overview.adAccount.name, theme.info, FiTarget)}
          {overview?.pixel && statCard("Pixel", overview.pixel.name, theme.warning, FiEye)}
        </div>

        {/* User Profile Card */}
        {overview?.user && (
          <div style={{ ...cardStyle, display: "flex", alignItems: "center", gap: 16 }}>
            {overview.user.picture?.data?.url && (
              <img src={overview.user.picture.data.url} alt="" style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover", border: `2px solid ${theme.meta}` }} />
            )}
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: theme.textPrimary }}>{overview.user.name}</div>
              <div style={{ fontSize: 12, color: theme.textSecondary }}>ID: {overview.user.id}</div>
              {overview.user.email && <div style={{ fontSize: 12, color: theme.textSecondary }}>{overview.user.email}</div>}
            </div>
          </div>
        )}

        {/* Errors */}
        {overview?.errors?.length > 0 && (
          <div style={{ ...cardStyle, border: `1px solid ${theme.error}40`, background: "#FEF2F2" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: theme.error, marginBottom: 8 }}>API Errors</div>
            {overview.errors.map((e, i) => (
              <div key={i} style={{ fontSize: 11, color: theme.textSecondary, marginBottom: 4 }}>
                <strong>{e.section}:</strong> {e.error}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderAds = () => {
    if (loading.campaigns && campaigns.length === 0 && adInsightsRows.length === 0) {
      return <Spinner />;
    }
    if (errors.campaigns && campaigns.length === 0 && adsets.length === 0 && ads.length === 0) {
      return <ErrorBanner error={errors.campaigns} onRetry={refetchMetaDashboard} />;
    }

    const statusCounts = campaigns.reduce((acc, c) => {
      acc[c.effective_status] = (acc[c.effective_status] || 0) + 1;
      return acc;
    }, {});

    const insightByCampaignId = new Map((campaignInsightsRows || []).filter((r) => r.campaign_id).map((r) => [r.campaign_id, r]));

    const campaignInsightFor = (c) => {
      let ins = insightByCampaignId.get(c.id);
      if (!ins) ins = (campaignInsightsRows || []).find((r) => r.campaign_name && r.campaign_name === c.name);
      return ins || null;
    };

    const adMetaById = new Map((ads || []).map((a) => [a.id, a]));

    const totals = (adInsightsRows || []).reduce(
      (acc, r) => ({
        reach: acc.reach + (r.reach || 0),
        impressions: acc.impressions + (r.impressions || 0),
        clicks: acc.clicks + (r.clicks || 0),
        spend: acc.spend + (r.spend || 0),
        leads: acc.leads + (r.leads || 0),
      }),
      { reach: 0, impressions: 0, clicks: 0, spend: 0, leads: 0 }
    );
    const aggCtr = totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : null;
    const aggCpc = totals.clicks > 0 ? totals.spend / totals.clicks : null;
    const aggCpm = totals.impressions > 0 ? (totals.spend / totals.impressions) * 1000 : null;
    const aggCpl = totals.leads > 0 ? totals.spend / totals.leads : null;

    const datePresetLabel = DATE_PRESETS.find((d) => d.value === datePreset)?.label || datePreset;

    const cplCell = (ins) => {
      if (!ins) return "-";
      if (ins.cost_per_lead != null && !isNaN(ins.cost_per_lead)) return fmtCurrency(ins.cost_per_lead);
      if (ins.leads > 0 && ins.spend != null) return fmtCurrency(ins.spend / ins.leads);
      return "-";
    };

    const campaignRows = campaigns.map((c) => ({ c, ins: campaignInsightFor(c) }));
    const campaignFiltered = sortNewestFirstTieBreak(
      campaignRows.filter(({ c, ins }) =>
        rowMatchesQuery(adsCampaignSearch, [
          c.name,
          c.effective_status,
          c.objective,
          ins ? String(ins.leads) : "",
          ins ? String(ins.spend) : "",
          ins ? String(ins.reach) : "",
          ins ? String(ins.clicks) : "",
          cplCell(ins),
          fmtDate(c.created_time),
          fmtDate(c.start_time),
          c.stop_time ? fmtDate(c.stop_time) : "",
        ])
      ),
      ({ c }) => c.created_time,
      ({ c }) => c.start_time
    );
    const campPag = slicePage(campaignFiltered, adsCampaignPage, META_TABLE_PAGE_SIZE);

    const adsetsFiltered = sortNewestFirstTieBreak(
      adsets.filter((a) =>
        rowMatchesQuery(adsAdsetSearch, [
          a.name,
          a.effective_status,
          a.optimization_goal,
          a.daily_budget != null ? String(a.daily_budget) : "",
          fmtDate(a.created_time),
          fmtDate(a.start_time),
          fmtDate(a.end_time),
        ])
      ),
      (a) => a.created_time,
      (a) => a.start_time
    );
    const adsetPag = slicePage(adsetsFiltered, adsAdsetPage, META_TABLE_PAGE_SIZE);

    const adsInsightsFiltered = sortNewestFirstTieBreak(
      (adInsightsRows || []).filter((row) => {
        const meta = row.ad_id ? adMetaById.get(row.ad_id) : null;
        const status = meta?.effective_status;
        return rowMatchesQuery(adsDeliverySearch, [
          row.ad_name,
          meta?.name,
          row.campaign_name,
          row.adset_name,
          status,
          String(row.reach ?? ""),
          String(row.impressions ?? ""),
          String(row.clicks ?? ""),
          row.ctr != null ? String(row.ctr) : "",
          fmtCurrency(row.cpc),
          fmtCurrency(row.cpm),
          fmtCurrency(row.spend),
          String(row.leads ?? ""),
          cplCell(row),
          meta?.created_time ? fmtDate(meta.created_time) : "",
        ]);
      }),
      (row) => {
        const meta = row.ad_id ? adMetaById.get(row.ad_id) : null;
        return meta?.created_time;
      },
      (row) => row.date_start || row.date_stop
    );
    const adsPag = slicePage(adsInsightsFiltered, adsDeliveryPage, META_TABLE_PAGE_SIZE);

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>Reporting period</span>
            <select value={datePreset} onChange={(e) => setDatePreset(e.target.value)} style={{ padding: "6px 10px", borderRadius: 6, border: `1px solid ${theme.border}`, fontSize: 12 }}>
              {DATE_PRESETS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={refetchMetaDashboard}
              disabled={loading.campaigns}
              style={{ ...tier1PrimaryBtn, opacity: loading.campaigns ? 0.65 : 1 }}
            >
              <FiRefreshCw size={12} style={{ animation: loading.campaigns ? "spin 1s linear infinite" : "none" }} /> Refresh
            </button>
          </div>
          <div style={{ fontSize: 10, color: theme.textSecondary, maxWidth: 720, lineHeight: 1.45 }}>
            Daily performance is loaded once for the last 30 days. Changing the period only filters in your browser (no extra Meta API call). Use Refresh to pull new data from Meta.
            {metaFetchWindow?.leads_date_from && (
              <span>
                {" "}
                Server sync window: {metaFetchWindow.leads_date_from} → {metaFetchWindow.leads_date_to} (UTC).
              </span>
            )}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: theme.textPrimary, marginBottom: 8 }}>Performance ({datePresetLabel})</div>
          <div className={TIER1_STATS_GRID}>
            {statCard("Reach", fmtNum(totals.reach), theme.purple, FiUsers)}
            {statCard("Impressions", fmtNum(totals.impressions), theme.info, FiEye)}
            {statCard("Clicks", fmtNum(totals.clicks), theme.teal, FiTrendingUp)}
            {statCard("CTR %", aggCtr != null ? `${aggCtr.toFixed(2)}%` : "-", theme.rose, FiActivity)}
            {statCard("CPC", aggCpc != null ? fmtCurrency(aggCpc) : "-", theme.warning, FiTarget)}
            {statCard("CPM", aggCpm != null ? fmtCurrency(aggCpm) : "-", theme.teal, FiLayers)}
            {statCard("Spend", fmtCurrency(totals.spend), theme.warning, FiDollarSign)}
            {statCard("Leads", fmtNum(totals.leads), theme.success, FiUsers)}
            {statCard("Cost/Lead", aggCpl != null ? fmtCurrency(aggCpl) : "-", theme.purple, FiTrendingUp)}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: theme.textPrimary, marginBottom: 8 }}>Structure</div>
          <div className={TIER1_STATS_GRID}>
            {statCard("Campaigns", campaigns.length, theme.meta, FiTarget)}
            {statCard("Ad Sets", adsets.length, theme.purple, FiLayers)}
            {statCard("Ads", ads.length, theme.teal, FiFileText)}
            {statCard("Active Campaigns", statusCounts.ACTIVE || 0, theme.success, FiCheckCircle)}
          </div>
        </div>

        <div style={cardStyle}>
          <h3 style={{ margin: 0, marginBottom: 10, fontSize: 14, fontWeight: 700 }}>Campaigns</h3>
          {campaigns.length === 0 ? (
            <p style={{ fontSize: 12, color: theme.textSecondary }}>No campaigns found.</p>
          ) : (
            <>
              <MetaTableSearch value={adsCampaignSearch} setValue={setAdsCampaignSearch} setPage={setAdsCampaignPage} placeholder="Search campaigns…" />
              <div style={staffTableSurface}>
                <div className={TIER1_TABLE_SCROLL} style={metaTableScrollArea}>
                  <table style={staffTableLayout}>
                    <thead>
                      <tr>
                      <th style={thMeta()}>Campaign</th>
                      <th style={thMeta()}>Status</th>
                      <th style={thMeta()}>Leads</th>
                      <th style={thMeta()}>Spend</th>
                      <th style={thMeta()}>Cost/Lead</th>
                      <th style={thMeta()}>Reach</th>
                      <th style={thMeta()}>Clicks</th>
                      <th style={thMeta()}>Created</th>
                      <th style={thMeta()}>Start</th>
                      <th style={thMeta()}>End</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campPag.slice.map(({ c, ins }) => (
                      <tr key={c.id}>
                        <td style={tdMeta({ fontWeight: 600, maxWidth: 220 })}>{c.name}</td>
                        <td style={tdMeta()}>
                          <StatusBadge status={c.effective_status} />
                        </td>
                        <td style={tdMeta({ fontWeight: 600, color: theme.success })}>{ins ? fmtNum(ins.leads) : "-"}</td>
                        <td style={tdMeta()}>{ins ? fmtCurrency(ins.spend) : "-"}</td>
                        <td style={tdMeta()}>{cplCell(ins)}</td>
                        <td style={tdMeta()}>{ins ? fmtNum(ins.reach) : "-"}</td>
                        <td style={tdMeta()}>{ins ? fmtNum(ins.clicks) : "-"}</td>
                        <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, whiteSpace: "nowrap" })}>{fmtDate(c.created_time)}</td>
                        <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, whiteSpace: "nowrap" })}>{fmtDate(c.start_time)}</td>
                        <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, whiteSpace: "nowrap" })}>{c.stop_time ? fmtDate(c.stop_time) : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
              <MetaTablePagination pag={campPag} setPage={setAdsCampaignPage} />
            </>
          )}
        </div>

        <div style={cardStyle}>
          <h3 style={{ margin: 0, marginBottom: 10, fontSize: 14, fontWeight: 700 }}>Ad Sets</h3>
          {adsets.length === 0 ? (
            <p style={{ fontSize: 12, color: theme.textSecondary }}>No ad sets found.</p>
          ) : (
            <>
              <MetaTableSearch value={adsAdsetSearch} setValue={setAdsAdsetSearch} setPage={setAdsAdsetPage} placeholder="Search ad sets…" />
              <div style={staffTableSurface}>
                <div className={TIER1_TABLE_SCROLL} style={metaTableScrollArea}>
                  <table style={staffTableLayout}>
                    <thead>
                      <tr>
                      <th style={thMeta()}>Name</th>
                      <th style={thMeta()}>Status</th>
                      <th style={thMeta()}>Optimization</th>
                      <th style={thMeta()}>Daily Budget</th>
                      <th style={thMeta()}>Start</th>
                      <th style={thMeta()}>End</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adsetPag.slice.map((a) => (
                      <tr key={a.id}>
                        <td style={tdMeta({ fontWeight: 600, maxWidth: 200 })}>{a.name}</td>
                        <td style={tdMeta()}>
                          <StatusBadge status={a.effective_status} />
                        </td>
                        <td style={tdMeta({ fontSize: 11, color: theme.textSecondary })}>{a.optimization_goal || "-"}</td>
                        <td style={tdMeta()}>{a.daily_budget ? fmtCurrency(a.daily_budget / 100) : "-"}</td>
                        <td style={tdMeta({ fontSize: 11, color: theme.textSecondary })}>{fmtDate(a.start_time)}</td>
                        <td style={tdMeta({ fontSize: 11, color: theme.textSecondary })}>{fmtDate(a.end_time)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
              <MetaTablePagination pag={adsetPag} setPage={setAdsAdsetPage} />
            </>
          )}
        </div>

        <div style={cardStyle}>
          <h3 style={{ margin: 0, marginBottom: 10, fontSize: 14, fontWeight: 700 }}>Ads (delivery metrics)</h3>
          {!adInsightsRows?.length ? (
            <p style={{ fontSize: 12, color: theme.textSecondary }}>No ad-level insights for this period. Try another date range or confirm ads ran in the selected window.</p>
          ) : (
            <>
              <MetaTableSearch value={adsDeliverySearch} setValue={setAdsDeliverySearch} setPage={setAdsDeliveryPage} placeholder="Search ads, campaigns, spend…" />
              <div style={staffTableSurface}>
                <div className={TIER1_TABLE_SCROLL} style={metaTableScrollArea}>
                  <table style={staffTableLayout}>
                    <thead>
                      <tr>
                      <th style={thMeta()}>Ad</th>
                      <th style={thMeta()}>Campaign</th>
                      <th style={thMeta()}>Ad Set</th>
                      <th style={thMeta()}>Status</th>
                      <th style={thMeta()}>Reach</th>
                      <th style={thMeta()}>Impressions</th>
                      <th style={thMeta()}>Clicks</th>
                      <th style={thMeta()}>CTR %</th>
                      <th style={thMeta()}>CPC</th>
                      <th style={thMeta()}>CPM</th>
                      <th style={thMeta()}>Spend</th>
                      <th style={thMeta()}>Leads</th>
                      <th style={thMeta()}>Cost/Lead</th>
                      <th style={thMeta()}>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adsPag.slice.map((row, i) => {
                      const meta = row.ad_id ? adMetaById.get(row.ad_id) : null;
                      const status = meta?.effective_status;
                      return (
                        <tr key={row.ad_id || `row-${i}`}>
                          <td style={tdMeta({ fontWeight: 600, maxWidth: 180 })}>{row.ad_name || meta?.name || "-"}</td>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, maxWidth: 160 })}>{row.campaign_name || "-"}</td>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, maxWidth: 160 })}>{row.adset_name || "-"}</td>
                          <td style={tdMeta()}>{status ? <StatusBadge status={status} /> : "-"}</td>
                          <td style={tdMeta()}>{fmtNum(row.reach)}</td>
                          <td style={tdMeta()}>{fmtNum(row.impressions)}</td>
                          <td style={tdMeta()}>{fmtNum(row.clicks)}</td>
                          <td style={tdMeta()}>{row.ctr ? `${Number(row.ctr).toFixed(2)}%` : "-"}</td>
                          <td style={tdMeta()}>{fmtCurrency(row.cpc)}</td>
                          <td style={tdMeta()}>{fmtCurrency(row.cpm)}</td>
                          <td style={tdMeta({ fontWeight: 600 })}>{fmtCurrency(row.spend)}</td>
                          <td style={tdMeta({ fontWeight: 600, color: theme.success })}>{fmtNum(row.leads)}</td>
                          <td style={tdMeta()}>{cplCell(row)}</td>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, whiteSpace: "nowrap" })}>{meta?.created_time ? fmtDate(meta.created_time) : "-"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </div>
              <MetaTablePagination pag={adsPag} setPage={setAdsDeliveryPage} />
            </>
          )}
        </div>
      </div>
    );
  };

  const renderLeads = () => {
    if (loading.leads) return <Spinner />;
    if (errors.leads && !leadsData) return <ErrorBanner error={errors.leads} onRetry={() => fetchLeads()} />;
    if (!leadsData) return <div style={{ ...cardStyle, textAlign: "center", color: theme.textSecondary, padding: 48 }}>No leads data available. Click Refresh to load.</div>;

    const conversationLeads = filterLeadsByClientDate(leadsData.conversation_leads || [], leadsDateFrom, leadsDateTo);
    const formLeads = filterLeadsByClientDate(leadsData.form_leads || [], leadsDateFrom, leadsDateTo);
    const conversationTabRows = buildConversationTabRows(conversationLeads, formLeads);

    const allChannelLeads = [...conversationLeads, ...formLeads];
    const messengerLeads = allChannelLeads.filter((l) => normalizeLeadPlatform(l.platform) === "messenger");
    const instagramLeads = allChannelLeads.filter((l) => normalizeLeadPlatform(l.platform) === "instagram");

    const conversationFiltered = conversationTabRows.filter((row) => {
      if (row.rowKind === "thread") {
        return rowMatchesQuery(leadsConvSearch, [row.name, row.platform, fmtDateTime(row.created_time), row.facebook_id, row.id, row.email, row.phone]);
      }
      const fl = row.formLead;
      return rowMatchesQuery(leadsConvSearch, [
        row.name,
        row.platform,
        fmtDateTime(row.created_time),
        fl?.email,
        fl?.phone,
        fl?.campaign_name,
        fl?.ad_name,
        fl?.form_name,
        String(row.id),
      ]);
    });
    const convPag = slicePage(conversationFiltered, leadsConvPage, META_TABLE_PAGE_SIZE);

    const formFiltered = formLeads.filter((l) =>
      rowMatchesQuery(leadsFormSearch, [
        l.name,
        l.email,
        l.phone,
        l.campaign_name,
        l.ad_name,
        l.form_name,
        l.platform,
        l.is_organic ? "organic" : "paid",
        fmtDateTime(l.created_time),
      ])
    );
    const formPag = slicePage(formFiltered, leadsFormPage, META_TABLE_PAGE_SIZE);

    const subTabStyle = (active) => ({
      padding: "8px 18px", fontSize: 12, fontWeight: 600, cursor: "pointer", border: "none",
      borderBottom: active ? `2px solid ${theme.primary}` : "2px solid transparent",
      color: active ? theme.primary : "#4B4B4B",
      background: "transparent", transition: "all 0.15s",
    });
    const inputStyle = { padding: "7px 10px", borderRadius: 6, border: `1px solid ${theme.border}`, fontSize: 12, background: theme.background };
    const quickBtnStyle = (active) => ({
      padding: "6px 12px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer", border: `1px solid ${active ? theme.primary : theme.border}`,
      background: active ? `${theme.primary}15` : "transparent", color: active ? theme.primary : theme.textSecondary,
    });

    const PlatformBadge = ({ platform }) => {
      const n = normalizeLeadPlatform(platform);
      const isIG = n === "instagram";
      const isMsgr = n === "messenger";
      if (!isIG && !isMsgr) {
        return (
          <span style={{ fontSize: 10, fontWeight: 600, color: theme.textSecondary }} title={platform ? String(platform) : ""}>
            {platform ? String(platform) : "—"}
          </span>
        );
      }
      return (
        <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: 10, fontWeight: 700, background: isIG ? "#E1306C15" : `${theme.meta}15`, color: isIG ? "#E1306C" : theme.meta, display: "inline-flex", alignItems: "center", gap: 3 }}>
          {isIG ? <FiInstagram size={10} /> : <FiMessageSquare size={10} />}
          {isIG ? "Instagram" : "Messenger"}
        </span>
      );
    };

    const setQuickDate = (from, to) => {
      setLeadsDateFrom(from);
      setLeadsDateTo(to);
    };
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const last7 = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const last30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const thisMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
    const lastMonthStart = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).toISOString().slice(0, 10);
    const lastMonthEnd = new Date(new Date().getFullYear(), new Date().getMonth(), 0).toISOString().slice(0, 10);
    const isRange = (f, t) => leadsDateFrom === f && leadsDateTo === t;

    const ConversationsTable = () => (
      <div style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Conversations</h3>
          <span style={{ fontSize: 11, color: theme.textSecondary }}>
            {conversationTabRows.length === 0 ? "0 total" : `${convPag.total} match · ${conversationTabRows.length} total`}
          </span>
        </div>
        <div style={{ fontSize: 11, color: theme.textSecondary, marginBottom: 12, padding: "6px 10px", background: `${theme.info}08`, borderRadius: 6, border: `1px solid ${theme.info}20` }}>
          <strong>Message threads</strong> — View Messages loads chat from Meta. <strong>Instant form</strong> rows (Instagram/Messenger lead ads) are real submissions without a thread; use <strong>View lead</strong> for email, phone, and campaign details.
        </div>
        {conversationTabRows.length === 0 ? (
          <p style={{ textAlign: "center", color: theme.textSecondary, padding: 24, fontSize: 12 }}>No conversations or form submissions found for this date range.</p>
        ) : (
          <>
            <div style={{ marginBottom: 10 }}>
              <MetaTableSearch value={leadsConvSearch} setValue={setLeadsConvSearch} setPage={setLeadsConvPage} placeholder="Search by name, platform, email, phone, campaign…" />
            </div>
            {conversationFiltered.length === 0 ? (
              <p style={{ textAlign: "center", color: theme.textSecondary, padding: 24, fontSize: 12 }}>No rows match your search.</p>
            ) : (
              <>
                <div style={staffTableSurface}>
                  <div className={TIER1_TABLE_SCROLL} style={metaTableScrollArea}>
                    <table style={staffTableLayout}>
                      <thead>
                        <tr>
                        <th style={thMeta()}>Date</th>
                        <th style={thMeta()}>Name</th>
                        <th style={thMeta()}>Platform</th>
                        <th style={thMeta()}>Email</th>
                        <th style={thMeta()}>Phone</th>
                        <th style={thMeta()}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {convPag.slice.map((row) => (
                        <tr key={row.rowKey} style={{ transition: "background 0.1s" }} onMouseEnter={(e) => (e.currentTarget.style.background = theme.surface)} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, whiteSpace: "nowrap" })}>{fmtDateTime(row.created_time)}</td>
                          <td style={tdMeta({ fontWeight: 600 })}>{row.name || "-"}</td>
                          <td style={tdMeta()}><PlatformBadge platform={row.platform} /></td>
                          <td style={tdMeta()}>
                            {row.rowKind === "thread" ? (
                              row.email ? <a href={`mailto:${row.email}`} style={{ color: theme.meta, textDecoration: "none", fontSize: 11 }}><FiMail size={10} /> {row.email}</a> : "—"
                            ) : row.formLead?.email ? (
                              <a href={`mailto:${row.formLead.email}`} style={{ color: theme.meta, textDecoration: "none", fontSize: 11 }}><FiMail size={10} /> {row.formLead.email}</a>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={tdMeta()}>
                            {row.rowKind === "thread" ? (
                              row.phone ? <a href={`tel:${row.phone}`} style={{ color: theme.meta, textDecoration: "none", fontSize: 11 }}><FiPhone size={10} /> {row.phone}</a> : "—"
                            ) : row.formLead?.phone ? (
                              <a href={`tel:${row.formLead.phone}`} style={{ color: theme.meta, textDecoration: "none", fontSize: 11 }}><FiPhone size={10} /> {row.formLead.phone}</a>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={tdMeta()}>
                            {row.rowKind === "thread" ? (
                              <button type="button" onClick={() => fetchConversationMessages(row.id, row.name || "Unknown")} style={{ background: theme.meta, color: "#fff", border: "none", borderRadius: 5, padding: "5px 12px", fontSize: 11, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
                                <FiMessageSquare size={10} /> View Messages
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormLeadModalData(row.formLead);
                                  setFormLeadModalOpen(true);
                                }}
                                style={{ background: theme.teal, color: "#fff", border: "none", borderRadius: 5, padding: "5px 12px", fontSize: 11, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                              >
                                <FiFileText size={10} /> View lead
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
                <MetaTablePagination pag={convPag} setPage={setLeadsConvPage} />
              </>
            )}
          </>
        )}
      </div>
    );

    const FormLeadsTable = () => (
      <div style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Form Leads</h3>
          <span style={{ fontSize: 11, color: theme.textSecondary }}>
            {formLeads.length === 0 ? "0 total" : `${formPag.total} match · ${formLeads.length} total`}
          </span>
        </div>
        {formLeads.length === 0 ? (
          <p style={{ textAlign: "center", color: theme.textSecondary, padding: 24, fontSize: 12 }}>No lead form submissions found for this date range.</p>
        ) : (
          <>
            <div style={{ marginBottom: 10 }}>
              <MetaTableSearch value={leadsFormSearch} setValue={setLeadsFormSearch} setPage={setLeadsFormPage} placeholder="Search by name, email, phone, campaign, form…" />
            </div>
            {formFiltered.length === 0 ? (
              <p style={{ textAlign: "center", color: theme.textSecondary, padding: 24, fontSize: 12 }}>No leads match your search.</p>
            ) : (
              <>
                <div style={staffTableSurface}>
                  <div className={TIER1_TABLE_SCROLL} style={metaTableScrollArea}>
                    <table style={staffTableLayout}>
                      <thead>
                        <tr>
                        <th style={thMeta()}>Date</th>
                        <th style={thMeta()}>Name</th>
                        <th style={thMeta()}>Email</th>
                        <th style={thMeta()}>Phone</th>
                        <th style={thMeta()}>Campaign</th>
                        <th style={thMeta()}>Ad</th>
                        <th style={thMeta()}>Form</th>
                        <th style={thMeta()}>Channel</th>
                        <th style={thMeta()}>Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {formPag.slice.map((l) => (
                        <tr key={l.id} style={{ transition: "background 0.1s" }} onMouseEnter={(e) => (e.currentTarget.style.background = theme.surface)} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary, whiteSpace: "nowrap" })}>{fmtDateTime(l.created_time)}</td>
                          <td style={tdMeta({ fontWeight: 600 })}>{l.name || "-"}</td>
                          <td style={tdMeta()}>{l.email ? <a href={`mailto:${l.email}`} style={{ color: theme.meta, textDecoration: "none", fontSize: 11 }}><FiMail size={10} /> {l.email}</a> : "-"}</td>
                          <td style={tdMeta()}>{l.phone ? <a href={`tel:${l.phone}`} style={{ color: theme.meta, textDecoration: "none", fontSize: 11 }}><FiPhone size={10} /> {l.phone}</a> : "-"}</td>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary })}>{l.campaign_name || "-"}</td>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary })}>{l.ad_name || "-"}</td>
                          <td style={tdMeta({ fontSize: 11, color: theme.textSecondary })}>{l.form_name || "-"}</td>
                          <td style={tdMeta()}><PlatformBadge platform={l.platform} /></td>
                          <td style={tdMeta()}>{l.is_organic ? <span style={{ fontSize: 10, color: theme.success }}>Organic</span> : <span style={{ fontSize: 10, color: theme.meta }}>Paid</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
                <MetaTablePagination pag={formPag} setPage={setLeadsFormPage} />
              </>
            )}
          </>
        )}
      </div>
    );

    const MessageModal = () => {
      if (!messageModalOpen) return null;
      const { customerName, messages, loading: msgLoading, error: msgError, extractedEmail, extractedPhone } = messageModalData;
      return (
        <div onClick={() => setMessageModalOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: theme.background, borderRadius: 12, width: "100%", maxWidth: 550, maxHeight: "min(75vh, 640px)", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", overflow: "hidden" }}>
            <ModalHeader
              variant="bordered"
              title={`Conversation with ${customerName}`}
              subtitle={`${messages.length} messages${extractedEmail ? ` · ${extractedEmail}` : ""}${extractedPhone ? ` · ${extractedPhone}` : ""}`}
              onBack={() => setMessageModalOpen(false)}
              containerStyle={{ borderRadius: "12px 12px 0 0" }}
            />
            <div ref={messageListScrollRef} style={{ flex: 1, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 8 }}>
              {msgLoading ? (
                <div style={{ textAlign: "center", padding: 40 }}><Spinner /></div>
              ) : msgError ? (
                <div style={{ textAlign: "center", color: theme.error, padding: 24, fontSize: 12 }}>{msgError}</div>
              ) : messages.length === 0 ? (
                <div style={{ textAlign: "center", color: theme.textSecondary, padding: 24, fontSize: 12 }}>No messages found.</div>
              ) : (
                messageModalMessagesSorted.map((m) => (
                  <div key={m.id} style={{ display: "flex", flexDirection: "column", alignItems: m.is_page ? "flex-end" : "flex-start", maxWidth: "80%", alignSelf: m.is_page ? "flex-end" : "flex-start" }}>
                    <div style={{ padding: "8px 12px", borderRadius: 12, background: m.is_page ? theme.meta : theme.surface, color: m.is_page ? "#fff" : theme.textPrimary, fontSize: 13, lineHeight: 1.5, border: m.is_page ? "none" : `1px solid ${theme.border}`, borderBottomRightRadius: m.is_page ? 2 : 12, borderBottomLeftRadius: m.is_page ? 12 : 2 }}>
                      {m.message || <span style={{ fontStyle: "italic", opacity: 0.6 }}>Attachment</span>}
                    </div>
                    {m.attachments && m.attachments.length > 0 && (
                      <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 4 }}>
                        {m.attachments.map((att, ai) => (
                          att.url ? (
                            <a key={ai} href={att.url} target="_blank" rel="noreferrer" style={{ fontSize: 10, color: theme.meta, display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <FiExternalLink size={10} /> {att.name || att.type || "Attachment"}
                            </a>
                          ) : (
                            <span key={ai} style={{ fontSize: 10, color: theme.textSecondary }}>{att.name || att.type || "Attachment"}</span>
                          )
                        ))}
                      </div>
                    )}
                    <div style={{ fontSize: 9, color: theme.textSecondary, marginTop: 3, opacity: 0.7 }}>
                      {m.from?.name || (m.is_page ? "Page" : customerName)} &middot; {fmtDateTime(m.created_time)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    };

    const FormLeadModal = () => {
      if (!formLeadModalOpen || !formLeadModalData) return null;
      const fl = formLeadModalData;
      return (
        <div onClick={() => setFormLeadModalOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: theme.background, borderRadius: 12, width: "100%", maxWidth: 520, maxHeight: "min(80vh, 640px)", display: "flex", flexDirection: "column", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", overflow: "hidden" }}>
            <ModalHeader
              variant="bordered"
              title="Lead form submission"
              subtitle={fmtDateTime(fl.created_time)}
              onBack={() => setFormLeadModalOpen(false)}
              containerStyle={{ borderRadius: "12px 12px 0 0" }}
            />
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12, fontSize: 13, overflowY: "auto" }}>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Name</span><div style={{ fontWeight: 600 }}>{fl.name || "—"}</div></div>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Email</span><div>{fl.email ? <a href={`mailto:${fl.email}`} style={{ color: theme.meta }}>{fl.email}</a> : "—"}</div></div>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Phone</span><div>{fl.phone ? <a href={`tel:${fl.phone}`} style={{ color: theme.meta }}>{fl.phone}</a> : "—"}</div></div>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Campaign</span><div>{fl.campaign_name || "—"}</div></div>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Ad</span><div>{fl.ad_name || "—"}</div></div>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Form</span><div>{fl.form_name || "—"}</div></div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ color: theme.textSecondary, fontSize: 11 }}>Channel</span>
                <PlatformBadge platform={fl.platform} />
              </div>
              <div><span style={{ color: theme.textSecondary, fontSize: 11 }}>Source</span><div>{fl.is_organic ? "Organic" : "Paid"}</div></div>
            </div>
          </div>
        </div>
      );
    };

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <MessageModal />
        <FormLeadModal />

        {/* Stats row */}
        <div className={TIER1_STATS_GRID}>
          {statCard("Messenger", messengerLeads.length, theme.meta, FiMessageSquare)}
          {statCard("Instagram", instagramLeads.length, "#E1306C", FiInstagram)}
          {statCard("Form Leads", formLeads.length, theme.success, FiFileText)}
          {statCard("Conversations", conversationTabRows.length, theme.teal, FiUsers)}
        </div>

        {/* Date filter + Search + Refresh */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
              <button style={quickBtnStyle(isRange(today, today))} onClick={() => setQuickDate(today, today)}>Today</button>
              <button style={quickBtnStyle(isRange(yesterday, yesterday))} onClick={() => setQuickDate(yesterday, yesterday)}>Yesterday</button>
              <button style={quickBtnStyle(isRange(last7, today))} onClick={() => setQuickDate(last7, today)}>Last 7d</button>
              <button style={quickBtnStyle(isRange(last30, today))} onClick={() => setQuickDate(last30, today)}>Last 30d</button>
              <button style={quickBtnStyle(isRange(thisMonthStart, today))} onClick={() => setQuickDate(thisMonthStart, today)}>This Month</button>
              <button style={quickBtnStyle(isRange(lastMonthStart, lastMonthEnd))} onClick={() => setQuickDate(lastMonthStart, lastMonthEnd)}>Last Month</button>
              <button style={quickBtnStyle(!leadsDateFrom && !leadsDateTo)} onClick={() => setQuickDate("", "")}>All loaded</button>
            </div>
            <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, color: theme.textSecondary }}>From</span>
              <input type="date" value={leadsDateFrom} onChange={(e) => setLeadsDateFrom(e.target.value)} style={inputStyle} />
              <span style={{ fontSize: 11, color: theme.textSecondary }}>To</span>
              <input type="date" value={leadsDateTo} onChange={(e) => setLeadsDateTo(e.target.value)} style={inputStyle} />
            </div>
            <button type="button" onClick={() => fetchLeads()} disabled={loading.leads} style={{ ...tier1PrimaryBtn, opacity: loading.leads ? 0.65 : 1 }}>
              <FiRefreshCw size={12} style={{ animation: loading.leads ? "spin 1s linear infinite" : "none" }} /> Sync from Meta
            </button>
          </div>
          <div style={{ fontSize: 10, color: theme.textSecondary, maxWidth: 720, lineHeight: 1.45 }}>
            ~30 days of leads load with the dashboard. Changing dates only filters this list in your browser. “All loaded” shows everything in that window. Sync from Meta runs a full refresh.
          </div>
        </div>

        {/* Sub-tabs */}
        <div style={{ display: "flex", gap: 0, borderBottom: `1px solid ${theme.border}`, flexWrap: "wrap" }}>
          <button style={subTabStyle(leadsSubTab === "conversations")} onClick={() => setLeadsSubTab("conversations")}>
            <FiMessageSquare size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
            Conversations {conversationTabRows.length > 0 && <span style={{ marginLeft: 4, fontSize: 10, opacity: 0.7 }}>({conversationTabRows.length})</span>}
          </button>
          <button style={subTabStyle(leadsSubTab === "form_leads")} onClick={() => setLeadsSubTab("form_leads")}>
            <FiFileText size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
            Form Leads {formLeads.length > 0 && <span style={{ marginLeft: 4, fontSize: 10, opacity: 0.7 }}>({formLeads.length})</span>}
          </button>
        </div>

        {/* Sub-tab content */}
        {leadsSubTab === "conversations" && (
          conversationTabRows.length > 0 ? <ConversationsTable /> : (
            <div style={{ ...cardStyle, textAlign: "center", color: theme.textSecondary, padding: 48 }}>No message threads or form submissions found for this date range.</div>
          )
        )}
        {leadsSubTab === "form_leads" && <FormLeadsTable />}
      </div>
    );
  };

  const renderContent = () => {
    switch (activeTab) {
      case "overview": return renderOverview();
      case "ads": return renderAds();
      case "leads": return renderLeads();
      default: return renderOverview();
    }
  };

  const headerLoading = Boolean(loading.campaigns || loading.leads || loading.overview || loading.page);

  return (
    <CrmSkeleton name="tier1-meta-dashboard" loading={headerLoading} layout="tier1-meta-full">
    <div style={{ background: theme.background, minHeight: "100vh" }}>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      <div className={TIER1_PAGE_INNER}>
        <div style={CRM_PAGE_HEADER_CONTAINER_STYLE}>
          <div
            className={TIER1_PAGE_HEADER}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div>
              <h1 className="crm-page-header__title">Meta Dashboard</h1>
              <p className="crm-page-header__subtitle">Facebook & Instagram — Page, ads performance, and leads</p>
            </div>
            <div className={TIER1_PAGE_ACTIONS}>
              <button
                type="button"
                onClick={refetchMetaDashboard}
                disabled={headerLoading}
                style={{ ...tier1RefreshBtn, opacity: headerLoading ? 0.65 : 1 }}
              >
                <FiRefreshCw size={14} style={{ animation: headerLoading ? "spin 1s linear infinite" : "none" }} />
                Refresh
              </button>
            </div>
          </div>
          <div style={tier1TabsWrap} className={TIER1_TABS_SCROLL}>
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} style={tier1Tab(isActive)}>
                  <Icon size={14} /> {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {renderContent()}
      </div>
    </div>
    </CrmSkeleton>
  );
}
