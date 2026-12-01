import React, { useState, useEffect, useRef } from "react";
import {
  FiPlus,
  FiTable,
  FiLayout,
  FiRefreshCw,
  FiCalendar,
  FiClock,
  FiTrendingUp,
  FiUsers,
  FiSettings,
  FiFilter,
  FiSearch,
  FiChevronDown,
  FiMoreVertical,
  FiEye,
  FiEdit,

  FiCheckCircle,
  FiAlertCircle,
  FiPause,
  FiPlay
} from "react-icons/fi";
import JobsTable from "../../components/jobs/JobsTable";
import JobEmailPreviewModal from "../../components/jobs/JobEmailPreviewModal";
import JobsKanban from "../../components/jobs/JobsKanban";
import JobDetailsModal from "../../components/forms/JobDetailsModal";
import AddJobForm from "../../components/forms/AddJobForm";
import BookingSelectionModal from "../../components/forms/BookingSelectionModal";
import { jobsAPI, staffAPI, tier2BookingsAPI as bookingsAPI, jobBillingAPI } from "../../services/api";
import PaymentBillingModal from "../../components/forms/PaymentBillingModal";
import axios from "axios";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  timestampInDateRange,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
  CRM_FILTER_DATE_ROW,
  crmFilterDateInputStyle,
} from "../../utils/tableDateRangeFilter";
import {
  TIER1_PAGE_INNER,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_SEARCH_FIELD,
} from "../../utils/tier1Responsive";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";

const theme = {
  primary: "#FF7A00",
  primaryLight: "#FFA94D",
  primaryDark: "#E56B00",
  success: "#10b981",
  successLight: "#34d399",
  warning: "#f59e0b",
  warningLight: "#fbbf24",
  danger: "#ef4444",
  dangerLight: "#f87171",
  muted: "#64748b",
  mutedLight: "#94a3b8",
  surface: "#ffffff",
  surfaceDark: "#f8fafc",
  border: "#e2e8f0",
  shadow: "rgba(0, 0, 0, 0.1)",
  gradient: "linear-gradient(135deg, #FF7A00 0%, #E56B00 100%)",
  glass: "rgba(255, 255, 255, 0.25)",
};


export default function Jobs() {
  const [viewMode, setViewMode] = useState("table");
  const [search, setSearch] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [jobs, setJobs] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [staff, setStaff] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const selectedJobPollRef = useRef(null);
  selectedJobPollRef.current = selectedJob;
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [showAddJob, setShowAddJob] = useState(false);
  const [showBookingSelection, setShowBookingSelection] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showBillingModal, setShowBillingModal] = useState(false);
  const showBillingModalRef = useRef(false);
  showBillingModalRef.current = showBillingModal;
  const [billingJob, setBillingJob] = useState(null);
  const [billingData, setBillingData] = useState(null);
  const [servicesWithPrices, setServicesWithPrices] = useState([]);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [emailJob, setEmailJob] = useState(null);

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

  useEffect(() => {
    fetchJobs();
    fetchStaff();
    fetchBookings();
  }, []);

  const silentJobsPollRef = useRef(async () => {});
  silentJobsPollRef.current = async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    if (showBillingModalRef.current) return;
    try {
      const response = await jobsAPI.getAll();
      setJobs(response.data || response);
    } catch (err) {
      console.error("Error fetching jobs (silent poll):", err);
    }
    try {
      const response = await bookingsAPI.getAll({ status: "booked" });
      setBookings(response.bookings || []);
    } catch (err) {
      console.error("Error fetching bookings (silent poll):", err);
    }
    const open = selectedJobPollRef.current;
    if (open?.id) {
      try {
        const response = await jobsAPI.getById(open.id);
        const fullJob = response.data || response;
        setSelectedJob(fullJob);
      } catch (e) {
        if (e?.response?.status === 404) setSelectedJob(null);
      }
    }
  };

  useSilentPoll(() => silentJobsPollRef.current(), REFRESH_INTERVALS.OPERATIONAL);

  const fetchJobs = async () => {
    try {
      setLoading(true);
      const response = await jobsAPI.getAll();
      setJobs(response.data || response);
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to fetch jobs");
      console.error("Error fetching jobs:", err);
    } finally {
      setLoading(false);
    }
  };

  const refreshJobsSilently = async () => {
    try {
      const response = await jobsAPI.getAll();
      setJobs(response.data || response);
    } catch (err) {
      console.error("Error fetching jobs (silent):", err);
    }
  };

  const openJobDetails = async (job) => {
    try {
      // Fetch enriched job with live stage statuses and summary
      const response = await jobsAPI.getById(job.id);
      // Handle both response formats
      const fullJob = response.data || response;
      setSelectedJob(fullJob);
    } catch (e) {
      if (e?.response?.status === 404 || e?.response?.status === 403) {
        console.debug("Job enrichment not available; using basic job object");
      } else {
        console.error("Error fetching job by id:", e);
      }
      // Fallback to passed job
      setSelectedJob(job);
    }
  };

  const fetchStaff = async () => {
    try {
      const response = await staffAPI.getAll();
      setStaff(response.data || response);
    } catch (err) {
      console.error("Error fetching staff:", err);
    }
  };

  const markJobDone = async (jobId) => {
    try {
      await jobsAPI.update(jobId, {
        status: "Completed",
        progress: 100
      });

      await fetchJobs();
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update job");
      console.error("Error updating job:", err);
    }
  };

  const handleFinalizeBilling = async (job) => {
    setLoadingBilling(true);
    setBillingJob(job);
    try {
      const token = localStorage.getItem('accessToken');
      const billingResponse = await jobBillingAPI.getJobBilling(job.id);

      const servicesResponse = await axios.get(`${API_URL}/tier2/services`, {
        params: { active_only: false },
        headers: { Authorization: `Bearer ${token}` }
      });
      const allServices = servicesResponse.data?.services || servicesResponse.data?.data || [];

      let jobServices = job.services || [];
      if (typeof jobServices === 'string') {
        try { jobServices = JSON.parse(jobServices); } catch { jobServices = []; }
      }
      const jobServiceIds = (Array.isArray(jobServices) ? jobServices : []).map(s =>
        typeof s === 'object' ? (s.id || s.service_id) : s
      );
      const matched = allServices.filter(s =>
        jobServiceIds.includes(s.id) || jobServiceIds.includes(String(s.id))
      );

      setServicesWithPrices(matched);
      setBillingData(billingResponse.hasBilling ? billingResponse.invoice : null);
      setShowBillingModal(true);
    } catch (err) {
      console.error('Error fetching billing data:', err);
      showError("Error", 'Failed to load billing data: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoadingBilling(false);
    }
  };

  const handleBillingComplete = async (billingFormData) => {
    if (!billingJob) return;
    try {
      if (!billingData) {
        await jobBillingAPI.createBilling({
          job_id: billingJob.id,
          location_id: billingJob.location_id || null,
          customer_id: billingJob.customer_id || null,
          billing_data: billingFormData
        });
      } else {
        if (billingData.id) {
          await jobBillingAPI.completePayment(billingJob.id, {
            payments: billingFormData.payments,
            payment_method: billingFormData.paymentMethod,
            amount: billingFormData.amountPaid || 0,
            payment_status: billingFormData.paymentStatus || 'paid',
            due_date: billingFormData.paymentStatus === 'due' ? billingFormData.dueDate : null
          });
        }
      }

      setShowBillingModal(false);
      setBillingJob(null);
      showSuccess("Success", 'Billing finalized successfully!');
      await fetchJobs();
    } catch (err) {
      console.error('Error finalizing billing:', err);
      showError("Error", 'Failed to finalize billing: ' + (err.response?.data?.message || err.message));
    }
  };

  const fetchBookings = async () => {
    try {
      const response = await bookingsAPI.getAll({ status: "booked" });
      setBookings(response.bookings || []);
    } catch (err) {
      console.error("Error fetching bookings:", err);
    }
  };

  const handleCreateJob = async (jobData) => {
    try {
      await jobsAPI.create(jobData);

      await fetchJobs();
      await fetchBookings();
      setShowAddJob(false);
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to create job");
      console.error("Error creating job:", err);
    }
  };

  const handleSelectBooking = (booking) => {
    // Store the selected booking data
    setSelectedBooking(booking);
    // Open AddJobForm with pre-populated data
    setShowAddJob(true);
  };

  const filteredJobs = jobs.filter((j) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const phone = j.customer_phone ?? j.customers?.phone ?? "";
      const email = j.customer_email ?? j.customers?.email ?? "";
      const qDigits = q.replace(/\D/g, "");
      const phoneDigits = String(phone).replace(/\D/g, "");
      const matches = (
        (j.job_id || "").toLowerCase().includes(q) ||
        (j.customer_name || "").toLowerCase().includes(q) ||
        (j.vehicle || "").toLowerCase().includes(q) ||
        (j.bay || "").toLowerCase().includes(q) ||
        String(email).toLowerCase().includes(q) ||
        String(phone).toLowerCase().includes(q) ||
        (qDigits.length >= 3 && phoneDigits.includes(qDigits))
      );
      if (!matches) return false;
    }
    if (!timestampInDateRange(j.created_at, filterStartDate, filterEndDate)) return false;
    return true;
  });

  // Normalize status for stats (API may return "In Progress" or "in_progress", etc.)
  const normalizeStatus = (s) => (s && String(s).toLowerCase().replace(/\s+/g, "_").trim()) || "";
  const inProgressCount = jobs.filter(j => normalizeStatus(j.status) === "in_progress").length;
  const waitingCount = jobs.filter(j => normalizeStatus(j.status) === "waiting").length;
  const readyCount = jobs.filter(j => normalizeStatus(j.status) === "ready").length;
  const delayedCount = jobs.filter(j => normalizeStatus(j.status) === "delayed").length;

  return (
    <CrmSkeleton name="tier2-jobs" loading={loading} layout="tier2-jobs">
    <div style={{
      background: `linear-gradient(135deg, ${theme.surfaceDark} 0%, ${theme.surface} 100%)`,
      minHeight: "100vh",
      position: "relative"
    }}>
      {/* Background decorative elements */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 300,
          background: `linear-gradient(135deg, ${theme.primary}10 0%, ${theme.success}10 100%)`,
          borderRadius: "0 0 50px 50px",
          zIndex: 1
        }}
      />

      <div className={TIER1_PAGE_INNER} style={{ position: "relative", zIndex: 2 }}>
        {/* Error Alert */}
        {error && (
          <div
            style={{
              background: `linear-gradient(135deg, ${theme.danger}15 0%, ${theme.dangerLight}15 100%)`,
              backdropFilter: "blur(10px)",
              color: theme.danger,
              padding: "20px 24px",
              borderRadius: 16,
              marginBottom: 24,
              border: `1px solid ${theme.danger}30`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              boxShadow: `0 8px 32px ${theme.danger}20`,
              animation: "slideIn 0.3s ease-out"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                background: `linear-gradient(135deg, ${theme.danger}, ${theme.dangerLight})`,
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: 18
              }}>
                <FiAlertCircle />
              </div>
              <div>
                <div style={{ fontWeight: 700, marginBottom: 4, fontSize: 16 }}>Error</div>
                <div style={{ fontSize: 14 }}>{error}</div>
              </div>
            </div>
            <button
              onClick={() => setError("")}
              style={{
                background: "transparent",
                border: "none",
                color: theme.danger,
                cursor: "pointer",
                fontSize: 24,
                fontWeight: 700,
                width: 40,
                height: 40,
                borderRadius: "50%",
                transition: "all 0.2s",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = `${theme.danger}20`;
                e.currentTarget.style.transform = "rotate(90deg)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
                e.currentTarget.style.transform = "rotate(0deg)";
              }}
            >
              ×
            </button>
          </div>
        )}

        {/* Header Section */}
        <div
          style={{
            background: theme.glass,
            backdropFilter: "blur(20px)",
            borderRadius: 12,
            padding: "16px",
            marginBottom: 16,
            border: `1px solid ${theme.border}`,
            boxShadow: `0 4px 16px ${theme.shadow}`,
            position: "relative",
            overflow: "hidden"
          }}
        >
          {/* Header background decoration */}
          <div
            style={{
              position: "absolute",
              top: -30,
              right: -30,
              width: 100,
              height: 100,
              background: `radial-gradient(circle, ${theme.primary}10 0%, transparent 70%)`,
              borderRadius: "50%"
            }}
          />

          <div style={{ position: "relative", zIndex: 2 }}>
            {/* Title and Info Row */}
            <div className={TIER1_PAGE_HEADER} style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
              flexWrap: "wrap",
              gap: 8,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{
                  width: 32,
                  height: 32,
                  background: theme.gradient,
                  borderRadius: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: `0 2px 8px ${theme.primary}30`
                }}>
                  <FiTrendingUp size={16} color="white" />
                </div>
                <div>
                  <h1 className="crm-page-header__title">
                    Jobs Management
                  </h1>
                  <p className="crm-page-header__subtitle">
                    Manage and track all jobs across your workshop
                  </p>
                </div>
              </div>

              {/* Quick Stats */}
              <div style={{
                display: "flex",
                alignItems: "center",
                gap: 8
              }}>
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 8px",
                  background: `${theme.success}15`,
                  borderRadius: 6,
                  border: `1px solid ${theme.success}30`
                }}>
                  <FiCalendar size={12} color={theme.success} />
                  <span style={{ fontSize: 11, fontWeight: 600, color: theme.success }}>
                    {bookings.length}
                  </span>
                </div>
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 8px",
                  background: `${theme.primary}15`,
                  borderRadius: 6,
                  border: `1px solid ${theme.primary}30`
                }}>
                  <FiClock size={12} color={theme.primary} />
                  <span style={{ fontSize: 11, fontWeight: 600, color: theme.primary }}>
                    {jobs.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Controls Row */}
            <div
              className="crm-filter-toolbar-row"
              style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 8,
              alignItems: "center",
              justifyContent: "space-between",
              maxWidth: "100%",
            }}>
              {/* Left Controls */}
              <div style={{
                display: "flex",
                gap: 8,
                alignItems: "center",
                flex: "1 1 auto",
                minWidth: 0,
                flexWrap: "wrap",
              }}>
                {/* Search Input */}
                <div className={TIER1_SEARCH_FIELD} style={{ ...CRM_FILTER_TOOLBAR_SEARCH_WRAP, minWidth: 120, maxWidth: 320 }}>
                  <FiSearch
                    style={{
                      position: "absolute",
                      left: 8,
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: theme.muted,
                      fontSize: 14,
                      zIndex: 2
                    }}
                  />
                  <input
                    placeholder="Search by job ID, customer, phone, email, vehicle, or bay..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "6px 6px 6px 28px",
                      borderRadius: 8,
                      border: `1px solid ${theme.border}`,
                      background: theme.surface,
                      boxShadow: `0 1px 4px ${theme.shadow}`,
                      fontSize: 12,
                      fontWeight: 500,
                      transition: "all 0.2s ease",
                      outline: "none"
                    }}
                    onFocus={(e) => {
                      e.currentTarget.style.borderColor = theme.primary;
                      e.currentTarget.style.boxShadow = `0 0 0 2px ${theme.primary}20`;
                    }}
                    onBlur={(e) => {
                      e.currentTarget.style.borderColor = theme.border;
                      e.currentTarget.style.boxShadow = `0 1px 4px ${theme.shadow}`;
                    }}
                  />
                </div>

                <div style={CRM_FILTER_DATE_ROW}>
                  <div style={{ position: "relative", flexShrink: 0 }}>
                    <input
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => setFilterStartDate(e.target.value)}
                      title="From (created)"
                      style={{
                        ...crmFilterDateInputStyle({
                        padding: "6px 8px 6px 28px",
                        borderRadius: 8,
                        border: `1px solid ${theme.border}`,
                        background: theme.surface,
                        fontSize: 12,
                        fontWeight: 500,
                        color: filterStartDate ? theme.primaryDark : theme.muted,
                        cursor: "pointer",
                        outline: "none",
                      }),
                    }}
                    />
                    <FiCalendar
                      size={14}
                      style={{
                        position: "absolute",
                        left: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: filterStartDate ? theme.primary : theme.muted,
                        pointerEvents: "none",
                      }}
                    />
                  </div>
                  <div style={{ position: "relative", flexShrink: 0 }}>
                    <input
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => setFilterEndDate(e.target.value)}
                      title="To (created)"
                      style={{
                        ...crmFilterDateInputStyle({
                        padding: "6px 8px 6px 28px",
                        borderRadius: 8,
                        border: `1px solid ${theme.border}`,
                        background: theme.surface,
                        fontSize: 12,
                        fontWeight: 500,
                        color: filterEndDate ? theme.primaryDark : theme.muted,
                        cursor: "pointer",
                        outline: "none",
                      }),
                    }}
                    />
                    <FiCalendar
                      size={14}
                      style={{
                        position: "absolute",
                        left: 8,
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: filterEndDate ? theme.primary : theme.muted,
                        pointerEvents: "none",
                      }}
                    />
                  </div>
                </div>

                {/* View Mode Toggle */}
                <div
                  style={{
                    display: "flex",
                    borderRadius: 8,
                    overflow: "hidden",
                    border: `1px solid ${theme.border}`,
                    background: theme.surface,
                    boxShadow: `0 1px 4px ${theme.shadow}`,
                  }}
                >
                  <button
                    onClick={() => setViewMode("table")}
                    style={{
                      padding: "6px 12px",
                      cursor: "pointer",
                      border: "none",
                      background: viewMode === "table" ? theme.gradient : "transparent",
                      color: viewMode === "table" ? "#fff" : theme.muted,
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontWeight: 600,
                      fontSize: 11,
                      transition: "all 0.2s ease"
                    }}
                    onMouseEnter={(e) => {
                      if (viewMode !== "table") {
                        e.currentTarget.style.background = `${theme.primary}10`;
                        e.currentTarget.style.color = theme.primary;
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (viewMode !== "table") {
                        e.currentTarget.style.background = "transparent";
                        e.currentTarget.style.color = theme.muted;
                      }
                    }}
                  >
                    <FiTable size={12} /> Table
                  </button>
                  <button
                    onClick={() => setViewMode("kanban")}
                    style={{
                      padding: "6px 12px",
                      cursor: "pointer",
                      border: "none",
                      background: viewMode === "kanban" ? theme.gradient : "transparent",
                      color: viewMode === "kanban" ? "#fff" : theme.muted,
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontWeight: 600,
                      fontSize: 11,
                      transition: "all 0.2s ease"
                    }}
                    onMouseEnter={(e) => {
                      if (viewMode !== "kanban") {
                        e.currentTarget.style.background = `${theme.primary}10`;
                        e.currentTarget.style.color = theme.primary;
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (viewMode !== "kanban") {
                        e.currentTarget.style.background = "transparent";
                        e.currentTarget.style.color = theme.muted;
                      }
                    }}
                  >
                    <FiLayout size={12} /> Kanban
                  </button>
                </div>

                {/* Refresh Button */}
                <button
                  onClick={fetchJobs}
                  style={{
                    background: theme.surface,
                    color: theme.primary,
                    padding: "6px 10px",
                    borderRadius: 8,
                    border: `1px solid ${theme.primary}`,
                    fontWeight: 600,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 11,
                    transition: "all 0.2s ease",
                    boxShadow: `0 1px 4px ${theme.shadow}`
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = theme.gradient;
                    e.currentTarget.style.color = "#fff";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = theme.surface;
                    e.currentTarget.style.color = theme.primary;
                  }}
                >
                  <FiRefreshCw size={12} /> Refresh
                </button>
              </div>

              {/* Right Action Buttons */}
              <div className={TIER1_PAGE_ACTIONS} style={{
                display: "flex",
                gap: 6,
                flexWrap: "wrap"
              }}>
                <button
                  style={{
                    background: `linear-gradient(135deg, ${theme.success}, ${theme.successLight})`,
                    color: "#fff",
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "none",
                    fontWeight: 600,
                    boxShadow: `0 2px 8px ${theme.success}30`,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 11,
                    transition: "all 0.2s ease"
                  }}
                  onClick={async () => {
                    // Refresh jobs and bookings before opening the modal to ensure fresh data
                    await fetchJobs();
                    await fetchBookings();
                    setShowBookingSelection(true);
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-1px)";
                    e.currentTarget.style.boxShadow = `0 4px 12px ${theme.success}40`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = `0 2px 8px ${theme.success}30`;
                  }}
                >
                  <FiCalendar size={12} /> Start from Booking
                </button>
                <button
                  style={{
                    background: theme.gradient,
                    color: "#fff",
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "none",
                    fontWeight: 600,
                    boxShadow: `0 2px 8px ${theme.primary}30`,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 11,
                    transition: "all 0.2s ease"
                  }}
                  onClick={() => setShowAddJob(true)}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-1px)";
                    e.currentTarget.style.boxShadow = `0 4px 12px ${theme.primary}40`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = `0 2px 8px ${theme.primary}30`;
                  }}
                >
                  <FiPlus size={12} /> Add New Job
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className={TIER1_STATS_GRID} style={{ marginBottom: 16 }}>
        {[
          {
            label: "Confirmed Bookings",
            value: bookings.length,
            color: theme.success,
            icon: FiCalendar,
            trend: "+12%",
            description: "Ready to start"
          },
          {
            label: "Total Jobs",
            value: jobs.length,
            color: theme.primary,
            icon: FiTrendingUp,
            trend: "+8%",
            description: "All active jobs"
          },
          {
            label: "In Progress",
            value: inProgressCount,
            color: theme.warning,
            icon: FiPlay,
            trend: "+5%",
            description: "Currently working"
          },
          {
            label: "Waiting",
            value: waitingCount,
            color: theme.muted,
            icon: FiPause,
            trend: "-2%",
            description: "Pending start"
          },
          {
            label: "Ready",
            value: readyCount,
            color: theme.success,
            icon: FiCheckCircle,
            trend: "+15%",
            description: "Ready for pickup"
          },
          {
            label: "Delayed",
            value: delayedCount,
            color: theme.danger,
            icon: FiAlertCircle,
            trend: "+3%",
            description: "Needs attention"
          }
        ].map((stat, index) => (
          <div
            key={index}
            style={{
              background: theme.glass,
              backdropFilter: "blur(20px)",
              padding: "12px",
              borderRadius: 12,
              border: `1px solid ${theme.border}`,
              boxShadow: `0 2px 8px ${theme.shadow}`,
              transition: "all 0.2s ease",
              position: "relative",
              overflow: "hidden"
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "translateY(-2px)";
              e.currentTarget.style.boxShadow = `0 4px 16px ${stat.color}20`;
              e.currentTarget.style.borderColor = stat.color;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "translateY(0)";
              e.currentTarget.style.boxShadow = `0 2px 8px ${theme.shadow}`;
              e.currentTarget.style.borderColor = theme.border;
            }}
          >
            {/* Background decoration */}
            <div
              style={{
                position: "absolute",
                top: -10,
                right: -10,
                width: 40,
                height: 40,
                background: `radial-gradient(circle, ${stat.color}15 0%, transparent 70%)`,
                borderRadius: "50%"
              }}
            />

            <div style={{ position: "relative", zIndex: 2 }}>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                marginBottom: 8
              }}>
                <div style={{
                  width: 28,
                  height: 28,
                  background: `linear-gradient(135deg, ${stat.color}, ${stat.color}80)`,
                  borderRadius: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: `0 1px 4px ${stat.color}30`
                }}>
                  <stat.icon size={14} color="white" />
                </div>
                <div style={{
                  background: `${stat.color}15`,
                  color: stat.color,
                  padding: "1px 4px",
                  borderRadius: 4,
                  fontSize: 9,
                  fontWeight: 600
                }}>
                  {stat.trend}
                </div>
              </div>

              <div>
                <div style={{
                  fontSize: 10,
                  color: theme.muted,
                  fontWeight: 600,
                  marginBottom: 2
                }}>
                  {stat.label}
                </div>
                <div style={{
                  fontSize: 18,
                  fontWeight: 800,
                  color: stat.color,
                  lineHeight: 1,
                  marginBottom: 2
                }}>
                  {stat.value}
                </div>
                <div style={{
                  fontSize: 9,
                  color: theme.mutedLight,
                  fontWeight: 500
                }}>
                  {stat.description}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Jobs View */}
      {viewMode === "table" ? (
        <div style={{ width: "100%", maxWidth: "100%", minWidth: 0 }}>
          <JobsTable
            jobs={filteredJobs}
            loading={loading}
            onSelectJob={(j) => openJobDetails(j)}
            onMarkJobDone={markJobDone}
            onFinalizeBilling={handleFinalizeBilling}
            onSendJobEmail={(j) => setEmailJob(j)}
          />
        </div>
      ) : (
        <div
          style={{
            background: theme.glass,
            backdropFilter: "blur(20px)",
            borderRadius: 12,
            border: `1px solid ${theme.border}`,
            boxShadow: `0 4px 16px ${theme.shadow}`,
            overflow: "hidden",
            position: "relative",
          }}
        >
          <JobsKanban
            jobs={filteredJobs}
            onSelectJob={(j) => openJobDetails(j)}
          />
        </div>
      )}

      {/* Modals */}
      {selectedJob && (
        <JobDetailsModal
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          staff={staff}
          onJobUpdate={refreshJobsSilently}
          onJobUpdated={async (updatedJobId) => {
            // Silently refresh the jobs list
            await refreshJobsSilently();
            // Re-fetch the updated job to show in modal
            try {
              const response = await jobsAPI.getById(updatedJobId);
              // Handle both response formats
              const updatedJob = response.data || response;
              setSelectedJob(updatedJob);
            } catch (e) {
              console.error("Error refreshing job details:", e);
              // Fallback: find the job from the refreshed jobs list
              try {
                const allJobsResponse = await jobsAPI.getAll();
                const allJobs = allJobsResponse.data || allJobsResponse;
                const foundJob = allJobs.find(j => j.id === updatedJobId);
                if (foundJob) {
                  setSelectedJob(foundJob);
                }
              } catch (fallbackErr) {
                console.error("Fallback refresh also failed:", fallbackErr);
              }
            }
          }}
        />
      )}
      {showAddJob && (
        <AddJobForm
          existingJobs={jobs}
          onClose={() => {
            setShowAddJob(false);
            setSelectedBooking(null);
          }}
          onSave={handleCreateJob}
          bookingData={selectedBooking}
          tier="tier2"
        />
      )}
      {showBookingSelection && (
        <BookingSelectionModal
          onClose={() => setShowBookingSelection(false)}
          onSelectBooking={handleSelectBooking}
          existingJobs={jobs}
          tier="tier2"
        />
      )}
      {showBillingModal && billingJob && (
        <PaymentBillingModal
          isOpen={showBillingModal}
          onClose={() => { setShowBillingModal(false); setBillingJob(null); }}
          onConfirm={handleBillingComplete}
          customer={{
            name: billingJob.customer_name || 'Customer',
            phone: billingJob.customer_mobile || ''
          }}
          vehicle={{
            model: billingJob.vehicle?.split('(')[0]?.trim() || 'Vehicle',
            plate: billingJob.vehicle?.match(/\(([^)]+)\)/)?.[1]?.split(' - ')[0] || ''
          }}
          services={(() => {
            let svc = billingJob.services || [];
            if (typeof svc === 'string') { try { svc = JSON.parse(svc); } catch { svc = []; } }
            return (Array.isArray(svc) ? svc : []).map(s => ({
              id: typeof s === 'object' ? s.id : s,
              name: typeof s === 'object' ? s.name : `Service ${s}`
            }));
          })()}
          servicesWithPrices={servicesWithPrices}
          mode={billingData ? 'complete' : 'create'}
          existingBilling={billingData}
          tier="tier2"
          locationId={billingJob?.location_id}
        />
      )}
      {emailJob && (
        <JobEmailPreviewModal
          job={emailJob}
          onClose={() => setEmailJob(null)}
        />
      )}
    </div>
    </CrmSkeleton>
  );
}
