import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { notifyNavbarStatsRefresh } from "../../contexts/NotificationStatsContext";
import { resolveNotificationLinkForCurrentUser } from "../../utils/notificationActionLink";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { formatAttendanceNotificationMessage } from "../../utils/attendanceNotificationMessage";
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
  RiStarLine
} from "react-icons/ri";

// Notification type to icon/color mapping
const NOTIFICATION_CONFIG = {
  new_booking: { icon: RiCalendarLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "New Booking" },
  job_created: { icon: RiCarLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Job Created" },
  job_assigned: { icon: RiUserLine, color: "#06B6D4", bgColor: "#ECFEFF", label: "Job Assigned" },
  job_assigned_group: { icon: RiUserLine, color: "#06B6D4", bgColor: "#ECFEFF", label: "Job Assigned (Group)" },
  step_assigned: { icon: RiCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Step Assigned" },
  step_assigned_group: { icon: RiCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Step Assigned (Group)" },
  next_step_ready: { icon: RiAlertLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Your Turn" },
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
  staff_attendance: { icon: RiUserLine, color: "#6B7280", bgColor: "#F3F4F6", label: "Attendance" },
  attendance_low_day_rating: { icon: RiStarLine, color: "#DC2626", bgColor: "#FEF2F2", label: "Low day rating" },
  expertise_added: { icon: RiShieldCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Expertise Added" },
  payment_received: { icon: RiMoneyDollarCircleLine, color: "#10B981", bgColor: "#ECFDF5", label: "Payment" },
  invoice_created: { icon: RiMoneyDollarCircleLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Invoice" },
  invoice_overdue: { icon: RiErrorWarningLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Overdue" },
  system_alert: { icon: RiSettings3Line, color: "#6B7280", bgColor: "#F3F4F6", label: "System" },
  password_changed: { icon: RiShieldCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Password" },
  new_customer: { icon: RiUserLine, color: "#10B981", bgColor: "#ECFDF5", label: "New Customer" },
  customer_updated: { icon: RiUserLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Customer Update" },
  opening_sheet_reminder: { icon: RiInformationLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Opening Sheet" },
  closing_sheet_reminder: { icon: RiInformationLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Closing Sheet" },
  info: { icon: RiInformationLine, color: "#6B7280", bgColor: "#F3F4F6", label: "Info" },
};

const SEVERITY_COLORS = {
  low: { bg: "#F3F4F6", text: "#374151", border: "#D1D5DB" },
  medium: { bg: "#FFF7ED", text: "#C2410C", border: "#FDBA74" },
  high: { bg: "#FEF2F2", text: "#DC2626", border: "#FCA5A5" },
  critical: { bg: "#7F1D1D", text: "#FFFFFF", border: "#DC2626" },
};

const SHEET_REMINDER_TYPES = ["opening_sheet_reminder", "closing_sheet_reminder"];

/**
 * Deduplicate notifications so the same reminder doesn't show multiple times.
 * - For opening/closing sheet reminders: one per type+message (keep newest by created_at).
 * - For others: one per type+message+created_at.
 */
function deduplicateNotifications(list) {
  if (!Array.isArray(list) || list.length === 0) return list;

  const isSheetReminder = (n) =>
    n.type && SHEET_REMINDER_TYPES.includes(n.type);

  const byKey = new Map();
  for (const n of list) {
    const messageNorm = (n.message || "").trim();
    const key = isSheetReminder(n)
      ? `${n.type}|${messageNorm}`
      : `${n.type}|${messageNorm}|${n.created_at || ""}`;
    const existing = byKey.get(key);
    if (
      !existing ||
      new Date(n.created_at) > new Date(existing.created_at)
    ) {
      byKey.set(key, n);
    }
  }
  return [...byKey.values()].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );
}

export default function Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState({ status: 'all', type: 'all', severity: 'all' });
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
        const raw = notifResponse.data.notifications || [];
        setNotifications(deduplicateNotifications(raw));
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
      <CrmSkeleton name="tier2-notifications" loading layout="tier2-notifications">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={styles.page}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.heading}>Notifications</h1>
            <p style={styles.subtitle}>Stay updated on all activity across your area</p>
          </div>
        </div>
        <div style={styles.errorContainer}>
          <RiErrorWarningLine size={48} color="#EF4444" />
          <p style={styles.errorText}>{error}</p>
          <button style={styles.retryButton} onClick={() => fetchNotifications()}>
            <RiRefreshLine size={16} /> Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.heading}>Notifications</h1>
          <p style={styles.subtitle}>Stay updated on all activity across your area</p>
        </div>
        <div style={styles.headerActions}>
          <div style={styles.statsBadges}>
            {stats && (
              <>
                <div style={styles.statBadge}>
                  <span style={styles.statNumber}>{stats.total}</span>
                  <span style={styles.statLabel}>Total</span>
                </div>
                <div style={{ ...styles.statBadge, ...styles.unreadBadge }}>
                  <span style={styles.statNumber}>{stats.unread}</span>
                  <span style={styles.statLabel}>Unread</span>
                </div>
              </>
            )}
          </div>
          <button
            style={styles.iconButton}
            onClick={() => setShowFilters(!showFilters)}
            title="Filter"
          >
            <RiFilterLine size={18} />
          </button>
          <button
            style={{ ...styles.iconButton, ...(refreshing ? styles.spinning : {}) }}
            onClick={() => fetchNotifications(true)}
            disabled={refreshing}
            title="Refresh"
          >
            <RiRefreshLine size={18} />
          </button>
          {unreadCount > 0 && (
            <button style={styles.markAllButton} onClick={markAllAsRead}>
              <RiCheckDoubleLine size={16} />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {showFilters && (
        <div style={styles.filterBar}>
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Status</label>
            <select
              style={styles.filterSelect}
              value={filter.status}
              onChange={(e) => setFilter(prev => ({ ...prev, status: e.target.value }))}
            >
              <option value="all">All</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          </div>
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Type</label>
            <select
              style={styles.filterSelect}
              value={filter.type}
              onChange={(e) => setFilter(prev => ({ ...prev, type: e.target.value }))}
            >
              <option value="all">All Types</option>
              {availableTypes.map(type => (
                <option key={type} value={type}>{getNotificationConfig(type).label}</option>
              ))}
            </select>
          </div>
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Severity</label>
            <select
              style={styles.filterSelect}
              value={filter.severity}
              onChange={(e) => setFilter(prev => ({ ...prev, severity: e.target.value }))}
            >
              <option value="all">All</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <button
            style={styles.clearFilterButton}
            onClick={() => setFilter({ status: 'all', type: 'all', severity: 'all' })}
          >
            <RiCloseLine size={14} /> Clear
          </button>
        </div>
      )}

      {stats && stats.by_severity && (
        <div style={styles.severityStats}>
          {Object.entries(stats.by_severity).map(([severity, count]) => {
            if (count === 0) return null;
            const style = getSeverityStyle(severity);
            return (
              <div
                key={severity}
                style={{
                  ...styles.severityStat,
                  background: style.bg,
                  color: style.text,
                  border: `1px solid ${style.border}`
                }}
              >
                <span style={styles.severityCount}>{count}</span>
                <span style={styles.severityLabel}>{severity}</span>
              </div>
            );
          })}
        </div>
      )}

      <div style={styles.list}>
        {notifications.length === 0 ? (
          <div style={styles.empty}>
            <RiBellLine size={48} color="#D1D5DB" />
            <p style={styles.emptyText}>No notifications</p>
            <p style={styles.emptySubtext}>You're all caught up!</p>
          </div>
        ) : (
          notifications.map((n) => {
            const config = getNotificationConfig(n.type);
            const IconComponent = config.icon;
            const isUnread = !n.is_read && !n.read;
            const severityStyle = getSeverityStyle(n.severity);

            return (
              <div
                key={n.id}
                style={{
                  ...styles.card,
                  ...(isUnread ? styles.unreadCard : {}),
                  borderLeftColor: n.severity === 'high' || n.severity === 'critical'
                    ? severityStyle.border
                    : (isUnread ? '#FF7A00' : '#E5E5E5')
                }}
                onClick={() => isUnread && markAsRead(n.id)}
              >
                <div style={{ ...styles.iconWrapper, background: config.bgColor }}>
                  <IconComponent size={20} color={config.color} />
                </div>
                <div style={styles.content}>
                  <div style={styles.topRow}>
                    <span style={{ ...styles.typeBadge, background: config.bgColor, color: config.color }}>
                      {config.label}
                    </span>
                    {(n.severity === 'high' || n.severity === 'critical') && (
                      <span style={{
                        ...styles.severityBadge,
                        background: severityStyle.bg,
                        color: severityStyle.text,
                        border: `1px solid ${severityStyle.border}`
                      }}>
                        {n.severity.toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div style={styles.message}>{formatAttendanceNotificationMessage(n.message)}</div>
                  <div style={styles.timeRow}>
                    <span style={styles.time}>{formatTimeDisplay(n.created_at)}</span>
                    {n.action_link && (
                      <button
                        type="button"
                        style={{ ...styles.actionLink, background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: "inherit" }}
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
                <div style={styles.cardActions}>
                  {isUnread && <div style={styles.unreadDot}></div>}
                </div>
              </div>
            );
          })
        )}
      </div>
      <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

const styles = {
  page: { background: "#FFFFFF", minHeight: "100vh", padding: "16px", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" },
  header: { background: "#FFFFFF", border: "1px solid #E5E5E5", borderRadius: "8px", padding: "16px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "12px" },
  heading: { margin: 0, fontSize: 18, fontWeight: 700, color: "#1A1A1A", marginBottom: "2px" },
  subtitle: { margin: 0, fontSize: "0.85rem", color: "#4B4B4B" },
  headerActions: { display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" },
  statsBadges: { display: "flex", gap: "8px" },
  statBadge: { display: "flex", flexDirection: "column", alignItems: "center", padding: "6px 12px", background: "#F3F4F6", borderRadius: "6px", minWidth: "50px" },
  unreadBadge: { background: "#FFF7ED", border: "1px solid #FF7A00" },
  statNumber: { fontSize: "1rem", fontWeight: 700, color: "#1A1A1A" },
  statLabel: { fontSize: "0.65rem", color: "#6B7280", textTransform: "uppercase" },
  iconButton: { background: "#F9FAFB", border: "1px solid #E5E5E5", borderRadius: "6px", padding: "8px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#4B4B4B", transition: "all 0.2s" },
  spinning: { animation: "spin 1s linear infinite" },
  markAllButton: { background: "#FF7A00", color: "#FFFFFF", border: "none", borderRadius: "6px", padding: "8px 14px", fontSize: "0.8rem", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", transition: "background 0.2s ease" },
  filterBar: { display: "flex", alignItems: "center", gap: "12px", padding: "12px 16px", background: "#F9FAFB", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "16px", flexWrap: "wrap" },
  filterGroup: { display: "flex", flexDirection: "column", gap: "4px" },
  filterLabel: { fontSize: "0.7rem", fontWeight: 600, color: "#6B7280", textTransform: "uppercase" },
  filterSelect: { padding: "6px 10px", borderRadius: "4px", border: "1px solid #D1D5DB", background: "#FFFFFF", fontSize: "0.8rem", minWidth: "100px" },
  clearFilterButton: { display: "flex", alignItems: "center", gap: "4px", padding: "6px 10px", background: "#FFFFFF", border: "1px solid #D1D5DB", borderRadius: "4px", fontSize: "0.75rem", color: "#6B7280", cursor: "pointer" },
  severityStats: { display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" },
  severityStat: { display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px", borderRadius: "20px", fontSize: "0.75rem", fontWeight: 600 },
  severityCount: { fontWeight: 700 },
  severityLabel: { textTransform: "capitalize" },
  list: { display: "flex", flexDirection: "column", gap: "10px" },
  card: { display: "flex", alignItems: "flex-start", gap: "14px", padding: "14px 16px", borderRadius: "8px", background: "#FFFFFF", border: "1px solid #E5E5E5", borderLeft: "4px solid #E5E5E5", cursor: "pointer", transition: "all 0.2s ease", position: "relative" },
  unreadCard: { background: "#FFFBF5", borderLeft: "4px solid #FF7A00" },
  iconWrapper: { width: "40px", height: "40px", borderRadius: "10px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  content: { flex: 1, minWidth: 0 },
  topRow: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" },
  typeBadge: { fontSize: "0.7rem", fontWeight: 600, padding: "3px 8px", borderRadius: "4px" },
  severityBadge: { fontSize: "0.6rem", fontWeight: 700, padding: "2px 6px", borderRadius: "3px" },
  message: { fontSize: "0.875rem", color: "#1A1A1A", lineHeight: "1.5", marginBottom: "6px" },
  timeRow: { display: "flex", alignItems: "center", gap: "12px" },
  time: { fontSize: "0.75rem", color: "#6B7280" },
  actionLink: { fontSize: "0.75rem", color: "#FF7A00", textDecoration: "none", fontWeight: 600 },
  cardActions: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "8px", flexShrink: 0 },
  unreadDot: { width: "10px", height: "10px", borderRadius: "50%", background: "#FF7A00" },
  empty: { padding: "60px 40px", textAlign: "center", background: "#FFFFFF", borderRadius: "8px", border: "1px solid #E5E5E5", display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" },
  emptyText: { fontSize: "1rem", fontWeight: 600, color: "#1A1A1A", margin: 0 },
  emptySubtext: { fontSize: "0.85rem", color: "#6B7280", margin: 0 },
  loadingContainer: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "60px", gap: "16px" },
  spinner: { width: "40px", height: "40px", border: "3px solid #E5E5E5", borderTop: "3px solid #FF7A00", borderRadius: "50%", animation: "spin 1s linear infinite" },
  loadingText: { fontSize: "0.9rem", color: "#6B7280" },
  errorContainer: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "60px", gap: "16px", background: "#FFFFFF", borderRadius: "8px", border: "1px solid #E5E5E5" },
  errorText: { fontSize: "0.9rem", color: "#EF4444", margin: 0 },
  retryButton: { display: "flex", alignItems: "center", gap: "6px", padding: "8px 16px", background: "#FF7A00", color: "#FFFFFF", border: "none", borderRadius: "6px", fontSize: "0.85rem", fontWeight: 600, cursor: "pointer" }
};
