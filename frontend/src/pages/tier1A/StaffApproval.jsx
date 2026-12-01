import React, { useEffect, useState } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { useNavigate } from "react-router-dom";
import { Users, ArrowLeft, Calendar, CheckCircle, RefreshCw, AlertCircle, X } from "lucide-react";
import axios from "axios";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function displayWageTypeLabel(wt) {
  if (wt === undefined || wt === null || wt === "") return "—";
  const l = String(wt).toLowerCase();
  if (l === "hourly" || l === "hour") return "Per Day";
  return String(wt);
}

function normalizeWageTypeKey(wt) {
  const l = String(wt ?? "").trim().toLowerCase();
  if (l === "hourly" || l === "hour" || l === "per day" || l === "perday" || l === "per_day") return "per_day";
  if (l === "monthly") return "monthly";
  return l;
}

// Color Scheme matching tier1 dashboard
const COLORS = {
  background: "#FFFFFF",
  title: "#1A1A1A",
  body: "#4B4B4B",
  cards: "#F9F9F9",
  border: "#E5E5E5",
  primaryButton: "#FF7A00",
  primaryButtonText: "#FFFFFF",
  secondaryButton: "#FFFFFF",
  secondaryBorder: "#FF7A00",
  hover: "#E56B00",
  disabled: "#E0E0E0",
  tableHeader: "#2E2E2E",
  tableHeaderText: "#FFFFFF",
  tableRowHover: "#F5F5F5",
  graph1: "#FF7A00",
  graph2: "#8A8A8A",
  graph3: "#10B981",
  graph4: "#FFA94D",
  icon: "#2E2E2E",
  success: "#C3F8F2",
  cancelled: "#FF5757",
  positive: "#10B981",
  negative: "#EF4444"
};

const cardBase = {
  background: COLORS.cards,
  backdropFilter: "blur(10px)",
  borderRadius: "6px",
  border: `1px solid ${COLORS.border}`,
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  padding: "0.6rem",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  cursor: "default",
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
};

const cardHoverStyle = {
  transform: "translateY(-1px)",
  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
  borderColor: COLORS.graph1,
};

const cardLeaveStyle = {
  transform: "translateY(0)",
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  borderColor: COLORS.border,
};

export default function Tier1AStaffApproval() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [approvals, setApprovals] = useState([]);
  const [submittingIds, setSubmittingIds] = useState({});
  const navigate = useNavigate();

  // Modal State
  const [modalState, setModalState] = useState({
    isOpen: false,
    type: 'approve', // 'approve' | 'reject'
    approvalId: null,
    title: ''
  });
  const [rejectionReason, setRejectionReason] = useState("");

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError("");
      const token = localStorage.getItem("accessToken");
      const headers = { Authorization: `Bearer ${token}` };

      const res = await axios.get(`${API_URL}/tier1a/staff-approvals/pending`, { headers });

      if (res.data?.success) {
        setApprovals(res.data.approvals || []);
      } else {
        setError(res.data?.message || "Failed to fetch pending approvals");
      }
    } catch (err) {
      console.error("Error fetching approvals:", err);
      setError(err.response?.data?.message || "Failed to fetch pending approvals");
    } finally {
      setLoading(false);
    }
  };

  const openApproveModal = (approvalId) => {
    setModalState({
      isOpen: true,
      type: 'approve',
      approvalId,
      title: 'Approve Staff Update'
    });
  };

  const openRejectModal = (approvalId) => {
    setRejectionReason("");
    setModalState({
      isOpen: true,
      type: 'reject',
      approvalId,
      title: 'Reject Staff Update'
    });
  };

  const handleModalConfirm = async () => {
    const { type, approvalId } = modalState;
    if (!approvalId) return;

    if (type === 'approve') {
      await executeApprove(approvalId);
    } else {
      await executeReject(approvalId);
    }
    setModalState(prev => ({ ...prev, isOpen: false }));
  };

  const executeApprove = async (approvalId) => {
    try {
      setSubmittingIds((s) => ({ ...s, [approvalId]: true }));
      const token = localStorage.getItem("accessToken");
      const res = await axios.put(
        `${API_URL}/tier1a/staff-approvals/${approvalId}/approve`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        showSuccess("Success", "Staff update approved successfully!");
        await fetchData();
      }
    } catch (err) {
      console.error("Error approving:", err);
      showError("Error", err.response?.data?.message || "Failed to approve staff update");
    } finally {
      setSubmittingIds((s) => ({ ...s, [approvalId]: false }));
    }
  };

  const executeReject = async (approvalId) => {
    if (!rejectionReason.trim()) {
      showWarning("Validation", "Please provide a reason for rejection");
      // Keep modal open
      setModalState(prev => ({ ...prev, isOpen: true }));
      return;
    }

    try {
      setSubmittingIds((s) => ({ ...s, [approvalId]: true }));
      const token = localStorage.getItem("accessToken");
      const res = await axios.put(
        `${API_URL}/tier1a/staff-approvals/${approvalId}/reject`,
        { rejectionReason: rejectionReason || 'No reason provided' },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        showSuccess("Success", "Staff update request rejected.");
        await fetchData();
      }
    } catch (err) {
      console.error("Error rejecting:", err);
      showError("Error", err.response?.data?.message || "Failed to reject staff update");
    } finally {
      setSubmittingIds((s) => ({ ...s, [approvalId]: false }));
    }
  };
  useLiveRefresh(fetchData, { interval: REFRESH_INTERVALS.STANDARD });


  if (loading) {
    return (
      <CrmSkeleton name="tier1a-staff-approval" loading layout="tier1a-staff-approval">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getFieldChange = (original, proposed, field, displayName) => {
    const origValue = original[field];
    const propValue =
      proposed[field] ??
      proposed[
        field === 'first_name'
          ? 'firstName'
          : field === 'last_name'
            ? 'lastName'
            : field === 'wage_type'
              ? 'wageType'
              : field === 'wage_rate'
                ? 'wageRate'
                : field === 'sin_number'
                  ? 'sin'
                  : field === 'monthly_allotted_days_off'
                    ? 'monthlyAllottedDaysOff'
                    : field === 'monthly_apply_attendance_salary'
                      ? 'monthlyApplyAttendanceSalary'
                      : field === 'tier_level'
                        ? 'tierLevel'
                        : field
      ];

    if (field === 'tier_level') {
      if (propValue === undefined || propValue === null || propValue === '') return null;
      const o = Number(origValue ?? 0);
      const p = Number(propValue);
      if (Number.isNaN(p) || o === p) return null;
      return { displayName, original: String(o), proposed: String(p) };
    }

    if (field === 'wage_type') {
      if (
        !Object.prototype.hasOwnProperty.call(proposed, "wageType") &&
        !Object.prototype.hasOwnProperty.call(proposed, "wage_type")
      ) {
        return null;
      }
      if (normalizeWageTypeKey(origValue) === normalizeWageTypeKey(propValue)) return null;
      return {
        displayName,
        original: displayWageTypeLabel(origValue),
        proposed: displayWageTypeLabel(propValue),
      };
    }

    if (field === 'monthly_allotted_days_off') {
      if (
        !Object.prototype.hasOwnProperty.call(proposed, "monthlyAllottedDaysOff") &&
        !Object.prototype.hasOwnProperty.call(proposed, "monthly_allotted_days_off")
      ) {
        return null;
      }
      const o = Number(origValue ?? 0);
      const p = Number(propValue ?? 0);
      if (o === p) return null;
      return { displayName, original: String(o), proposed: String(p) };
    }

    if (field === 'monthly_apply_attendance_salary') {
      if (
        !Object.prototype.hasOwnProperty.call(proposed, "monthlyApplyAttendanceSalary") &&
        !Object.prototype.hasOwnProperty.call(proposed, "monthly_apply_attendance_salary")
      ) {
        return null;
      }
      const o = origValue !== false;
      const p = propValue !== false;
      if (o === p) return null;
      const fmt = (v) => (v === false ? "No (full monthly)" : "Yes");
      return { displayName, original: fmt(origValue), proposed: fmt(propValue) };
    }

    if (field === "wage_rate") {
      if (
        !Object.prototype.hasOwnProperty.call(proposed, "wageRate") &&
        !Object.prototype.hasOwnProperty.call(proposed, "wage_rate")
      ) {
        return null;
      }
      const o = Number(origValue ?? 0);
      const p = Number(propValue ?? 0);
      if (o === p) return null;
      return { displayName, original: String(o), proposed: String(p) };
    }

    if (origValue === propValue) return null;

    return { displayName, original: origValue || '-', proposed: propValue || '-' };
  };

  return (
    <div
      style={{
        padding: "0.4rem",
        fontFamily: "Inter, system-ui, sans-serif",
        background: COLORS.background,
        minHeight: "calc(100vh - 64px)",
        display: "flex",
        flexDirection: "column",
        gap: "0.4rem",
        minWidth: 0,
      }}
    >
      <style>
        {`
        *::-webkit-scrollbar{width:0;height:0}
        @keyframes fadeInUp{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes cardFadeUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        `}
      </style>

      {/* Header */}
      <div style={{ marginBottom: "0.1rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.4rem" }}>
        <div>
          <h1 className="crm-page-header__title">
            Staff Update Approvals
          </h1>
          <p className="crm-page-header__subtitle">
            Review and approve staff detail updates from Tier 1, Tier 2, and Tier 3 users
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
          <button
            onClick={fetchData}
            disabled={loading}
            style={{
              background: COLORS.secondaryButton,
              color: COLORS.title,
              border: `1px solid ${COLORS.border}`,
              padding: "0.5rem 0.8rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.75rem",
              cursor: loading ? "not-allowed" : "pointer",
              transition: "all 0.2s ease",
              display: "flex",
              alignItems: "center",
              gap: "0.3rem",
              opacity: loading ? 0.5 : 1,
            }}
            onMouseEnter={(e) => {
              if (!loading) {
                e.currentTarget.style.background = COLORS.tableRowHover;
                e.currentTarget.style.transform = "translateY(-1px)";
              }
            }}
            onMouseLeave={(e) => {
              if (!loading) {
                e.currentTarget.style.background = COLORS.secondaryButton;
                e.currentTarget.style.transform = "translateY(0)";
              }
            }}
          >
            <RefreshCw size={14} style={{ animation: loading ? "spin 1s linear infinite" : "none" }} />
            Refresh
          </button>
          <button
            onClick={() => navigate("/tier1a/dashboard")}
            style={{
              background: COLORS.secondaryButton,
              color: COLORS.title,
              border: `1px solid ${COLORS.border}`,
              padding: "0.5rem 0.8rem",
              borderRadius: "6px",
              fontWeight: 600,
              fontSize: "0.75rem",
              cursor: "pointer",
              transition: "all 0.2s ease",
              display: "flex",
              alignItems: "center",
              gap: "0.3rem",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = COLORS.tableRowHover;
              e.currentTarget.style.transform = "translateY(-1px)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = COLORS.secondaryButton;
              e.currentTarget.style.transform = "translateY(0)";
            }}
          >
            <ArrowLeft size={14} />
            Back to Dashboard
          </button>
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div
          style={{
            padding: "0.6rem",
            background: "#FEF2F2",
            border: `1px solid #FECACA`,
            borderRadius: "6px",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            marginBottom: "0.4rem",
          }}
        >
          <AlertCircle size={16} color="#DC2626" />
          <div>
            <p style={{ fontSize: "0.75rem", fontWeight: 600, color: "#991B1B", margin: 0 }}>Error</p>
            <p style={{ fontSize: "0.7rem", color: "#DC2626", margin: "0.1rem 0 0 0" }}>{error}</p>
          </div>
        </div>
      )}

      {/* Stats Card */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
          gap: "0.4rem",
          marginBottom: "0.4rem",
        }}
      >
        <div
          style={{
            ...cardBase,
            height: "auto",
            padding: "0.5rem",
            transform: "translateY(20px)",
            opacity: 0,
            animation: `cardFadeUp 0.8s cubic-bezier(0.25, 1, 0.5, 1) forwards`,
          }}
          onMouseEnter={(e) => {
            Object.assign(e.currentTarget.style, cardHoverStyle);
          }}
          onMouseLeave={(e) => {
            Object.assign(e.currentTarget.style, cardLeaveStyle);
          }}
        >
          <div style={{ display: "flex", alignItems: "center", marginBottom: "0.4rem" }}>
            <div
              style={{
                position: "relative",
                padding: "0.3rem",
                background: `linear-gradient(135deg, ${COLORS.graph1}, ${COLORS.hover})`,
                width: "1rem",
                height: "1rem",
                borderRadius: "50%",
                boxShadow: `0 1px 4px rgba(255, 122, 0, 0.3)`,
              }}
            >
              <Users
                size={10}
                color="white"
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%, -50%)",
                }}
              />
            </div>
            <div
              style={{
                marginLeft: "0.4rem",
                color: COLORS.title,
                fontSize: "0.75rem",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                flex: 1,
              }}
            >
              Pending Staff Updates
            </div>
          </div>
          <div>
            <p
              style={{
                margin: "0.1rem 0",
                color: COLORS.title,
                fontSize: "1.1rem",
                fontWeight: 700,
                textAlign: "left",
                letterSpacing: "-0.02em",
                opacity: 0,
                animation: "fadeIn 0.8s ease forwards 0.3s",
              }}
            >
              {approvals.length}
            </p>
          </div>
        </div>
      </div>

      {/* Approvals List */}
      <div
        style={{
          ...cardBase,
          animation: "fadeInUp 0.6s ease 0.2s both",
          flex: 1,
          minHeight: 0,
        }}
        onMouseEnter={(e) => {
          Object.assign(e.currentTarget.style, cardHoverStyle);
        }}
        onMouseLeave={(e) => {
          Object.assign(e.currentTarget.style, cardLeaveStyle);
        }}
      >
        <div style={{ marginBottom: "0.5rem", paddingBottom: "0.5rem", borderBottom: `1px solid ${COLORS.border}` }}>
          <div style={{ fontSize: "0.8rem", fontWeight: 700, marginBottom: "0.3rem", color: COLORS.title, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: "0.3rem" }}>
            <Users size={12} color={COLORS.icon} />
            Staff Update Requests
          </div>
          <p style={{ fontSize: "0.65rem", color: COLORS.body, margin: 0 }}>
            {approvals.length} request{approvals.length !== 1 ? 's' : ''} pending approval
          </p>
        </div>
        <div style={{ flex: 1, overflowY: "auto", scrollbarWidth: "none", msOverflowStyle: "none", minWidth: 0 }}>
          {approvals.length === 0 ? (
            <div style={{ padding: "1.5rem 0.3rem", textAlign: "center" }}>
              <Users size={32} color={COLORS.border} style={{ margin: "0 auto 0.5rem" }} />
              <p style={{ fontSize: "0.75rem", color: COLORS.body, fontWeight: 600, margin: 0 }}>No staff updates pending</p>
              <p style={{ fontSize: "0.65rem", color: COLORS.body, margin: "0.2rem 0 0 0", opacity: 0.7 }}>All staff update requests have been processed</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", minWidth: 0 }}>
              {approvals.map((approval, idx) => {
                const staff = approval.staff || {};
                const original = approval.original_data || {};
                const proposed = approval.proposed_data || {};

                // Get all changed fields
                const changes = [
                  getFieldChange(original, proposed, 'first_name', 'First Name'),
                  getFieldChange(original, proposed, 'last_name', 'Last Name'),
                  getFieldChange(original, proposed, 'role', 'Role'),
                  getFieldChange(original, proposed, 'email', 'Email'),
                  getFieldChange(original, proposed, 'mobile', 'Mobile'),
                  getFieldChange(original, proposed, 'sin_number', 'SIN Number'),
                  getFieldChange(original, proposed, 'wage_type', 'Wage Type'),
                  getFieldChange(original, proposed, 'wage_rate', 'Wage Rate'),
                  getFieldChange(original, proposed, 'monthly_apply_attendance_salary', 'Attendance affects monthly pay'),
                  getFieldChange(original, proposed, 'monthly_allotted_days_off', 'Monthly days off'),
                  getFieldChange(original, proposed, 'tier_level', 'Tier'),
                ].filter(Boolean);

                // Check for password change
                if (proposed.password) {
                  changes.push({ displayName: 'Password', original: '••••••••', proposed: 'New password set' });
                }

                return (
                  <div
                    key={approval.id}
                    style={{
                      padding: "0.5rem",
                      background: idx === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent",
                      borderRadius: "4px",
                      border: `1px solid ${COLORS.border}`,
                      transition: "all 0.2s ease",
                      minWidth: 0,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = `rgba(255, 122, 0, 0.08)`;
                      e.currentTarget.style.borderColor = COLORS.graph1;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = idx === 0 ? `rgba(255, 122, 0, 0.05)` : "transparent";
                      e.currentTarget.style.borderColor = COLORS.border;
                    }}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", minWidth: 0 }}>
                      {/* Header */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem", marginBottom: "0.3rem" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.3rem", marginBottom: "0.3rem", flexWrap: "wrap" }}>
                            <span style={{ fontSize: "0.7rem", fontWeight: 700, color: COLORS.title }}>
                              {staff.first_name} {staff.last_name}
                            </span>
                            <span style={{ fontSize: "0.55rem", padding: "0.15rem 0.3rem", borderRadius: "3px", fontWeight: 700, background: "#FEF3C7", color: "#92400E" }}>
                              Pending Approval
                            </span>
                          </div>
                          <div style={{ fontSize: "0.65rem", color: COLORS.body }}>
                            <div style={{ marginBottom: "0.2rem" }}>
                              <span style={{ fontWeight: 600 }}>Requested by:</span> {approval.requested_by_name} (Tier {approval.requested_by_tier})
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
                              <Calendar size={10} color={COLORS.body} />
                              <span>{formatDate(approval.created_at)}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Changes */}
                      {changes.length > 0 && (
                        <div style={{
                          background: COLORS.background,
                          borderRadius: "4px",
                          padding: "0.4rem",
                          border: `1px solid ${COLORS.border}`,
                          marginBottom: "0.3rem"
                        }}>
                          <div style={{ fontSize: "0.65rem", fontWeight: 600, color: COLORS.title, marginBottom: "0.3rem" }}>
                            Proposed Changes:
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.3rem", fontSize: "0.6rem" }}>
                            <div style={{ fontWeight: 600, color: COLORS.body }}>Field</div>
                            <div style={{ fontWeight: 600, color: COLORS.body }}>Current</div>
                            <div style={{ fontWeight: 600, color: COLORS.body }}>Proposed</div>
                            {changes.map((change, i) => (
                              <React.Fragment key={i}>
                                <div style={{ color: COLORS.title, fontWeight: 500 }}>{change.displayName}</div>
                                <div style={{ color: COLORS.body }}>{change.original}</div>
                                <div style={{ color: COLORS.graph1, fontWeight: 600 }}>{change.proposed}</div>
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Actions */}
                      <div style={{ display: "flex", gap: "0.3rem", justifyContent: "flex-end" }}>
                        <button
                          onClick={() => openApproveModal(approval.id)}
                          disabled={!!submittingIds[approval.id]}
                          style={{
                            background: COLORS.graph3,
                            color: "white",
                            border: "none",
                            padding: "0.4rem 0.6rem",
                            borderRadius: "6px",
                            fontWeight: 600,
                            fontSize: "0.7rem",
                            cursor: submittingIds[approval.id] ? "not-allowed" : "pointer",
                            transition: "all 0.2s ease",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.3rem",
                            opacity: submittingIds[approval.id] ? 0.6 : 1,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                          onMouseEnter={(e) => {
                            if (!submittingIds[approval.id]) {
                              e.currentTarget.style.background = "#059669";
                              e.currentTarget.style.transform = "translateY(-1px)";
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!submittingIds[approval.id]) {
                              e.currentTarget.style.background = COLORS.graph3;
                              e.currentTarget.style.transform = "translateY(0)";
                            }
                          }}
                        >
                          <CheckCircle size={12} />
                          {submittingIds[approval.id] ? "Approving..." : "Approve"}
                        </button>
                        <button
                          onClick={() => openRejectModal(approval.id)}
                          disabled={!!submittingIds[approval.id]}
                          style={{
                            background: COLORS.negative,
                            color: "white",
                            border: "none",
                            padding: "0.4rem 0.6rem",
                            borderRadius: "6px",
                            fontWeight: 600,
                            fontSize: "0.7rem",
                            cursor: submittingIds[approval.id] ? "not-allowed" : "pointer",
                            transition: "all 0.2s ease",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.3rem",
                            opacity: submittingIds[approval.id] ? 0.6 : 1,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                          onMouseEnter={(e) => {
                            if (!submittingIds[approval.id]) {
                              e.currentTarget.style.background = "#DC2626";
                              e.currentTarget.style.transform = "translateY(-1px)";
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!submittingIds[approval.id]) {
                              e.currentTarget.style.background = COLORS.negative;
                              e.currentTarget.style.transform = "translateY(0)";
                            }
                          }}
                        >
                          <X size={12} />
                          {submittingIds[approval.id] ? "Rejecting..." : "Reject"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmationModal
        isOpen={modalState.isOpen}
        title={modalState.title}
        type={modalState.type === 'reject' ? 'danger' : 'success'}
        confirmText={modalState.type === 'reject' ? 'Reject' : 'Approve'}
        onConfirm={handleModalConfirm}
        onClose={() => setModalState(prev => ({ ...prev, isOpen: false }))}
        message={modalState.type === 'approve' ? "Are you sure you want to approve this staff update?" : undefined}
      >
        {modalState.type === 'reject' && (
          <div style={{ width: '100%', marginTop: '10px' }}>
            <p style={{ fontSize: '14px', color: '#6B7280', marginBottom: '8px', lineHeight: '1.5' }}>
              Please provide a reason for rejection:
            </p>
            <textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              style={{
                width: '100%',
                minHeight: '80px',
                padding: '10px',
                borderRadius: '6px',
                border: '1px solid #D1D5DB',
                fontSize: '14px',
                fontFamily: 'inherit',
                resize: 'vertical'
              }}
              placeholder="Enter reason here..."
              autoFocus
            />
          </div>
        )}
      </ConfirmationModal>
    </div>
  );
}
