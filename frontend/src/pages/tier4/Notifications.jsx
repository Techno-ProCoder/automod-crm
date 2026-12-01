import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { notifyNavbarStatsRefresh } from "../../contexts/NotificationStatsContext";
import { resolveNotificationLinkForCurrentUser } from "../../utils/notificationActionLink";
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
  RiShoppingCartLine,
  RiShieldCheckLine,
  RiAlertFill,
  RiMapPinLine,
  RiMoneyDollarCircleLine
} from "react-icons/ri";
import { FiAlertCircle } from "react-icons/fi";
import { showError } from "../../components/shared/NotificationContainer";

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
  job_ready_for_billing: { icon: RiInformationLine, color: "#10B981", bgColor: "#ECFDF5", label: "Ready for Billing" },
  requested_delivery_reminder: { icon: RiCalendarLine, color: "#0EA5E9", bgColor: "#E0F2FE", label: "Delivery Reminder" },
  low_stock: { icon: RiAlertLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Low Stock" },
  stock_reorder: { icon: RiShoppingCartLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Reorder" },
  stock_transfer_request: { icon: RiShoppingCartLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Transfer Request" },
  staff_created: { icon: RiUserLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Staff Created" },
  staff_approval_needed: { icon: RiShieldCheckLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Staff Approval" },
  staff_attendance: { icon: RiCalendarLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Attendance" },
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

export default function Tier4Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userLocation, setUserLocation] = useState('Location Not Set');
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState({ status: 'all', type: 'all', severity: 'all' });
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);


  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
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

      if (notifResponse.data?.success) {
        setNotifications(notifResponse.data.notifications || []);
      }
      if (statsResponse.data?.success) {
        setStats(statsResponse.data.stats);
      }
      setError(null);
    } catch (err) {
      console.error('Error fetching notifications:', err);
      setError(err?.response?.data?.message || 'Failed to fetch notifications');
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
      <CrmSkeleton name="tier4-notifications" loading layout="tier4-notifications">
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
            <p style={styles.subtitle}>Stay updated on all activity across your workshop</p>
            <div style={styles.locationBadge}>📍 {userLocation}</div>
          </div>
        </div>
        <div style={styles.errorBox}>
          <FiAlertCircle size={48} />
          <h2 style={{ margin: "8px 0 4px 0" }}>Error</h2>
          <div style={{ color: "#6b7280" }}>{error}</div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.heading}>Notifications</h1>
          <p style={styles.subtitle}>Stay updated on all activity across your workshop</p>
          <div style={styles.locationBadge}>📍 {userLocation}</div>
        </div>
        <div style={styles.headerActions}>
          {stats && (
            <div style={styles.statBadge}>
              <span style={styles.statNumber}>{stats.unread || 0}</span>
              <span style={styles.statLabel}>Unread</span>
            </div>
          )}
          <button
            style={styles.iconButton}
            onClick={() => setShowFilters(!showFilters)}
            title="Filter"
          >
            <RiFilterLine size={16} />
          </button>
          <button
            style={{ ...styles.iconButton, ...(refreshing ? styles.spinning : {}) }}
            onClick={() => fetchNotifications(true)}
            disabled={refreshing}
            title="Refresh"
          >
            <RiRefreshLine size={16} />
          </button>
          {unreadCount > 0 && (
            <button style={styles.markAllButton} onClick={markAllAsRead}>
              <RiCheckDoubleLine size={14} />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {showFilters && (
        <div style={styles.filterBar}>
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Status</label>
            <select style={styles.filterSelect} value={filter.status} onChange={(e) => setFilter(prev => ({ ...prev, status: e.target.value }))}>
              <option value="all">All</option>
              <option value="unread">Unread</option>
              <option value="read">Read</option>
            </select>
          </div>
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>Type</label>
            <select style={styles.filterSelect} value={filter.type} onChange={(e) => setFilter(prev => ({ ...prev, type: e.target.value }))}>
              <option value="all">All Types</option>
              {availableTypes.map(type => (
                <option key={type} value={type}>{getNotificationConfig(type).label}</option>
              ))}
            </select>
          </div>
          <button style={styles.clearFilterButton} onClick={() => setFilter({ status: 'all', type: 'all', severity: 'all' })}>
            <RiCloseLine size={14} /> Clear
          </button>
        </div>
      )}

      <div style={styles.list}>
        {notifications.length === 0 ? (
          <div style={styles.emptyBox}>
            <RiBellLine size={48} color="#D1D5DB" />
            <h3 style={{ marginTop: 8, marginBottom: 6, color: "#6b7280" }}>No notifications yet</h3>
            <div style={{ color: "#9CA3AF", maxWidth: 420, textAlign: "center" }}>
              You'll see workshop-related notifications here when they arrive
            </div>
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
                  </div>
                  <div style={styles.message}>{formatAttendanceNotificationMessage(n.message)}</div>
                  <div style={styles.meta}>
                    <span style={styles.metaItem}>📍 {userLocation}</span>
                    <span style={styles.metaItem}>{formatTimeDisplay(n.created_at)}</span>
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
                <div style={styles.rightMeta}>
                  {isUnread && <div style={styles.unreadDot}></div>}
                </div>
              </div>
            );
          })
        )}
      </div>
      <style>{`@keyframes tier4-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

const styles = {
  page: { background: "#FFFFFF", minHeight: "100vh", padding: "16px", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" },
  header: { background: "#FFFFFF", border: "1px solid #E5E5E5", borderRadius: "8px", padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px", flexWrap: "wrap", gap: "12px" },
  heading: { margin: 0, fontSize: 18, fontWeight: 700, color: "#1A1A1A", marginBottom: "2px" },
  subtitle: { margin: 0, fontSize: "0.85rem", color: "#4B4B4B" },
  locationBadge: { display: "inline-block", marginTop: 8, padding: "4px 10px", background: "#E0E7FF", color: "#3730A3", borderRadius: 16, fontSize: "0.75rem", fontWeight: 600 },
  headerActions: { display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" },
  statBadge: { display: "flex", flexDirection: "column", alignItems: "center", padding: "6px 12px", background: "#FFF7ED", borderRadius: "6px", border: "1px solid #FF7A00", minWidth: "50px" },
  statNumber: { fontSize: "1rem", fontWeight: 700, color: "#1A1A1A" },
  statLabel: { fontSize: "0.65rem", color: "#6B7280", textTransform: "uppercase" },
  iconButton: { background: "#F9FAFB", border: "1px solid #E5E5E5", borderRadius: "6px", padding: "8px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#4B4B4B", transition: "all 0.2s" },
  spinning: { animation: "tier4-spin 1s linear infinite" },
  markAllButton: { background: "#FF7A00", color: "#FFFFFF", border: "none", borderRadius: "6px", padding: "6px 12px", fontSize: "0.8rem", fontWeight: 500, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", transition: "background 0.2s ease" },
  filterBar: { display: "flex", alignItems: "center", gap: "12px", padding: "12px 16px", background: "#F9FAFB", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "16px", flexWrap: "wrap" },
  filterGroup: { display: "flex", flexDirection: "column", gap: "4px" },
  filterLabel: { fontSize: "0.7rem", fontWeight: 600, color: "#6B7280", textTransform: "uppercase" },
  filterSelect: { padding: "6px 10px", borderRadius: "4px", border: "1px solid #D1D5DB", background: "#FFFFFF", fontSize: "0.8rem", minWidth: "100px" },
  clearFilterButton: { display: "flex", alignItems: "center", gap: "4px", padding: "6px 10px", background: "#FFFFFF", border: "1px solid #D1D5DB", borderRadius: "4px", fontSize: "0.75rem", color: "#6B7280", cursor: "pointer" },
  list: { display: "flex", flexDirection: "column", gap: "10px" },
  card: { display: "flex", alignItems: "flex-start", gap: "12px", padding: "12px 14px", borderRadius: "8px", background: "#FFFFFF", border: "1px solid #E5E5E5", borderLeft: "4px solid #E5E5E5", cursor: "pointer", transition: "all 0.2s ease", position: "relative" },
  unreadCard: { background: "#FFF3E6", borderLeft: "4px solid #FF7A00" },
  iconWrapper: { width: "36px", height: "36px", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  content: { flex: 1, minWidth: 0 },
  topRow: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" },
  typeBadge: { fontSize: "0.7rem", fontWeight: 600, padding: "3px 8px", borderRadius: "4px" },
  message: { fontSize: "0.8rem", color: "#4B4B4B", lineHeight: "1.4", marginBottom: "8px" },
  meta: { display: "flex", gap: "10px", alignItems: "center", color: "#6b7280", fontSize: "0.75rem", flexWrap: "wrap" },
  metaItem: { fontWeight: 500 },
  actionLink: { fontSize: "0.75rem", color: "#FF7A00", textDecoration: "none", fontWeight: 600 },
  rightMeta: { display: "flex", alignItems: "center", flexDirection: "column", gap: 6, flexShrink: 0 },
  unreadDot: { width: "8px", height: "8px", borderRadius: "50%", background: "#FF7A00" },
  emptyBox: { padding: "40px", textAlign: "center", color: "#4B4B4B", background: "#FFFFFF", borderRadius: "8px", border: "1px solid #E5E5E5", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 },
  loadingSpinner: { width: 32, height: 32, border: "4px solid #EAEAEA", borderTopColor: "#FF7A00", borderRadius: "50%", animation: "tier4-spin 1s linear infinite" },
  errorBox: { padding: "40px", textAlign: "center", color: "#ef4444", background: "#FFFFFF", borderRadius: "8px", border: "1px solid #E5E5E5", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }
};
