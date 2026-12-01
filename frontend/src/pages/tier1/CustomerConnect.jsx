import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import {
  FiMail, FiSend, FiUsers, FiRefreshCw, FiDownload,
  FiSearch, FiCheck, FiX, FiEye, FiBriefcase, FiCalendar,
  FiEdit3, FiAlertCircle, FiTrendingUp, FiArrowUp, FiArrowDown,
  FiClock, FiInbox, FiImage, FiBold, FiItalic, FiLink, FiCode,
  FiAlignLeft, FiAlignCenter, FiAlignRight
} from "react-icons/fi";
import { customerConnectAPI, tier1LocationsAPI } from "../../services/api";
import { getApiPrefix } from "../../utils/apiPrefix";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL, TIER1_PAGE_INNER, TIER1_STATS_GRID, TIER1_PAGE_HEADER, TIER1_PAGE_ACTIONS } from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/** Safe for double-quoted HTML attributes (img src, etc.) */
const escapeHtmlAttr = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");

/**
 * Web pages and stock sites are not valid <img src>: you get 403, NS_BINDING_ABORTED, or empty responses.
 */
const validateEmailImageUrl = (raw) => {
  const trimmed = (raw || "").trim();
  if (!trimmed) return { ok: false, message: "Enter an image URL." };
  let u;
  try {
    u = new URL(trimmed);
  } catch {
    return { ok: false, message: "Invalid URL." };
  }
  if (!/^https?:$/i.test(u.protocol)) {
    return { ok: false, message: "Use an http or https URL." };
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname.toLowerCase();
  const stockHosts = [
    "dreamstime.com",
    "shutterstock.com",
    "istockphoto.com",
    "gettyimages.com",
    "stock.adobe.com",
    "alamy.com",
    "depositphotos.com",
    "123rf.com",
    "vecteezy.com"
  ];
  if (stockHosts.some((h) => host === h || host.endsWith(`.${h}`))) {
    return {
      ok: false,
      message:
        "Stock sites block hotlinking. Use a direct image URL you control (your server, Supabase storage, Imgur direct link, etc.), not a gallery or .html page."
    };
  }
  if (/\.(html?|php|asp|aspx)(\?|#|$)/i.test(path) || /\.html?$/i.test(path)) {
    return {
      ok: false,
      message:
        "That link is a web page, not an image file (you may see 403 / NS_BINDING_ABORTED). Use a URL that ends in .jpg, .png, .webp, or .gif."
    };
  }
  return { ok: true };
};

// THEME - Matching Jobs.jsx
const theme = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  primarySoft: "#FFF3E6",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  background: "#FFFFFF",
  border: "#E5E5E5",
  chipBackground: "#F9F9F9",
  success: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
  muted: "#6b7280",
};

// Status color function matching JobsTable.jsx exactly
const getStatusColor = (status) => {
  if (!status) return theme.muted;
  const normalizedStatus = status.toLowerCase().trim();
  switch (normalizedStatus) {
    case "waiting": return "#6B7280"; // Grey
    case "in progress":
    case "in_progress": return "#0284C7"; // Blue
    case "completed": return "#10B981"; // Green
    case "delayed": return "#EF4444"; // Red
    case "ready": return theme.primary; // Orange
    default: return theme.muted;
  }
};

// Styles
const styles = {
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
  content: {
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    overflow: "hidden",
    width: "100%"
  },
  section: {
    minHeight: "400px"
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    background: "#f9f9f9",
    borderBottom: "1px solid #E5E5E5",
    flexWrap: "wrap",
    gap: "12px"
  },
  sectionTitle: {
    fontSize: "16px",
    color: "#1A1A1A",
    margin: 0,
    fontWeight: 700
  },
  headerActions: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap"
  },
  locationSelect: {
    padding: "6px 12px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "12px",
    background: "#FFFFFF",
    height: "34px",
    minWidth: "140px"
  },
  input: {
    padding: "8px 12px",
    borderRadius: "6px",
    border: "1px solid #E5E5E5",
    fontSize: "13px",
    width: "100%",
    boxSizing: "border-box",
    background: "#f9f9f9",
    height: "36px"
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
    height: "34px",
    textDecoration: "none"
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
  tableContainer: {
    overflowX: "auto",
    background: "#FFFFFF",
    position: "relative"
  },
  noData: {
    padding: "40px",
    textAlign: "center",
    color: "#4B4B4B",
    fontSize: "14px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "8px"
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
    width: "90%",
    maxWidth: "800px",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)"
  }
};

export default function CustomerConnect() {
  // Tab state
  const [activeTab, setActiveTab] = useState("jobs"); // jobs, marketing
  useTabFromUrl(setActiveTab, ["jobs", "marketing"]);
  const [jobsSubTab, setJobsSubTab] = useState("send"); // send, logs

  // Stats state
  const [stats, setStats] = useState({
    totalCustomers: 0,
    activeJobs: 0,
    totalEmailsSent: 0,
    emailsThisMonth: 0
  });

  // Link Input State
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkInputUrl, setLinkInputUrl] = useState("");

  // Jobs Mail state
  const [jobs, setJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobSearchTerm, setJobSearchTerm] = useState("");
  const [jobStatusFilter, setJobStatusFilter] = useState("active");
  const [selectedJob, setSelectedJob] = useState(null);
  const [emailPreview, setEmailPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [sendingJobEmail, setSendingJobEmail] = useState(false);

  // Email Logs state
  const [emailLogs, setEmailLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Marketing Mail state
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customerSearchTerm, setCustomerSearchTerm] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  /** Shared across Jobs + Marketing tabs (server-side filters) */
  const [connectLocationId, setConnectLocationId] = useState("");
  const [connectVehicleFilter, setConnectVehicleFilter] = useState("");
  const [connectDaysMin, setConnectDaysMin] = useState("");
  const [connectDaysMax, setConnectDaysMax] = useState("");
  const [connectLocations, setConnectLocations] = useState([]);
  const [selectedCustomers, setSelectedCustomers] = useState([]);
  const [selectAll, setSelectAll] = useState(false);

  // Compose state
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [sendingMarketing, setSendingMarketing] = useState(false);
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [isHtmlMode, setIsHtmlMode] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [imagePreviewFailed, setImagePreviewFailed] = useState(false);
  const editorRef = useRef(null);

  const marketingImageUrlCheck = validateEmailImageUrl(imageUrl);
  const canInsertMarketingImage = Boolean(
    imageUrl.trim() && marketingImageUrlCheck.ok && !imagePreviewFailed
  );

  /** Plain → rich: escape and wrap lines as paragraphs for initial editor HTML */
  const plainTextToRichHtml = useCallback((text) => {
    const raw = text ?? "";
    const esc = (s) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (!raw.trim()) return "<p><br></p>";
    const lines = raw.split(/\n/);
    return lines.map((line) => `<p>${esc(line) || "<br>"}</p>`).join("");
  }, []);

  /** Seed rich editor only when modal opens or switching to Rich — not on every keystroke (avoids mirrored cursor / RTL glitches from React resetting innerHTML). */
  useEffect(() => {
    if (!showComposeModal || !isHtmlMode || !editorRef.current) return;
    const raw = (emailBody || "").trim();
    if (!raw) {
      editorRef.current.innerHTML = "<p><br></p>";
      return;
    }
    const looksLikeHtml = /^[\s]*</.test(emailBody || "");
    editorRef.current.innerHTML = looksLikeHtml
      ? emailBody
      : plainTextToRichHtml(emailBody);
  }, [showComposeModal, isHtmlMode, plainTextToRichHtml]); // intentionally not [emailBody]

  const handleToggleRichEditor = useCallback(() => {
    if (isHtmlMode && editorRef.current) {
      setEmailBody(editorRef.current.innerText || "");
    }
    setIsHtmlMode((prev) => !prev);
  }, [isHtmlMode]);

  // Notification state removed in favor of NotificationContainer
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const showNotification = (type, message) => {
    if (type === 'success') {
      showSuccess("Success", message);
    } else {
      showError("Error", message);
    }
  };

  // Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const response = await customerConnectAPI.getStats();
      if (response.success) {
        setStats(response.stats);
      }
    } catch (error) {
      console.error("Error fetching stats:", error);
    }
  }, []);

  // Fetch jobs for email
  const fetchJobs = useCallback(async () => {
    try {
      setJobsLoading(true);
      const response = await customerConnectAPI.getJobs({
        status: jobStatusFilter,
        search: jobSearchTerm.trim() || undefined,
        location_id: connectLocationId || undefined,
        vehicle: connectVehicleFilter.trim() || undefined,
        customer_type: customerFilter
      });
      if (response.success) {
        setJobs(response.jobs || []);
      }
    } catch (error) {
      console.error("Error fetching jobs:", error);
      showNotification("error", "Failed to fetch jobs");
    } finally {
      setJobsLoading(false);
    }
  }, [
    jobStatusFilter,
    jobSearchTerm,
    connectLocationId,
    connectVehicleFilter,
    customerFilter
  ]);

  // Fetch email logs
  const fetchEmailLogs = useCallback(async () => {
    try {
      setLogsLoading(true);
      const response = await customerConnectAPI.getEmailLogs({ type: 'job_status', limit: 50 });
      if (response.success) {
        setEmailLogs(response.logs || []);
      }
    } catch (error) {
      console.error("Error fetching email logs:", error);
    } finally {
      setLogsLoading(false);
    }
  }, []);

  // Fetch customers for marketing
  const fetchCustomers = useCallback(async () => {
    try {
      setCustomersLoading(true);
      const response = await customerConnectAPI.getCustomers({
        search: customerSearchTerm.trim() || undefined,
        filter: customerFilter,
        location_id: connectLocationId || undefined,
        vehicle: connectVehicleFilter.trim() || undefined,
        days_min: connectDaysMin.trim() || undefined,
        days_max: connectDaysMax.trim() || undefined
      });
      if (response.success) {
        setCustomers(response.customers || []);
      }
    } catch (error) {
      console.error("Error fetching customers:", error);
      showNotification("error", "Failed to fetch customers");
    } finally {
      setCustomersLoading(false);
    }
  }, [
    customerSearchTerm,
    customerFilter,
    connectLocationId,
    connectVehicleFilter,
    connectDaysMin,
    connectDaysMax
  ]);

  // Initial fetch
  const fetchAll = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      await fetchStats();
      if (activeTab === "jobs") {
        await fetchJobs();
        await fetchEmailLogs();
      } else {
        await fetchCustomers();
      }
      if (!opts?.silent) setLoading(false);
    } catch (err) {
      console.error(err);
      setError("Failed to load data");
      if (!opts?.silent) setLoading(false);
    }
  }, [fetchStats, fetchJobs, fetchCustomers, fetchEmailLogs, activeTab]);

  useEffect(() => {
    fetchAll();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await tier1LocationsAPI.getAll();
        const locs = res.locations || res.data || [];
        const locationList = Array.isArray(locs) ? locs : [];
        setConnectLocations(locationList);
        if (getApiPrefix() === "tier3" && locationList.length === 1 && locationList[0]?.id) {
          setConnectLocationId(String(locationList[0].id));
        }
      } catch (e) {
        console.error("Customer Connect: could not load locations", e);
      }
    })();
  }, []);

  useEffect(() => {
    if (activeTab === "jobs") {
      fetchJobs();
      fetchEmailLogs();
    } else {
      fetchCustomers();
    }
  }, [activeTab, fetchJobs, fetchCustomers, fetchEmailLogs]);

  // Preview job email
  const handlePreviewJobEmail = async (job) => {
    try {
      setSelectedJob(job);
      setPreviewLoading(true);
      setShowPreviewModal(true);

      const response = await customerConnectAPI.previewJobEmail(job.id);
      if (response.success) {
        setEmailPreview(response.preview);
      } else {
        showNotification("error", response.message || "Failed to generate preview");
        setShowPreviewModal(false);
      }
    } catch (error) {
      console.error("Error previewing email:", error);
      showNotification("error", "Failed to generate email preview");
      setShowPreviewModal(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  // Send job status email
  const handleSendJobEmail = async () => {
    if (!selectedJob) return;

    try {
      setSendingJobEmail(true);
      const response = await customerConnectAPI.sendJobEmail(selectedJob.id);

      if (response.success) {
        showNotification("success", `Email sent successfully to ${response.to}`);
        setShowPreviewModal(false);
        setSelectedJob(null);
        setEmailPreview(null);
        fetchStats();
        fetchEmailLogs();
      } else {
        showNotification("error", response.message || "Failed to send email");
      }
    } catch (error) {
      console.error("Error sending email:", error);
      showNotification("error", error.response?.data?.message || "Failed to send email");
    } finally {
      setSendingJobEmail(false);
    }
  };

  // Toggle customer selection
  const toggleCustomerSelection = (customerId) => {
    setSelectedCustomers(prev => {
      if (prev.includes(customerId)) {
        return prev.filter(id => id !== customerId);
      } else {
        return [...prev, customerId];
      }
    });
  };

  // Handle select all
  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedCustomers([]);
    } else {
      setSelectedCustomers(customers.map(c => c.id));
    }
    setSelectAll(!selectAll);
  };

  // Get editor content (HTML mode)
  const getEditorContent = () => {
    if (isHtmlMode && editorRef.current) {
      return editorRef.current.innerHTML;
    }
    return emailBody;
  };

  // Insert image at cursor in editor
  const insertImage = (url) => {
    if (!url.trim()) return;
    const v = validateEmailImageUrl(url);
    if (!v.ok) {
      showError("Image URL", v.message);
      return;
    }
    if (imagePreviewFailed) {
      showError(
        "Image URL",
        "Preview failed to load. The image will probably not show in the email — use a direct file URL."
      );
      return;
    }

    if (isHtmlMode && editorRef.current) {
      editorRef.current.focus();
      const safe = escapeHtmlAttr(url.trim());
      const imgHtml = `<img src="${safe}" alt="Email image" style="max-width: 100%; height: auto; border-radius: 8px; margin: 12px 0;" />`;
      document.execCommand("insertHTML", false, imgHtml);
    } else {
      setEmailBody((prev) => prev + `\n[Image: ${url.trim()}]\n`);
    }
    setShowImageModal(false);
    setImageUrl("");
    setImagePreviewFailed(false);
  };

  // Format text in editor
  const formatText = (command, value = null) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand(command, false, value);
    }
  };

  // Send marketing emails
  const handleSendMarketingEmails = async () => {
    if (selectedCustomers.length === 0) {
      showNotification("error", "Please select at least one customer");
      return;
    }

    const content = getEditorContent();
    if (!emailSubject.trim() || !content.trim()) {
      showNotification("error", "Please enter subject and message body");
      return;
    }

    try {
      setSendingMarketing(true);
      const response = await customerConnectAPI.sendMarketingEmail({
        customerIds: selectedCustomers,
        subject: emailSubject,
        body: content,
        isHtml: isHtmlMode
      });

      if (response.success) {
        showNotification("success", response.message);
        setShowComposeModal(false);
        setEmailSubject("");
        setEmailBody("");
        setIsHtmlMode(false);
        if (editorRef.current) {
          editorRef.current.innerHTML = "<p><br></p>";
        }
        setSelectedCustomers([]);
        setSelectAll(false);
        fetchStats();
      } else {
        showNotification("error", response.message || "Failed to send emails");
      }
    } catch (error) {
      console.error("Error sending marketing emails:", error);
      showNotification("error", error.response?.data?.message || "Failed to send emails");
    } finally {
      setSendingMarketing(false);
    }
  };

  // Sync selectAll state with actual selection
  useEffect(() => {
    if (customers.length > 0) {
      setSelectAll(selectedCustomers.length === customers.length);
    }
  }, [selectedCustomers, customers]);

  // KPI Card - Matching Jobs.jsx style
  function KPI({ icon: Icon, label, value, sub, color }) {
    return (
      <div
        style={{
          background: theme.background,
          padding: "12px",
          borderRadius: 8,
          border: `1px solid ${theme.border}`,
          transition: "all 0.2s ease",
          cursor: "pointer",
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = "translateY(-2px)";
          e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.1)";
          e.currentTarget.style.borderColor = color;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = "translateY(0)";
          e.currentTarget.style.boxShadow = "none";
          e.currentTarget.style.borderColor = theme.border;
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32,
            height: 32,
            background: color,
            borderRadius: 6,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}>
            <Icon size={14} color="white" />
          </div>

          <div>
            <div style={{
              fontSize: 16,
              fontWeight: 800,
              color: color,
              lineHeight: 1,
              marginBottom: 2
            }}>
              {value}
            </div>
            <div style={{
              fontSize: 11,
              color: theme.textSecondary,
              fontWeight: 600,
              marginBottom: 2
            }}>
              {label}
            </div>
            {sub && (
              <div style={{
                fontSize: 10,
                color: theme.textSecondary,
                fontWeight: 500
              }}>
                {sub}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Circular Progress - Matching JobsTable.jsx
  function CircularProgress({ progress, status }) {
    const statusColor = getStatusColor(status);
    return (
      <div style={{
        width: "32px",
        height: "32px",
        borderRadius: "50%",
        background: `conic-gradient(${statusColor} ${progress || 0}%, ${theme.border} 0)`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative"
      }}>
        <div style={{
          width: "24px",
          height: "24px",
          borderRadius: "50%",
          background: theme.background,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: "9px",
          color: statusColor
        }}>
          {progress || 0}%
        </div>
      </div>
    );
  }

  // Status Badge - Matching JobsTable.jsx exactly
  const StatusBadge = ({ status }) => {
    const statusColor = getStatusColor(status);
    return (
      <span style={{
        padding: "4px 8px",
        borderRadius: 12,
        background: `${statusColor}15`,
        color: statusColor,
        fontWeight: 600,
        fontSize: "10px",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        whiteSpace: "nowrap",
        border: `1px solid ${statusColor}30`
      }}>
        <div style={{
          width: 5,
          height: 5,
          borderRadius: "50%",
          background: statusColor
        }} />
        {status || "Unknown"}
      </span>
    );
  };

  // Loading state
  useLiveRefresh(fetchAll);

  if (loading) {
    return (
      <CrmSkeleton name="tier1-customer-connect-page" loading layout="tier1-connect-full">
        <div style={{ minHeight: "80vh", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  // Error state
  if (error) {
    return (
      <div style={{
        padding: 40,
        textAlign: "center",
        background: theme.background
      }}>
        <FiAlertCircle size={40} color="#ef4444" />
        <h3 style={{ marginTop: 12, color: "#ef4444" }}>{error}</h3>
        <button
          onClick={fetchAll}
          style={{
            marginTop: 12,
            padding: "10px 18px",
            borderRadius: 10,
            background: theme.primary,
            color: "white",
            border: "none",
            cursor: "pointer"
          }}
        >
          <FiRefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  // Format date
  const formatDate = (dateString) => {
    if (!dateString) return "—";
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatDaysSinceLastJob = (days) => {
    if (days === null || days === undefined) return "—";
    if (days === 0) return "0";
    return String(days);
  };

  const renderSharedConnectFilters = (opts = {}) => {
    const showDaysSinceLastJob = opts.showDaysSinceLastJob !== false;
    const inline = opts.inline === true;
    return (
    <div
      style={{
        display: "flex",
        flexWrap: inline ? "nowrap" : "wrap",
        gap: 8,
        alignItems: "center",
        marginTop: inline ? 0 : (opts.marginTop != null ? opts.marginTop : 0),
        width: opts.fullWidth ? "100%" : "auto",
        flexShrink: 0
      }}
    >
      <select
        value={connectLocationId}
        onChange={(e) => setConnectLocationId(e.target.value)}
        style={{
          ...styles.locationSelect,
          minWidth: inline ? 118 : 150,
          maxWidth: inline ? 150 : undefined
        }}
      >
        {getApiPrefix() !== "tier3" && <option value="">All locations</option>}
        {connectLocations.map((loc) => (
          <option key={loc.id} value={String(loc.id)}>
            {loc.name || loc.franchise_name || `Location ${loc.id}`}
          </option>
        ))}
      </select>
      <input
        type="text"
        placeholder="Vehicle contains…"
        value={connectVehicleFilter}
        onChange={(e) => setConnectVehicleFilter(e.target.value)}
        style={{
          ...styles.input,
          width: inline ? 120 : 140,
          height: 34,
          fontSize: 12,
          background: "#fff"
        }}
      />
      <select
        value={customerFilter}
        onChange={(e) => setCustomerFilter(e.target.value)}
        style={{
          ...styles.locationSelect,
          minWidth: inline ? 118 : 140,
          maxWidth: inline ? 160 : undefined
        }}
      >
        <option value="all">All customer types</option>
        <option value="vip">VIP</option>
        <option value="regular">Regular</option>
      </select>
      {showDaysSinceLastJob && (
      <div
        style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", flexShrink: 0 }}
        title="Days since customer's last job (min / max)"
      >
        <span style={{ fontSize: 11, color: theme.muted, whiteSpace: "nowrap" }}>
          Days
        </span>
        <input
          type="number"
          min={0}
          placeholder="Min"
          value={connectDaysMin}
          onChange={(e) => setConnectDaysMin(e.target.value)}
          style={{
            width: inline ? 56 : 68,
            padding: "6px 8px",
            borderRadius: 6,
            border: `1px solid ${theme.border}`,
            fontSize: 12,
            boxSizing: "border-box"
          }}
        />
        <span style={{ fontSize: 11, color: theme.muted }}>–</span>
        <input
          type="number"
          min={0}
          placeholder="Max"
          value={connectDaysMax}
          onChange={(e) => setConnectDaysMax(e.target.value)}
          style={{
            width: inline ? 56 : 68,
            padding: "6px 8px",
            borderRadius: 6,
            border: `1px solid ${theme.border}`,
            fontSize: 12,
            boxSizing: "border-box"
          }}
        />
      </div>
      )}
    </div>
    );
  };

  // Render Jobs Tab
  const renderJobsTab = () => (
    <div style={styles.section}>
      {/* Sub-tabs for Send / Logs */}
      <div style={{
        display: "flex",
        gap: "0",
        borderBottom: `1px solid ${theme.border}`,
        background: "#f9f9f9"
      }}>
        <button
          onClick={() => setJobsSubTab("send")}
          style={{
            padding: "12px 20px",
            background: jobsSubTab === "send" ? theme.background : "transparent",
            border: "none",
            borderBottom: jobsSubTab === "send" ? `2px solid ${theme.primary}` : "2px solid transparent",
            fontWeight: 600,
            color: jobsSubTab === "send" ? theme.primary : theme.textSecondary,
            cursor: "pointer",
            fontSize: "13px",
            display: "flex",
            alignItems: "center",
            gap: "6px"
          }}
        >
          <FiSend size={14} />
          Send Update
        </button>
        <button
          onClick={() => setJobsSubTab("logs")}
          style={{
            padding: "12px 20px",
            background: jobsSubTab === "logs" ? theme.background : "transparent",
            border: "none",
            borderBottom: jobsSubTab === "logs" ? `2px solid ${theme.primary}` : "2px solid transparent",
            fontWeight: 600,
            color: jobsSubTab === "logs" ? theme.primary : theme.textSecondary,
            cursor: "pointer",
            fontSize: "13px",
            display: "flex",
            alignItems: "center",
            gap: "6px"
          }}
        >
          <FiInbox size={14} />
          Sent Emails ({emailLogs.length})
        </button>
      </div>

      {jobsSubTab === "send" ? (
        <>
          <div
            style={{
              ...styles.sectionHeader,
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "nowrap",
              gap: 10,
              overflowX: "auto",
              padding: "12px 16px"
            }}
          >
            <h2 style={{
              ...styles.sectionTitle,
              margin: 0,
              flexShrink: 0,
              whiteSpace: "nowrap"
            }}
            >
              Job Status Emails
            </h2>
            {renderSharedConnectFilters({ inline: true, showDaysSinceLastJob: false })}
            <div style={{ flex: 1, minWidth: 8 }} aria-hidden />
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <FiSearch
                  size={14}
                  style={{
                    position: "absolute",
                    left: "12px",
                    color: "#4B4B4B",
                    pointerEvents: "none"
                  }}
                />
                <input
                  type="text"
                  placeholder="Search jobs..."
                  value={jobSearchTerm}
                  onChange={(e) => setJobSearchTerm(e.target.value)}
                  style={{
                    ...styles.input,
                    paddingLeft: "36px",
                    width: "200px",
                    height: "34px",
                    fontSize: "12px",
                    background: "#fff"
                  }}
                />
              </div>
              <select
                value={jobStatusFilter}
                onChange={(e) => setJobStatusFilter(e.target.value)}
                style={styles.locationSelect}
              >
                <option value="active">Active Jobs</option>
                <option value="all">All Jobs</option>
                <option value="Waiting">Waiting</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          <div style={styles.tableContainer} className="tier1-table-scroll-wrap">
            {jobsLoading ? (
              <div style={{ ...styles.noData, padding: "24px 16px" }}>
                <CrmSkeleton name="tier1-customer-connect-jobs" loading layout="tier1-table-page">
                  <div style={{ minHeight: 200, width: "100%" }} />
                </CrmSkeleton>
              </div>
            ) : jobs.length === 0 ? (
              <div style={styles.noData}>
                <FiBriefcase size={32} color="#ccc" />
                <span>No jobs found</span>
              </div>
            ) : (
              <div className={`customer-connect-wide-grid ${TIER1_TABLE_SCROLL}`}>
                {/* Table Header - Matching JobsTable.jsx */}
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "1.5fr 1fr 1fr 0.6fr 0.6fr 1.2fr 0.8fr",
                  gap: "12px",
                  padding: "12px 16px",
                  background: theme.background,
                  borderBottom: `1px solid ${theme.border}`,
                  fontWeight: 700,
                  color: theme.textPrimary,
                  fontSize: "12px",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                  alignItems: "center"
                }}>
                  <div>Job Details</div>
                  <div>Customer</div>
                  <div>Vehicle</div>
                  <div style={{ textAlign: "center" }}>Progress</div>
                  <div style={{ textAlign: "center" }}>Status</div>
                  <div>Email</div>
                  <div style={{ textAlign: "right" }}>Actions</div>
                </div>

                {/* Table Body - Matching JobsTable.jsx */}
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1.5fr 1fr 1fr 0.6fr 0.6fr 1.2fr 0.8fr",
                      gap: "12px",
                      padding: "12px 16px",
                      borderBottom: `1px solid ${theme.border}`,
                      alignItems: "center",
                      transition: "all 0.2s",
                      position: "relative",
                      backgroundColor: theme.background,
                      minHeight: "60px"
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = "#FFF3E6";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = theme.background;
                    }}
                  >
                    {/* Job Details Column */}
                    <div style={{ minWidth: 0 }}>
                      <div style={{
                        fontWeight: 700,
                        color: theme.textPrimary,
                        fontSize: "14px",
                        marginBottom: 4
                      }}>
                        {job.job_code || job.human_code || `JOB-${job.id}`}
                      </div>
                      {(job.delayed ||
                        (Array.isArray(job.delays) && job.delays.length > 0) ||
                        (Number(job.delay_time) > 0)) && (
                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            marginTop: 2,
                            padding: "2px 8px",
                            borderRadius: 6,
                            fontSize: 10,
                            fontWeight: 700,
                            color: "#b91c1c",
                            background: "#fee2e2",
                            border: "1px solid #fecaca"
                          }}
                          title="This job has delay records; the customer email includes delay details."
                        >
                          <FiClock size={10} aria-hidden />
                          Delay in job
                          {Number(job.delay_time) > 0
                            ? ` · ${Math.round(Number(job.delay_time))} min total`
                            : ""}
                        </div>
                      )}
                    </div>

                    {/* Customer Column */}
                    <div style={{
                      color: theme.textPrimary,
                      fontSize: "13px",
                      fontWeight: 500,
                      minWidth: 0
                    }}>
                      <div style={{
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}>
                        {job.customer_name || "N/A"}
                      </div>
                    </div>

                    {/* Vehicle Column */}
                    <div style={{ minWidth: 0 }}>
                      <div style={{
                        padding: "4px 8px",
                        background: theme.chipBackground,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 6,
                        fontSize: "11px",
                        fontWeight: 600,
                        color: theme.textPrimary,
                        display: "inline-block",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        maxWidth: "100%"
                      }}>
                        {job.vehicle || "N/A"}
                      </div>
                    </div>

                    {/* Progress Column */}
                    <div style={{
                      display: "flex",
                      justifyContent: "center",
                      minWidth: 0
                    }}>
                      <CircularProgress progress={job.progress} status={job.status} />
                    </div>

                    {/* Status Column */}
                    <div style={{
                      display: "flex",
                      justifyContent: "center",
                      minWidth: 0
                    }}>
                      <StatusBadge status={job.status} />
                    </div>

                    {/* Email Column */}
                    <div style={{ minWidth: 0 }}>
                      {job.customer_email ? (
                        <div style={{
                          fontSize: 12,
                          color: theme.textSecondary,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis"
                        }}>
                          {job.customer_email}
                        </div>
                      ) : (
                        <span style={{ fontSize: 11, color: "#ef4444", fontStyle: "italic" }}>
                          No email
                        </span>
                      )}
                    </div>

                    {/* Actions Column */}
                    <div style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      minWidth: 0
                    }}>
                      <button
                        onClick={() => handlePreviewJobEmail(job)}
                        disabled={!job.customer_email}
                        style={{
                          padding: "4px 8px",
                          background: job.customer_email ? theme.primary : "#E5E7EB",
                          color: job.customer_email ? theme.background : "#9CA3AF",
                          border: "none",
                          borderRadius: 6,
                          cursor: job.customer_email ? "pointer" : "not-allowed",
                          display: "flex",
                          alignItems: "center",
                          gap: 3,
                          fontSize: "10px",
                          fontWeight: 600,
                          height: "26px",
                          transition: "all 0.2s",
                          whiteSpace: "nowrap"
                        }}
                        onMouseEnter={(e) => {
                          if (job.customer_email) {
                            e.currentTarget.style.background = theme.primaryHover;
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (job.customer_email) {
                            e.currentTarget.style.background = theme.primary;
                          }
                        }}
                      >
                        <FiSend size={10} />
                        Send
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        /* Email Logs Section */
        <>
          <div style={styles.sectionHeader}>
            <h2 style={styles.sectionTitle}>Sent Job Emails</h2>
            <button
              onClick={fetchEmailLogs}
              style={styles.refreshButton}
            >
              <FiRefreshCw size={12} />
              Refresh
            </button>
          </div>

          <div style={styles.tableContainer} className="tier1-table-scroll-wrap">
            {logsLoading ? (
              <div style={{ ...styles.noData, padding: "24px 16px" }}>
                <CrmSkeleton name="tier1-customer-connect-logs" loading layout="tier1-table-page">
                  <div style={{ minHeight: 200, width: "100%" }} />
                </CrmSkeleton>
              </div>
            ) : emailLogs.length === 0 ? (
              <div style={styles.noData}>
                <FiInbox size={32} color="#ccc" />
                <span>No emails sent yet</span>
                <span style={{ fontSize: 12, color: theme.muted }}>
                  Job status emails will appear here after sending
                </span>
              </div>
            ) : (
              <div className={`customer-connect-wide-grid ${TIER1_TABLE_SCROLL}`}>
                {/* Logs Table Header */}
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1.5fr 2fr 1fr",
                  gap: "12px",
                  padding: "12px 16px",
                  background: theme.background,
                  borderBottom: `1px solid ${theme.border}`,
                  fontWeight: 700,
                  color: theme.textPrimary,
                  fontSize: "12px",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                  alignItems: "center"
                }}>
                  <div>Sent At</div>
                  <div>Recipient</div>
                  <div>Subject</div>
                  <div style={{ textAlign: "center" }}>Status</div>
                </div>

                {/* Logs Table Body */}
                {emailLogs.map((log, index) => (
                  <div
                    key={log.id || index}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1.5fr 2fr 1fr",
                      gap: "12px",
                      padding: "12px 16px",
                      borderBottom: `1px solid ${theme.border}`,
                      alignItems: "center",
                      transition: "all 0.2s",
                      backgroundColor: theme.background,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = "#FFF3E6";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = theme.background;
                    }}
                  >
                    {/* Sent At */}
                    <div style={{
                      fontSize: 12,
                      color: theme.textSecondary,
                      display: "flex",
                      alignItems: "center",
                      gap: 6
                    }}>
                      <FiClock size={12} />
                      {formatDate(log.sent_at)}
                    </div>

                    {/* Recipient */}
                    <div style={{ minWidth: 0 }}>
                      <div style={{
                        fontSize: 13,
                        fontWeight: 500,
                        color: theme.textPrimary,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}>
                        {log.recipient_email}
                      </div>
                    </div>

                    {/* Subject */}
                    <div style={{ minWidth: 0 }}>
                      <div style={{
                        fontSize: 12,
                        color: theme.textPrimary,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}>
                        {log.subject}
                      </div>
                    </div>

                    {/* Status */}
                    <div style={{
                      display: "flex",
                      justifyContent: "center"
                    }}>
                      <span style={{
                        padding: "4px 8px",
                        borderRadius: 12,
                        background: `${theme.success}15`,
                        color: theme.success,
                        fontWeight: 600,
                        fontSize: "10px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        border: `1px solid ${theme.success}30`
                      }}>
                        <FiCheck size={10} />
                        Sent
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );

  // Render Marketing Tab
  const renderMarketingTab = () => (
    <div style={styles.section}>
      <div
        style={{
          ...styles.sectionHeader,
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "nowrap",
          gap: 10,
          overflowX: "auto",
          padding: "12px 16px"
        }}
      >
        <h2 style={{
          ...styles.sectionTitle,
          margin: 0,
          flexShrink: 0,
          whiteSpace: "nowrap"
        }}
        >
          Marketing Emails
        </h2>
        {renderSharedConnectFilters({ inline: true, showDaysSinceLastJob: true })}
        <div style={{ flex: 1, minWidth: 8 }} aria-hidden />
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            <FiSearch
              size={14}
              style={{
                position: "absolute",
                left: "12px",
                color: "#4B4B4B",
                pointerEvents: "none"
              }}
            />
            <input
              type="text"
              placeholder="Search customers..."
              value={customerSearchTerm}
              onChange={(e) => setCustomerSearchTerm(e.target.value)}
              style={{
                ...styles.input,
                paddingLeft: "36px",
                width: "200px",
                height: "34px",
                fontSize: "12px",
                background: "#fff"
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => setShowComposeModal(true)}
            disabled={selectedCustomers.length === 0}
            style={{
              ...styles.addButton,
              background: selectedCustomers.length > 0 ? theme.primary : "#E5E7EB",
              color: selectedCustomers.length > 0 ? "white" : "#9CA3AF",
              cursor: selectedCustomers.length > 0 ? "pointer" : "not-allowed",
              whiteSpace: "nowrap"
            }}
          >
            <FiEdit3 size={12} />
            Compose Email ({selectedCustomers.length})
          </button>
        </div>
      </div>

      {/* Selection Info */}
      {selectedCustomers.length > 0 && (
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "12px 20px",
          background: "#FEF3C7",
          borderBottom: "1px solid #FDE68A"
        }}>
          <FiCheck style={{ color: "#92400E" }} />
          <span style={{ color: "#92400E", fontWeight: 500, fontSize: 13 }}>
            {selectedCustomers.length} customer{selectedCustomers.length > 1 ? "s" : ""} selected
          </span>
          <button
            onClick={() => { setSelectedCustomers([]); setSelectAll(false); }}
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 10px",
              background: "white",
              border: "1px solid #D97706",
              borderRadius: 4,
              cursor: "pointer",
              fontSize: 11,
              color: "#92400E"
            }}
          >
            <FiX size={12} />
            Clear
          </button>
        </div>
      )}

      <div style={styles.tableContainer} className="tier1-table-scroll-wrap">
        {customersLoading ? (
          <div style={{ ...styles.noData, padding: "24px 16px" }}>
            <CrmSkeleton name="tier1-customer-connect-customers" loading layout="tier1-table-page">
              <div style={{ minHeight: 200, width: "100%" }} />
            </CrmSkeleton>
          </div>
        ) : customers.length === 0 ? (
          <div style={styles.noData}>
            <FiUsers size={32} color="#ccc" />
            <span>No customers with email addresses found</span>
          </div>
        ) : (
          <div className={`customer-connect-wide-grid ${TIER1_TABLE_SCROLL}`}>
            {/* Marketing Table Header - Grid style */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "0.4fr 1.35fr 1.9fr 1fr 0.75fr 0.85fr",
              gap: "12px",
              padding: "12px 16px",
              background: theme.background,
              borderBottom: `1px solid ${theme.border}`,
              fontWeight: 700,
              color: theme.textPrimary,
              fontSize: "12px",
              textTransform: "uppercase",
              letterSpacing: "0.5px",
              alignItems: "center"
            }}>
              <div>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={selectAll}
                    onChange={handleSelectAll}
                    style={{ width: 16, height: 16, cursor: "pointer", accentColor: theme.primary }}
                  />
                </label>
              </div>
              <div>Name</div>
              <div>Email</div>
              <div>Phone</div>
              <div style={{ textAlign: "center" }}>Type</div>
              <div style={{ textAlign: "center" }} title="Days since this customer's latest job">Days last job</div>
            </div>

            {/* Marketing Table Body */}
            {customers.map((customer) => (
              <div
                key={customer.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "0.4fr 1.35fr 1.9fr 1fr 0.75fr 0.85fr",
                  gap: "12px",
                  padding: "12px 16px",
                  borderBottom: `1px solid ${theme.border}`,
                  alignItems: "center",
                  transition: "all 0.2s",
                  backgroundColor: selectedCustomers.includes(customer.id) ? "#FFF7ED" : theme.background,
                  cursor: "pointer"
                }}
                onClick={() => toggleCustomerSelection(customer.id)}
                onMouseEnter={(e) => {
                  if (!selectedCustomers.includes(customer.id)) {
                    e.currentTarget.style.backgroundColor = "#FFF3E6";
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = selectedCustomers.includes(customer.id) ? "#FFF7ED" : theme.background;
                }}
              >
                {/* Checkbox */}
                <div onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selectedCustomers.includes(customer.id)}
                    onChange={() => toggleCustomerSelection(customer.id)}
                    style={{ width: 16, height: 16, cursor: "pointer", accentColor: theme.primary }}
                  />
                </div>

                {/* Name */}
                <div style={{
                  fontWeight: 600,
                  color: theme.textPrimary,
                  fontSize: "13px"
                }}>
                  {customer.name || "N/A"}
                </div>

                {/* Email */}
                <div style={{
                  color: theme.primary,
                  fontSize: "12px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis"
                }}>
                  {customer.email}
                </div>

                {/* Phone */}
                <div style={{
                  fontSize: "12px",
                  color: theme.textSecondary
                }}>
                  {customer.phone || "N/A"}
                </div>

                {/* Type */}
                <div style={{ display: "flex", justifyContent: "center" }}>
                  {(customer.behaviour === "VIP" || customer.behavior === "VIP") ? (
                    <span style={{
                      padding: "4px 8px",
                      background: "#FEF3C7",
                      color: "#92400E",
                      borderRadius: 12,
                      fontSize: 10,
                      fontWeight: 700,
                      border: "1px solid #FDE68A"
                    }}>
                      VIP
                    </span>
                  ) : (
                    <span style={{
                      padding: "4px 8px",
                      background: "#F3F4F6",
                      color: "#6B7280",
                      borderRadius: 12,
                      fontSize: 10,
                      fontWeight: 500,
                      border: "1px solid #E5E7EB"
                    }}>
                      Regular
                    </span>
                  )}
                </div>

                {/* Days since last job */}
                <div style={{
                  display: "flex",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 600,
                  color: theme.textSecondary
                }}>
                  {formatDaysSinceLastJob(customer.days_since_last_job)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div style={{
      background: theme.background,
      minHeight: "100vh",
      width: "100%",
      boxSizing: "border-box"
    }}>
      <div className={TIER1_PAGE_INNER}>

      {/* Notification Toast removed - using global NotificationContainer */}

      {/* HEADER - Matching Jobs.jsx style */}
      <div style={{
        background: theme.background,
        padding: "12px 16px",
        borderRadius: 8,
        border: `1px solid ${theme.border}`,
        marginBottom: 12
      }}>
        <div className={TIER1_PAGE_HEADER} style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px"
        }}>
          <div>
            <h1 className="crm-page-header__title">
              Customer Connect
            </h1>
            <p className="crm-page-header__subtitle">
              Send job updates and marketing emails to your customers
            </p>
          </div>

          <div className={TIER1_PAGE_ACTIONS}>
            <button
              style={styles.refreshButton}
              onClick={fetchAll}
              onMouseEnter={(e) => { e.currentTarget.style.background = "#F9FAFB"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "#FFFFFF"; }}
            >
              <FiRefreshCw size={12} /> Refresh
            </button>
          </div>
        </div>
      </div>

      {/* KPI CARDS - Matching Jobs.jsx style */}
      <div style={{ marginBottom: "12px" }}>
        <div className={TIER1_STATS_GRID}>
          <KPI
            icon={FiUsers}
            label="Total Customers"
            value={stats.totalCustomers || 0}
            sub="with email"
            color="#0284C7"
          />
          <KPI
            icon={FiBriefcase}
            label="Active Jobs"
            value={stats.activeJobs || 0}
            sub="in progress"
            color="#CA8A04"
          />
          <KPI
            icon={FiSend}
            label="Emails Sent"
            value={stats.totalEmailsSent || 0}
            sub="all time"
            color="#16A34A"
          />
          <KPI
            icon={FiCalendar}
            label="This Month"
            value={stats.emailsThisMonth || 0}
            sub="emails sent"
            color="#4F46E5"
          />
        </div>
      </div>

      {/* Tabs Section */}
      <div style={styles.tabs} className="tier1-tabs-scroll">
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'jobs' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('jobs')}
        >
          <FiBriefcase size={14} />
          Jobs Mails
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'marketing' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('marketing')}
        >
          <FiTrendingUp size={14} />
          Marketing Mails
        </button>
      </div>

      {/* Tab Content */}
      <div style={styles.content}>
        {activeTab === 'jobs' && renderJobsTab()}
        {activeTab === 'marketing' && renderMarketingTab()}
      </div>

      {/* Email Preview Modal */}
      {showPreviewModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: 800, display: "flex", flexDirection: "column", padding: 0 }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <div>
                  <h2>Email Preview</h2>
                  {emailPreview && (
                    <p className="crm-modal-header-subtitle">
                      To: {emailPreview.to || "No email available"}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => {
                  setShowPreviewModal(false);
                  setSelectedJob(null);
                  setEmailPreview(null);
                }}
                aria-label="Close"
              >
                <FiX size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ flex: 1, overflow: "auto", minHeight: 400 }}>
              {previewLoading ? (
                <div style={{ padding: 16 }}>
                  <CrmSkeleton name="tier1-customer-connect-preview" loading layout="tier1-preview">
                    <div style={{ minHeight: 400, width: "100%" }} />
                  </CrmSkeleton>
                </div>
              ) : emailPreview ? (
                <iframe
                  srcDoc={emailPreview.html}
                  title="Email Preview"
                  style={{
                    width: "100%",
                    height: "100%",
                    minHeight: 450,
                    border: "none"
                  }}
                />
              ) : null}
            </div>

            <div className="crm-modal-footer" style={{ padding: "12px 20px", gap: 10, background: "#f9f9f9" }}>
              <button
                onClick={() => {
                  setShowPreviewModal(false);
                  setSelectedJob(null);
                  setEmailPreview(null);
                }}
                style={styles.refreshButton}
              >
                Cancel
              </button>
              <button
                onClick={handleSendJobEmail}
                disabled={!emailPreview?.to || sendingJobEmail}
                style={{
                  ...styles.addButton,
                  background: emailPreview?.to ? theme.primary : "#E5E7EB",
                  color: emailPreview?.to ? "white" : "#9CA3AF",
                  cursor: emailPreview?.to ? "pointer" : "not-allowed"
                }}
              >
                {sendingJobEmail ? (
                  <>
                    <FiRefreshCw size={12} style={{ animation: "spin 1s linear infinite" }} />
                    Sending...
                  </>
                ) : (
                  <>
                    <FiSend size={12} />
                    Send Email
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compose Marketing Email Modal */}
      {showComposeModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: 750, display: "flex", flexDirection: "column", padding: 0 }}>
            {/* Gmail-like Header */}
            <div style={{
              background: theme.primary,
              padding: "14px 20px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "white" }}>
                  New Message
                </h3>
                {/* Mode Toggle */}
                <button
                  type="button"
                  onClick={handleToggleRichEditor}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "4px 10px",
                    background: isHtmlMode ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.15)",
                    border: "1px solid rgba(255,255,255,0.3)",
                    borderRadius: 4,
                    color: "white",
                    cursor: "pointer",
                    fontSize: 11,
                    fontWeight: 500
                  }}
                >
                  <FiCode size={12} />
                  {isHtmlMode ? "Rich Editor" : "Plain Text"}
                </button>
              </div>
              <button
                onClick={() => setShowComposeModal(false)}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  border: "none",
                  cursor: "pointer",
                  padding: 6,
                  borderRadius: 4,
                  color: "white"
                }}
              >
                <FiX size={18} />
              </button>
            </div>

            {/* Compose Form */}
            <div style={{ flex: 1, overflow: "auto", padding: 20 }}>
              {/* To Field */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>
                  To ({selectedCustomers.length} recipients)
                </label>
                <div style={{
                  padding: "10px 12px",
                  background: "#F9FAFB",
                  borderRadius: 6,
                  fontSize: 12,
                  color: theme.textSecondary,
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 6,
                  maxHeight: 80,
                  overflow: "auto",
                  border: `1px solid ${theme.border}`
                }}>
                  {customers
                    .filter(c => selectedCustomers.includes(c.id))
                    .slice(0, 8)
                    .map(c => (
                      <span key={c.id} style={{
                        padding: "3px 8px",
                        background: "#E5E7EB",
                        borderRadius: 12,
                        fontSize: 11
                      }}>
                        {c.email}
                      </span>
                    ))}
                  {selectedCustomers.length > 8 && (
                    <span style={{ padding: "3px 8px", color: theme.primary, fontSize: 11 }}>
                      +{selectedCustomers.length - 8} more
                    </span>
                  )}
                </div>
              </div>

              {/* Subject Field */}
              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>
                  Subject
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="Enter email subject... (use {{name}} for personalization)"
                  style={{
                    ...styles.input,
                    background: "#FFFFFF"
                  }}
                />
              </div>

              {/* Message Field */}
              <div style={{ marginBottom: 12 }}>
                <div style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 6
                }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>
                    Message
                  </label>
                </div>

                {/* Rich Editor Toolbar - Only visible in HTML mode */}
                {isHtmlMode && (
                  <div style={{
                    display: "flex",
                    gap: 4,
                    padding: "8px 12px",
                    background: "#F9FAFB",
                    borderRadius: "6px 6px 0 0",
                    border: `1px solid ${theme.border}`,
                    borderBottom: "none",
                    flexWrap: "wrap"
                  }}>
                    <button
                      type="button"
                      onClick={() => formatText('bold')}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                      title="Bold"
                    >
                      <FiBold size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => formatText('italic')}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                      title="Italic"
                    >
                      <FiItalic size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => formatText('underline')}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        textDecoration: "underline",
                        fontWeight: 600
                      }}
                      title="Underline"
                    >
                      U
                    </button>
                    <button
                      type="button"
                      onClick={() => formatText('justifyLeft')}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                      title="Align left"
                    >
                      <FiAlignLeft size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => formatText('justifyCenter')}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                      title="Align center"
                    >
                      <FiAlignCenter size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => formatText('justifyRight')}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center"
                      }}
                      title="Align right"
                    >
                      <FiAlignRight size={14} />
                    </button>
                    <div style={{ width: 1, background: theme.border, margin: "0 4px" }} />
                    <div style={{ position: "relative" }}>
                      <button
                        type="button"
                        onClick={() => setShowLinkInput(!showLinkInput)}
                        style={{
                          padding: "6px 10px",
                          background: showLinkInput ? "#E5E7EB" : "white",
                          border: `1px solid ${theme.border}`,
                          borderRadius: 4,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center"
                        }}
                        title="Insert Link"
                      >
                        <FiLink size={14} />
                      </button>

                      {showLinkInput && (
                        <div style={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          marginTop: 4,
                          padding: 8,
                          background: "white",
                          border: `1px solid ${theme.border}`,
                          borderRadius: 6,
                          boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.1)",
                          zIndex: 10,
                          display: "flex",
                          gap: 4,
                          minWidth: 200
                        }}>
                          <input
                            type="url"
                            value={linkInputUrl}
                            onChange={(e) => setLinkInputUrl(e.target.value)}
                            placeholder="https://example.com"
                            style={{
                              flex: 1,
                              padding: "4px 8px",
                              border: `1px solid ${theme.border}`,
                              borderRadius: 4,
                              fontSize: 12
                            }}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (linkInputUrl) {
                                  formatText('createLink', linkInputUrl);
                                  setLinkInputUrl("");
                                  setShowLinkInput(false);
                                }
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (linkInputUrl) {
                                formatText('createLink', linkInputUrl);
                                setLinkInputUrl("");
                                setShowLinkInput(false);
                              }
                            }}
                            style={{
                              padding: "4px 8px",
                              background: theme.primary,
                              color: "white",
                              border: "none",
                              borderRadius: 4,
                              cursor: "pointer",
                              fontSize: 12
                            }}
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowImageModal(true)}
                      style={{
                        padding: "6px 10px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        color: theme.primary
                      }}
                      title="Insert Image"
                    >
                      <FiImage size={14} />
                      <span style={{ fontSize: 11 }}>Image</span>
                    </button>
                    <div style={{ width: 1, background: theme.border, margin: "0 4px" }} />
                    <select
                      onChange={(e) => {
                        if (e.target.value) {
                          formatText('formatBlock', e.target.value);
                          e.target.value = "";
                        }
                      }}
                      style={{
                        padding: "6px 8px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        fontSize: 12,
                        cursor: "pointer"
                      }}
                      defaultValue=""
                    >
                      <option value="">Heading</option>
                      <option value="h1">Heading 1</option>
                      <option value="h2">Heading 2</option>
                      <option value="h3">Heading 3</option>
                      <option value="p">Paragraph</option>
                    </select>
                    <select
                      onChange={(e) => {
                        if (e.target.value) {
                          formatText('foreColor', e.target.value);
                          e.target.value = "";
                        }
                      }}
                      style={{
                        padding: "6px 8px",
                        background: "white",
                        border: `1px solid ${theme.border}`,
                        borderRadius: 4,
                        fontSize: 12,
                        cursor: "pointer"
                      }}
                      defaultValue=""
                    >
                      <option value="">Color</option>
                      <option value="#FF7A00">Orange</option>
                      <option value="#1F2937">Dark</option>
                      <option value="#EF4444">Red</option>
                      <option value="#10B981">Green</option>
                      <option value="#3B82F6">Blue</option>
                    </select>
                  </div>
                )}

                {/* Editor / Textarea */}
                {isHtmlMode ? (
                  <div
                    ref={editorRef}
                    role="textbox"
                    aria-multiline="true"
                    dir="ltr"
                    contentEditable
                    suppressContentEditableWarning
                    style={{
                      width: "100%",
                      minHeight: 250,
                      maxHeight: 400,
                      padding: "16px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: isHtmlMode ? "0 0 6px 6px" : "6px",
                      fontSize: 14,
                      outline: "none",
                      overflowY: "auto",
                      lineHeight: 1.6,
                      background: "white",
                      boxSizing: "border-box",
                      direction: "ltr",
                      unicodeBidi: "plaintext",
                      textAlign: "left"
                    }}
                    onInput={(e) => setEmailBody(e.currentTarget.innerHTML)}
                    data-placeholder="Compose your message... Use {{name}} for personalization"
                  />
                ) : (
                  <textarea
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    placeholder="Compose your message...&#10;&#10;Use {{name}} to personalize with customer name"
                    rows={10}
                    style={{
                      width: "100%",
                      padding: "12px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: 6,
                      fontSize: 13,
                      outline: "none",
                      resize: "vertical",
                      lineHeight: 1.6,
                      fontFamily: "inherit",
                      boxSizing: "border-box"
                    }}
                  />
                )}

                <div style={{
                  marginTop: 8,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8
                }}>
                  <p style={{ margin: 0, fontSize: 11, color: theme.muted }}>
                    💡 Use <code style={{ background: "#F3F4F6", padding: "2px 4px", borderRadius: 3 }}>{"{{name}}"}</code> to personalize with customer name
                  </p>
                  {isHtmlMode && (
                    <span style={{
                      fontSize: 10,
                      color: theme.textSecondary,
                      background: "#E5E7EB",
                      padding: "2px 8px",
                      borderRadius: 10
                    }}>
                      Rich Editor Mode - Images supported
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="crm-modal-footer" style={{ padding: "12px 20px", background: "#f9f9f9", justifyContent: "space-between" }}>
              <button
                onClick={() => {
                  setEmailSubject("");
                  setEmailBody("");
                  if (editorRef.current) editorRef.current.innerHTML = "<p><br></p>";
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "6px 12px",
                  background: "white",
                  border: `1px solid ${theme.border}`,
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: 12,
                  color: theme.textSecondary
                }}
              >
                <FiX size={12} />
                Clear
              </button>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={() => setShowComposeModal(false)}
                  style={styles.refreshButton}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSendMarketingEmails}
                  disabled={!emailSubject.trim() || sendingMarketing}
                  style={{
                    ...styles.addButton,
                    background: emailSubject.trim() ? theme.primary : "#E5E7EB",
                    color: emailSubject.trim() ? "white" : "#9CA3AF",
                    cursor: emailSubject.trim() ? "pointer" : "not-allowed"
                  }}
                >
                  {sendingMarketing ? (
                    <>
                      <FiRefreshCw size={12} style={{ animation: "spin 1s linear infinite" }} />
                      Sending...
                    </>
                  ) : (
                    <>
                      <FiSend size={12} />
                      Send ({selectedCustomers.length})
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Image URL Modal */}
      {showImageModal && (
        <div style={{
          ...styles.modalOverlay,
          background: "rgba(0,0,0,0.6)"
        }}>
          <div style={{
            background: "white",
            borderRadius: 8,
            width: "90%",
            maxWidth: 450,
            padding: 0,
            boxShadow: "0 8px 24px rgba(0,0,0,0.3)"
          }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2><FiImage size={18} /> Insert Image</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => {
                  setShowImageModal(false);
                  setImageUrl("");
                  setImagePreviewFailed(false);
                }}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>
            <div style={{ padding: 20 }}>
              <label style={{ display: "block", marginBottom: 8, fontSize: 12, fontWeight: 600, color: theme.textSecondary }}>
                Image URL
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  setImagePreviewFailed(false);
                }}
                placeholder="https://example.com/image.jpg"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  border: `1px solid ${theme.border}`,
                  borderRadius: 6,
                  fontSize: 13,
                  outline: "none",
                  boxSizing: "border-box"
                }}
                autoFocus
              />
              <p style={{ marginTop: 8, fontSize: 11, color: theme.muted }}>
                Use a direct link to the image file (ends in .jpg, .png, .webp, .gif). Gallery or stock-site pages will fail with 403.
              </p>
              {imageUrl.trim() && !marketingImageUrlCheck.ok ? (
                <p style={{
                  marginTop: 10,
                  fontSize: 12,
                  color: theme.danger,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  lineHeight: 1.45
                }}>
                  <FiAlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{marketingImageUrlCheck.message}</span>
                </p>
              ) : null}

              {/* Preview only when URL passes basic checks */}
              {imageUrl.trim() && marketingImageUrlCheck.ok && (
                <div style={{ marginTop: 16, textAlign: "center" }}>
                  <p style={{ fontSize: 11, color: theme.textSecondary, marginBottom: 8 }}>Preview:</p>
                  <img
                    key={imageUrl}
                    src={imageUrl}
                    alt=""
                    style={{
                      maxWidth: "100%",
                      maxHeight: 150,
                      borderRadius: 6,
                      border: `1px solid ${theme.border}`,
                      display: imagePreviewFailed ? "none" : "inline-block"
                    }}
                    onLoad={() => setImagePreviewFailed(false)}
                    onError={() => setImagePreviewFailed(true)}
                  />
                  {imagePreviewFailed && (
                    <p style={{
                      marginTop: 8,
                      fontSize: 12,
                      color: theme.danger,
                      textAlign: "left",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                      lineHeight: 1.45
                    }}>
                      <FiAlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>
                        Could not load this URL as an image (often 403 Forbidden or blocked hotlinking). Try hosting the file yourself or a CDN direct link.
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="crm-modal-footer" style={{ padding: "12px 20px", gap: 10, background: "#f9f9f9" }}>
              <button
                type="button"
                onClick={() => {
                  setShowImageModal(false);
                  setImageUrl("");
                  setImagePreviewFailed(false);
                }}
                style={styles.refreshButton}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => insertImage(imageUrl)}
                disabled={!canInsertMarketingImage}
                style={{
                  ...styles.addButton,
                  background: canInsertMarketingImage ? theme.primary : "#E5E7EB",
                  color: canInsertMarketingImage ? "white" : "#9CA3AF",
                  cursor: canInsertMarketingImage ? "pointer" : "not-allowed"
                }}
              >
                <FiImage size={12} />
                Insert
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Styles */}
      <style>
        {`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}
      </style>
      </div>
    </div>
  );
}
