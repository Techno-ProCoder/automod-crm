import React, { useState, useEffect, useRef } from "react";
import {
  FiPlus,
  FiRefreshCw,
  FiCalendar,
  FiClock,
  FiTrendingUp,
  FiSearch,
  FiChevronDown,
  FiAlertCircle,
  FiPlay,
  FiPause,
  FiCheckCircle,
  FiFilter,
  FiMapPin,
  FiX,
  FiGrid,
  FiBriefcase,
} from "react-icons/fi";
import { useLocation, useSearchParams } from "react-router-dom";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import JobsTable from "../../components/jobs/JobsTable";
import JobEmailPreviewModal from "../../components/jobs/JobEmailPreviewModal";
import JobDetailsModal from "../../components/forms/JobDetailsModal";
import DelayApprovalsPanel from "../../components/jobs/DelayApprovalsPanel";
import AddJobForm from "../../components/forms/AddJobForm";
import DirectJobForm from "../../components/forms/DirectJobForm";
import BookingSelectionModal from "../../components/forms/BookingSelectionModal";
import BookingForm from "../../components/forms/BookingForm";
import { jobsAPI, staffAPI, tier1BookingsAPI as bookingsAPI, tier1LocationsAPI, jobBillingAPI } from "../../services/api";
import { useAuth } from "../../contexts/AuthContext";
import PaymentBillingModal from "../../components/forms/PaymentBillingModal";
import axios from "axios";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_CLASS,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
  crmFilterDateInputStyle,
} from "../../utils/tableDateRangeFilter";
import { filterServiceLocations } from "../../utils/serviceLocations";
import {
  TIER1_PAGE_INNER,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_FILTER_ACTIONS,
} from "../../utils/tier1Responsive";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { MyAssignedJobsWorkspace } from "../tier5/MyJobs";

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  accent: "#C3F8F2",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  buttonHover: "#E56B00",
  scrollbarThumb: "#FF7A00",
  scrollbarTrack: "#F2F2F2",
};

/** Matches tier1 `Inventory.jsx` tab strip + content panel */
const jobsMainTabStyles = {
  tabs: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "12px",
    borderBottom: "1px solid #E5E5E5",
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
    fontSize: "13px",
  },
  activeTab: {
    color: "#FF7A00",
    borderBottom: "2px solid #FF7A00",
  },
  content: {
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    overflowX: "clip",
    maxWidth: "100%",
  },
  contentPadding: {
    padding: "12px",
    maxWidth: "100%",
    boxSizing: "border-box",
    overflowX: "clip",
  },
};

export default function Jobs() {
  const { user } = useAuth();
  const isFranchise = user?.isFranchiseStaff || false;
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const userTier = Number(user?.tierLevel ?? user?.tier_level ?? 0);
  const showDelayApprovalsTab = [1, 2, 3, 11].includes(userTier);
  const [search, setSearch] = useState("");
  const [jobs, setJobs] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [staff, setStaff] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedJob, setSelectedJob] = useState(null);
  const selectedJobPollRef = useRef(null);
  selectedJobPollRef.current = selectedJob;
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [showAddJob, setShowAddJob] = useState(false);
  const [showDirectJobForm, setShowDirectJobForm] = useState(false);
  const [showBookingSelection, setShowBookingSelection] = useState(false);
  const [showNewBookingForm, setShowNewBookingForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNewJobDropdown, setShowNewJobDropdown] = useState(false);
  const [jobsMainTab, setJobsMainTab] = useState("all");
  useTabFromUrl(setJobsMainTab, ["all", "my-jobs", "delays"]);
  const [pendingDelayCount, setPendingDelayCount] = useState(0);
  const [highlightDelayRequestId, setHighlightDelayRequestId] = useState(null);
  const deepLinkConsumedRef = useRef(false);

  const [showBillingModal, setShowBillingModal] = useState(false);
  const showBillingModalRef = useRef(false);
  showBillingModalRef.current = showBillingModal;
  const [billingJob, setBillingJob] = useState(null);
  const [billingData, setBillingData] = useState(null);
  const [servicesWithPrices, setServicesWithPrices] = useState([]);
  const [loadingBilling, setLoadingBilling] = useState(false);
  const [emailJob, setEmailJob] = useState(null);

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

  // Determine tier from URL (tier1 Jobs is used for /tier1/jobs and /tier2/jobs)
  const currentTier = location.pathname.includes('/tier1a') ? 'tier1a' : location.pathname.includes('/tier2') ? 'tier2' : 'tier1';

  // Filter states
  const [filterLocation, setFilterLocation] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");

  useEffect(() => {
    fetchJobs();
    fetchStaff();
    fetchBookings();
    fetchLocations();
  }, []);

  const refreshPendingDelayCount = async () => {
    if (!showDelayApprovalsTab) return;
    try {
      const res = await jobsAPI.getPendingDelayApprovals();
      setPendingDelayCount((res.delay_requests || []).length);
    } catch {
      setPendingDelayCount(0);
    }
  };

  useEffect(() => {
    refreshPendingDelayCount();
  }, [showDelayApprovalsTab]);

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
    refreshPendingDelayCount();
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

  const openJobDetails = async (job, delayRequestId = null) => {
    if (delayRequestId) setHighlightDelayRequestId(delayRequestId);
    else setHighlightDelayRequestId(null);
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

  useEffect(() => {
    if (deepLinkConsumedRef.current) return;
    const jid = searchParams.get("jobId") || searchParams.get("id");
    if (!jid) return;
    const idNum = parseInt(jid, 10);
    if (!Number.isFinite(idNum)) return;
    deepLinkConsumedRef.current = true;

    // Explicit My Jobs deep-link keeps the assigned-work / current-job panel.
    // Notification View links are ?jobId= only → open Job Details modal.
    if (searchParams.get("tab") === "my-jobs") {
      setJobsMainTab("my-jobs");
      return;
    }

    const did = searchParams.get("delayRequestId");
    (async () => {
      await openJobDetails({ id: idNum }, did || null);
      const next = new URLSearchParams(searchParams);
      next.delete("jobId");
      next.delete("id");
      next.delete("delayRequestId");
      setSearchParams(next, { replace: true });
    })();
  }, []);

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

      const servicesResponse = await axios.get(`${API_URL}/tier1/services`, {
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

  const fetchLocations = async () => {
    try {
      const response = await tier1LocationsAPI.getAll({ exclude_warehouse: true });
      setLocations(filterServiceLocations(response.locations || []));
    } catch (err) {
      console.error("Error fetching locations:", err);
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
    setSelectedBooking(booking);
    setShowAddJob(true);
  };

  const handleNewBookingCreated = async () => {
    await fetchBookings();
    setShowNewBookingForm(false);

    try {
      const response = await bookingsAPI.getAll({ status: "booked" });
      const allBookings = response.bookings || [];

      const latestBooking = allBookings.find((booking) => {
        const hasJob = jobs.some(job => {
          return job.booking_id && (
            job.booking_id === booking.id ||
            job.booking_id === String(booking.id)
          );
        });
        return !hasJob;
      });

      if (latestBooking) {
        setSelectedBooking(latestBooking);
        setShowAddJob(true);
      } else {
        setShowAddJob(true);
      }
    } catch (err) {
      console.error("Error fetching latest booking:", err);
      setShowAddJob(true);
    }
  };

  const availableBookings = bookings.filter((booking) => {
    const hasJob = jobs.some(job => {
      return job.booking_id && (
        job.booking_id === booking.id ||
        job.booking_id === String(booking.id)
      );
    });
    return !hasJob;
  });

  const filteredJobs = jobs.filter((j) => {
    // Search filter
    const q = search.trim().toLowerCase();
    if (q) {
      const phone = j.customer_phone ?? j.customers?.phone ?? "";
      const email = j.customer_email ?? j.customers?.email ?? "";
      const qDigits = q.replace(/\D/g, "");
      const phoneDigits = String(phone).replace(/\D/g, "");
      const matchesSearch = (
        (j.job_id || "").toLowerCase().includes(q) ||
        (j.customer_name || "").toLowerCase().includes(q) ||
        (j.vehicle || "").toLowerCase().includes(q) ||
        (j.bay || "").toLowerCase().includes(q) ||
        String(email).toLowerCase().includes(q) ||
        String(phone).toLowerCase().includes(q) ||
        (qDigits.length >= 3 && phoneDigits.includes(qDigits))
      );
      if (!matchesSearch) return false;
    }

    // Location filter
    if (filterLocation) {
      const jobLocationId = j.location_id || j.locationId || "";
      if (jobLocationId !== filterLocation) return false;
    }

    // Status filter (normalize so Waiting / waiting / not_started match)
    if (filterStatus) {
      const jobNorm = normalizeStatus(j.status);
      const filterNorm = normalizeStatus(filterStatus);
      if (filterNorm === "not_started") {
        if (jobNorm !== "not_started" && jobNorm !== "pending" && jobNorm) return false;
      } else if (jobNorm !== filterNorm) {
        return false;
      }
    }

    // Date range filter
    if (filterStartDate || filterEndDate) {
      const jobDate = j.created_at ? new Date(j.created_at) : null;
      if (!jobDate) return false;

      if (filterStartDate) {
        const startDate = new Date(filterStartDate);
        startDate.setHours(0, 0, 0, 0);
        if (jobDate < startDate) return false;
      }

      if (filterEndDate) {
        const endDate = new Date(filterEndDate);
        endDate.setHours(23, 59, 59, 999);
        if (jobDate > endDate) return false;
      }
    }

    return true;
  });

  const clearFilters = () => {
    setFilterLocation("");
    setFilterStatus("");
    setFilterStartDate("");
    setFilterEndDate("");
  };

  const hasActiveFilters = filterLocation || filterStatus || filterStartDate || filterEndDate;

  // Card colors matching the second Jobs page
  const cardColors = {
    available: "#0284C7",
    total: "#CA8A04",
    inProgress: "#16A34A",
    waiting: "#4F46E5",
    ready: "#7F1D1D",
    delayed: "#334155"
  };

  // Normalize status for stats (API may return "In Progress" or "in_progress", etc.)
  const normalizeStatus = (s) => (s && String(s).toLowerCase().replace(/\s+/g, "_").trim()) || "";
  // Always derive stats from the currently filtered jobs list so numbers match the visible table
  const inProgressCount = filteredJobs.filter(j => normalizeStatus(j.status) === "in_progress").length;
  const waitingCount = filteredJobs.filter(j => normalizeStatus(j.status) === "waiting").length;
  const notStartedCount = filteredJobs.filter(j => {
    const n = normalizeStatus(j.status);
    return n === "not_started" || n === "pending" || !n;
  }).length;
  const readyCount = filteredJobs.filter(j => normalizeStatus(j.status) === "ready").length;
  const delayedCount = filteredJobs.filter(j => normalizeStatus(j.status) === "delayed").length;

  return (
    <CrmSkeleton name="tier1-jobs" loading={loading} layout="tier1-jobs">
    <div style={{
      background: theme.background,
      minHeight: "100vh",
    }}>
      <div className={TIER1_PAGE_INNER}>
        {/* Error Alert */}
        {error && (
          <div
            style={{
              background: `${theme.error}15`,
              color: theme.error,
              padding: "12px 16px",
              borderRadius: 8,
              marginBottom: 12,
              border: `1px solid ${theme.error}30`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: theme.error,
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: 16
              }}>
                <FiAlertCircle />
              </div>
              <div>
                <div style={{ fontWeight: 700, marginBottom: 2, fontSize: 14 }}>Error</div>
                <div style={{ fontSize: 12 }}>{error}</div>
              </div>
            </div>
            <button
              onClick={() => setError("")}
              style={{
                background: "transparent",
                border: "none",
                color: theme.error,
                cursor: "pointer",
                fontSize: 20,
                fontWeight: 700,
                width: 32,
                height: 32,
                borderRadius: "50%",
                transition: "all 0.2s",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = `${theme.error}20`;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "transparent";
              }}
            >
              ×
            </button>
          </div>
        )}

        {/* Compact Header Section */}
        <div
          style={{
            background: theme.background,
            borderRadius: 8,
            padding: "12px 16px",
            marginBottom: 12,
            border: `1px solid ${theme.border}`,
          }}
        >
          <div className={TIER1_PAGE_HEADER} style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px"
          }}>
            <div>
              <h1 className="crm-page-header__title">
                Jobs Management
              </h1>
              <p className="crm-page-header__subtitle">
                Manage and track all jobs across your workshop
              </p>
            </div>

            <div className={TIER1_PAGE_ACTIONS} style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap"
            }}>
              <button
                style={{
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
                  transition: "all 0.2s ease"
                }}
                onClick={fetchJobs}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "#F9FAFB";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = "#FFFFFF";
                }}
              >
                <FiRefreshCw size={12} /> Refresh
              </button>

              <div style={{ position: "relative" }}>
                <button
                  style={{
                    background: theme.primary,
                    color: "#fff",
                    padding: "6px 12px",
                    borderRadius: 6,
                    border: "none",
                    fontWeight: 500,
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    cursor: "pointer",
                    fontSize: 12,
                    transition: "all 0.2s ease"
                  }}
                  onClick={() => setShowNewJobDropdown(!showNewJobDropdown)}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = theme.buttonHover;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = theme.primary;
                  }}
                >
                  <FiPlus size={12} /> New Job <FiChevronDown size={12} />
                </button>

                {showNewJobDropdown && (
                  <div style={{
                    position: "absolute",
                    top: "100%",
                    right: 0,
                    marginTop: 4,
                    background: "#FFFFFF",
                    border: "1px solid #E8E8E8",
                    borderRadius: 6,
                    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
                    zIndex: 100,
                    minWidth: 160
                  }}>
                    <button
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        background: "transparent",
                        border: "none",
                        textAlign: "left",
                        fontSize: 12,
                        fontWeight: 500,
                        color: "#1A1A1A",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        transition: "all 0.2s ease"
                      }}
                      onClick={() => {
                        setShowDirectJobForm(true);
                        setShowNewJobDropdown(false);
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "#F9FAFB";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "transparent";
                      }}
                    >
                      <FiPlus size={12} /> Add New Job
                    </button>
                    <button
                      style={{
                        width: "100%",
                        padding: "8px 12px",
                        background: "transparent",
                        border: "none",
                        textAlign: "left",
                        fontSize: 12,
                        fontWeight: 500,
                        color: "#1A1A1A",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        transition: "all 0.2s ease"
                      }}
                      onClick={async () => {
                        setShowBookingSelection(true);
                        setShowNewJobDropdown(false);
                        refreshJobsSilently();
                        fetchBookings();
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "#F9FAFB";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "transparent";
                      }}
                    >
                      <FiCalendar size={12} /> From Booking
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {showDelayApprovalsTab && (
          <div style={jobsMainTabStyles.tabs}>
            <button
              type="button"
              style={{
                ...jobsMainTabStyles.tab,
                ...(jobsMainTab === "all" ? jobsMainTabStyles.activeTab : {}),
              }}
              onClick={() => setJobsMainTab("all")}
            >
              <FiGrid size={14} />
              All jobs
            </button>
            <button
              type="button"
              style={{
                ...jobsMainTabStyles.tab,
                ...(jobsMainTab === "my-jobs" ? jobsMainTabStyles.activeTab : {}),
              }}
              onClick={() => setJobsMainTab("my-jobs")}
            >
              <FiBriefcase size={14} />
              My jobs
            </button>
            <button
              type="button"
              style={{
                ...jobsMainTabStyles.tab,
                ...(jobsMainTab === "delays" ? jobsMainTabStyles.activeTab : {}),
              }}
              onClick={() => {
                setJobsMainTab("delays");
                refreshPendingDelayCount();
              }}
            >
              <FiClock size={14} />
              Delay approvals
              {pendingDelayCount > 0 ? ` (${pendingDelayCount})` : ""}
            </button>
          </div>
        )}

        {jobsMainTab === "my-jobs" ? (
          <div style={jobsMainTabStyles.content}>
            <div style={jobsMainTabStyles.contentPadding}>
              <MyAssignedJobsWorkspace embedded />
            </div>
          </div>
        ) : showDelayApprovalsTab && jobsMainTab === "delays" ? (
          <div style={jobsMainTabStyles.content}>
            <div style={{ padding: "16px 20px" }}>
              <DelayApprovalsPanel
                theme={{ ...theme, cards: theme.background }}
                onOpenJob={(jobId, delayId) => openJobDetails({ id: jobId }, delayId || null)}
              />
            </div>
          </div>
        ) : (
          <div style={showDelayApprovalsTab && jobsMainTab === "all" ? jobsMainTabStyles.content : {}}>
            <div style={showDelayApprovalsTab && jobsMainTab === "all" ? jobsMainTabStyles.contentPadding : {}}>
        <>
        {/* Compact Stats Cards */}
        <div className={TIER1_STATS_GRID} style={{ marginBottom: 12 }}>
          {[
            {
              label: "Available Bookings",
              value: availableBookings.length,
              color: cardColors.available,
              icon: FiCalendar,
              description: "Ready to start"
            },
            {
              label: "Total Jobs",
              value: jobs.length,
              color: cardColors.total,
              icon: FiTrendingUp,
              description: "All active jobs"
            },
            {
              label: "In Progress",
              value: inProgressCount,
              color: cardColors.inProgress,
              icon: FiPlay,
              description: "Currently working"
            },
            {
              label: "Not Started",
              value: notStartedCount,
              color: cardColors.waiting,
              icon: FiPause,
              description: "Job not started"
            },
            {
              label: "Waiting",
              value: waitingCount,
              color: "#64748B",
              icon: FiClock,
              description: "Between steps"
            },
            {
              label: "Ready",
              value: readyCount,
              color: cardColors.ready,
              icon: FiCheckCircle,
              description: "Ready for pickup"
            },
            {
              label: "Delayed",
              value: delayedCount,
              color: cardColors.delayed,
              icon: FiAlertCircle,
              description: "Needs attention"
            }
          ].map((stat, index) => (
            <div
              key={index}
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
                e.currentTarget.style.borderColor = stat.color;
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
                  background: stat.color,
                  borderRadius: 6,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                  <stat.icon size={14} color="white" />
                </div>

                <div>
                  <div style={{
                    fontSize: 16,
                    fontWeight: 800,
                    color: stat.color,
                    lineHeight: 1,
                    marginBottom: 2
                  }}>
                    {stat.value}
                  </div>
                  <div style={{
                    fontSize: 11,
                    color: theme.textSecondary,
                    fontWeight: 600,
                    marginBottom: 2
                  }}>
                    {stat.label}
                  </div>
                  <div style={{
                    fontSize: 10,
                    color: theme.textSecondary,
                    fontWeight: 500
                  }}>
                    {stat.description}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Wide Search Bar with Filters */}
        <div style={{
          background: theme.background,
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: `1px solid ${theme.border}`,
        }}>
          <div className={CRM_FILTER_TOOLBAR_CLASS} style={CRM_FILTER_TOOLBAR_ROW}>
            {/* Search Input */}
            <div style={{
              ...CRM_FILTER_TOOLBAR_SEARCH_WRAP,
              minWidth: 120,
            }}>
              <FiSearch
                style={{
                  position: "absolute",
                  left: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: theme.textSecondary,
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
                  padding: "8px 8px 8px 32px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  fontSize: 12,
                  fontWeight: 500,
                  transition: "all 0.2s ease",
                  outline: "none"
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = theme.primary;
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = theme.border;
                }}
              />
            </div>

            {/* Filters */}
            <div className={TIER1_FILTER_ACTIONS}>
              {/* Location Filter - hidden for franchise staff (single location) */}
              {!isFranchise && (
              <div style={{ position: "relative" }}>
                <select
                  value={filterLocation}
                  onChange={(e) => setFilterLocation(e.target.value)}
                  style={{
                    padding: "8px 32px 8px 28px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    fontSize: 12,
                    fontWeight: 500,
                    color: filterLocation ? theme.textPrimary : theme.textSecondary,
                    cursor: "pointer",
                    outline: "none",
                    appearance: "none",
                    minWidth: 150,
                    transition: "all 0.2s ease"
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = theme.primary;
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = theme.border;
                  }}
                >
                  <option value="">All Locations</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
                <FiMapPin
                  style={{
                    position: "absolute",
                    left: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: filterLocation ? theme.primary : theme.textSecondary,
                    fontSize: 14,
                    pointerEvents: "none"
                  }}
                />
                <FiChevronDown
                  style={{
                    position: "absolute",
                    right: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: theme.textSecondary,
                    fontSize: 12,
                    pointerEvents: "none"
                  }}
                />
              </div>
              )}

              {/* Status Filter */}
              <div style={{ position: "relative" }}>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  style={{
                    padding: "8px 32px 8px 28px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    fontSize: 12,
                    fontWeight: 500,
                    color: filterStatus ? theme.textPrimary : theme.textSecondary,
                    cursor: "pointer",
                    outline: "none",
                    appearance: "none",
                    minWidth: 140,
                    transition: "all 0.2s ease"
                  }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = theme.primary;
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = theme.border;
                  }}
                >
                  <option value="">All Status</option>
                  <option value="not_started">Not Started</option>
                  <option value="waiting">Waiting</option>
                  <option value="in_progress">In Progress</option>
                  <option value="Ready">Ready</option>
                  <option value="Delayed">Delayed</option>
                  <option value="Completed">Completed</option>
                </select>
                <FiFilter
                  style={{
                    position: "absolute",
                    left: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: filterStatus ? theme.primary : theme.textSecondary,
                    fontSize: 14,
                    pointerEvents: "none"
                  }}
                />
                <FiChevronDown
                  style={{
                    position: "absolute",
                    right: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: theme.textSecondary,
                    fontSize: 12,
                    pointerEvents: "none"
                  }}
                />
              </div>

              {/* Start Date Filter */}
              <div style={{ position: "relative", flexShrink: 0 }}>
                <input
                  type="date"
                  value={filterStartDate}
                  onChange={(e) => setFilterStartDate(e.target.value)}
                  style={{
                    ...crmFilterDateInputStyle({
                    padding: "8px 28px 8px 28px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    fontSize: 12,
                    fontWeight: 500,
                    color: filterStartDate ? theme.textPrimary : theme.textSecondary,
                    cursor: "pointer",
                    outline: "none",
                    transition: "all 0.2s ease",
                  }),
                }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = theme.primary;
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = theme.border;
                  }}
                />
                <FiCalendar
                  style={{
                    position: "absolute",
                    left: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: filterStartDate ? theme.primary : theme.textSecondary,
                    fontSize: 14,
                    pointerEvents: "none"
                  }}
                />
              </div>

              {/* End Date Filter */}
              <div style={{ position: "relative", flexShrink: 0 }}>
                <input
                  type="date"
                  value={filterEndDate}
                  onChange={(e) => setFilterEndDate(e.target.value)}
                  style={{
                    ...crmFilterDateInputStyle({
                    padding: "8px 28px 8px 28px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    fontSize: 12,
                    fontWeight: 500,
                    color: filterEndDate ? theme.textPrimary : theme.textSecondary,
                    cursor: "pointer",
                    outline: "none",
                    transition: "all 0.2s ease",
                  }),
                }}
                  onFocus={(e) => {
                    e.currentTarget.style.borderColor = theme.primary;
                  }}
                  onBlur={(e) => {
                    e.currentTarget.style.borderColor = theme.border;
                  }}
                />
                <FiCalendar
                  style={{
                    position: "absolute",
                    left: 8,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: filterEndDate ? theme.primary : theme.textSecondary,
                    fontSize: 14,
                    pointerEvents: "none"
                  }}
                />
              </div>

              {/* Clear Filters Button */}
              {hasActiveFilters && (
                <button
                  onClick={clearFilters}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: `1px solid ${theme.border}`,
                    background: theme.background,
                    color: theme.textSecondary,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    transition: "all 0.2s ease"
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "#F9FAFB";
                    e.currentTarget.style.borderColor = theme.error;
                    e.currentTarget.style.color = theme.error;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = theme.background;
                    e.currentTarget.style.borderColor = theme.border;
                    e.currentTarget.style.color = theme.textSecondary;
                  }}
                >
                  <FiX size={14} /> Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Jobs Table */}
        <div style={{ width: "100%", maxWidth: "100%", minWidth: 0 }}>
          <JobsTable
            jobs={filteredJobs}
            loading={loading}
            onSelectJob={(j) => openJobDetails(j)}
            onMarkJobDone={markJobDone}
            onFinalizeBilling={handleFinalizeBilling}
            onSendJobEmail={(j) => setEmailJob(j)}
            locations={locations}
          />
        </div>
        </>
            </div>
          </div>
        )}

        {/* Modals */}
        {selectedJob && (
          <JobDetailsModal
            job={selectedJob}
            highlightDelayRequestId={highlightDelayRequestId}
            onClose={() => {
              setSelectedJob(null);
              setHighlightDelayRequestId(null);
            }}
            staff={staff}
            onJobUpdate={refreshJobsSilently}
            onDelayReviewed={refreshPendingDelayCount}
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
              await refreshPendingDelayCount();
            }}
          />
        )}
        {showAddJob && (
          <AddJobForm
            tier={currentTier}
            existingJobs={jobs}
            onClose={() => {
              setShowAddJob(false);
              setSelectedBooking(null);
            }}
            onSave={handleCreateJob}
            bookingData={selectedBooking}
          />
        )}
        {showBookingSelection && (
          <BookingSelectionModal
            onClose={() => setShowBookingSelection(false)}
            onSelectBooking={handleSelectBooking}
            existingJobs={jobs}
            tier={currentTier}
          />
        )}
        {showNewBookingForm && (
          <BookingForm
            onClose={() => setShowNewBookingForm(false)}
            onBookingCreated={handleNewBookingCreated}
          />
        )}
        {showDirectJobForm && (
          <DirectJobForm
            onClose={() => setShowDirectJobForm(false)}
            onJobCreated={fetchJobs}
            tier={currentTier}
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
            tier={currentTier}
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
    </div>
    </CrmSkeleton>
  );
}