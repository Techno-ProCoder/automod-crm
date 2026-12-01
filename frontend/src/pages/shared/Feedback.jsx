import React, { useEffect, useState } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import api from "../../services/api";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const COLORS = {
  background: "#FFFFFF",
  card: "#F9FAFB",
  border: "#E5E7EB",
  text: "#111827",
  muted: "#6B7280",
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  danger: "#DC2626",
  success: "#16A34A",
};

const categories = [
  { value: "issue", label: "Issue / Bug" },
  { value: "experience", label: "Experience Feedback" },
  { value: "feature", label: "Feature Request" },
  { value: "other", label: "Other" },
];

const priorities = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const statusColors = {
  open: "#DC2626",
  in_progress: "#F59E0B",
  resolved: "#16A34A",
  closed: "#6B7280",
};

const Feedback = () => {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("issue");
  const [priority, setPriority] = useState("medium");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [myFeedback, setMyFeedback] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const fetchMyFeedback = async (opts = {}) => {
    try {
      setLoadingList(true);
      const response = await api.get(`${API_BASE.replace(/\/api$/, "")}/api/feedback/my`);
      if (response.data?.success) {
        setMyFeedback(response.data.feedback || []);
      } else {
        setMyFeedback([]);
      }
    } catch (err) {
      console.error("Failed to load feedback list:", err);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchMyFeedback();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!subject.trim() || !description.trim()) {
      setError("Please fill in both subject and description.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        subject: subject.trim(),
        description: description.trim(),
        category,
        priority,
      };

      const response = await api.post(
        `${API_BASE.replace(/\/api$/, "")}/api/feedback`,
        payload
      );

      if (response.data?.success) {
        setSuccess("Your feedback has been submitted. Thank you!");
        setSubject("");
        setDescription("");
        setCategory("issue");
        setPriority("medium");
        await fetchMyFeedback();
      } else {
        setError(response.data?.message || "Failed to submit feedback.");
      }
    } catch (err) {
      console.error("Submit feedback error:", err);
      setError(
        err.response?.data?.message ||
          "Failed to submit feedback. Please try again."
      );
    } finally {
      setSubmitting(false);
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
          borderRadius: "999px",
          fontSize: "0.7rem",
          fontWeight: 600,
          color,
          backgroundColor: "rgba(249, 250, 251, 1)",
          border: `1px solid ${color}20`,
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "999px",
            backgroundColor: color,
            marginRight: 4,
          }}
        />
        {label}
      </span>
    );
  };

  useLiveRefresh(fetchMyFeedback);

  return (
    <div
      style={{
        padding: "0.4rem",
        minHeight: "calc(100vh - 64px)",
        backgroundColor: COLORS.background,
        fontFamily: "Inter, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          gap: "0.75rem",
        }}
      >
        {/* Compact header, matching tier pages style */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            borderRadius: 8,
            border: `1px solid ${COLORS.border}`,
            padding: "0.75rem 1rem",
            boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: "1.1rem",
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
                fontSize: "0.78rem",
                color: COLORS.muted,
              }}
            >
              Report problems or share product feedback – this goes directly to
              the Tier 0 Super Admin team.
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 3fr) minmax(0, 4fr)",
            gap: "0.75rem",
          }}
          className="content-grid"
        >
          {/* Feedback Form */}
          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 8,
              border: `1px solid ${COLORS.border}`,
              padding: "0.8rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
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
              New Feedback
            </h2>

            {error && (
              <div
                style={{
                  marginBottom: "0.5rem",
                  padding: "0.4rem 0.5rem",
                  borderRadius: 6,
                  border: `1px solid ${COLORS.danger}33`,
                  backgroundColor: "#FEF2F2",
                  color: COLORS.danger,
                  fontSize: "0.75rem",
                }}
              >
                {error}
              </div>
            )}

            {success && (
              <div
                style={{
                  marginBottom: "0.5rem",
                  padding: "0.4rem 0.5rem",
                  borderRadius: 6,
                  border: `1px solid ${COLORS.success}33`,
                  backgroundColor: "#ECFDF3",
                  color: COLORS.success,
                  fontSize: "0.75rem",
                }}
              >
                {success}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      color: COLORS.muted,
                      marginBottom: 4,
                    }}
                  >
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.45rem 0.5rem",
                      fontSize: "0.8rem",
                      borderRadius: 6,
                      border: `1px solid ${COLORS.border}`,
                      backgroundColor: "#FFFFFF",
                    }}
                  >
                    {categories.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ width: 140 }}>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      color: COLORS.muted,
                      marginBottom: 4,
                    }}
                  >
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.45rem 0.5rem",
                      fontSize: "0.8rem",
                      borderRadius: 6,
                      border: `1px solid ${COLORS.border}`,
                      backgroundColor: "#FFFFFF",
                    }}
                  >
                    {priorities.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.75rem",
                    fontWeight: 500,
                    color: COLORS.muted,
                    marginBottom: 4,
                  }}
                >
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of the issue or feedback"
                  style={{
                    width: "100%",
                    padding: "0.45rem 0.5rem",
                    fontSize: "0.8rem",
                    borderRadius: 6,
                    border: `1px solid ${COLORS.border}`,
                    backgroundColor: "#FFFFFF",
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "0.75rem",
                    fontWeight: 500,
                    color: COLORS.muted,
                    marginBottom: 4,
                  }}
                >
                  Description
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Please describe what you were trying to do, what went wrong, or your suggestion in detail."
                  rows={6}
                  style={{
                    width: "100%",
                    padding: "0.5rem",
                    fontSize: "0.8rem",
                    borderRadius: 6,
                    border: `1px solid ${COLORS.border}`,
                    backgroundColor: "#FFFFFF",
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
                  marginTop: "0.25rem",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.7rem",
                    color: COLORS.muted,
                  }}
                >
                  Our super admin team will review your ticket and respond back
                  here.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: "0.45rem 0.9rem",
                    borderRadius: 999,
                    border: "none",
                    fontSize: "0.8rem",
                    fontWeight: 600,
                    cursor: submitting ? "default" : "pointer",
                    backgroundColor: submitting ? COLORS.primaryHover : COLORS.primary,
                    color: "#FFFFFF",
                    opacity: submitting ? 0.8 : 1,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  {submitting ? "Submitting..." : "Submit Feedback"}
                </button>
              </div>
            </form>
          </div>

          {/* My Feedback List */}
          <div
            style={{
              backgroundColor: COLORS.card,
              borderRadius: 8,
              border: `1px solid ${COLORS.border}`,
              padding: "0.8rem",
              boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
              minHeight: 200,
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
                My Feedback History
              </h2>
              <button
                type="button"
                onClick={fetchMyFeedback}
                disabled={loadingList}
                style={{
                  padding: "0.25rem 0.6rem",
                  borderRadius: 999,
                  border: `1px solid ${COLORS.border}`,
                  backgroundColor: "#FFFFFF",
                  fontSize: "0.7rem",
                  cursor: loadingList ? "default" : "pointer",
                }}
              >
                {loadingList ? "Refreshing..." : "Refresh"}
              </button>
            </div>

            <div
              style={{
                maxHeight: "60vh",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
              }}
            >
              {loadingList ? (
                <CrmSkeleton name="shared-feedback-list" loading layout="shared-feedback-list">
                  <div style={{ minHeight: 120, width: "100%" }} />
                </CrmSkeleton>
              ) : myFeedback.length === 0 ? (
                <p
                  style={{
                    fontSize: "0.8rem",
                    color: COLORS.muted,
                  }}
                >
                  You have not submitted any feedback yet.
                </p>
              ) : (
                myFeedback.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      padding: "0.5rem",
                      borderRadius: 6,
                      border: `1px solid ${COLORS.border}`,
                      backgroundColor: "#FFFFFF",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.5rem",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            fontSize: "0.8rem",
                            fontWeight: 600,
                            color: COLORS.text,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {item.subject}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: "0.7rem",
                            color: COLORS.muted,
                          }}
                        >
                          <span>
                            {categories.find((c) => c.value === item.category)
                              ?.label || "Feedback"}
                          </span>
                          <span>•</span>
                          <span>
                            Priority:{" "}
                            {priorities.find((p) => p.value === item.priority)
                              ?.label || "Medium"}
                          </span>
                        </div>
                      </div>
                      {renderStatusBadge(item.status)}
                    </div>

                    <p
                      style={{
                        margin: "0.15rem 0 0 0",
                        fontSize: "0.75rem",
                        color: COLORS.muted,
                        maxHeight: 80,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {item.description}
                    </p>

                    {item.admin_response && (
                      <div
                        style={{
                          marginTop: 4,
                          padding: "0.35rem 0.45rem",
                          borderRadius: 4,
                          backgroundColor: "#F3F4FF",
                          border: "1px solid #E0E7FF",
                          fontSize: "0.74rem",
                          color: "#4B5563",
                        }}
                      >
                        <div
                          style={{
                            fontWeight: 600,
                            marginBottom: 2,
                            fontSize: "0.7rem",
                          }}
                        >
                          Admin reply:
                        </div>
                        <div>{item.admin_response}</div>
                      </div>
                    )}

                    <div
                      style={{
                        marginTop: 2,
                        fontSize: "0.68rem",
                        color: COLORS.muted,
                        display: "flex",
                        justifyContent: "space-between",
                      }}
                    >
                      <span>
                        Created on{" "}
                        {item.created_at
                          ? new Date(item.created_at).toLocaleString()
                          : "-"}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Feedback;

