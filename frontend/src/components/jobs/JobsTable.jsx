import React from "react";
import { FiCheck, FiClock, FiAlertCircle, FiEye, FiCalendar, FiDollarSign, FiSend } from "react-icons/fi";
import { formatJobDateTimeParts, getJobTimestamp } from "../../utils/formatJobDateTime";
import CrmSkeleton from "../shared/CrmSkeleton";
import { useIsMobile } from "../../hooks/useWindowWidth";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { formatJobStatusLabel } from "../../utils/jobStageSteps";

const theme = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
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

/** Shared column tracks for header + rows (subgrid). Fixed actions width fits 3 icon buttons. */
const GRID_COLS =
  "minmax(0, 1.08fr) minmax(0, 0.72fr) minmax(0, 0.76fr) minmax(0, 0.62fr) minmax(0, 0.66fr) minmax(58px, 0.48fr) minmax(68px, 0.44fr) minmax(86px, 0.54fr) 96px";

const GRID_GAP = "6px";
const GRID_ROW_PADDING = "10px 12px";

const gridRowBase = {
  display: "grid",
  gridTemplateColumns: "subgrid",
  gridColumn: "1 / -1",
  gap: GRID_GAP,
  padding: GRID_ROW_PADDING,
  alignItems: "center",
};

const gridTableShell = {
  display: "grid",
  gridTemplateColumns: GRID_COLS,
  gap: GRID_GAP,
  minWidth: 960,
};

const normalizeJobStatus = (status) =>
  String(status || "")
    .toLowerCase()
    .replace(/\s+/g, "_")
    .trim();

const isJobCompleted = (status) => {
  const n = normalizeJobStatus(status);
  return n === "completed" || n === "done";
};

const isBillingFullyPaid = (job) => {
  if (job.billing_fully_paid === true) return true;
  if (job.has_billing && String(job.invoice_status || "").toLowerCase() === "paid") return true;
  if (job.has_billing && typeof job.balance_due === "number" && job.balance_due <= 0) return true;
  return false;
};

const canFinalizeBilling = (job) => isJobCompleted(job.status) && !isBillingFullyPaid(job);

const billingButtonTitle = (job) => {
  if (!isJobCompleted(job.status)) return "Billing available when job is completed";
  if (isBillingFullyPaid(job)) return "Billing fully paid";
  if (!job.has_billing) return "Create billing";
  return "Finalize billing";
};

const iconActionBtn = {
  padding: 0,
  width: 28,
  height: 28,
  minWidth: 28,
  border: "none",
  borderRadius: 6,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  transition: "background 0.2s",
};

const headerCell = {
  fontWeight: 700,
  color: theme.textPrimary,
  fontSize: "10px",
  textTransform: "uppercase",
  letterSpacing: "0.2px",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const bodyCell = {
  fontSize: "11px",
  color: theme.textPrimary,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const getJobCustomerEmail = (job) => job?.customer_email ?? job?.customers?.email ?? null;

export default function JobsTable({
  jobs,
  onSelectJob,
  onMarkJobDone,
  onFinalizeBilling,
  onSendJobEmail,
  locations = [],
  loading = false,
}) {
  const isMobile = useIsMobile();
  const { formatMoney } = useCompanyLocale();

  const getStatusColor = (status) => {
    if (!status) return theme.muted;
    const normalizedStatus = status.toLowerCase().replace(/\s+/g, "_").trim();
    switch (normalizedStatus) {
      case "not_started":
      case "pending":
        return "#9CA3AF";
      case "waiting":
        return "#6B7280";
      case "in_progress":
        return "#0284C7";
      case "completed":
        return "#10B981";
      case "delayed":
        return "#EF4444";
      case "ready":
        return theme.primary;
      case "cancelled":
        return "#DC2626";
      case "refunded":
        return "#7C3AED";
      default:
        return theme.muted;
    }
  };

  const formatStatusLabel = (status) => {
    const label = formatJobStatusLabel(status || "pending");
    return label.length > 12 ? `${label.slice(0, 11)}…` : label;
  };

  const isOngoingJob = (status) => {
    const n = (status && String(status).toLowerCase().replace(/\s+/g, "_").trim()) || "";
    return n !== "completed" && n !== "cancelled" && n !== "refunded";
  };

  const showHighPriorityBadge = (job) =>
    isOngoingJob(job.status) && String(job.priority || "").toLowerCase() === "high";

  const getBalanceDueAmount = (job) => {
    if (!job?.has_billing && job?.balance_due == null) return null;
    const value = Number(job.balance_due);
    return Number.isFinite(value) ? Math.max(0, value) : null;
  };

  const renderBalanceDue = (job, compact = false) => {
    const amount = getBalanceDueAmount(job);
    if (amount == null) {
      return <span style={{ color: theme.muted }}>—</span>;
    }
    const paid = amount <= 0;
    return (
      <span
        title={paid ? "No balance due" : `Balance due: ${formatMoney(amount)}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: compact ? "flex-start" : "center",
          maxWidth: "100%",
          padding: compact ? 0 : "3px 7px",
          borderRadius: compact ? 0 : 999,
          background: compact ? "transparent" : paid ? "#ECFDF3" : "#FFF7ED",
          color: paid ? theme.success : "#C2410C",
          fontSize: compact ? 11 : 10,
          fontWeight: 700,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {formatMoney(amount)}
      </span>
    );
  };

  const getLocationName = (locationId) => {
    if (!locationId) return "—";
    const location = locations.find((loc) => loc.id === locationId || loc.id === String(locationId));
    return location?.name || "—";
  };

  if (loading && jobs.length === 0) {
    return (
      <div
        style={{
          width: "100%",
          maxWidth: "100%",
          background: theme.background,
          borderRadius: 8,
          border: `1px solid ${theme.border}`,
          overflow: "hidden",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <CrmSkeleton name="jobs-table-loading" loading={true} layout="tier1-jobs">
          <div style={{ minHeight: 320, width: "100%" }} />
        </CrmSkeleton>
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div
        style={{
          padding: "40px 20px",
          textAlign: "center",
          color: theme.textSecondary,
          background: theme.background,
          borderRadius: 8,
          border: `1px solid ${theme.border}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 16,
        }}
      >
        <FiAlertCircle size={48} style={{ opacity: 0.3 }} />
        <div style={{ fontSize: 16, fontWeight: 600 }}>No jobs found</div>
        <div style={{ fontSize: 14 }}>Try adjusting your search criteria</div>
      </div>
    );
  }

  const renderSendEmailButton = (job) => {
    if (!onSendJobEmail) return null;
    const customerEmail = getJobCustomerEmail(job);
    const emailEnabled = !!customerEmail;
    return (
      <button
        type="button"
        title={emailEnabled ? "Send job status email" : "No customer email on file"}
        aria-label={emailEnabled ? "Send job status email" : "No customer email on file"}
        disabled={!emailEnabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!emailEnabled) return;
          onSendJobEmail(job);
        }}
        style={{
          ...iconActionBtn,
          background: emailEnabled ? "#3B82F6" : "#E5E7EB",
          color: emailEnabled ? theme.background : theme.muted,
          cursor: emailEnabled ? "pointer" : "not-allowed",
          opacity: emailEnabled ? 1 : 0.65,
        }}
      >
        <FiSend size={13} aria-hidden />
      </button>
    );
  };

  const renderJobActions = (job) => (
    <div
      className="jobs-mobile-card-actions"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      role="presentation"
    >
      {renderSendEmailButton(job)}
      {onFinalizeBilling &&
        (() => {
          const billingEnabled = canFinalizeBilling(job);
          return (
            <button
              type="button"
              title={billingButtonTitle(job)}
              aria-label={billingButtonTitle(job)}
              onClick={(e) => {
                e.stopPropagation();
                if (!billingEnabled) return;
                onFinalizeBilling(job);
              }}
              style={{
                ...iconActionBtn,
                background: billingEnabled ? theme.success : "#E5E7EB",
                color: billingEnabled ? theme.background : theme.muted,
                cursor: billingEnabled ? "pointer" : "not-allowed",
                opacity: billingEnabled ? 1 : 0.65,
              }}
            >
              <FiDollarSign size={14} aria-hidden />
            </button>
          );
        })()}
      {job.status === "Ready" ? (
        <button
          type="button"
          title="Mark job done"
          aria-label="Mark job done"
          onClick={(e) => {
            e.stopPropagation();
            onMarkJobDone(job.id);
          }}
          style={{
            ...iconActionBtn,
            background: theme.primary,
            color: theme.background,
          }}
        >
          <FiCheck size={14} aria-hidden />
        </button>
      ) : (
        <button
          type="button"
          title="View job"
          aria-label="View job"
          onClick={(e) => {
            e.stopPropagation();
            onSelectJob(job);
          }}
          style={{
            ...iconActionBtn,
            background: theme.primary,
            color: theme.background,
          }}
        >
          <FiEye size={14} aria-hidden />
        </button>
      )}
    </div>
  );

  const renderProgressRing = (job) => {
    const statusColor = getStatusColor(job.status);
    return (
      <div
        style={{
          width: "36px",
          height: "36px",
          borderRadius: "50%",
          background: `conic-gradient(${statusColor} ${job.progress || 0}%, ${theme.border} 0)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: "26px",
            height: "26px",
            borderRadius: "50%",
            background: theme.background,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 700,
            fontSize: "9px",
            color: statusColor,
          }}
        >
          {job.progress || 0}%
        </div>
      </div>
    );
  };

  const shellStyle = {
    width: "100%",
    maxWidth: "100%",
    background: theme.background,
    borderRadius: 8,
    border: `1px solid ${theme.border}`,
    overflow: "hidden",
    boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
  };

  const scrollStyle = {
    maxHeight: "min(58vh, 560px)",
    overflowY: "auto",
    overflowX: "hidden",
    WebkitOverflowScrolling: "touch",
  };

  if (isMobile) {
    return (
      <div style={shellStyle}>
        <div className="jobs-table-mobile-only" style={scrollStyle}>
          {jobs.map((job) => {
            const parts = formatJobDateTimeParts(getJobTimestamp(job));
            const statusColor = getStatusColor(job.status);
            return (
              <div
                key={job.id}
                className="jobs-mobile-card"
                role="button"
                tabIndex={0}
                onClick={() => onSelectJob(job)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectJob(job);
                  }
                }}
              >
                <div className="jobs-mobile-card-top">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="jobs-mobile-card-id">{job.job_id}</div>
                    {job.details && typeof job.details === "string" && !job.details.trim().startsWith("{") && (
                      <div style={{ fontSize: 11, color: theme.textSecondary, marginTop: 4 }}>{job.details}</div>
                    )}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                      {job.delays && job.delays.length > 0 && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: theme.danger,
                            color: "#fff",
                            fontSize: 10,
                            fontWeight: 700,
                          }}
                        >
                          <FiClock size={11} aria-hidden />
                          {job.delays.length} delay{job.delays.length > 1 ? "s" : ""}
                        </span>
                      )}
                      {(job.is_reimage === true ||
                        job.is_reimage === "true" ||
                        job.is_reimage === 1 ||
                        job.parent_job_id) && (
                        <span
                          style={{
                            padding: "2px 8px",
                            background: "#DBEAFE",
                            color: "#1E40AF",
                            borderRadius: 4,
                            fontSize: 9,
                            fontWeight: 700,
                          }}
                        >
                          REIMAGE
                        </span>
                      )}
                      {showHighPriorityBadge(job) && (
                        <span
                          style={{
                            padding: "2px 8px",
                            borderRadius: 6,
                            background: "#FEF2F2",
                            color: "#B91C1C",
                            fontWeight: 700,
                            fontSize: 9,
                          }}
                        >
                          PRIORITY
                        </span>
                      )}
                    </div>
                  </div>
                  {renderJobActions(job)}
                </div>
                <div className="jobs-mobile-card-meta">
                  <div>
                    <strong style={{ color: theme.textPrimary }}>Customer:</strong> {job.customer_name || "—"}
                  </div>
                  <div>
                    <strong style={{ color: theme.textPrimary }}>Vehicle:</strong> {job.vehicle || "—"}
                  </div>
                  <div>
                    <strong style={{ color: theme.textPrimary }}>Location:</strong> {getLocationName(job.location_id)}
                  </div>
                  <div>
                    <strong style={{ color: theme.textPrimary }}>Balance Due:</strong> {renderBalanceDue(job, true)}
                  </div>
                  {parts && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <FiCalendar size={12} style={{ opacity: 0.7 }} aria-hidden />
                      <span>{parts.dateLine}</span>
                      <span style={{ color: theme.textSecondary }}>{parts.timeLine}</span>
                    </div>
                  )}
                </div>
                <div className="jobs-mobile-card-row" style={{ marginTop: 10 }}>
                  {renderProgressRing(job)}
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 10,
                      background: `${statusColor}15`,
                      color: statusColor,
                      fontWeight: 600,
                      fontSize: 11,
                      border: `1px solid ${statusColor}30`,
                    }}
                  >
                    {formatStatusLabel(job.status)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div style={shellStyle}>
      <div className={`jobs-table-desktop-only ${TIER1_TABLE_SCROLL}`} style={{ ...scrollStyle, overflowX: "auto" }}>
        <div style={gridTableShell}>
          <div
            style={{
              ...gridRowBase,
              background: "#F9FAFB",
              borderBottom: `2px solid ${theme.border}`,
              position: "sticky",
              top: 0,
              zIndex: 2,
              boxShadow: "0 1px 0 #E5E5E5",
            }}
          >
            <div style={headerCell}>Job details</div>
            <div style={headerCell}>Customer</div>
            <div style={headerCell}>Vehicle</div>
            <div style={headerCell}>Location</div>
            <div style={headerCell}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <FiCalendar size={11} style={{ opacity: 0.75, flexShrink: 0 }} aria-hidden />
                Created
              </span>
            </div>
            <div style={{ ...headerCell, textAlign: "center" }}>Progress</div>
            <div style={{ ...headerCell, textAlign: "center" }}>Status</div>
            <div style={{ ...headerCell, textAlign: "center" }}>Balance Due</div>
            <div style={{ ...headerCell, textAlign: "right" }}>Actions</div>
          </div>

          {jobs.map((job) => (
            <div
              key={job.id}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectJob(job);
                }
              }}
              style={{
                ...gridRowBase,
                borderBottom: `1px solid ${theme.border}`,
                cursor: "pointer",
                transition: "background 0.15s ease",
                position: "relative",
                backgroundColor: theme.background,
                minHeight: "52px",
              }}
              onClick={() => onSelectJob(job)}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = "#FFF7ED";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = theme.background;
              }}
            >
            <div style={{ ...bodyCell, fontWeight: 600 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  flexWrap: "wrap",
                  marginBottom: job.details ? 4 : 0,
                }}
              >
                <span style={{ fontWeight: 700, fontSize: "12px", color: theme.textPrimary }}>{job.job_id}</span>
                {job.delays && job.delays.length > 0 && (
                  <span
                    title={`${job.delays.length} delay(s)`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4,
                      minWidth: 28,
                      height: 22,
                      padding: "0 7px 0 6px",
                      borderRadius: 999,
                      background: theme.danger,
                      color: "#fff",
                      fontSize: "10px",
                      fontWeight: 700,
                      flexShrink: 0,
                      lineHeight: 1,
                    }}
                    aria-label={`${job.delays.length} delays`}
                  >
                    <FiClock size={11} strokeWidth={2.5} aria-hidden />
                    {job.delays.length}
                  </span>
                )}
                {(job.is_reimage === true ||
                  job.is_reimage === "true" ||
                  job.is_reimage === 1 ||
                  job.is_reimage === "t" ||
                  job.parent_job_id) && (
                  <span
                    style={{
                      padding: "1px 6px",
                      background: "#DBEAFE",
                      color: "#1E40AF",
                      borderRadius: 4,
                      fontSize: "9px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Reimage
                  </span>
                )}
                {(job.is_refunded === true ||
                  job.is_refunded === "true" ||
                  job.is_refunded === 1 ||
                  job.is_refunded === "t") && (
                  <span
                    style={{
                      padding: "1px 6px",
                      background: "#FEE2E2",
                      color: "#991B1B",
                      borderRadius: 4,
                      fontSize: "9px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Refunded
                  </span>
                )}
              </div>
              {job.details &&
                (() => {
                  let detailsObj = null;
                  try {
                    if (typeof job.details === "string") {
                      detailsObj = JSON.parse(job.details);
                    } else if (typeof job.details === "object") {
                      detailsObj = job.details;
                    }
                  } catch {
                    detailsObj = null;
                  }

                  if (detailsObj && typeof detailsObj === "object") {
                    const parts = [];
                    if (detailsObj.completed_at) {
                      try {
                        const completedDate = new Date(detailsObj.completed_at);
                        parts.push(
                          `Done: ${completedDate.toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}`
                        );
                      } catch {
                        /* ignore */
                      }
                    }
                    if (detailsObj.job_creation_to_start_minutes != null) {
                      const waitM = Number(detailsObj.job_creation_to_start_minutes);
                      if (Number.isFinite(waitM) && waitM >= 0) {
                        const wh = Math.floor(waitM / 60);
                        const wm = waitM % 60;
                        parts.push(`Wait ${wh > 0 ? `${wh}h ${wm}m` : `${wm}m`}`);
                      }
                    }
                    if (detailsObj.total_duration_minutes != null) {
                      const h = Math.floor(detailsObj.total_duration_minutes / 60);
                      const m = detailsObj.total_duration_minutes % 60;
                      parts.push(h > 0 ? `${h}h ${m}m` : `${m}m`);
                    }
                    const bufM = Number(detailsObj.buffer_time_minutes);
                    if (Number.isFinite(bufM) && bufM > 0) {
                      const bh = Math.floor(bufM / 60);
                      const bm = bufM % 60;
                      parts.push(`Buffer ${bh > 0 ? `${bh}h ${bm}m` : `${bm}m`}`);
                    }
                    if (parts.length > 0) {
                      return (
                        <div
                          title={parts.join(" · ")}
                          style={{
                            color: theme.textSecondary,
                            fontSize: "10px",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            lineHeight: 1.35,
                          }}
                        >
                          {parts.join(" · ")}
                        </div>
                      );
                    }
                  }

                  if (typeof job.details === "string" && !job.details.trim().startsWith("{")) {
                    return (
                      <div
                        title={job.details}
                        style={{
                          color: theme.textSecondary,
                          fontSize: "10px",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {job.details}
                      </div>
                    );
                  }
                  return null;
                })()}
            </div>

            <div style={{ ...bodyCell, fontWeight: 500, fontSize: "12px" }} title={job.customer_name}>
              {job.customer_name}
            </div>

            <div style={bodyCell}>
              <span
                title={job.vehicle}
                style={{
                  padding: "3px 6px",
                  background: theme.chipBackground,
                  border: `1px solid ${theme.border}`,
                  borderRadius: 4,
                  fontSize: "10px",
                  fontWeight: 600,
                  display: "inline-block",
                  maxWidth: "100%",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  verticalAlign: "middle",
                }}
              >
                {job.vehicle}
              </span>
            </div>

            <div style={{ ...bodyCell, fontSize: "11px", fontWeight: 500 }} title={getLocationName(job.location_id)}>
              {getLocationName(job.location_id)}
            </div>

            <div style={{ ...bodyCell, minWidth: 0, lineHeight: 1.3 }}>
              {(() => {
                const parts = formatJobDateTimeParts(getJobTimestamp(job));
                if (!parts) {
                  return (
                    <span style={{ color: theme.muted, fontSize: "11px" }} title="No creation time">
                      —
                    </span>
                  );
                }
                return (
                  <div
                    title={parts.fullTitle}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 2,
                      padding: "4px 8px",
                      borderRadius: 6,
                      background: "#F9FAFB",
                      border: `1px solid ${theme.border}`,
                      maxWidth: "100%",
                    }}
                  >
                    <span style={{ fontWeight: 700, fontSize: "10px", color: theme.textPrimary, letterSpacing: "0.01em" }}>
                      {parts.dateLine}
                    </span>
                    <span
                      style={{
                        fontSize: "10px",
                        color: theme.textSecondary,
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 600,
                      }}
                    >
                      {parts.timeLine}
                    </span>
                  </div>
                );
              })()}
            </div>

            <div style={{ display: "flex", justifyContent: "center", minWidth: 0 }}>
              {(() => {
                const statusColor = getStatusColor(job.status);
                return (
                  <div
                    style={{
                      width: "30px",
                      height: "30px",
                      borderRadius: "50%",
                      background: `conic-gradient(${statusColor} ${job.progress || 0}%, ${theme.border} 0)`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      position: "relative",
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{
                        width: "22px",
                        height: "22px",
                        borderRadius: "50%",
                        background: theme.background,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: "8px",
                        color: statusColor,
                      }}
                    >
                      {job.progress || 0}%
                    </div>
                  </div>
                );
              })()}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 4,
                minWidth: 0,
              }}
            >
              <span
                title={job.status || ""}
                style={{
                  padding: "3px 6px",
                  borderRadius: 10,
                  background: `${getStatusColor(job.status)}15`,
                  color: getStatusColor(job.status),
                  fontWeight: 600,
                  fontSize: "9px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 3,
                  maxWidth: "100%",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  border: `1px solid ${getStatusColor(job.status)}30`,
                }}
              >
                <span
                  style={{
                    width: 4,
                    height: 4,
                    borderRadius: "50%",
                    background: getStatusColor(job.status),
                    flexShrink: 0,
                  }}
                />
                {formatStatusLabel(job.status)}
              </span>
              {showHighPriorityBadge(job) && (
                <span
                  title="High priority job"
                  style={{
                    padding: "2px 6px",
                    borderRadius: 6,
                    background: "#FEF2F2",
                    color: "#B91C1C",
                    fontWeight: 700,
                    fontSize: "8px",
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    border: "1px solid #FECACA",
                    flexShrink: 0,
                  }}
                >
                  Priority
                </span>
              )}
            </div>

            <div
              style={{
                ...bodyCell,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                minWidth: 0,
              }}
            >
              {renderBalanceDue(job)}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                alignItems: "center",
                minWidth: 0,
                gap: 6,
                flexWrap: "nowrap",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderSendEmailButton(job)}
              {onFinalizeBilling &&
                (() => {
                  const billingEnabled = canFinalizeBilling(job);
                  return (
                <button
                  type="button"
                  title={billingButtonTitle(job)}
                  aria-label={billingButtonTitle(job)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!billingEnabled) return;
                    onFinalizeBilling(job);
                  }}
                  style={{
                    ...iconActionBtn,
                    background: billingEnabled ? theme.success : "#E5E7EB",
                    color: billingEnabled ? theme.background : theme.muted,
                    cursor: billingEnabled ? "pointer" : "not-allowed",
                    opacity: billingEnabled ? 1 : 0.65,
                  }}
                  onMouseEnter={(e) => {
                    if (!billingEnabled) return;
                    e.currentTarget.style.background = "#059669";
                  }}
                  onMouseLeave={(e) => {
                    if (!billingEnabled) return;
                    e.currentTarget.style.background = theme.success;
                  }}
                >
                  <FiDollarSign size={14} aria-hidden />
                </button>
                  );
                })()}
              {job.status === "Ready" ? (
                <button
                  type="button"
                  title="Mark job done"
                  aria-label="Mark job done"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkJobDone(job.id);
                  }}
                  style={{
                    ...iconActionBtn,
                    background: theme.primary,
                    color: theme.background,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = theme.primaryHover;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = theme.primary;
                  }}
                >
                  <FiCheck size={14} aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  title="View job"
                  aria-label="View job"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectJob(job);
                  }}
                  style={{
                    ...iconActionBtn,
                    background: theme.primary,
                    color: theme.background,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = theme.primaryHover;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = theme.primary;
                  }}
                >
                  <FiEye size={14} aria-hidden />
                </button>
              )}
            </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
