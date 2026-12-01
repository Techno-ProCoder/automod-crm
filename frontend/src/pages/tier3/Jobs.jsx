import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import { 
  FiPlus, 
  FiTable, 
  FiLayout, 
  FiRefreshCw, 
  FiCalendar, 
  FiTrendingUp,
  FiSearch,
  FiChevronDown,
  FiCheckCircle,
  FiAlertCircle,
  FiPause,
  FiPlay,
  FiMapPin,
  FiClock,
  FiGrid,
  FiBriefcase,
} from "react-icons/fi";
import JobsTable from "../../components/jobs/JobsTable";
import JobEmailPreviewModal from "../../components/jobs/JobEmailPreviewModal";
import JobsKanban from "../../components/jobs/JobsKanban";
import JobDetailsModal from "../../components/forms/JobDetailsModal";
import DelayApprovalsPanel from "../../components/jobs/DelayApprovalsPanel";
import AddJobForm from "../../components/forms/AddJobForm";
import DirectJobForm from "../../components/forms/DirectJobForm";
import BookingSelectionModal from "../../components/forms/BookingSelectionModal";
import { jobsAPI, staffAPI, tier3BookingsAPI as bookingsAPI, tier3API, jobBillingAPI } from "../../services/api";
import PaymentBillingModal from "../../components/forms/PaymentBillingModal";
import axios from "axios";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { filterServiceLocations } from "../../utils/serviceLocations";
import {
  timestampInDateRange,
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_CLASS,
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
  cards: "#F9F9F9",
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

export default function Tier3Jobs() {
  const [searchParams, setSearchParams] = useSearchParams();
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
  const [showDirectJobForm, setShowDirectJobForm] = useState(false);
  const [showBookingSelection, setShowBookingSelection] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userLocation, setUserLocation] = useState(null);
  const [userLocationId, setUserLocationId] = useState(null);
  const [locations, setLocations] = useState([]);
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

  const refreshPendingDelayCount = async () => {
    try {
      const res = await jobsAPI.getPendingDelayApprovals();
      setPendingDelayCount((res.delay_requests || []).length);
    } catch {
      setPendingDelayCount(0);
    }
  };

  useEffect(() => {
    fetchUserLocation();
    fetchJobs();
    fetchStaff();
    fetchBookings();
    fetchLocations();
    refreshPendingDelayCount();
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
    refreshPendingDelayCount();
  };

  useSilentPoll(() => silentJobsPollRef.current(), REFRESH_INTERVALS.OPERATIONAL);

  const fetchUserLocation = async () => {
    try {
      const user = JSON.parse(localStorage.getItem('userData') || '{}');
      setUserLocation(user.location_name || 'Location Not Set');
      setUserLocationId(user.location_id || user.locationId || null);
    } catch (error) {
      console.error('Error fetching location:', error);
    }
  };

  const fetchLocations = async () => {
    try {
      const response = await tier3API.getAllLocations();
      const locs = filterServiceLocations(response.locations || response.data || []);
      setLocations(locs);
    } catch (err) {
      console.error("Error fetching locations:", err);
    }
  };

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

      const servicesResponse = await axios.get(`${API_URL}/tier3/services`, {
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
    setSelectedBooking(booking);
    setShowAddJob(true);
  };

  const filteredJobs = jobs.filter((j) => {
    if (userLocationId && j.location_id !== userLocationId && String(j.location_id) !== String(userLocationId)) {
      return false;
    }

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

  // Card colors matching Tier 1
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
  const inProgressCount = jobs.filter(j => normalizeStatus(j.status) === "in_progress").length;
  const waitingCount = jobs.filter(j => normalizeStatus(j.status) === "waiting").length;
  const readyCount = jobs.filter(j => normalizeStatus(j.status) === "ready").length;
  const delayedCount = jobs.filter(j => normalizeStatus(j.status) === "delayed").length;

  return (
    <CrmSkeleton name="tier3-jobs" loading={loading} layout="tier3-jobs">
    <div style={{ 
      background: theme.background,
      minHeight: "100vh",
      fontFamily: "'Inter', sans-serif",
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
                Store Jobs Management
              </h1>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "4px 10px",
                  background: "#FFF5EB",
                  color: theme.primary,
                  borderRadius: "16px",
                  fontSize: "11px",
                  fontWeight: 600,
                  marginTop: "2px",
                  border: `1px solid ${theme.primary}`,
                }}
              >
                <FiMapPin size={12} />
                <span>{userLocation}</span>
        </div>
      </div>

            <div className={TIER1_PAGE_ACTIONS} style={{ 
              display: "flex", 
              gap: 8, 
              flexWrap: "wrap",
              alignItems: "center"
            }}>
              {/* View Toggle */}
              <div style={{
                display: "flex",
                background: theme.background,
                border: `1px solid ${theme.border}`,
                borderRadius: 6,
                overflow: "hidden"
              }}>
                <button
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "6px 12px",
                    background: viewMode === "table" ? theme.primary : "transparent",
                    border: "none",
                    color: viewMode === "table" ? "white" : theme.textSecondary,
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                  onClick={() => setViewMode("table")}
                >
                  <FiTable size={12} /> Table
                </button>
                <button
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "6px 12px",
                    background: viewMode === "kanban" ? theme.primary : "transparent",
                    border: "none",
                    color: viewMode === "kanban" ? "white" : theme.textSecondary,
                    fontWeight: 600,
                    fontSize: 12,
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                  onClick={() => setViewMode("kanban")}
                >
                  <FiLayout size={12} /> Kanban
                </button>
      </div>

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
                  transition: "all 0.2s ease",
                  height: 34
                }}
                onClick={fetchJobs}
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
                    transition: "all 0.2s ease",
                    height: 34
                  }}
                  onClick={() => setShowNewJobDropdown(!showNewJobDropdown)}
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

        {jobsMainTab === "my-jobs" ? (
          <div style={jobsMainTabStyles.content}>
            <div style={jobsMainTabStyles.contentPadding}>
              <MyAssignedJobsWorkspace embedded />
            </div>
          </div>
        ) : jobsMainTab === "delays" ? (
          <div style={jobsMainTabStyles.content}>
            <div style={{ padding: "16px 20px" }}>
              <DelayApprovalsPanel
                theme={theme}
                onOpenJob={(jobId, delayId) => openJobDetails({ id: jobId }, delayId || null)}
              />
            </div>
          </div>
        ) : (
          <div style={jobsMainTabStyles.content}>
            <div style={jobsMainTabStyles.contentPadding}>
        <>
        {/* Compact Stats Cards */}
        <div className={TIER1_STATS_GRID} style={{ marginBottom: 12 }}>
          {[
            { 
              label: "Available Bookings", 
              value: bookings.length, 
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
              label: "Waiting", 
              value: waitingCount, 
              color: cardColors.waiting,
              icon: FiPause,
              description: "Pending start"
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

        {/* Search Bar */}
        <div style={{ 
          background: theme.background,
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          border: `1px solid ${theme.border}`,
        }}>
          <div
            className={CRM_FILTER_TOOLBAR_CLASS}
            style={{
            ...CRM_FILTER_TOOLBAR_ROW,
            gap: 10,
          }}>
          <div className={TIER1_SEARCH_FIELD} style={{ 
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
          <div style={{ ...CRM_FILTER_DATE_ROW, gap: 8 }}>
            <span style={{ fontSize: 11, color: theme.textSecondary, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>Created</span>
            <div style={{ position: "relative", flexShrink: 0 }}>
              <input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
                title="From"
                style={{
                  ...crmFilterDateInputStyle({
                  padding: "8px 8px 8px 28px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  fontSize: 12,
                  fontWeight: 500,
                  color: filterStartDate ? theme.textPrimary : theme.textSecondary,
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
                  color: filterStartDate ? theme.primary : theme.textSecondary,
                  pointerEvents: "none",
                }}
              />
            </div>
            <div style={{ position: "relative", flexShrink: 0 }}>
              <input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
                title="To"
                style={{
                  ...crmFilterDateInputStyle({
                  padding: "8px 8px 8px 28px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border}`,
                  background: theme.background,
                  fontSize: 12,
                  fontWeight: 500,
                  color: filterEndDate ? theme.textPrimary : theme.textSecondary,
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
                  color: filterEndDate ? theme.primary : theme.textSecondary,
                  pointerEvents: "none",
                }}
              />
            </div>
          </div>
          </div>
      </div>

        {/* Jobs table or kanban */}
      {viewMode === "table" ? (
        <div style={{ width: "100%", maxWidth: "100%", minWidth: 0 }}>
          <JobsTable
            jobs={filteredJobs}
            loading={loading}
            onSelectJob={(j) => openJobDetails(j)}
            onMarkJobDone={markJobDone}
            onFinalizeBilling={handleFinalizeBilling}
            onSendJobEmail={(j) => setEmailJob(j)}
            staff={staff}
            locations={locations}
          />
        </div>
      ) : (
        <div
          style={{
            background: theme.background,
            borderRadius: 8,
            border: `1px solid ${theme.border}`,
            overflow: "hidden",
          }}
        >
          <JobsKanban
            jobs={filteredJobs}
            onSelectJob={(j) => openJobDetails(j)}
          />
        </div>
      )}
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
          existingJobs={jobs}
          onClose={() => {
            setShowAddJob(false);
            setSelectedBooking(null);
          }}
          onSave={handleCreateJob}
          bookingData={selectedBooking}
          tier="tier3"
        />
      )}
      {showBookingSelection && (
        <BookingSelectionModal
          onClose={() => setShowBookingSelection(false)}
          onSelectBooking={handleSelectBooking}
          existingJobs={jobs}
          tier="tier3"
        />
      )}
      {showDirectJobForm && (
        <DirectJobForm
          onClose={() => setShowDirectJobForm(false)}
          onJobCreated={fetchJobs}
          tier="tier3"
          userLocationId={userLocationId}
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
          tier="tier3"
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
