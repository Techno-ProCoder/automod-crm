import React, { useEffect, useState } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { tier0API } from "../../services/api";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const COLORS = {
  background: "#FFFFFF",
  card: "#F9FAFB",
  border: "#E5E7EB",
  text: "#111827",
  muted: "#6B7280",
  primary: "#FF7A00",
  primaryHover: "#E56B00",
};

const statusOptions = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

const statusColors = {
  open: "#DC2626",
  in_progress: "#F59E0B",
  resolved: "#16A34A",
  closed: "#6B7280",
};

const Tier0Feedback = () => {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchTickets = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError("");
      const params = {};
      if (filterStatus) params.status = filterStatus;
      const res = await tier0API.getFeedbackTickets(params);
      if (res.success) {
        setTickets(res.feedback || []);
      } else {
        setTickets([]);
      }
    } catch (err) {
      console.error("Failed to load feedback tickets:", err);
      setError(
        err.response?.data?.message || "Failed to load feedback tickets."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterStatus]);

  const handleSelect = (ticket) => {
    setSelected(ticket);
    setSuccess("");
    setError("");
  };

  const handleFieldChange = (field, value) => {
    if (!selected) return;
    setSelected({
      ...selected,
      [field]: value,
    });
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const payload = {
        status: selected.status,
        admin_response: selected.admin_response || "",
      };
      const res = await tier0API.updateFeedbackTicket(selected.id, payload);
      if (res.success) {
        setSuccess("Feedback updated successfully.");
        await fetchTickets();
        const updated = (res.feedback || selected);
        setSelected(updated);
      } else {
        setError(res.message || "Failed to update feedback.");
      }
    } catch (err) {
      console.error("Failed to update feedback ticket:", err);
      setError(
        err.response?.data?.message || "Failed to update feedback ticket."
      );
    } finally {
      setSaving(false);
    }
  };

  const renderStatusBadge = (status) => {
    if (!status) return null;
    const color = statusColors[status] || COLORS.muted;
    const label =
      status === "in_progress"
        ? "In Progress"
        : status.charAt(0).toUpperCase() + status.slice(1);
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "0.125rem 0.5rem",
          borderRadius: 999,
          fontSize: "0.7rem",
          fontWeight: 600,
          color,
          backgroundColor: "#FFFFFF",
          border: `1px solid ${color}20`,
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: 999,
            backgroundColor: color,
            marginRight: 4,
          }}
        />
        {label}
      </span>
    );
  };

  useLiveRefresh(fetchTickets);

  return (
    <div
      style={{
        padding: "1rem",
        minHeight: "calc(100vh - 64px)",
        backgroundColor: COLORS.background,
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1180,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: "0.75rem",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.5rem",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: "1.25rem",
                fontWeight: 700,
                color: COLORS.text,
                letterSpacing: "-0.02em",
              }}
            >
              Feedback & Issues
            </h1>
            <p
              style={{
                margin: "0.15rem 0 0 0",
                fontSize: "0.8rem",
                color: COLORS.muted,
              }}
            >
              View, triage, and respond to feedback raised by all tiers.
            </p>
          </div>
        </div>

        {error && (
          <div
            style={{
              padding: "0.4rem 0.6rem",
              borderRadius: 6,
              border: "1px solid #FECACA",
              backgroundColor: "#FEF2F2",
              color: "#B91C1C",
              fontSize: "0.75rem",
            }}
          >
            {error}
          </div>
        )}

        {success && (
          <div
            style={{
              padding: "0.4rem 0.6rem",
              borderRadius: 6,
              border: "1px solid #BBF7D0",
              backgroundColor: "#ECFDF3",
              color: "#166534",
              fontSize: "0.75rem",
            }}
          >
            {success}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 7fr) minmax(0, 5fr)",
            gap: "0.75rem",
          }}
          className="content-grid"
        >
          {/* Tickets list */}
          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 8,
              border: `1px solid ${COLORS.border}`,
              padding: "0.8rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
              minHeight: 260,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "0.5rem",
                gap: "0.5rem",
              }}
            >
              <h2
                style={{
                  margin: 0,
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  color: COLORS.text,
                }}
              >
                All Feedback
              </h2>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  style={{
                    padding: "0.25rem 0.5rem",
                    borderRadius: 6,
                    border: `1px solid ${COLORS.border}`,
                    fontSize: "0.75rem",
                    backgroundColor: "#FFFFFF",
                  }}
                >
                  <option value="">All statuses</option>
                  {statusOptions.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={fetchTickets}
                  disabled={loading}
                  style={{
                    padding: "0.25rem 0.6rem",
                    borderRadius: 999,
                    border: `1px solid ${COLORS.border}`,
                    backgroundColor: "#FFFFFF",
                    fontSize: "0.7rem",
                    cursor: loading ? "default" : "pointer",
                  }}
                >
                  {loading ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>

            <div
              style={{
                maxHeight: "60vh",
                overflowY: "auto",
                borderRadius: 6,
                border: `1px solid ${COLORS.border}`,
                backgroundColor: "#FFFFFF",
              }}
            >
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.75rem",
                }}
              >
                <thead
                  style={{
                    backgroundColor: "#F3F4F6",
                    textAlign: "left",
                  }}
                >
                  <tr>
                    <th style={{ padding: "0.4rem 0.5rem", whiteSpace: "nowrap" }}>Subject</th>
                    <th style={{ padding: "0.4rem 0.5rem" }}>From</th>
                    <th style={{ padding: "0.4rem 0.5rem" }}>Tier</th>
                    <th style={{ padding: "0.4rem 0.5rem" }}>Status</th>
                    <th style={{ padding: "0.4rem 0.5rem" }}>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={5} style={{ padding: "0.75rem", verticalAlign: "top" }}>
                        <CrmSkeleton name="tier0-feedback-tickets" loading layout="tier0-feedback-tickets">
                          <div style={{ minHeight: 160, width: "100%" }} />
                        </CrmSkeleton>
                      </td>
                    </tr>
                  ) : tickets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        style={{
                          padding: "0.6rem",
                          textAlign: "center",
                          color: COLORS.muted,
                        }}
                      >
                        No feedback found.
                      </td>
                    </tr>
                  ) : (
                    tickets.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => handleSelect(t)}
                        style={{
                          cursor: "pointer",
                          backgroundColor:
                            selected && selected.id === t.id
                              ? "#EFF6FF"
                              : "transparent",
                        }}
                      >
                        <td
                          style={{
                            padding: "0.4rem 0.5rem",
                            borderTop: `1px solid ${COLORS.border}`,
                            maxWidth: 220,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            fontWeight: 500,
                            color: COLORS.text,
                          }}
                        >
                          {t.subject}
                        </td>
                        <td
                          style={{
                            padding: "0.4rem 0.5rem",
                            borderTop: `1px solid ${COLORS.border}`,
                            maxWidth: 160,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {t.created_by_name || "User"}
                        </td>
                        <td
                          style={{
                            padding: "0.4rem 0.5rem",
                            borderTop: `1px solid ${COLORS.border}`,
                          }}
                        >
                          {typeof t.created_by_tier === "number"
                            ? `T${t.created_by_tier}`
                            : "-"}
                        </td>
                        <td
                          style={{
                            padding: "0.4rem 0.5rem",
                            borderTop: `1px solid ${COLORS.border}`,
                          }}
                        >
                          {renderStatusBadge(t.status)}
                        </td>
                        <td
                          style={{
                            padding: "0.4rem 0.5rem",
                            borderTop: `1px solid ${COLORS.border}`,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {t.created_at
                            ? new Date(t.created_at).toLocaleDateString()
                            : "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ticket detail / reply */}
          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 8,
              border: `1px solid ${COLORS.border}`,
              padding: "0.8rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
              minHeight: 260,
            }}
          >
            <h2
              style={{
                margin: 0,
                fontSize: "0.9rem",
                fontWeight: 600,
                color: COLORS.text,
                marginBottom: "0.5rem",
              }}
            >
              Ticket Detail
            </h2>

            {!selected ? (
              <p
                style={{
                  fontSize: "0.8rem",
                  color: COLORS.muted,
                }}
              >
                Select a feedback ticket from the list to review and respond.
              </p>
            ) : (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                    }}
                  >
                    <div>
                      <h3
                        style={{
                          margin: 0,
                          fontSize: "0.9rem",
                          fontWeight: 600,
                          color: COLORS.text,
                        }}
                      >
                        {selected.subject}
                      </h3>
                      <p
                        style={{
                          margin: "0.1rem 0 0 0",
                          fontSize: "0.75rem",
                          color: COLORS.muted,
                        }}
                      >
                        From {selected.created_by_name || "User"} ·{" "}
                        {selected.created_by_tier
                          ? `Tier ${selected.created_by_tier}`
                          : "Unknown tier"}
                      </p>
                    </div>
                    <div style={{ minWidth: 120, textAlign: "right" }}>
                      <label
                        style={{
                          display: "block",
                          fontSize: "0.7rem",
                          color: COLORS.muted,
                          marginBottom: 2,
                        }}
                      >
                        Status
                      </label>
                      <select
                        value={selected.status || "open"}
                        onChange={(e) =>
                          handleFieldChange("status", e.target.value)
                        }
                        style={{
                          width: "100%",
                          padding: "0.25rem 0.4rem",
                          borderRadius: 6,
                          border: `1px solid ${COLORS.border}`,
                          fontSize: "0.75rem",
                          backgroundColor: "#FFFFFF",
                        }}
                      >
                        {statusOptions.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    padding: "0.45rem 0.5rem",
                    borderRadius: 6,
                    border: `1px solid ${COLORS.border}`,
                    backgroundColor: "#FFFFFF",
                    fontSize: "0.75rem",
                    color: COLORS.text,
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 600,
                      marginBottom: 4,
                      color: COLORS.muted,
                    }}
                  >
                    Description
                  </div>
                  <div
                    style={{
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {selected.description}
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.72rem",
                      color: COLORS.muted,
                      marginBottom: 4,
                    }}
                  >
                    Admin Reply / Resolution
                  </label>
                  <textarea
                    value={selected.admin_response || ""}
                    onChange={(e) =>
                      handleFieldChange("admin_response", e.target.value)
                    }
                    placeholder="Write your reply, resolution steps, or next actions for this feedback."
                    rows={6}
                    style={{
                      width: "100%",
                      padding: "0.45rem 0.5rem",
                      borderRadius: 6,
                      border: `1px solid ${COLORS.border}`,
                      backgroundColor: "#FFFFFF",
                      fontSize: "0.8rem",
                      resize: "vertical",
                      minHeight: 120,
                    }}
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: 2,
                    fontSize: "0.68rem",
                    color: COLORS.muted,
                  }}
                >
                  <div>
                    Created{" "}
                    {selected.created_at
                      ? new Date(selected.created_at).toLocaleString()
                      : "-"}
                    {selected.responded_at && (
                      <>
                        {" · "}Last responded{" "}
                        {new Date(
                          selected.responded_at
                        ).toLocaleString()}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    style={{
                      padding: "0.35rem 0.8rem",
                      borderRadius: 999,
                      border: "none",
                      backgroundColor: saving
                        ? COLORS.primaryHover
                        : COLORS.primary,
                      color: "#FFFFFF",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      cursor: saving ? "default" : "pointer",
                    }}
                  >
                    {saving ? "Saving..." : "Save Reply"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Tier0Feedback;

