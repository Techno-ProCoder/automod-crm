import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { notifyNavbarStatsRefresh } from "../../contexts/NotificationStatsContext";
import { resolveNotificationLinkForCurrentUser } from "../../utils/notificationActionLink";
import {
  RiErrorWarningLine,
  RiAlertLine,
  RiInformationLine,
  RiCheckDoubleLine,
  RiRefreshLine,
  RiFilterLine,
  RiCloseLine,
  RiCheckLine,
  RiBellLine,
  RiCalendarLine,
  RiCarLine,
  RiUserLine,
  RiMoneyDollarCircleLine,
  RiShoppingCartLine,
  RiShieldCheckLine,
  RiAlertFill,
  RiSettings3Line,
  RiMapPinLine
} from "react-icons/ri";
import { FiMapPin } from "react-icons/fi";
import { showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { formatAttendanceNotificationMessage } from "../../utils/attendanceNotificationMessage";

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  cards: "#F9F9F9",
  success: "#10B981",
  warning: "#f59e0b",
  info: "#3b82f6",
};

const NOTIFICATION_CONFIG = {
  new_booking: { icon: RiCalendarLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "New Booking" },
  job_created: { icon: RiCarLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Job Created" },
  job_assigned: { icon: RiUserLine, color: "#06B6D4", bgColor: "#ECFEFF", label: "Job Assigned" },
  job_assigned_group: { icon: RiUserLine, color: "#06B6D4", bgColor: "#ECFEFF", label: "Job Assigned (Group)" },
  step_assigned: { icon: RiCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Step Assigned" },
  step_assigned_group: { icon: RiCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Step Assigned (Group)" },
  next_step_ready: { icon: RiAlertLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Your Turn" },
  step_replaced_on_job_edit: { icon: RiUserLine, color: "#B91C1C", bgColor: "#FEF2F2", label: "Removed from step" },
  step_assigned_on_job_edit: { icon: RiUserLine, color: "#047857", bgColor: "#ECFDF5", label: "Assigned to step" },
  step_reassigned_on_job_edit: { icon: RiUserLine, color: "#EA580C", bgColor: "#FFF7ED", label: "Step Reassigned" },
  job_started: { icon: RiCarLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Job Started" },
  job_completed: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Job Completed" },
  job_delayed: { icon: RiAlertFill, color: "#EF4444", bgColor: "#FEF2F2", label: "Job Delayed" },
  vehicle_ready: { icon: RiCarLine, color: "#10B981", bgColor: "#ECFDF5", label: "Vehicle Ready" },
  customer_handoff_complete: { icon: RiMoneyDollarCircleLine, color: "#059669", bgColor: "#ECFDF5", label: "Pickup / Payment Done" },
  mid_service_inspection: { icon: RiShieldCheckLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "MID Inspection" },
  job_ready_for_billing: { icon: RiMoneyDollarCircleLine, color: "#10B981", bgColor: "#ECFDF5", label: "Ready for Billing" },
  requested_delivery_reminder: { icon: RiCalendarLine, color: "#0EA5E9", bgColor: "#E0F2FE", label: "Delivery Reminder" },
  low_stock: { icon: RiAlertLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Low Stock" },
  stock_reorder: { icon: RiShoppingCartLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Reorder" },
  po_created: { icon: RiShoppingCartLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "PO Created" },
  po_approval_needed: { icon: RiShieldCheckLine, color: "#EF4444", bgColor: "#FEF2F2", label: "PO Approval" },
  po_approved: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "PO Approved" },
  stock_transfer_request: { icon: RiShoppingCartLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Transfer Request" },
  stock_received: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Stock Received" },
  staff_created: { icon: RiUserLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Staff Created" },
  staff_approval_needed: { icon: RiShieldCheckLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Staff Approval" },
  staff_attendance: { icon: RiCalendarLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Attendance" },
  expertise_added: { icon: RiShieldCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Expertise Added" },
  payment_received: { icon: RiMoneyDollarCircleLine, color: "#10B981", bgColor: "#ECFDF5", label: "Payment" },
  invoice_created: { icon: RiMoneyDollarCircleLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Invoice" },
  invoice_overdue: { icon: RiErrorWarningLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Overdue" },
  system_alert: { icon: RiSettings3Line, color: "#6B7280", bgColor: "#F3F4F6", label: "System" },
  password_changed: { icon: RiShieldCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Password" },
  new_customer: { icon: RiUserLine, color: "#10B981", bgColor: "#ECFDF5", label: "New Customer" },
  customer_updated: { icon: RiUserLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Customer Update" },
  info: { icon: RiInformationLine, color: "#6B7280", bgColor: "#F3F4F6", label: "Info" },
};

const SEVERITY_COLORS = {
  low: { bg: "#F3F4F6", text: "#374151", border: "#D1D5DB" },
  medium: { bg: "#FFF7ED", text: "#C2410C", border: "#FDBA74" },
  high: { bg: "#FEF2F2", text: "#DC2626", border: "#FCA5A5" },
  critical: { bg: "#7F1D1D", text: "#FFFFFF", border: "#DC2626" },
};

export default function Tier3Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState({ status: 'all', type: 'all', severity: 'all' });
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** Resolves notification.location_id → branch name for footer */
  const [locationNameById, setLocationNameById] = useState({});

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = localStorage.getItem("accessToken");
        if (!token) return;
        const { data } = await axios.get(getApiUrl("locations?for_company_booking=true"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled || !data?.success) return;
        const map = {};
        for (const loc of data.locations || []) {
          map[String(loc.id)] = loc.name || "Branch";
        }
        setLocationNameById(map);
      } catch {
        /* footer falls back */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      ::-webkit-scrollbar { width: 0; height: 0; }
      scrollbar-width: none;
      -ms-overflow-style: none;
    `;
    document.head.appendChild(style);
    return () => {
      document.head.removeChild(style);
    };
  }, []);

  const fetchNotifications = useCallback(async (arg) => {
    let showRefreshing = false;
    let silent = false;
    if (arg !== null && typeof arg === 'object' && !Array.isArray(arg)) {
      showRefreshing = Boolean(arg.showRefreshing);
      silent = Boolean(arg.silent);
    } else if (typeof arg === 'boolean') {
      showRefreshing = arg;
    }

    try {
      if (!silent) {
        if (showRefreshing) setRefreshing(true);
        else setLoading(true);
      }

      const token = localStorage.getItem('accessToken');

      if (!silent) {
        try {
          await axios.get(getApiUrl('attendance/check-notify'), {
            headers: { Authorization: `Bearer ${token}` }
          });
        } catch (checkErr) {
          console.error('Error checking attendance notification:', checkErr);
        }
      }

      const params = new URLSearchParams();
      if (filter.status !== 'all') params.append('status', filter.status);
      if (filter.type !== 'all') params.append('type', filter.type);
      if (filter.severity !== 'all') params.append('severity', filter.severity);
      const queryString = params.toString() ? `?${params.toString()}` : '';

      const [notifResponse, statsResponse] = await Promise.all([
        axios.get(getApiUrl(`notifications${queryString}`), {
          headers: { Authorization: `Bearer ${token}` }
        }),
        axios.get(getApiUrl('notifications/stats'), {
          headers: { Authorization: `Bearer ${token}` }
        })
      ]);

      if (notifResponse.data.success) {
        setNotifications(notifResponse.data.notifications || []);
      }
      if (statsResponse.data.success) {
        setStats(statsResponse.data.stats);
      }
      setError(null);
    } catch (err) {
      console.error('Error fetching notifications:', err);
      setError(err.response?.data?.message || 'Failed to fetch notifications');
    } finally {
      if (!silent) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [filter]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchNotifications({ silent: true });
    }, POLL_MS);
    return () => clearInterval(id);
  }, [fetchNotifications]);

  const markAllAsRead = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      await axios.patch(getApiUrl('notifications/mark-all-read'), {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true, read: true })));
      if (stats) {
        setStats(prev => ({ ...prev, unread: 0, read: prev.total || prev.read }));
      }
      notifyNavbarStatsRefresh();
    } catch (err) {
      console.error('Error marking all as read:', err);
      showError("Error", 'Failed to mark all notifications as read');
    }
  };

  const markAsRead = async (id) => {
    try {
      const token = localStorage.getItem('accessToken');
      await axios.patch(getApiUrl(`notifications/${id}/read`), {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications(prev => prev.map(n =>
        n.id === id ? { ...n, is_read: true, read: true } : n
      ));
      if (stats) {
        setStats(prev => ({
          ...prev,
          unread: Math.max(0, prev.unread - 1),
          read: prev.read + 1
        }));
      }
      notifyNavbarStatsRefresh();
    } catch (err) {
      console.error('Error marking as read:', err);
    }
  };

  const getNotificationConfig = (type) => {
    return NOTIFICATION_CONFIG[type] || NOTIFICATION_CONFIG.info;
  };

  const getSeverityStyle = (severity) => {
    return SEVERITY_COLORS[severity] || SEVERITY_COLORS.low;
  };

  const formatTimeDisplay = (createdAt) => {
    const now = new Date();
    const date = new Date(createdAt);
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? "s" : ""} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
    return date.toLocaleDateString();
  };

  const unreadCount =
    stats?.unread ??
    notifications.filter((n) => n.is_read !== true && n.read !== true).length;
  const availableTypes = [...new Set(notifications.map(n => n.type))].filter(Boolean);

  if (loading) {
    return (
      <CrmSkeleton name="tier3-notifications" loading layout="tier3-notifications">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={{ background: theme.background, minHeight: "100vh", padding: "12px", fontFamily: "'Inter', sans-serif" }}>
        <div style={{ background: theme.background, borderRadius: 8, padding: "12px 16px", marginBottom: 12, border: `1px solid ${theme.border}` }}>
          <h1 className="crm-page-header__title">Store Notifications</h1>
          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "4px 10px", background: "#FFF5EB", color: theme.primary, borderRadius: "16px", fontSize: "11px", fontWeight: 600, marginTop: "2px", border: `1px solid ${theme.primary}` }}>
            <FiMapPin size={12} />
            <span>{userLocation}</span>
          </div>
        </div>
        <div style={{ background: theme.background, borderRadius: 8, padding: 40, border: `1px solid ${theme.error}`, textAlign: "center" }}>
          <RiErrorWarningLine size={48} color={theme.error} style={{ marginBottom: 16 }} />
          <h2 style={{ margin: "0 0 8px 0", fontSize: 16, color: theme.textPrimary }}>Error</h2>
          <p style={{ margin: 0, fontSize: 13, color: theme.textSecondary }}>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: theme.background, minHeight: "100vh", fontFamily: "'Inter', sans-serif", padding: "12px" }}>
      <div style={{ background: theme.background, borderRadius: 8, padding: "12px 16px", marginBottom: 12, border: `1px solid ${theme.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <h1 className="crm-page-header__title">Store Notifications</h1>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "4px 10px", background: "#FFF5EB", color: theme.primary, borderRadius: "16px", fontSize: "11px", fontWeight: 600, marginTop: "2px", border: `1px solid ${theme.primary}` }}>
              <FiMapPin size={12} />
              <span>{userLocation}</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {stats && (
              <div style={{ background: theme.background, padding: "12px", borderRadius: "8px", border: `1px solid ${theme.border}`, display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={{ width: "32px", height: "32px", background: "#FFF5EB", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <RiBellLine size={14} color={theme.primary} />
                </div>
                <div>
                  <div style={{ fontSize: "16px", fontWeight: 800, color: theme.primary, lineHeight: 1 }}>{stats.unread || 0}</div>
                  <div style={{ fontSize: "11px", color: theme.textSecondary, fontWeight: 600 }}>Unread</div>
                </div>
              </div>
            )}
            <button
              style={{ background: "#FFFFFF", color: "#344054", padding: "6px 12px", borderRadius: 6, border: "1px solid #D0D5DD", fontWeight: 500, display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 12, height: 34 }}
              onClick={() => setShowFilters(!showFilters)}
            >
              <RiFilterLine size={12} /> Filter
            </button>
            <button
              style={{ background: "#FFFFFF", color: "#344054", padding: "6px 12px", borderRadius: 6, border: "1px solid #D0D5DD", fontWeight: 500, display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 12, height: 34 }}
              onClick={() => fetchNotifications(true)}
              disabled={refreshing}
            >
              <RiRefreshLine size={12} style={{ animation: refreshing ? "spin 1s linear infinite" : "none" }} /> Refresh
            </button>
            {unreadCount > 0 && (
              <button
                style={{ background: theme.primary, color: "#FFFFFF", padding: "6px 12px", borderRadius: 6, border: "none", fontWeight: 600, display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 12, height: 34 }}
                onClick={markAllAsRead}
              >
                <RiCheckDoubleLine size={14} /> Mark all read
              </button>
            )}
          </div>
        </div>
      </div>

      {showFilters && (
        <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 16px", background: "#F9FAFB", border: `1px solid ${theme.border}`, borderRadius: "8px", marginBottom: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <label style={{ fontSize: "0.7rem", fontWeight: 600, color: "#6B7280", textTransform: "uppercase" }}>Status</label>
            <select style={{ padding: "6px 10px", borderRadius: "4px", border: "1px solid #D1D5DB", background: "#FFFFFF", fontSize: "0.8rem", minWidth: "100px" }} value={filter.status} onChange={(e) => setFilter(prev => ({ ...prev, status: e.target.value }))}>
              <option value="all">All</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <label style={{ fontSize: "0.7rem", fontWeight: 600, color: "#6B7280", textTransform: "uppercase" }}>Type</label>
            <select style={{ padding: "6px 10px", borderRadius: "4px", border: "1px solid #D1D5DB", background: "#FFFFFF", fontSize: "0.8rem", minWidth: "100px" }} value={filter.type} onChange={(e) => setFilter(prev => ({ ...prev, type: e.target.value }))}>
              <option value="all">All Types</option>
              {availableTypes.map(type => (
                <option key={type} value={type}>{getNotificationConfig(type).label}</option>
              ))}
            </select>
          </div>
          <button style={{ display: "flex", alignItems: "center", gap: "4px", padding: "6px 10px", background: "#FFFFFF", border: "1px solid #D1D5DB", borderRadius: "4px", fontSize: "0.75rem", color: "#6B7280", cursor: "pointer" }} onClick={() => setFilter({ status: 'all', type: 'all', severity: 'all' })}>
            <RiCloseLine size={14} /> Clear
          </button>
        </div>
      )}

      <div style={{ background: theme.background, borderRadius: 8, border: `1px solid ${theme.border}`, padding: 12 }}>
        {notifications.length === 0 ? (
          <div style={{ textAlign: "center", padding: 40, color: theme.textSecondary }}>
            <RiBellLine size={48} style={{ marginBottom: 16, opacity: 0.5 }} />
            <h3 style={{ margin: "0 0 8px 0", fontSize: 16, color: theme.textPrimary }}>No notifications yet</h3>
            <p style={{ margin: 0, fontSize: 12 }}>You'll see store-related notifications here when they arrive</p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {notifications.map((n) => {
              const config = getNotificationConfig(n.type);
              const IconComponent = config.icon;
              const isUnread = !n.is_read && !n.read;
              const severityStyle = getSeverityStyle(n.severity);

              return (
                <div key={n.id} style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 12,
                  padding: 12,
                  background: isUnread ? "#FFFBF5" : theme.cards,
                  borderRadius: 6,
                  border: `1px solid ${isUnread ? theme.primary : theme.border}`,
                  borderLeft: `4px solid ${isUnread ? theme.primary : theme.border}`,
                  cursor: "pointer",
                  transition: "all 0.2s"
                }} onClick={() => isUnread && markAsRead(n.id)}>
                  <div style={{
                    width: 36,
                    height: 36,
                    background: config.bgColor,
                    borderRadius: 6,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}>
                    <IconComponent size={20} color={config.color} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{
                      display: "inline-block",
                      padding: "2px 8px",
                      background: config.bgColor,
                      color: config.color,
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      marginBottom: 4,
                    }}>
                      {config.label}
                    </div>
                    <p style={{ margin: "0 0 6px 0", fontSize: 13, color: theme.textPrimary, fontWeight: 500 }}>
                      {formatAttendanceNotificationMessage(n.message)}
                    </p>
                    <div style={{ display: "flex", gap: 12, fontSize: 11, color: theme.textSecondary, alignItems: "center" }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <FiMapPin size={10} />{" "}
                        {(() => {
                          const lid =
                            n.location_id !== undefined && n.location_id !== null && String(n.location_id).trim() !== ""
                              ? String(n.location_id)
                              : null;
                          if (!lid) return "—";
                          return locationNameById[lid] || "Branch";
                        })()}
                      </span>
                      <span>{formatTimeDisplay(n.created_at)}</span>
                      {n.action_link && (
                        <button
                          type="button"
                          style={{ color: theme.primary, textDecoration: "none", fontWeight: 600, background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            const link = resolveNotificationLinkForCurrentUser(n.action_link);
                            if (link) navigate(link);
                          }}
                        >
                          View →
                        </button>
                      )}
                    </div>
                  </div>
                  {isUnread && <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: theme.primary, flexShrink: 0, marginTop: 4 }}></div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
