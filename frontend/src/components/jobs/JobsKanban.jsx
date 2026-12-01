import React from "react";
import { FiClock, FiAlertCircle, FiCalendar } from "react-icons/fi";
import { formatJobDateTimeParts, getJobTimestamp } from "../../utils/formatJobDateTime";
import { normalizeJobStatus } from "../../utils/jobStageSteps";

const theme = {
  primary: "#00aaff",
  success: "#10b981",
  warning: "#f59e0b",
  danger: "#ef4444",
  muted: "#6b7280",
};

const KANBAN_COLUMNS = [
  { key: "not_started", label: "Not Started" },
  { key: "waiting", label: "Waiting" },
  { key: "in_progress", label: "In Progress" },
  { key: "ready", label: "Ready" },
  { key: "delayed", label: "Delayed" },
];

export default function JobsKanban({ jobs, onSelectJob }) {
  const getStatusColor = (statusKey) => {
    switch (statusKey) {
      case "ready": return theme.success;
      case "in_progress": return theme.warning;
      case "waiting": return "#64748B";
      case "not_started": return theme.muted;
      case "delayed": return theme.danger;
      case "cancelled": return "#DC2626";
      case "refunded": return "#7C3AED";
      default: return theme.muted;
    }
  };

  const jobsByStatus = {};
  KANBAN_COLUMNS.forEach(({ key }) => {
    jobsByStatus[key] = jobs.filter((job) => {
      const n = normalizeJobStatus(job.status);
      if (key === "not_started") return n === "not_started" || n === "pending" || !n;
      return n === key;
    });
  });

  const getProgressColor = (progress) => {
    if (progress >= 75) return theme.success;
    if (progress >= 50) return theme.warning;
    return theme.muted;
  };

  return (
    <div className="jobs-kanban-grid">
      {KANBAN_COLUMNS.map(({ key, label }) => (
        <div
          key={key}
          style={{
            background: "#ffffff",
            borderRadius: 16,
            border: "2px solid #f1f5f9",
            overflow: "hidden",
            boxShadow: "0 4px 6px rgba(0,0,0,0.05)",
            transition: "all 0.3s"
          }}
        >
          <div
            style={{
              padding: "20px 24px",
              background: `linear-gradient(135deg, ${getStatusColor(key)}15, ${getStatusColor(key)}05)`,
              borderBottom: `3px solid ${getStatusColor(key)}30`,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center"
            }}
          >
            <div style={{ 
              fontWeight: 700, 
              color: "#1f2937",
              fontSize: 16,
              display: "flex",
              alignItems: "center",
              gap: 8
            }}>
              <div style={{
                width: 12,
                height: 12,
                borderRadius: "50%",
                background: getStatusColor(key)
              }} />
              {label}
            </div>
            <div style={{ 
              padding: "6px 14px", 
              borderRadius: 20, 
              background: getStatusColor(key),
              color: "#fff",
              fontSize: 13,
              fontWeight: 700,
              boxShadow: `0 2px 4px ${getStatusColor(key)}40`
            }}>
              {jobsByStatus[key].length}
            </div>
          </div>

          <div style={{ padding: 16, minHeight: 150, maxHeight: 600, overflowY: "auto" }}>
            {jobsByStatus[key].length === 0 ? (
              <div style={{ 
                padding: 32, 
                textAlign: "center", 
                color: "#9ca3af",
                fontSize: 14,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 8
              }}>
                <FiAlertCircle size={32} style={{ opacity: 0.3 }} />
                <div>No jobs in {label}</div>
              </div>
            ) : (
              jobsByStatus[key].map((job) => (
                <div
                  key={job.id}
                  onClick={() => onSelectJob(job)}
                  style={{
                    background: "#ffffff",
                    padding: 18,
                    borderRadius: 12,
                    border: "2px solid #f1f5f9",
                    marginBottom: 12,
                    cursor: "pointer",
                    transition: "all 0.3s",
                    boxShadow: "0 2px 4px rgba(0,0,0,0.04)",
                    position: "relative",
                    overflow: "hidden"
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = theme.primary;
                    e.currentTarget.style.boxShadow = `0 8px 16px ${theme.primary}20`;
                    e.currentTarget.style.transform = "translateY(-2px)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = "#f1f5f9";
                    e.currentTarget.style.boxShadow = "0 2px 4px rgba(0,0,0,0.04)";
                    e.currentTarget.style.transform = "translateY(0)";
                  }}
                >
                  {/* Status indicator bar */}
                  <div style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    height: 4,
                    background: getStatusColor(key)
                  }} />

                  {/* Header */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12, marginTop: 4 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, color: "#1f2937" }}>
                      {job.job_id}
                    </div>
                    <div style={{ 
                      padding: "4px 10px", 
                      borderRadius: 8, 
                      background: `${theme.primary}15`,
                      color: theme.primary,
                      fontSize: 12,
                      fontWeight: 600
                    }}>
                      Bay {job.bay}
                    </div>
                  </div>

                  {/* Customer Info */}
                  <div style={{ 
                    color: "#374151", 
                    fontSize: 14, 
                    marginBottom: 6,
                    fontWeight: 600
                  }}>
                    {job.customer_name}
                  </div>

                  {/* Vehicle Info */}
                  <div style={{ 
                    color: "#6b7280", 
                    fontSize: 13, 
                    marginBottom: 10,
                    display: "flex",
                    alignItems: "center",
                    gap: 6
                  }}>
                    <span style={{
                      padding: "2px 8px",
                      background: "#f3f4f6",
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 500
                    }}>
                      {job.vehicle}
                    </span>
                  </div>

                  {(() => {
                    const parts = formatJobDateTimeParts(getJobTimestamp(job));
                    if (!parts) return null;
                    return (
                      <div
                        title={parts.fullTitle}
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 8,
                          marginBottom: 12,
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        <FiCalendar size={14} style={{ color: theme.primary, marginTop: 2, flexShrink: 0 }} aria-hidden />
                        <div style={{ minWidth: 0, lineHeight: 1.35 }}>
                          <div style={{ fontWeight: 700, fontSize: 11, color: "#1f2937" }}>{parts.dateLine}</div>
                          <div style={{ fontSize: 11, color: "#64748b", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                            {parts.timeLine}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Progress and Delays */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
                    {/* Progress Circle */}
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ 
                        width: 40, 
                        height: 40, 
                        borderRadius: "50%", 
                        background: `conic-gradient(${getProgressColor(job.progress || 0)} ${job.progress || 0}%, #e5e7eb 0)`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        position: "relative",
                        boxShadow: "0 2px 4px rgba(0,0,0,0.1)"
                      }}>
                        <div style={{ 
                          width: 32, 
                          height: 32, 
                          borderRadius: "50%", 
                          background: "#fff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 700,
                          fontSize: 10,
                          color: getProgressColor(job.progress || 0)
                        }}>
                          {job.progress || 0}%
                        </div>
                      </div>
                      <div style={{ fontSize: 12, color: "#6b7280" }}>
                        Progress
                      </div>
                    </div>

                    {/* Delays Indicator */}
                    {job.delays && job.delays.length > 0 && (
                      <div style={{ 
                        display: "flex", 
                        alignItems: "center", 
                        gap: 6,
                        color: theme.danger,
                        fontSize: 12,
                        fontWeight: 600,
                        padding: "4px 10px",
                        background: `${theme.danger}15`,
                        borderRadius: 8
                      }}>
                        <FiClock size={14} />
                        {job.delays.length} delay{job.delays.length > 1 ? 's' : ''}
                      </div>
                    )}
                  </div>

                  {/* Services Count */}
                  {job.services && job.services.length > 0 && (
                    <div style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: "1px solid #f3f4f6",
                      fontSize: 11,
                      color: "#6b7280",
                      display: "flex",
                      alignItems: "center",
                      gap: 6
                    }}>
                      <span style={{
                        padding: "2px 6px",
                        background: "#f3f4f6",
                        borderRadius: 4,
                        fontWeight: 600
                      }}>
                        {job.services.length}
                      </span>
                      service{job.services.length > 1 ? 's' : ''}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

