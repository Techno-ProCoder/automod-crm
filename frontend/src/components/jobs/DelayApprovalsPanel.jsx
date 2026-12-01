import React, { useCallback, useEffect, useState } from "react";
import { FiAlertCircle, FiClock, FiRefreshCw, FiUser } from "react-icons/fi";
import { jobsAPI } from "../../services/api";
import { showError } from "../shared/NotificationContainer";

/**
 * Tier 1–3 jobs page: list of delay reports awaiting approval.
 */
export default function DelayApprovalsPanel({
  theme,
  onOpenJob,
  /** Called after successful review so parent can refresh counts */
  onChanged,
}) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await jobsAPI.getPendingDelayApprovals();
      setRows(res.delay_requests || []);
    } catch (e) {
      const msg = e?.response?.data?.error || e?.message || "Failed to load delay approvals";
      setError(msg);
      showError("Delay approvals", msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const card = {
    background: theme?.cards || theme?.surface || "#F9FAFB",
    border: `1px solid ${theme?.border || "#E5E5E5"}`,
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
  };

  if (loading) {
    return (
      <div style={{ padding: 24, textAlign: "center", color: theme?.textSecondary || "#64748b", fontSize: 14 }}>
        Loading pending delay approvals…
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: 16 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: 12,
            borderRadius: 8,
            background: `${theme?.error || "#ef4444"}12`,
            color: theme?.error || "#b91c1c",
            fontSize: 13,
          }}
        >
          <FiAlertCircle size={18} />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={load}
          style={{
            marginTop: 12,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 14px",
            borderRadius: 6,
            border: `1px solid ${theme?.border || "#E5E5E5"}`,
            background: "#fff",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 12,
          }}
        >
          <FiRefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  if (!rows.length) {
    return (
      <div
        style={{
          padding: 32,
          textAlign: "center",
          color: theme?.textSecondary || "#64748b",
          fontSize: 14,
          border: `1px dashed ${theme?.border || "#E5E5E5"}`,
          borderRadius: 8,
          background: theme?.cards || "#fafafa",
        }}
      >
        No delay reports waiting for approval.
      </div>
    );
  }

  return (
    <div style={{ width: "100%", maxWidth: "100%", minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
        <button
          type="button"
          onClick={load}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 12px",
            borderRadius: 6,
            border: `1px solid ${theme?.border || "#E5E5E5"}`,
            background: "#fff",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 12,
            color: theme?.textSecondary || "#475569",
          }}
        >
          <FiRefreshCw size={14} /> Refresh
        </button>
      </div>
      {rows.map((r) => (
        <div key={r.id} style={card}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: theme?.textPrimary || "#0f172a" }}>
                {r.job_code || `Job #${r.job_id}`}
              </div>
              <div style={{ fontSize: 12, color: theme?.textSecondary || "#64748b", marginTop: 2 }}>
                {r.vehicle || "—"}
                {r.customer_name ? ` · ${r.customer_name}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenJob?.(r.job_id, r.id)}
              style={{
                alignSelf: "flex-start",
                padding: "8px 14px",
                borderRadius: 6,
                border: "none",
                background: theme?.primary || "#FF7A00",
                color: "#fff",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              Open job
            </button>
          </div>
          <div style={{ fontSize: 12, color: theme?.textSecondary || "#475569", marginBottom: 6 }}>
            <strong>Step:</strong> {r.step_name || "—"}
            {r.stage_index != null ? ` (stage ${r.stage_index + 1})` : ""}
          </div>
          <div style={{ fontSize: 13, color: theme?.textPrimary || "#1e293b", marginBottom: 8, lineHeight: 1.45 }}>
            <strong>Reason:</strong> {r.reason || "—"}
          </div>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              fontSize: 11,
              color: theme?.textSecondary || "#64748b",
              alignItems: "center",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <FiClock size={12} />
              {r.reported_at ? new Date(r.reported_at).toLocaleString() : "—"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <FiUser size={12} />
              Reported by: {r.reporter_name || `User #${r.reported_by}`}
            </span>
            {r.minutes != null ? <span>+{r.minutes} min recorded</span> : null}
          </div>
        </div>
      ))}
    </div>
  );
}
