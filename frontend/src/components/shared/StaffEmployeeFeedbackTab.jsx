import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { FiRefreshCw, FiSave } from "react-icons/fi";
import { showSuccess, showError } from "./NotificationContainer";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

const STATUS_OPTIONS = [
  { value: "pending", label: "Pending review" },
  { value: "genuine", label: "Genuine issue" },
  { value: "false_positive", label: "False positive / not an issue" },
];

/**
 * Tier 1 / Tier 2 Staff page — low checkout ratings (<4) from T3–T5 self check-outs.
 * @param {{ attendanceApiBase: string }} props — e.g. getApiUrl("attendance") → …/tier1/attendance or …/tier2/attendance
 */
export default function StaffEmployeeFeedbackTab({ attendanceApiBase }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState({});

  const listUrl = `${attendanceApiBase.replace(/\/$/, "")}/checkout-feedback`;

  const fetchRows = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("accessToken");
      const { data } = await axios.get(listUrl, { headers: { Authorization: `Bearer ${token}` } });
      if (data.success) {
        const list = data.rows || [];
        setRows(list);
        const d = {};
        list.forEach((r) => {
          d[r.id] = {
            feedback_review_status: r.feedback_review_status || "pending",
            feedback_progress_notes: r.feedback_progress_notes || "",
          };
        });
        setDraft(d);
      }
    } catch (e) {
      console.error(e);
      showError("Error", e.response?.data?.message || "Could not load employee feedback");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [listUrl]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const saveRow = async (id) => {
    const rowDraft = draft[id];
    if (!rowDraft) return;
    try {
      const token = localStorage.getItem("accessToken");
      await axios.patch(
        `${listUrl}/${id}`,
        {
          feedback_review_status: rowDraft.feedback_review_status,
          feedback_progress_notes: rowDraft.feedback_progress_notes,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      showSuccess("Saved", "Review updated.");
      await fetchRows();
    } catch (e) {
      showError("Error", e.response?.data?.message || "Save failed");
    }
  };

  if (loading && !rows.length) {
    return (
      <div style={{ padding: "24px", color: "#64748b", fontSize: "14px" }}>
        Loading low-rating check-out feedback…
      </div>
    );
  }

  return (
    <div style={{ padding: "0 0 24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>Employee feedback</h2>
          <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#64748b", maxWidth: "720px" }}>
            Check-outs rated below 4 (out of 5). Mark each case as a genuine concern or a false positive, and track follow-up for genuine items.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchRows()}
          disabled={loading}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "8px 14px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
            background: "#fff",
            cursor: loading ? "wait" : "pointer",
            fontWeight: 600,
            fontSize: "13px",
            color: "#334155",
          }}
        >
          <FiRefreshCw size={16} className={loading ? "spin" : ""} />
          Refresh
        </button>
      </div>

      {rows.length === 0 ? (
        <div
          style={{
            padding: "40px",
            textAlign: "center",
            background: "#f8fafc",
            borderRadius: "10px",
            border: "1px dashed #cbd5e1",
            color: "#64748b",
            fontSize: "14px",
          }}
        >
          No low-rating check-outs recorded yet.
        </div>
      ) : (
        <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: "10px", background: "#fff" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px", minWidth: "960px" }}>
            <thead>
              <tr style={{ background: "#f1f5f9", textAlign: "left" }}>
                <th style={th}>Staff</th>
                <th style={th}>Location</th>
                <th style={th}>Rating</th>
                <th style={th}>Submitted (check-out)</th>
                <th style={th}>Worker comment</th>
                <th style={th}>Review status</th>
                <th style={th}>Progress / follow-up</th>
                <th style={{ ...th, width: "100px" }}> </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = r.staff;
                const name = st ? `${st.first_name || ""} ${st.last_name || ""}`.trim() : "—";
                const tier = st?.tier_level != null ? `T${st.tier_level}` : "—";
                const d = draft[r.id] || { feedback_review_status: "pending", feedback_progress_notes: "" };
                const isGenuine = d.feedback_review_status === "genuine";
                return (
                  <tr key={r.id} style={{ borderTop: "1px solid #e2e8f0", verticalAlign: "top" }}>
                    <td style={td}>
                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{name}</div>
                      <div style={{ fontSize: "12px", color: "#64748b" }}>{st?.role || "—"} · {tier}</div>
                    </td>
                    <td style={td}>{r.locations?.name || "—"}</td>
                    <td style={td}>
                      <span title={`${r.checkout_rating}/5`}>
                        {"★".repeat(r.checkout_rating || 0)}
                        {"☆".repeat(5 - (r.checkout_rating || 0))}
                      </span>
                    </td>
                    <td style={td}>{r.local_out_time ? r.local_out_time : r.out_time ? new Date(r.out_time).toLocaleString() : "—"}</td>
                    <td style={{ ...td, maxWidth: "220px" }}>
                      <span style={{ display: "block", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        {r.rating_feedback || "—"}
                      </span>
                    </td>
                    <td style={td}>
                      <select
                        value={d.feedback_review_status}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            [r.id]: {
                              ...prev[r.id],
                              feedback_review_status: e.target.value,
                              feedback_progress_notes:
                                e.target.value === "genuine" ? prev[r.id]?.feedback_progress_notes || "" : "",
                            },
                          }))
                        }
                        style={{
                          width: "100%",
                          maxWidth: "200px",
                          padding: "6px 8px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          fontSize: "12px",
                        }}
                      >
                        {STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={{ ...td, minWidth: "200px" }}>
                      <textarea
                        value={d.feedback_progress_notes}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            [r.id]: { ...prev[r.id], feedback_progress_notes: e.target.value },
                          }))
                        }
                        disabled={!isGenuine}
                        placeholder={isGenuine ? "Actions taken, owner, dates…" : "Enable when status is Genuine issue"}
                        rows={3}
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "8px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          fontSize: "12px",
                          resize: "vertical",
                          fontFamily: "inherit",
                          background: isGenuine ? "#fff" : "#f1f5f9",
                          color: isGenuine ? "#0f172a" : "#94a3b8",
                          cursor: isGenuine ? "text" : "not-allowed",
                        }}
                      />
                    </td>
                    <td style={td}>
                      <button
                        type="button"
                        onClick={() => saveRow(r.id)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "8px 12px",
                          borderRadius: "6px",
                          border: "none",
                          background: "#ea580c",
                          color: "#fff",
                          fontWeight: 600,
                          fontSize: "12px",
                          cursor: "pointer",
                        }}
                      >
                        <FiSave size={14} />
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        .spin { animation: spin 0.8s linear infinite; }
      `}</style>
    </div>
  );
}

const th = { padding: "10px 12px", fontWeight: 700, color: "#475569", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em" };
const td = { padding: "12px", color: "#334155" };
