import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  FiCalendar,
  FiClock,
  FiFileText,
  FiSun,
  FiMoon,
  FiUserX,
  FiBriefcase,
  FiTrash2,
  FiRefreshCw,
} from "react-icons/fi";
import { showSuccess, showError } from "../shared/NotificationContainer";
import {
  todayLocalDateStr,
  localDayToUtcBoundsISO,
  nowLocalTimeString,
} from "../../utils/attendanceLocalDay";
import { getApiUrl } from "../../utils/apiPrefix";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../shared/TablePagination";

const COLORS = {
  primary: "#FF7A00",
  primarySoft: "#FFF5EB",
  border: "#E5E5E5",
  text: "#1A1A1A",
  muted: "#6B7280",
  card: "#FFFFFF",
  bg: "#F9F9F9",
  success: "#16A34A",
  successBg: "#DCFCE7",
  warning: "#D97706",
  warningBg: "#FEF3C7",
  error: "#DC2626",
  errorBg: "#FEE2E2",
  info: "#2563EB",
  infoBg: "#DBEAFE",
  purple: "#7C3AED",
  purpleBg: "#EDE9FE",
};

function formatLeaveDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function portionLabel(logs, status) {
  const portion = logs?.day_portion;
  if (portion === "first_half") return "First Half";
  if (portion === "second_half") return "Second Half";
  if (status === "half_day") return "Half Day";
  return "Full Day";
}

function categoryLabel(logs, status) {
  if (logs?.leave_category === "absentee") return "Absentee";
  if (logs?.leave_category === "leave") return "Leave";
  if (status === "absent") return "Absentee";
  if (status === "half_day") return "Half Day";
  if (status === "on_leave") return "Leave";
  return status || "—";
}

function statusMeta(record) {
  const conf = record.confirmation_status || "approved";
  if (conf === "pending") return { label: "Pending", bg: COLORS.warningBg, color: COLORS.warning };
  if (conf === "rejected") return { label: "Rejected", bg: COLORS.errorBg, color: COLORS.error };
  return { label: "Approved", bg: COLORS.successBg, color: COLORS.success };
}

/**
 * Self-service Leaves & Absentees tab for all attendance pages.
 * @param {{ tierPath?: string, embedded?: boolean }} props
 *   tierPath — e.g. "tier4"; if omitted, uses getApiUrl based on current route
 */
export default function LeaveAbsenteeTab({ tierPath, embedded = false }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);

  const [date, setDate] = useState(todayLocalDateStr());
  const [category, setCategory] = useState("leave");
  const [duration, setDuration] = useState("full");
  const [halfPortion, setHalfPortion] = useState("first_half");
  const [notes, setNotes] = useState("");
  const [historyPage, setHistoryPage] = useState(1);

  const apiBase = useMemo(() => {
    if (tierPath) {
      const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
      return `${API_URL}/${tierPath}/attendance`;
    }
    return getApiUrl("attendance").replace(/\/$/, "");
  }, [tierPath]);

  const fetchRecords = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const { data } = await axios.get(`${apiBase}/leave`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (data.success) setRecords(data.records || []);
    } catch (err) {
      console.error("fetch leave records:", err);
      if (!silent) showError("Error", err.response?.data?.message || "Failed to load leave records");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    fetchRecords(false);
  }, [fetchRecords]);

  // Keep leave status in sync after manager approve/reject without a full page change
  useEffect(() => {
    const POLL_MS = 10000;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchRecords(true);
    }, POLL_MS);
    const onVisible = () => {
      if (typeof document !== "undefined" && !document.hidden) fetchRecords(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchRecords]);

  const resetForm = () => {
    setDate(todayLocalDateStr());
    setCategory("leave");
    setDuration("full");
    setHalfPortion("first_half");
    setNotes("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!date) {
      showError("Validation", "Please select a date");
      return;
    }
    if ((notes || "").trim().length < 3) {
      showError("Validation", "Please enter a brief reason (at least 3 characters)");
      return;
    }
    if (duration === "half" && !halfPortion) {
      showError("Validation", "Please select First Half or Second Half");
      return;
    }

    try {
      setSubmitting(true);
      const token = localStorage.getItem("accessToken");
      const bounds = localDayToUtcBoundsISO(date);
      const payload = {
        date,
        category,
        duration,
        half_portion: duration === "half" ? halfPortion : undefined,
        notes: notes.trim(),
        local_time: nowLocalTimeString(),
        day_start: bounds?.start,
        day_end: bounds?.end,
      };
      const { data } = await axios.post(`${apiBase}/leave`, payload, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (data.success) {
        showSuccess("Success", data.message || "Leave marked successfully");
        resetForm();
        fetchRecords(true);
      }
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to mark leave");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id) => {
    if (!window.confirm("Cancel this leave/absentee record?")) return;
    try {
      setCancellingId(id);
      const token = localStorage.getItem("accessToken");
      const { data } = await axios.delete(`${apiBase}/leave/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (data.success) {
        showSuccess("Cancelled", data.message || "Leave cancelled");
        fetchRecords(true);
      }
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to cancel");
    } finally {
      setCancellingId(null);
    }
  };

  const stats = useMemo(() => {
    const active = records.filter((r) => r.confirmation_status !== "rejected");
    return {
      total: active.length,
      leave: active.filter(
        (r) => r.logs?.leave_category === "leave" || r.status === "on_leave"
      ).length,
      absentee: active.filter(
        (r) => r.logs?.leave_category === "absentee" || (r.status === "absent" && r.logs?.leave_request)
      ).length,
      half: active.filter((r) => r.status === "half_day" || r.logs?.day_portion?.includes("half")).length,
      pending: active.filter((r) => r.confirmation_status === "pending").length,
    };
  }, [records]);

  const hasLeaveForSelectedDate = useMemo(() => {
    if (!date) return false;
    return records.some((r) => {
      if (r.confirmation_status === "rejected") return false;
      if (!r.in_time) return false;
      const d = new Date(r.in_time);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return day === date;
    });
  }, [records, date]);

  const {
    slice: pagedHistory,
    total: historyTotal,
    safePage: safeHistoryPage,
  } = usePagedSlice(records, historyPage, STAFF_TABLE_PAGE_SIZE);

  useEffect(() => {
    setHistoryPage(1);
  }, [records.length]);

  return (
    <div style={{ ...styles.wrap, ...(embedded ? { padding: 0 } : {}) }}>
      {/* Intro */}
      <div style={styles.introCard}>
        <div style={styles.introIcon}>
          <FiCalendar size={18} color={COLORS.primary} />
        </div>
        <div>
          <h2 style={styles.introTitle}>Leaves & Absentees</h2>
          <p style={styles.introText}>
            Mark your full-day or half-day leave or absentee. Half-day requests require First Half or Second Half.
          </p>
        </div>
      </div>

      {/* Stats */}
      <div style={styles.statsRow}>
        {[
          { label: "Total", value: stats.total, color: COLORS.text },
          { label: "Leave", value: stats.leave, color: COLORS.info },
          { label: "Absentee", value: stats.absentee, color: COLORS.error },
          { label: "Half Day", value: stats.half, color: COLORS.purple },
          { label: "Pending", value: stats.pending, color: COLORS.warning },
        ].map((s) => (
          <div key={s.label} style={styles.statChip}>
            <span style={{ ...styles.statValue, color: s.color }}>{s.value}</span>
            <span style={styles.statLabel}>{s.label}</span>
          </div>
        ))}
      </div>

      <div style={styles.grid} className="leave-absentee-grid">
        {/* Form */}
        <form onSubmit={handleSubmit} style={styles.formCard}>
          <div style={styles.sectionHead}>
            <FiFileText size={14} color={COLORS.primary} />
            <span>Mark leave / absentee</span>
          </div>

          <label style={styles.label}>
            Date
            <input
              type="date"
              value={date}
              min={todayLocalDateStr()}
              onChange={(e) => setDate(e.target.value)}
              style={styles.input}
              required
            />
          </label>

          <div style={styles.fieldBlock}>
            <span style={styles.labelText}>Type</span>
            <div style={styles.optionRow}>
              <button
                type="button"
                onClick={() => setCategory("leave")}
                style={{
                  ...styles.optionBtn,
                  ...(category === "leave" ? styles.optionBtnActive : {}),
                }}
              >
                <FiBriefcase size={14} />
                Leave
              </button>
              <button
                type="button"
                onClick={() => setCategory("absentee")}
                style={{
                  ...styles.optionBtn,
                  ...(category === "absentee" ? styles.optionBtnActiveAbsentee : {}),
                }}
              >
                <FiUserX size={14} />
                Absentee
              </button>
            </div>
          </div>

          <div style={styles.fieldBlock}>
            <span style={styles.labelText}>Duration</span>
            <div style={styles.optionRow}>
              <button
                type="button"
                onClick={() => setDuration("full")}
                style={{
                  ...styles.optionBtn,
                  ...(duration === "full" ? styles.optionBtnActive : {}),
                }}
              >
                <FiCalendar size={14} />
                Full Day
              </button>
              <button
                type="button"
                onClick={() => setDuration("half")}
                style={{
                  ...styles.optionBtn,
                  ...(duration === "half" ? styles.optionBtnActive : {}),
                }}
              >
                <FiClock size={14} />
                Half Day
              </button>
            </div>
          </div>

          {duration === "half" && (
            <div style={styles.fieldBlock}>
              <span style={styles.labelText}>Half portion</span>
              <div style={styles.optionRow}>
                <button
                  type="button"
                  onClick={() => setHalfPortion("first_half")}
                  style={{
                    ...styles.optionBtn,
                    ...(halfPortion === "first_half" ? styles.optionBtnActiveHalf : {}),
                  }}
                >
                  <FiSun size={14} />
                  First Half
                </button>
                <button
                  type="button"
                  onClick={() => setHalfPortion("second_half")}
                  style={{
                    ...styles.optionBtn,
                    ...(halfPortion === "second_half" ? styles.optionBtnActiveHalf : {}),
                  }}
                >
                  <FiMoon size={14} />
                  Second Half
                </button>
              </div>
            </div>
          )}

          <label style={styles.label}>
            Reason
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Brief reason for leave or absentee…"
              rows={3}
              style={{ ...styles.input, ...styles.textarea }}
              required
              maxLength={500}
            />
            <span style={styles.hint}>{notes.trim().length}/500</span>
          </label>

          {hasLeaveForSelectedDate ? (
            <div style={{ fontSize: 12, color: COLORS.warning, fontWeight: 600, marginBottom: 8 }}>
              You already have a leave/absentee for this date.
            </div>
          ) : null}
          <button
            type="submit"
            disabled={submitting || hasLeaveForSelectedDate}
            style={{
              ...styles.submitBtn,
              ...(hasLeaveForSelectedDate
                ? { background: "#9CA3AF", cursor: "not-allowed", opacity: 0.75 }
                : {}),
            }}
          >
            {submitting ? "Submitting…" : "Submit request"}
          </button>
        </form>

        {/* History */}
        <div style={styles.listCard}>
          <div style={styles.listHead}>
            <div style={styles.sectionHead}>
              <FiCalendar size={14} color={COLORS.primary} />
              <span>Your leave history</span>
            </div>
            <button
              type="button"
              onClick={() => fetchRecords(false)}
              style={styles.refreshBtn}
              title="Refresh"
            >
              <FiRefreshCw size={13} />
            </button>
          </div>

          {loading ? (
            <div style={styles.empty}>Loading…</div>
          ) : historyTotal === 0 ? (
            <div style={styles.empty}>
              No leave or absentee records yet. Submit a request using the form.
            </div>
          ) : (
            <>
            <div style={styles.list}>
              {pagedHistory.map((r) => {
                const meta = statusMeta(r);
                const canCancel =
                  r.confirmation_status !== "rejected" &&
                  (r.confirmation_status === "pending" ||
                    (r.in_time && (() => {
                      const d = new Date(r.in_time);
                      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                      return day >= todayLocalDateStr();
                    })()));
                return (
                  <div key={r.id} style={styles.row}>
                    <div style={styles.rowMain}>
                      <div style={styles.rowTop}>
                        <span style={styles.rowDate}>{formatLeaveDate(r.in_time)}</span>
                        <span style={{ ...styles.badge, background: meta.bg, color: meta.color }}>
                          {meta.label}
                        </span>
                      </div>
                      <div style={styles.rowTags}>
                        <span style={{ ...styles.tag, background: COLORS.infoBg, color: COLORS.info }}>
                          {categoryLabel(r.logs, r.status)}
                        </span>
                        <span style={{ ...styles.tag, background: COLORS.purpleBg, color: COLORS.purple }}>
                          {portionLabel(r.logs, r.status)}
                        </span>
                      </div>
                      {r.logs?.notes && (
                        <p style={styles.rowNotes}>{r.logs.notes}</p>
                      )}
                    </div>
                    {canCancel && (
                      <button
                        type="button"
                        disabled={cancellingId === r.id}
                        onClick={() => handleCancel(r.id)}
                        style={styles.cancelBtn}
                        title="Cancel"
                      >
                        <FiTrash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <TablePagination
              page={safeHistoryPage}
              pageSize={STAFF_TABLE_PAGE_SIZE}
              total={historyTotal}
              onPageChange={setHistoryPage}
              itemLabel="leave records"
            />
            </>
          )}
        </div>
      </div>

      <style>{`
        @media (max-width: 800px) {
          .leave-absentee-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

const styles = {
  wrap: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  introCard: {
    display: "flex",
    gap: "12px",
    alignItems: "flex-start",
    background: COLORS.card,
    border: `1px solid ${COLORS.border}`,
    borderRadius: "8px",
    padding: "14px 16px",
  },
  introIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    background: COLORS.primarySoft,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  introTitle: {
    margin: 0,
    fontSize: "0.95rem",
    fontWeight: 700,
    color: COLORS.text,
  },
  introText: {
    margin: "4px 0 0",
    fontSize: "0.78rem",
    color: COLORS.muted,
    lineHeight: 1.45,
  },
  statsRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(88px, 1fr))",
    gap: "8px",
  },
  statChip: {
    background: COLORS.card,
    border: `1px solid ${COLORS.border}`,
    borderRadius: 8,
    padding: "10px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 2,
  },
  statValue: {
    fontSize: "1.15rem",
    fontWeight: 700,
  },
  statLabel: {
    fontSize: "0.68rem",
    color: COLORS.muted,
    fontWeight: 500,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "minmax(280px, 380px) 1fr",
    gap: "12px",
    alignItems: "start",
  },
  formCard: {
    background: COLORS.card,
    border: `1px solid ${COLORS.border}`,
    borderRadius: 8,
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: "12px",
  },
  listCard: {
    background: COLORS.card,
    border: `1px solid ${COLORS.border}`,
    borderRadius: 8,
    padding: "16px",
    minHeight: 280,
  },
  sectionHead: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: "0.8rem",
    fontWeight: 700,
    color: COLORS.text,
    marginBottom: 2,
  },
  listHead: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  label: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    fontSize: "0.72rem",
    fontWeight: 600,
    color: COLORS.muted,
  },
  labelText: {
    fontSize: "0.72rem",
    fontWeight: 600,
    color: COLORS.muted,
    display: "block",
    marginBottom: 6,
  },
  fieldBlock: {
    display: "flex",
    flexDirection: "column",
  },
  input: {
    border: `1px solid ${COLORS.border}`,
    borderRadius: 6,
    padding: "8px 10px",
    fontSize: "0.82rem",
    color: COLORS.text,
    background: "#fff",
    outline: "none",
    fontFamily: "inherit",
  },
  textarea: {
    resize: "vertical",
    minHeight: 72,
  },
  hint: {
    fontSize: "0.65rem",
    color: "#9CA3AF",
    fontWeight: 400,
    textAlign: "right",
  },
  optionRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
  },
  optionBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: "10px 8px",
    borderRadius: 6,
    border: `1px solid ${COLORS.border}`,
    background: "#fff",
    color: COLORS.muted,
    fontSize: "0.78rem",
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
    transition: "all 0.15s ease",
  },
  optionBtnActive: {
    borderColor: COLORS.primary,
    background: COLORS.primarySoft,
    color: COLORS.primary,
  },
  optionBtnActiveAbsentee: {
    borderColor: COLORS.error,
    background: COLORS.errorBg,
    color: COLORS.error,
  },
  optionBtnActiveHalf: {
    borderColor: COLORS.purple,
    background: COLORS.purpleBg,
    color: COLORS.purple,
  },
  submitBtn: {
    marginTop: 4,
    background: COLORS.primary,
    color: "#fff",
    border: "none",
    borderRadius: 6,
    padding: "10px 14px",
    fontSize: "0.82rem",
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "inherit",
  },
  refreshBtn: {
    border: `1px solid ${COLORS.border}`,
    background: "#fff",
    borderRadius: 6,
    width: 28,
    height: 28,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    color: COLORS.muted,
  },
  empty: {
    padding: "28px 12px",
    textAlign: "center",
    color: COLORS.muted,
    fontSize: "0.8rem",
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    maxHeight: 420,
    overflowY: "auto",
  },
  row: {
    display: "flex",
    gap: 10,
    alignItems: "flex-start",
    padding: "10px 12px",
    border: `1px solid ${COLORS.border}`,
    borderRadius: 8,
    background: COLORS.bg,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
  },
  rowTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 6,
  },
  rowDate: {
    fontSize: "0.8rem",
    fontWeight: 700,
    color: COLORS.text,
  },
  badge: {
    fontSize: "0.65rem",
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 999,
  },
  rowTags: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
  },
  tag: {
    fontSize: "0.68rem",
    fontWeight: 600,
    padding: "2px 8px",
    borderRadius: 4,
  },
  rowNotes: {
    margin: "8px 0 0",
    fontSize: "0.75rem",
    color: COLORS.muted,
    lineHeight: 1.4,
  },
  cancelBtn: {
    border: `1px solid ${COLORS.border}`,
    background: "#fff",
    color: COLORS.error,
    borderRadius: 6,
    width: 30,
    height: 30,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    flexShrink: 0,
  },
};
