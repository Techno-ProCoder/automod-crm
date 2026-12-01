import React, { useEffect, useState, useCallback } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { getApiUrl } from "../../utils/apiPrefix";
import { notifyNavbarStatsRefresh } from "../../contexts/NotificationStatsContext";
import {
  RiErrorWarningLine,
  RiAlertLine,
  RiInformationLine,
  RiCheckDoubleLine,
  RiRefreshLine,
  RiCheckLine,
  RiBellLine,
  RiCarLine,
  RiUserLine,
  RiCalendarLine,
  RiMoneyDollarCircleLine
} from "react-icons/ri";

import { resolveNotificationLinkForCurrentUser } from "../../utils/notificationActionLink";
import { showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { formatAttendanceNotificationMessage } from "../../utils/attendanceNotificationMessage";

// Notification types relevant to Tier 8 (Driver / SKH)
const NOTIFICATION_CONFIG = {
  job_created: { icon: RiCarLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "New Job" },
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
  job_delayed: { icon: RiAlertLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Job Delayed" },
  vehicle_ready: { icon: RiCarLine, color: "#10B981", bgColor: "#ECFDF5", label: "Vehicle Ready" },
  requested_delivery_reminder: { icon: RiCalendarLine, color: "#0EA5E9", bgColor: "#E0F2FE", label: "Delivery Reminder" },
  customer_handoff_complete: { icon: RiMoneyDollarCircleLine, color: "#059669", bgColor: "#ECFDF5", label: "Pickup / Payment Done" },
  staff_attendance: { icon: RiCalendarLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Attendance" },
  system_alert: { icon: RiInformationLine, color: "#6B7280", bgColor: "#F3F4F6", label: "System" },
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

export default function Tier8Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const lastCheckedDateRef = React.useRef(null);


  const fetchNotifications = useCallback(async (a, b) => {
    let showRefreshing = false;
    let skipAttendanceCheck = false;
    let silent = false;
    if (a !== null && typeof a === 'object' && !Array.isArray(a)) {
      showRefreshing = Boolean(a.showRefreshing);
      skipAttendanceCheck = Boolean(a.skipAttendanceCheck);
      silent = Boolean(a.silent);
    } else {
      showRefreshing = Boolean(a);
      skipAttendanceCheck = Boolean(b);
    }

    try {
      if (!silent) {
        if (showRefreshing) setRefreshing(true);
        else setLoading(true);
      }

      const token = localStorage.getItem('accessToken');

      const today = new Date().toISOString().split('T')[0];
      if (!silent && !skipAttendanceCheck && lastCheckedDateRef.current !== today) {
        try {
          await axios.get(getApiUrl('attendance/check-notify'), {
            headers: { Authorization: `Bearer ${token}` }
          });
          lastCheckedDateRef.current = today;
        } catch (checkErr) {
          console.error('Error checking attendance notification:', checkErr);
        }
      }

      const [notifResponse, statsResponse] = await Promise.all([
        axios.get(getApiUrl('notifications'), {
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
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchNotifications({ silent: true, skipAttendanceCheck: true });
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

  if (loading) {
    return (
      <CrmSkeleton name="tier8-notifications" loading layout="tier8-notifications">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={styles.page}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.heading}>My Notifications</h1>
            <p style={styles.subtitle}>Stay updated on your job assignments</p>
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
          <h1 style={styles.heading}>My Notifications</h1>
          <p style={styles.subtitle}>Stay updated on your job assignments</p>
        </div>
        <div style={styles.headerActions}>
          {stats && (
            <div style={styles.statBadge}>
              <div style={styles.statNumber}>{stats.unread || 0}</div>
              <div style={styles.statLabel}>Unread</div>
            </div>
          )}
          <button
            style={{ ...styles.refreshButton, ...(refreshing ? styles.spinning : {}) }}
            onClick={() => fetchNotifications(true, false)}
            disabled={refreshing}
            title="Refresh"
          >
            <RiRefreshLine size={16} />
          </button>
          {unreadCount > 0 && (
            <button style={styles.markAllButton} onClick={markAllAsRead}>
              <RiCheckDoubleLine size={16} />
              Mark all read
            </button>
          )}
        </div>
      </div>

      <div style={styles.list}>
        {notifications.length === 0 ? (
          <div style={styles.empty}>
            <RiBellLine size={48} color="#D1D5DB" />
            <p style={styles.emptyText}>No notifications</p>
            <p style={styles.emptySubtext}>You're all caught up! New job assignments will appear here.</p>
          </div>
        ) : (
          notifications.map((n) => {
            const config = getNotificationConfig(n.type);
            const IconComponent = config.icon;
            const isUnread = !n.is_read && !n.read;

            return (
              <div
                key={n.id}
                style={{
                  ...styles.card,
                  ...(isUnread ? styles.unreadCard : {}),
                  borderLeft: `4px solid ${isUnread ? '#FF7A00' : '#E5E5E5'}`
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
                  <div style={styles.timeRow}>
                    <span style={styles.time}>{formatTimeDisplay(n.created_at)}</span>
                    {n.action_link && (
                      <Link
                        to={resolveNotificationLinkForCurrentUser(n.action_link) || n.action_link}
                        style={styles.actionLink}
                        onClick={(e) => e.stopPropagation()}
                      >
                        View Job →
                      </Link>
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
  statBadge: { display: "flex", flexDirection: "column", alignItems: "center", padding: "8px 14px", background: "#FFF7ED", borderRadius: "8px", border: "1px solid #FF7A00", minWidth: "60px" },
  statNumber: { fontSize: "1.2rem", fontWeight: 700, color: "#1A1A1A", lineHeight: 1 },
  statLabel: { fontSize: "0.7rem", color: "#6B7280", textTransform: "uppercase", marginTop: "2px" },
  refreshButton: { background: "#F9FAFB", border: "1px solid #E5E5E5", borderRadius: "6px", padding: "8px", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "#4B4B4B", transition: "all 0.2s" },
  spinning: { animation: "spin 1s linear infinite" },
  markAllButton: { background: "#FF7A00", color: "#FFFFFF", border: "none", borderRadius: "6px", padding: "8px 14px", fontSize: "0.8rem", fontWeight: 600, display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", transition: "background 0.2s ease" },
  list: { display: "flex", flexDirection: "column", gap: "10px" },
  card: { display: "flex", alignItems: "flex-start", gap: "14px", padding: "14px 16px", borderRadius: "8px", background: "#FFFFFF", border: "1px solid #E5E5E5", borderLeft: "4px solid #E5E5E5", cursor: "pointer", transition: "all 0.2s ease", position: "relative" },
  unreadCard: { background: "#FFFBF5" },
  iconWrapper: { width: "40px", height: "40px", borderRadius: "10px", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  content: { flex: 1, minWidth: 0 },
  topRow: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" },
  typeBadge: { fontSize: "0.7rem", fontWeight: 600, padding: "3px 8px", borderRadius: "4px" },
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






