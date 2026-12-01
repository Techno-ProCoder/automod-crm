import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { FiCalendar, FiChevronDown, FiClock, FiFilter, FiMapPin, FiRefreshCw, FiSearch, FiTruck, FiX } from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import JobMediaUpload from "../../components/shared/JobMediaUpload";
import JobDetailsModal from "../../components/forms/JobDetailsModal";
import {
  minutesBetweenIso,
  formatCreationTimerMinutes,
  parseJobDetails,
} from "../../utils/jobCreationTimer";
import { showError, showSuccess } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
} from "../../components/shared/staffTableUi";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import {
  CRM_FILTER_DATE_ROW,
  CRM_FILTER_TOOLBAR_CLASS,
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
  CRM_FILTER_TOOLBAR_SINGLE_LINE,
  crmFilterDateInputStyle,
  timestampInDateRange,
} from "../../utils/tableDateRangeFilter";
import { useSilentPoll } from "../../hooks/useSilentPoll";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { areAllServiceStepsCompleted, formatJobStatusLabel } from "../../utils/jobStageSteps";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COLORS = {
  bg: "#F8F9FA",
  card: "#FFFFFF",
  border: "#E5E7EB",
  title: "#1F2937",
  body: "#374151",
  muted: "#6B7280",
  primary: "#FF7A00",
  success: "#10B981",
  warning: "#F59E0B",
  info: "#3B82F6",
};

function normalizeStatus(status) {
  return String(status || "").toLowerCase().replace(/\s+/g, "_");
}

function getJobLabel(job) {
  return job?.job_code || job?.human_code || `Job #${job?.id}`;
}

function getVehicleLine(job) {
  if (job?.vehicle?.trim()) return job.vehicle.trim();
  const v = job?.vehicles;
  if (v && typeof v === "object") {
    return [v.year, v.make, v.model, v.license_plate || v.plate_number].filter(Boolean).join(" ");
  }
  return "—";
}

function getServicesLine(job) {
  if (Array.isArray(job?.service_names) && job.service_names.length > 0) {
    return job.service_names.join(", ");
  }

  let svc = job?.services;
  if (typeof svc === "string") {
    try {
      svc = JSON.parse(svc);
    } catch {
      svc = [];
    }
  }
  if (!Array.isArray(svc)) return "—";

  const names = [];
  const seen = new Set();
  for (const entry of svc) {
    const name =
      typeof entry === "object"
        ? entry?.name || entry?.service_name
        : UUID_RE.test(String(entry || ""))
          ? null
          : entry;
    const trimmed = String(name || "").trim();
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    names.push(trimmed);
  }

  if (names.length === 0 && Array.isArray(job?.stages)) {
    for (const stage of job.stages) {
      const raw = stage?.service_name || stage?.serviceName;
      if (!raw) continue;
      const base = String(raw).split(" — ")[0].split(" - ")[0].trim();
      if (base && !seen.has(base.toLowerCase())) {
        seen.add(base.toLowerCase());
        names.push(base);
      }
    }
  }

  return names.length ? names.join(", ") : "—";
}

function getCompletedAt(job) {
  const details = parseJobDetails(job?.details);
  return details.completed_at || null;
}

function relocationLabel(status) {
  const s = status || "at_parking";
  if (s === "at_workshop") return { text: "At Workshop", color: COLORS.info, bg: "#DBEAFE" };
  if (s === "back_to_parking") return { text: "Back at Parking", color: COLORS.success, bg: "#D1FAE5" };
  return { text: "At Parking", color: COLORS.warning, bg: "#FEF3C7" };
}

function statusBadgeStyle(status) {
  const norm = normalizeStatus(status);
  if (norm === "completed") return { bg: "#D1FAE5", color: "#047857" };
  if (norm === "in_progress") return { bg: "#FFEDD5", color: "#C2410C" };
  if (norm === "waiting") return { bg: "#FEF3C7", color: "#B45309" };
  if (norm === "pending" || norm === "not_started") return { bg: "#F3F4F6", color: COLORS.body };
  return { bg: "#F3F4F6", color: COLORS.body };
}

function Badge({ text, bg, color }) {
  return (
    <span
      style={{
        display: "inline-block",
        padding: "3px 8px",
        borderRadius: 999,
        fontSize: 10,
        fontWeight: 700,
        background: bg,
        color,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </span>
  );
}

function IntervalTimerCell({ startIso, endIso, active }) {
  const [display, setDisplay] = useState("—");

  useEffect(() => {
    if (!startIso) {
      setDisplay("—");
      return;
    }
    if (endIso) {
      setDisplay(formatCreationTimerMinutes(minutesBetweenIso(startIso, endIso) ?? 0));
      return;
    }
    if (!active) {
      setDisplay("—");
      return;
    }
    const tick = () => {
      setDisplay(formatCreationTimerMinutes(minutesBetweenIso(startIso, new Date().toISOString()) ?? 0));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startIso, endIso, active]);

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontVariantNumeric: "tabular-nums" }}>
      <FiClock size={12} style={{ flexShrink: 0, opacity: 0.7 }} />
      {display}
    </span>
  );
}

function servicesReadyForParkingReturn(job) {
  const statusNorm = normalizeStatus(job?.status);
  if (statusNorm === "completed" || !!getCompletedAt(job)) return true;
  if (areAllServiceStepsCompleted(job)) return true;
  if (!Array.isArray(job?.stages)) return false;
  const serviceStages = job.stages.filter((s) => {
    const n = String(s?.name || "").toUpperCase();
    if (!n) return false;
    if (n.includes("MOVE TO WORKSHOP") || n.includes("RETURN TO PARKING")) return false;
    if (n.startsWith("RECEIVED") || n.startsWith("INSPECTION")) return false;
    if (
      n.includes("READY FOR PICKUP") ||
      n.includes("PICKUP") ||
      n.includes("PAYMENT") ||
      n.includes("DELIVERY") ||
      n.includes("RE-IMAGE") ||
      n.includes("REIMAGE")
    ) {
      return false;
    }
    return n.includes("—") || n.includes(" - ") || n.includes(" – ");
  });
  if (!serviceStages.length) return false;
  return serviceStages.every((s) => {
    const st = String(s.status || "").toLowerCase();
    return st === "completed" || st === "done";
  });
}

function jobMatchesViewFilter(job, viewFilter) {
  const reloc = job.relocation_status || "at_parking";
  const statusNorm = normalizeStatus(job.status);
  // Finished driving cycles leave the Driving Jobs tab
  if (reloc === "back_to_parking") {
    return viewFilter === "all";
  }
  if (viewFilter === "active") {
    return statusNorm !== "cancelled";
  }
  if (viewFilter === "needs_action") {
    const servicesDone = servicesReadyForParkingReturn(job);
    return (
      reloc === "at_parking" ||
      (reloc === "at_workshop" && servicesDone)
    );
  }
  return statusNorm !== "cancelled" || viewFilter === "all";
}

function jobMatchesSearch(job, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    getJobLabel(job),
    getVehicleLine(job),
    job?.customers?.name,
    job?.customer_name,
    getServicesLine(job),
    job?.bays?.name,
    job?.bay,
    job?.status,
    job?.relocation_status,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

function FilterSelect({ value, onChange, icon: Icon, active, children, minWidth = 140 }) {
  return (
    <div style={{ position: "relative", flexShrink: 0, minWidth }}>
      <select
        value={value}
        onChange={onChange}
        style={{
          padding: "8px 32px 8px 28px",
          borderRadius: 6,
          border: `1px solid ${COLORS.border}`,
          background: COLORS.card,
          fontSize: "0.75rem",
          fontWeight: 500,
          color: active ? COLORS.title : COLORS.muted,
          cursor: "pointer",
          outline: "none",
          appearance: "none",
          width: "100%",
        }}
        onFocus={(e) => {
          e.currentTarget.style.borderColor = COLORS.primary;
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = COLORS.border;
        }}
      >
        {children}
      </select>
      <Icon
        style={{
          position: "absolute",
          left: 8,
          top: "50%",
          transform: "translateY(-50%)",
          color: active ? COLORS.primary : COLORS.muted,
          fontSize: 14,
          pointerEvents: "none",
        }}
      />
      <FiChevronDown
        style={{
          position: "absolute",
          right: 8,
          top: "50%",
          transform: "translateY(-50%)",
          color: COLORS.muted,
          fontSize: 12,
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

function ActionButton({ label, enabled, variant, onClick, loading }) {
  const colors =
    variant === "success"
      ? { on: COLORS.success, off: "#D1D5DB" }
      : { on: COLORS.info, off: "#D1D5DB" };

  return (
    <button
      type="button"
      disabled={!enabled || loading}
      onClick={onClick}
      style={{
        padding: "5px 8px",
        borderRadius: 6,
        border: "none",
        background: enabled ? colors.on : colors.off,
        color: "#fff",
        fontWeight: 700,
        fontSize: 10,
        cursor: enabled && !loading ? "pointer" : "not-allowed",
        whiteSpace: "nowrap",
        width: "100%",
      }}
    >
      {label}
    </button>
  );
}

export default function DrivingJobs({ embedded = false }) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [viewFilter, setViewFilter] = useState("active");
  const [relocationFilter, setRelocationFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [selectedJob, setSelectedJob] = useState(null);

  const fetchJobs = useCallback(async (silent = false, options = {}) => {
    if (document.hidden) return;
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const includeCompleted =
        options.includeCompleted ?? viewFilter === "all";
      const res = await axios.get(getApiUrl("jobs"), {
        headers: { Authorization: `Bearer ${token}` },
        params: includeCompleted ? { include_completed_driving: true } : undefined,
      });
      setJobs(res.data?.jobs || []);
      setLastUpdated(new Date());
    } catch (err) {
      console.error("DrivingJobs fetch error:", err);
      if (!silent) showError("Error", err.response?.data?.message || "Failed to load jobs");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [viewFilter]);

  useEffect(() => {
    fetchJobs(false);
  }, [fetchJobs]);

  useSilentPoll(() => fetchJobs(true), REFRESH_INTERVALS.OPERATIONAL);

  const handleRelocation = async (jobId, action) => {
    try {
      setUpdatingId(jobId);
      const token = localStorage.getItem("accessToken");
      const res = await axios.patch(
        getApiUrl(`jobs/${jobId}/relocation`),
        { action },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      showSuccess("Updated", res.data?.message || "Relocation updated");
      await fetchJobs(true);
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to update relocation");
    } finally {
      setUpdatingId(null);
    }
  };

  const counts = useMemo(() => {
    const viewEligible = jobs.filter((job) => jobMatchesViewFilter(job, viewFilter));
    return {
      atParking: viewEligible.filter((j) => (j.relocation_status || "at_parking") === "at_parking").length,
      atWorkshop: viewEligible.filter((j) => j.relocation_status === "at_workshop").length,
      backToParking: viewEligible.filter((j) => j.relocation_status === "back_to_parking").length,
      pending: viewEligible.filter((j) => {
        const n = normalizeStatus(j.status);
        return n === "pending" || n === "not_started" || !n;
      }).length,
      waiting: viewEligible.filter((j) => normalizeStatus(j.status) === "waiting").length,
      inProgress: viewEligible.filter((j) => normalizeStatus(j.status) === "in_progress").length,
      completed: viewEligible.filter((j) => normalizeStatus(j.status) === "completed").length,
      active: jobs.filter((j) => jobMatchesViewFilter(j, "active")).length,
      needsAction: jobs.filter((j) => jobMatchesViewFilter(j, "needs_action")).length,
    };
  }, [jobs, viewFilter]);

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (!jobMatchesViewFilter(job, viewFilter)) return false;

      const reloc = job.relocation_status || "at_parking";
      if (relocationFilter !== "all" && reloc !== relocationFilter) return false;

      const statusNorm = normalizeStatus(job.status) || "pending";
      if (statusFilter !== "all") {
        if (statusFilter === "pending") {
          if (statusNorm !== "pending" && statusNorm !== "not_started") return false;
        } else if (statusNorm !== statusFilter) {
          return false;
        }
      }

      if (!jobMatchesSearch(job, search)) return false;

      return timestampInDateRange(job.created_at, filterStartDate, filterEndDate);
    });
  }, [jobs, viewFilter, relocationFilter, statusFilter, search, filterStartDate, filterEndDate]);

  const hasExtraFilters =
    viewFilter !== "active" ||
    relocationFilter !== "all" ||
    statusFilter !== "all" ||
    search.trim() ||
    filterStartDate ||
    filterEndDate;

  const clearFilters = () => {
    setViewFilter("active");
    setRelocationFilter("all");
    setStatusFilter("all");
    setSearch("");
    setFilterStartDate("");
    setFilterEndDate("");
  };

  if (loading && jobs.length === 0) {
    if (embedded) {
      return (
        <div style={{ padding: 32, textAlign: "center", color: COLORS.muted, fontSize: "0.85rem" }}>
          Loading driving jobs…
        </div>
      );
    }
    return (
      <CrmSkeleton name="tier8-driving-jobs" loading layout="tier5-jobs">
        <div style={{ minHeight: "60vh" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div style={{ padding: embedded ? 0 : 12, fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {!embedded && (
      <div
        style={{
          background: COLORS.card,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 8,
          padding: "12px 16px",
          marginBottom: 12,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <FiTruck size={22} color={COLORS.primary} />
          <div>
            <h1 className="crm-page-header__title">
              Driving Jobs
            </h1>
            <p className="crm-page-header__subtitle">
              Branch vehicle relocation — parking ↔ workshop
            </p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => fetchJobs(false)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "6px 12px",
              borderRadius: 6,
              border: `1px solid ${COLORS.border}`,
              background: COLORS.card,
              cursor: "pointer",
              fontSize: 12,
            }}
          >
            <FiRefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>
      )}

      {embedded && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
          <button
            type="button"
            onClick={() => fetchJobs(false)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "6px 12px",
              borderRadius: 6,
              border: `1px solid ${COLORS.border}`,
              background: COLORS.card,
              cursor: "pointer",
              fontSize: 12,
            }}
          >
            <FiRefreshCw size={14} />
            Refresh
          </button>
        </div>
      )}

      <div
        className={`${CRM_FILTER_TOOLBAR_CLASS} ${CRM_FILTER_TOOLBAR_SINGLE_LINE}`}
        style={{
          ...CRM_FILTER_TOOLBAR_ROW,
          background: COLORS.card,
          border: `1px solid ${COLORS.border}`,
          borderRadius: 8,
          padding: "10px 12px",
          marginBottom: 10,
        }}
      >
        <div style={CRM_FILTER_TOOLBAR_SEARCH_WRAP}>
          <FiSearch
            size={14}
            style={{
              position: "absolute",
              left: 10,
              top: "50%",
              transform: "translateY(-50%)",
              color: COLORS.muted,
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            placeholder="Search by job, vehicle, customer, service..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              width: "100%",
              padding: "8px 8px 8px 32px",
              borderRadius: 6,
              border: `1px solid ${COLORS.border}`,
              background: COLORS.bg,
              fontSize: "0.75rem",
              fontWeight: 500,
              outline: "none",
              boxSizing: "border-box",
            }}
            onFocus={(e) => {
              e.currentTarget.style.borderColor = COLORS.primary;
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = COLORS.border;
            }}
          />
        </div>

        <FilterSelect
          value={viewFilter}
          onChange={(e) => setViewFilter(e.target.value)}
          icon={FiFilter}
          active={viewFilter !== "active"}
        >
          <option value="active">Active ({counts.active})</option>
          <option value="needs_action">Needs Action ({counts.needsAction})</option>
          <option value="all">All Jobs ({jobs.length})</option>
        </FilterSelect>

        <FilterSelect
          value={relocationFilter}
          onChange={(e) => setRelocationFilter(e.target.value)}
          icon={FiMapPin}
          active={relocationFilter !== "all"}
          minWidth={150}
        >
          <option value="all">All Locations</option>
          <option value="at_parking">At Parking ({counts.atParking})</option>
          <option value="at_workshop">At Workshop ({counts.atWorkshop})</option>
          <option value="back_to_parking">Back at Parking ({counts.backToParking})</option>
        </FilterSelect>

        <FilterSelect
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          icon={FiFilter}
          active={statusFilter !== "all"}
          minWidth={150}
        >
          <option value="all">All Status</option>
          <option value="pending">Not Started ({counts.pending})</option>
          <option value="waiting">Waiting ({counts.waiting})</option>
          <option value="in_progress">In Progress ({counts.inProgress})</option>
          <option value="completed">Completed ({counts.completed})</option>
        </FilterSelect>

        <div className="crm-filter-date-row" style={{ ...CRM_FILTER_DATE_ROW, gap: 8 }}>
          <span style={{ fontSize: "0.75rem", fontWeight: 600, color: COLORS.muted, whiteSpace: "nowrap" }}>
            Created
          </span>
          <div style={{ position: "relative", flexShrink: 0, minWidth: 120 }}>
            <input
              type="date"
              value={filterStartDate}
              onChange={(e) => setFilterStartDate(e.target.value)}
              title="From"
              style={crmFilterDateInputStyle({
                padding: "6px 8px 6px 28px",
                borderRadius: 6,
                border: `1px solid ${COLORS.border}`,
                fontSize: "0.75rem",
                width: "100%",
              })}
            />
            <FiCalendar
              size={14}
              style={{
                position: "absolute",
                left: 8,
                top: "50%",
                transform: "translateY(-50%)",
                opacity: 0.7,
                pointerEvents: "none",
              }}
            />
          </div>
          <div style={{ position: "relative", flexShrink: 0, minWidth: 120 }}>
            <input
              type="date"
              value={filterEndDate}
              onChange={(e) => setFilterEndDate(e.target.value)}
              title="To"
              style={crmFilterDateInputStyle({
                padding: "6px 8px 6px 28px",
                borderRadius: 6,
                border: `1px solid ${COLORS.border}`,
                fontSize: "0.75rem",
                width: "100%",
              })}
            />
            <FiCalendar
              size={14}
              style={{
                position: "absolute",
                left: 8,
                top: "50%",
                transform: "translateY(-50%)",
                opacity: 0.7,
                pointerEvents: "none",
              }}
            />
          </div>
        </div>

        {hasExtraFilters ? (
          <button
            type="button"
            onClick={clearFilters}
            style={{
              padding: "6px 12px",
              borderRadius: 6,
              border: `1px solid ${COLORS.border}`,
              background: COLORS.bg,
              color: COLORS.muted,
              fontSize: "0.75rem",
              fontWeight: 500,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 4,
              flexShrink: 0,
            }}
          >
            <FiX size={14} /> Clear
          </button>
        ) : null}
      </div>

      {lastUpdated ? (
        <div
          style={{
            fontSize: 11,
            color: COLORS.muted,
            marginBottom: 10,
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <FiMapPin size={12} />
          {filteredJobs.length} of {jobs.length} job(s) · Updated {lastUpdated.toLocaleTimeString()}
        </div>
      ) : null}

      <div style={{ ...staffTableSurface, overflow: "hidden" }}>
        <div className={TIER1_TABLE_SCROLL} style={{ ...staffTableScrollWrap, maxHeight: "calc(100vh - 280px)" }}>
          <table style={{ ...staffTableLayout, fontSize: "11px", minWidth: "980px" }}>
            <thead>
              <tr>
                <th style={staffStickyTh({ width: "11%", minWidth: "90px" })}>Job</th>
                <th style={staffStickyTh({ width: "16%", minWidth: "120px" })}>Vehicle</th>
                <th style={staffStickyTh({ width: "14%", minWidth: "100px" })}>Services</th>
                <th style={staffStickyTh({ width: "10%", minWidth: "88px" })}>Location</th>
                <th style={staffStickyTh({ width: "9%", minWidth: "72px" })}>Status</th>
                <th style={staffStickyTh({ width: "10%", minWidth: "88px" })}>To Workshop</th>
                <th style={staffStickyTh({ width: "10%", minWidth: "88px" })}>To Parking</th>
                <th style={staffStickyTh({ width: "12%", minWidth: "110px" })}>Actions</th>
                <th style={staffStickyTh({ width: "5%", minWidth: "44px" })}>Photos</th>
              </tr>
            </thead>
            <tbody>
              {filteredJobs.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    style={{
                      padding: "32px 16px",
                      textAlign: "center",
                      color: COLORS.muted,
                      fontSize: "0.85rem",
                    }}
                  >
                    No jobs match your search or filters.
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => {
                  const relocation = relocationLabel(job.relocation_status);
                  const statusStyle = statusBadgeStyle(job.status);
                  const statusNorm = normalizeStatus(job.status);
                  const isCompleted = statusNorm === "completed" || !!getCompletedAt(job);
                  const servicesDone = servicesReadyForParkingReturn(job);
                  const canMoveToWorkshop = (job.relocation_status || "at_parking") === "at_parking";
                  const canReturnToParking = job.relocation_status === "at_workshop" && servicesDone;
                  const jobLabel = getJobLabel(job);
                  const vehicleLine = getVehicleLine(job);
                  const servicesLine = getServicesLine(job);
                  const updating = updatingId === job.id;

                  return (
                    <tr
                      key={job.id}
                      onClick={() => setSelectedJob(job)}
                      style={{
                        background: COLORS.card,
                        borderBottom: `1px solid ${COLORS.border}`,
                        cursor: "pointer",
                      }}
                    >
                      <td style={{ ...staffTdFixed() }} title={jobLabel}>
                        <span
                          style={{
                            background: COLORS.primary,
                            color: "#fff",
                            padding: "3px 6px",
                            borderRadius: 4,
                            fontWeight: 700,
                            fontSize: 10,
                            display: "inline-block",
                            maxWidth: "100%",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {jobLabel}
                        </span>
                      </td>
                      <td style={{ ...staffTdFixed(), color: COLORS.body }} title={vehicleLine}>
                        {vehicleLine}
                      </td>
                      <td
                        style={{
                          ...staffTdFixed(),
                          color: COLORS.body,
                          whiteSpace: "normal",
                          lineHeight: 1.35,
                        }}
                        title={servicesLine}
                      >
                        <span
                          style={{
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }}
                        >
                          {servicesLine}
                        </span>
                      </td>
                      <td style={staffTdFixed()}>
                        <Badge text={relocation.text} bg={relocation.bg} color={relocation.color} />
                      </td>
                      <td style={staffTdFixed()}>
                        <Badge
                          text={formatJobStatusLabel(job.status || "pending")}
                          bg={statusStyle.bg}
                          color={statusStyle.color}
                        />
                      </td>
                      <td style={{ ...staffTdFixed(), color: COLORS.body }}>
                        <IntervalTimerCell
                          startIso={job.created_at ? new Date(job.created_at).toISOString() : null}
                          endIso={job.moved_to_workshop_at}
                          active={
                            !job.moved_to_workshop_at &&
                            (job.relocation_status || "at_parking") === "at_parking"
                          }
                        />
                      </td>
                      <td style={{ ...staffTdFixed(), color: COLORS.body }}>
                        <IntervalTimerCell
                          startIso={
                            getCompletedAt(job) ||
                            (servicesDone && job.moved_to_workshop_at
                              ? job.moved_to_workshop_at
                              : null)
                          }
                          endIso={job.returned_to_parking_at}
                          active={
                            servicesDone &&
                            job.relocation_status === "at_workshop" &&
                            !job.returned_to_parking_at
                          }
                        />
                      </td>
                      <td
                        style={{ ...staffTdFixed(), verticalAlign: "middle" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 100 }}>
                          <ActionButton
                            label="Move to Workshop"
                            enabled={canMoveToWorkshop}
                            variant="info"
                            loading={updating}
                            onClick={() => handleRelocation(job.id, "move_to_workshop")}
                          />
                          <ActionButton
                            label="Return to Parking"
                            enabled={canReturnToParking}
                            variant="success"
                            loading={updating}
                            onClick={() => handleRelocation(job.id, "return_to_parking")}
                          />
                        </div>
                      </td>
                      <td
                        style={{ ...staffTdFixed(), verticalAlign: "middle", textAlign: "center" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <JobMediaUpload
                          jobId={job.id}
                          tier="tier8"
                          allowedStepTypes={["entry", "exit"]}
                          iconModal
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedJob ? (
        <JobDetailsModal
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onJobUpdate={(updated) => {
            if (updated) {
              setSelectedJob(updated);
              setJobs((prev) =>
                prev.map((j) => (String(j.id) === String(updated.id) ? { ...j, ...updated } : j))
              );
            }
            fetchJobs(true);
          }}
          onJobUpdated={() => fetchJobs(true)}
        />
      ) : null}
    </div>
  );
}
