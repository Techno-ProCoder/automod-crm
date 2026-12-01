import React, { useState, useCallback, useEffect, useRef } from "react";
import axios from "axios";
import { FiLogIn, FiLogOut, FiClock, FiStar, FiX } from "react-icons/fi";
import { showSuccess, showError } from "./NotificationContainer";
import { localDayToUtcBoundsISO, todayLocalDateStr, nowLocalTimeString } from "../../utils/attendanceLocalDay";
import { liveTotalWorkingSeconds, useNowTickWhileOpen } from "../../utils/attendanceLiveTotal";
import { formatStoredAttendanceTime } from "../../utils/attendanceNotificationMessage";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function formatDuration(totalSeconds) {
  if (totalSeconds == null || totalSeconds < 0) return "—";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h <= 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function formatTime(iso, localTimeStr) {
  return formatStoredAttendanceTime(iso, localTimeStr);
}

/**
 * Multi-session check-in/out with per-checkout day rating (tier 3–5).
 * @param {object} props
 * @param {string} props.tierPath - e.g. "tier3" for `/api/tier3/attendance`
 * @param {"compact"|"full"} [props.layout]
 * @param {boolean} [props.autoCheckoutOnHighRating] — Tier 4/5: selecting 4 or 5 stars submits check-out immediately (no comment).
 * @param {object} [props.colors] - optional theme overrides
 */
export default function Tier345AttendanceSessionBlock({
  tierPath,
  layout = "full",
  colors: colorsProp,
  onSessionsChange,
  autoCheckoutOnHighRating = false,
}) {
  const base = `${API_URL}/${tierPath}/attendance`;
  const colors = {
    primary: "#FF7A00",
    success: "#10B981",
    warning: "#F59E0B",
    border: "#E5E7EB",
    card: "#FFFFFF",
    muted: "#6B7280",
    title: "#1F2937",
    body: "#374151",
    ...colorsProp,
  };

  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [totalWorkingSeconds, setTotalWorkingSeconds] = useState(0);
  const [openSession, setOpenSession] = useState(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [ratingFeedback, setRatingFeedback] = useState("");
  const [processing, setProcessing] = useState(false);

  const todayBounds = useCallback(() => {
    const d = todayLocalDateStr();
    return localDayToUtcBoundsISO(d);
  }, []);

  const fetchToday = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const b = todayBounds();
      const { data } = await axios.get(`${base}/today`, {
        headers: { Authorization: `Bearer ${token}` },
        params: b ? { day_start: b.start, day_end: b.end } : {},
      });
      if (data.success) {
        setSessions(data.sessions || []);
        setTotalWorkingSeconds(data.totalWorkingSeconds ?? 0);
        setOpenSession(data.openSession || null);
      }
    } catch (e) {
      console.error("fetchToday attendance:", e);
      setSessions([]);
      setTotalWorkingSeconds(0);
      setOpenSession(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [base, todayBounds]);

  const nowMs = useNowTickWhileOpen(openSession);
  const displayTotalSeconds = liveTotalWorkingSeconds(totalWorkingSeconds, openSession, nowMs);

  useEffect(() => {
    onSessionsChange?.({
      hasAny: Boolean(openSession) || (sessions || []).length > 0,
      totalWorkingSeconds: displayTotalSeconds,
    });
  }, [openSession, sessions, displayTotalSeconds, onSessionsChange]);

  const fetchRef = useRef(fetchToday);
  fetchRef.current = fetchToday;

  useEffect(() => {
    fetchToday(false);
  }, [fetchToday]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchRef.current(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const hasOpen = Boolean(openSession);
  const completedSessions = (sessions || []).filter((s) => s.out_time);
  const onLeaveToday = (sessions || []).some((s) => {
    if (s.confirmation_status === "rejected") return false;
    const leaveReq = s.logs?.leave_request === true || s.logs?.leave_request === "true";
    if (s.status === "half_day") return false;
    if (leaveReq && (s.logs?.day_portion === "first_half" || s.logs?.day_portion === "second_half")) {
      return false;
    }
    return leaveReq || s.status === "on_leave";
  });

  const performCheckout = useCallback(
    async (ratingVal, feedbackVal, { closeModal = true } = {}) => {
      const token = localStorage.getItem("accessToken");
      await axios.post(
        `${base}/check-out`,
        {
          notes: "",
          rating: ratingVal,
          rating_feedback: (feedbackVal || "").trim() || null,
          local_time: nowLocalTimeString(),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (closeModal) setCheckoutOpen(false);
      await fetchToday(true);
      showSuccess("Success", "Check-out recorded. Thanks for your feedback.");
    },
    [base, fetchToday]
  );

  const handleCheckIn = async () => {
    if (processing) return;
    try {
      setProcessing(true);
      const token = localStorage.getItem("accessToken");
      const b = todayBounds();
      await axios.post(
        `${base}/check-in`,
        {
          notes: "",
          local_time: nowLocalTimeString(),
          ...(b ? { day_start: b.start, day_end: b.end } : {}),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      await fetchToday(true);
      showSuccess("Success", "Check-in recorded. Have a productive session.");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to check in");
    } finally {
      setProcessing(false);
    }
  };

  const openCheckoutModal = () => {
    setRating(0);
    setRatingFeedback("");
    setCheckoutOpen(true);
  };

  const onStarPick = async (n) => {
    if (processing) return;
    if (autoCheckoutOnHighRating && n >= 4) {
      try {
        setProcessing(true);
        // Keep UI in sync with the star being submitted; if checkout fails, user can tap again or use Confirm.
        setRating(n);
        setRatingFeedback("");
        await performCheckout(n, "", { closeModal: true });
        setCheckoutOpen(false);
      } catch (err) {
        showError("Error", err.response?.data?.message || "Failed to check out");
      } finally {
        setProcessing(false);
      }
      return;
    }
    setRating(n);
    if (n >= 4) setRatingFeedback("");
  };

  const submitCheckout = async () => {
    if (processing) return;
    if (!rating || rating < 1 || rating > 5) {
      showError("Rating required", "Please tap a star rating before checking out.");
      return;
    }
    if (rating < 4 && ratingFeedback.trim().length < 3) {
      showError("Feedback required", "Ratings below 4 need a short comment before you can check out.");
      return;
    }
    try {
      setProcessing(true);
      await performCheckout(rating, ratingFeedback, { closeModal: true });
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to check out");
    } finally {
      setProcessing(false);
    }
  };

  if (loading && !sessions.length && !openSession) {
    return (
      <div
        style={{
          padding: layout === "compact" ? "8px 0" : "12px",
          color: colors.muted,
          fontSize: layout === "compact" ? "0.8rem" : "0.85rem",
        }}
      >
        Loading attendance…
      </div>
    );
  }

  const btnBase = {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    padding: layout === "compact" ? "8px 14px" : "10px 18px",
    border: "none",
    borderRadius: "8px",
    fontSize: layout === "compact" ? "0.8rem" : "0.875rem",
    fontWeight: 600,
    cursor: processing ? "not-allowed" : "pointer",
    opacity: processing ? 0.7 : 1,
  };

  const commentDisabled = rating >= 4;
  const needsComment = rating > 0 && rating < 4;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: layout === "compact" ? "10px" : "14px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px" }}>
        {!hasOpen ? (
          <button
            type="button"
            onClick={handleCheckIn}
            disabled={processing || onLeaveToday}
            title={onLeaveToday ? "You are on leave/absentee today" : undefined}
            style={{
              ...btnBase,
              background: onLeaveToday ? "#9CA3AF" : colors.success,
              color: "#fff",
              cursor: processing || onLeaveToday ? "not-allowed" : "pointer",
              opacity: onLeaveToday ? 0.7 : 1,
            }}
          >
            <FiLogIn size={layout === "compact" ? 14 : 16} />
            {processing ? "…" : onLeaveToday ? "On leave" : "Check in"}
          </button>
        ) : (
          <button type="button" onClick={openCheckoutModal} disabled={processing} style={{ ...btnBase, background: colors.warning, color: "#fff" }}>
            <FiLogOut size={layout === "compact" ? 14 : 16} />
            Check out & rate day
          </button>
        )}

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "6px 12px",
            background: `${colors.primary}12`,
            borderRadius: "8px",
            border: `1px solid ${colors.border}`,
            fontSize: layout === "compact" ? "0.75rem" : "0.8rem",
            color: colors.body,
            fontWeight: 600,
          }}
        >
          <FiClock size={14} color={colors.primary} />
          Total today: {formatDuration(displayTotalSeconds)}
        </div>
      </div>

      {(completedSessions.length > 0 || hasOpen) && (
        <div
          style={{
            background: colors.card,
            border: `1px solid ${colors.border}`,
            borderRadius: "10px",
            padding: layout === "compact" ? "10px 12px" : "14px 16px",
            maxWidth: layout === "full" ? "520px" : "100%",
          }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: 700, color: colors.muted, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "10px" }}>
            Today&apos;s sessions
          </div>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
            {completedSessions.map((s) => (
              <li
                key={s.id}
                style={{
                  padding: "10px 12px",
                  background: "#F9FAFB",
                  borderRadius: "8px",
                  border: `1px solid ${colors.border}`,
                  fontSize: "0.8rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                  <span style={{ color: colors.body }}>
                    <strong>In</strong> {formatTime(s.in_time, s.local_in_time)} · <strong>Out</strong> {formatTime(s.out_time, s.local_out_time)}
                  </span>
                  <span style={{ color: colors.primary, fontWeight: 700 }}>{formatDuration(s.duration_seconds)}</span>
                </div>
                {s.checkout_rating != null && (
                  <div style={{ marginTop: "8px", display: "flex", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ color: colors.muted, fontSize: "0.72rem" }}>Session rating:</span>
                    <span style={{ display: "inline-flex", gap: "2px" }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <FiStar key={n} size={14} style={{ color: n <= s.checkout_rating ? colors.warning : colors.border }} fill={n <= s.checkout_rating ? colors.warning : "none"} />
                      ))}
                    </span>
                    {s.rating_feedback ? (
                      <span style={{ fontSize: "0.72rem", color: colors.body, fontStyle: "italic" }}>&ldquo;{s.rating_feedback}&rdquo;</span>
                    ) : null}
                  </div>
                )}
              </li>
            ))}
            {hasOpen && (
              <li
                style={{
                  padding: "10px 12px",
                  background: "#FFFBEB",
                  borderRadius: "8px",
                  border: `1px solid ${colors.warning}55`,
                  fontSize: "0.8rem",
                  color: colors.body,
                }}
              >
                <strong>Open session</strong> — checked in {formatTime(openSession.in_time, openSession.local_in_time)}. Check out when you finish (rating required).
              </li>
            )}
          </ul>
        </div>
      )}

      {checkoutOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.45)",
            zIndex: 1000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={(e) => e.target === e.currentTarget && !processing && setCheckoutOpen(false)}
        >
          <div
            style={{
              background: "#fff",
              borderRadius: "12px",
              maxWidth: "420px",
              width: "100%",
              padding: "20px",
              boxShadow: "0 20px 50px rgba(0,0,0,0.15)",
              border: `1px solid ${colors.border}`,
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-rating-title"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "12px" }}>
              <h2 id="checkout-rating-title" style={{ margin: 0, fontSize: "1.05rem", color: colors.title }}>
                How was your day?
              </h2>
              <button
                type="button"
                onClick={() => !processing && setCheckoutOpen(false)}
                style={{ border: "none", background: "transparent", cursor: "pointer", padding: "4px", color: colors.muted }}
                aria-label="Close"
              >
                <FiX size={20} />
              </button>
            </div>
            <p style={{ margin: "0 0 16px", fontSize: "0.85rem", color: colors.body }}>
              {autoCheckoutOnHighRating
                ? "4–5 stars check you out right away; 1–3 need a short comment, then Confirm. You can switch stars or use Confirm if a quick check-out did not go through."
                : "Tap your rating. Scores below 4 require a short comment before you can check out."}
            </p>

            <div style={{ display: "flex", gap: "8px", marginBottom: "14px", justifyContent: "center" }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onStarPick(n)}
                  style={{
                    border: "none",
                    background: "transparent",
                    cursor: processing ? "wait" : "pointer",
                    padding: "4px",
                    lineHeight: 0,
                  }}
                  aria-label={`${n} stars`}
                >
                  <FiStar size={36} style={{ color: n <= rating ? colors.warning : colors.border }} fill={n <= rating ? colors.warning : "none"} />
                </button>
              ))}
            </div>

            <label style={{ display: "block", marginBottom: "12px" }}>
              <span style={{ fontSize: "0.8rem", fontWeight: 600, color: colors.title, display: "block", marginBottom: "6px" }}>
                Comment {needsComment ? <span style={{ color: "#DC2626" }}>*</span> : <span style={{ color: colors.muted, fontWeight: 500 }}>(not needed for 4–5)</span>}
              </span>
              <textarea
                value={ratingFeedback}
                onChange={(e) => !commentDisabled && setRatingFeedback(e.target.value)}
                readOnly={commentDisabled}
                rows={needsComment ? 3 : 2}
                placeholder={
                  commentDisabled
                    ? "Comments are not required for 4–5 star days."
                    : "Explain what made this session difficult (required to check out)…"
                }
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  borderRadius: "8px",
                  border: `1px solid ${colors.border}`,
                  padding: "10px",
                  fontSize: "0.85rem",
                  fontFamily: "inherit",
                  resize: "vertical",
                  background: commentDisabled ? "#f3f4f6" : "#fff",
                  color: commentDisabled ? "#9ca3af" : colors.body,
                  cursor: commentDisabled ? "not-allowed" : "text",
                }}
              />
            </label>

            <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "8px" }}>
              <button
                type="button"
                onClick={() => !processing && setCheckoutOpen(false)}
                style={{
                  padding: "10px 16px",
                  borderRadius: "8px",
                  border: `1px solid ${colors.border}`,
                  background: "#fff",
                  cursor: processing ? "not-allowed" : "pointer",
                  fontWeight: 600,
                  fontSize: "0.85rem",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitCheckout}
                disabled={processing || !rating || (rating < 4 && ratingFeedback.trim().length < 3)}
                title={autoCheckoutOnHighRating && rating >= 4 ? "Also available if instant check-out from stars failed" : undefined}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "none",
                  background:
                    !rating || (rating < 4 && ratingFeedback.trim().length < 3)
                      ? colors.border
                      : colors.warning,
                  color: "#fff",
                  cursor:
                    processing || !rating || (rating < 4 && ratingFeedback.trim().length < 3)
                      ? "not-allowed"
                      : "pointer",
                  fontWeight: 600,
                  fontSize: "0.85rem",
                }}
              >
                {processing ? "Saving…" : "Confirm check-out"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
