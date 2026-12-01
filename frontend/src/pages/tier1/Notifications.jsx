import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { notifyNavbarStatsRefresh } from "../../contexts/NotificationStatsContext";
import { resolveNotificationLinkForCurrentUser } from "../../utils/notificationActionLink";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { formatAttendanceNotificationMessage } from "../../utils/attendanceNotificationMessage";

// Add global styles for animations
if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `
    @keyframes spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }
  `;
  if (!document.head.querySelector('style[data-notifications-spin]')) {
    style.setAttribute('data-notifications-spin', 'true');
    document.head.appendChild(style);
  }
}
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
  RiAddLine,
  RiStarLine
} from "react-icons/ri";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";

// Notification type to icon/color mapping
const NOTIFICATION_CONFIG = {
  // Jobs & Bookings
  new_booking: { icon: RiCalendarLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "New Booking" },
  job_created: { icon: RiAddLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Job Created" },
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

  // Inventory
  low_stock: { icon: RiAlertLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Low Stock" },
  stock_reorder: { icon: RiShoppingCartLine, color: "#F59E0B", bgColor: "#FFFBEB", label: "Reorder" },
  po_created: { icon: RiShoppingCartLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "PO Created" },
  po_approval_needed: { icon: RiShieldCheckLine, color: "#EF4444", bgColor: "#FEF2F2", label: "PO Approval" },
  po_approved: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "PO Approved" },
  po_finalized: { icon: RiCheckDoubleLine, color: "#10B981", bgColor: "#ECFDF5", label: "PO Finalized" },
  stock_transfer_request: { icon: RiShoppingCartLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Transfer Request" },
  stock_transfer_approved: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Transfer Approved" },
  stock_received: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Stock Received" },

  // Staff
  staff_created: { icon: RiUserLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Staff Created" },
  staff_approval_needed: { icon: RiShieldCheckLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Staff Approval" },
  staff_approved: { icon: RiCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Staff Approved" },
  staff_attendance: { icon: RiUserLine, color: "#6B7280", bgColor: "#F3F4F6", label: "Attendance" },
  attendance_low_day_rating: { icon: RiStarLine, color: "#DC2626", bgColor: "#FEF2F2", label: "Low day rating" },
  expertise_added: { icon: RiShieldCheckLine, color: "#8B5CF6", bgColor: "#F5F3FF", label: "Expertise Added" },

  // Finance
  payment_received: { icon: RiMoneyDollarCircleLine, color: "#10B981", bgColor: "#ECFDF5", label: "Payment" },
  invoice_created: { icon: RiMoneyDollarCircleLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Invoice" },
  invoice_overdue: { icon: RiErrorWarningLine, color: "#EF4444", bgColor: "#FEF2F2", label: "Overdue" },

  // System
  system_alert: { icon: RiSettings3Line, color: "#6B7280", bgColor: "#F3F4F6", label: "System" },
  password_changed: { icon: RiShieldCheckLine, color: "#10B981", bgColor: "#ECFDF5", label: "Password" },
  new_customer: { icon: RiUserLine, color: "#10B981", bgColor: "#ECFDF5", label: "New Customer" },
  customer_updated: { icon: RiUserLine, color: "#3B82F6", bgColor: "#EFF6FF", label: "Customer Update" },

  // Default
  info: { icon: RiInformationLine, color: "#6B7280", bgColor: "#F3F4F6", label: "Info" },
};

const SEVERITY_COLORS = {
  low: { bg: "#F3F4F6", text: "#374151", border: "#D1D5DB" },
  medium: { bg: "#FFF7ED", text: "#C2410C", border: "#FDBA74" },
  high: { bg: "#FEF2F2", text: "#DC2626", border: "#FCA5A5" },
  critical: { bg: "#7F1D1D", text: "#FFFFFF", border: "#DC2626" },
};

export default function Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);
  const [filter, setFilter] = useState({ status: 'all', type: 'all', severity: 'all' });
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [userTier, setUserTier] = useState(null);
  const [activeTab, setActiveTab] = useState('notifications'); // 'notifications' or 'settings'
  useTabFromUrl(setActiveTab, ["notifications", "settings"]);
  const [notificationSettings, setNotificationSettings] = useState({
    yellow_towels: {
      enabled: true,
      day_of_week: 5, // Friday
      time: "10:00",
      target_tiers: [2, 3, 4]
    },
    travel_path: {
      enabled: true,
      interval_hours: 2,
      target_tiers: [2, 3]
    }
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "danger"
  });


  // Get user tier level from localStorage
  useEffect(() => {
    const userData = localStorage.getItem('userData');
    if (userData) {
      try {
        const user = JSON.parse(userData);
        setUserTier(user.tier_level || user.tierLevel || 1);
      } catch (err) {
        console.error('Error parsing user data:', err);
        setUserTier(1); // Default to tier 1
      }
    } else {
      // Fallback to userTier from localStorage
      const tier = localStorage.getItem('userTier');
      setUserTier(tier ? parseInt(tier) : 1);
    }
  }, []);

  // Inject global scrollbar styles on component mount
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

      // Build query params based on filters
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
    if (activeTab === 'settings') {
      fetchNotificationSettings();
    }
  }, [fetchNotifications, activeTab]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (activeTab !== 'notifications') return;
      fetchNotifications({ silent: true });
    }, POLL_MS);
    return () => clearInterval(id);
  }, [activeTab, fetchNotifications]);

  const fetchNotificationSettings = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('notifications/settings'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setNotificationSettings(response.data.settings);
      }
    } catch (err) {
      console.error('Error fetching notification settings:', err);
      showError('Failed to load notification settings');
    }
  };

  const saveNotificationSettings = async () => {
    try {
      setSavingSettings(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(getApiUrl('notifications/settings'), notificationSettings, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        showSuccess('Notification settings saved successfully!');
      } else {
        showError(response.data.message || 'Failed to save settings');
      }
    } catch (err) {
      console.error('Error saving notification settings:', err);
      showError(err.response?.data?.message || 'Failed to save notification settings');
    } finally {
      setSavingSettings(false);
    }
  };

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
      showError('Failed to mark all notifications as read');
    }
  };

  const markAsRead = async (id) => {
    try {
      const token = localStorage.getItem('accessToken');
      await axios.patch(getApiUrl(`notifications/${id}/read`), {}, {
        headers: { Authorization: `Bearer ${token}` }
      });

      // Update local state
      setNotifications(prev => prev.map(n =>
        n.id === id ? { ...n, is_read: true, read: true } : n
      ));

      // Update stats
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



  const createTestNotifications = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      await axios.post(getApiUrl('notifications/test'), {}, {
        headers: { Authorization: `Bearer ${token}` }
      });

      showSuccess('Test notifications created successfully!');
      fetchNotifications(true);
    } catch (err) {
      console.error('Error creating test notifications:', err);
      showError(err.response?.data?.message || 'Failed to create test notifications');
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

  // Rewrite action_link for the viewer's tier (e.g. /tier5/jobs → /tier1/jobs for Tier 1 users)
  const getAdjustedActionLink = (notification) => {
    if (!notification.action_link) return null;
    return resolveNotificationLinkForCurrentUser(notification.action_link);
  };

  const unreadCount =
    stats?.unread ??
    notifications.filter((n) => n.is_read !== true && n.read !== true).length;

  // Get unique types for filter dropdown
  const availableTypes = [...new Set(notifications.map(n => n.type))].filter(Boolean);

  if (loading) {
    return (
      <CrmSkeleton name="tier1-notifications" loading layout="tier1-notifications">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={styles.container}>
        <div style={styles.headerContainer}>
          <div style={styles.headerContent}>
            <div style={styles.headerText}>
              <h1 style={styles.headerTitle}>Notifications</h1>
              <p style={styles.headerSubtitle}>Stay updated on all activity across your workshop</p>
            </div>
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
    <div style={styles.container}>
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={() => setConfirmationModal({ ...confirmationModal, isOpen: false })}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={confirmationModal.onConfirm}
        type={confirmationModal.type}
      />

      {/* Header Container - Matching Inventory Page */}
      <div style={styles.headerContainer}>
        <div style={styles.headerContent}>
          <div style={styles.headerText}>
            <h1 style={styles.headerTitle}>Notifications</h1>
            <p style={styles.headerSubtitle}>Stay updated on all activity across your workshop</p>
          </div>
          {activeTab === 'notifications' && (
            <div style={styles.headerStats}>
              {stats && (
                <>
                  <div style={styles.headerStatCard}>
                    <div style={styles.headerStatIcon}>
                      <RiBellLine size={12} />
                    </div>
                    <div style={styles.headerStatInfo}>
                      <span style={styles.headerStatValue}>{stats.total}</span>
                      <span style={styles.headerStatLabel}>Total</span>
                    </div>
                  </div>
                  <div style={{ ...styles.headerStatCard, ...styles.headerStatCardWarning }}>
                    <div style={{ ...styles.headerStatIcon, ...styles.headerStatIconWarning }}>
                      <RiAlertLine size={12} />
                    </div>
                    <div style={styles.headerStatInfo}>
                      <span style={{ ...styles.headerStatValue, color: "#DC2626" }}>{stats.unread}</span>
                      <span style={styles.headerStatLabel}>Unread</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tabs Section - Matching Inventory Page */}
      <div style={styles.tabs} className="tier1-tabs-scroll">
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'notifications' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('notifications')}
        >
          <RiBellLine size={14} />
          Notifications
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'settings' ? styles.activeTab : {})
          }}
          onClick={() => setActiveTab('settings')}
        >
          <RiSettings3Line size={14} />
          Settings
        </button>
      </div>

      {/* Content Area - Matching Inventory Page */}
      <div style={styles.content}>
        {/* Notifications Tab */}
        {activeTab === 'notifications' && (
          <div style={styles.section}>
            {/* Section Header with Actions */}
            <div style={styles.sectionHeader}>
              <h2 style={styles.sectionTitle}>All Notifications</h2>
              <div style={styles.headerActions}>
                <button
                  style={styles.secondaryButton}
                  onClick={() => setShowFilters(!showFilters)}
                  title="Filter"
                >
                  <RiFilterLine size={14} />
                  Filter
                </button>
                <button
                  style={styles.secondaryButton}
                  onClick={() => fetchNotifications(true)}
                  disabled={refreshing}
                  title="Refresh"
                >
                  <RiRefreshLine size={14} />
                  Refresh
                </button>
                {unreadCount > 0 && (
                  <button style={styles.primaryButton} onClick={markAllAsRead}>
                    <RiCheckDoubleLine size={14} />
                    Mark all read
                  </button>
                )}
              </div>
            </div>

            {/* Filter Bar */}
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
                      <option key={type} value={type}>
                        {getNotificationConfig(type).label}
                      </option>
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

                {/* Admin Actions */}
                <div style={styles.adminActions}>
                  <button style={styles.testButton} onClick={createTestNotifications}>
                    <RiAddLine size={14} /> Test Data
                  </button>
                </div>
              </div>
            )}

            {/* Stats Summary */}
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

            {/* Notifications List */}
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
                      {/* Icon */}
                      <div style={{
                        ...styles.iconWrapper,
                        background: config.bgColor
                      }}>
                        <IconComponent size={20} color={config.color} />
                      </div>

                      {/* Content */}
                      <div style={styles.cardContent}>
                        <div style={styles.topRow}>
                          <span style={{
                            ...styles.typeBadge,
                            background: config.bgColor,
                            color: config.color
                          }}>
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
                          {getAdjustedActionLink(n) && (
                            <button
                              style={{
                                ...styles.actionLink,
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                padding: 0,
                                fontFamily: 'inherit'
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(getAdjustedActionLink(n));
                              }}
                            >
                              View →
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Actions */}
                      <div style={styles.cardActions}>
                        {isUnread && <div style={styles.unreadDot}></div>}

                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Settings Tab */}
        {activeTab === 'settings' && (
          <div style={styles.section}>
            <div style={styles.settingsContainer}>
              <div style={styles.settingsCard}>
                <h2 style={styles.settingsTitle}>Notification Timing Settings</h2>
                <p style={styles.settingsSubtitle}>Configure when automated notifications are sent</p>

                {/* Yellow Towels Settings */}
                <div style={styles.settingSection}>
                  <div style={styles.settingHeader}>
                    <h3 style={styles.settingName}>🟡 Yellow Towels Reminder</h3>
                    <label style={styles.toggle}>
                      <input
                        type="checkbox"
                        checked={notificationSettings.yellow_towels.enabled}
                        onChange={(e) => setNotificationSettings(prev => ({
                          ...prev,
                          yellow_towels: { ...prev.yellow_towels, enabled: e.target.checked }
                        }))}
                        style={{ opacity: 0, width: 0, height: 0 }}
                      />
                      <span style={{
                        ...styles.toggleSlider,
                        background: notificationSettings.yellow_towels.enabled ? "#FF7A00" : "#D1D5DB"
                      }}>
                        <span style={{
                          position: "absolute",
                          height: "18px",
                          width: "18px",
                          left: notificationSettings.yellow_towels.enabled ? "23px" : "3px",
                          bottom: "3px",
                          background: "#FFFFFF",
                          transition: "0.3s",
                          borderRadius: "50%",
                          boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                        }}></span>
                      </span>
                    </label>
                  </div>
                  <p style={styles.settingDescription}>
                    Weekly reminder to change yellow towels and related items. Sent to Tier 2, 3, and 4 users.
                  </p>

                  {notificationSettings.yellow_towels.enabled && (
                    <div style={styles.settingFields}>
                      <div style={styles.fieldGroup}>
                        <label style={styles.fieldLabel}>Day of Week</label>
                        <select
                          style={styles.fieldInput}
                          value={notificationSettings.yellow_towels.day_of_week}
                          onChange={(e) => setNotificationSettings(prev => ({
                            ...prev,
                            yellow_towels: { ...prev.yellow_towels, day_of_week: parseInt(e.target.value) }
                          }))}
                        >
                          <option value={0}>Sunday</option>
                          <option value={1}>Monday</option>
                          <option value={2}>Tuesday</option>
                          <option value={3}>Wednesday</option>
                          <option value={4}>Thursday</option>
                          <option value={5}>Friday</option>
                          <option value={6}>Saturday</option>
                        </select>
                      </div>

                      <div style={styles.fieldGroup}>
                        <label style={styles.fieldLabel}>Time</label>
                        <input
                          type="time"
                          style={styles.fieldInput}
                          value={notificationSettings.yellow_towels.time}
                          onChange={(e) => setNotificationSettings(prev => ({
                            ...prev,
                            yellow_towels: { ...prev.yellow_towels, time: e.target.value }
                          }))}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Travel Path Settings */}
                <div style={styles.settingSection}>
                  <div style={styles.settingHeader}>
                    <h3 style={styles.settingName}>🛤️ Travel Path Check</h3>
                    <label style={styles.toggle}>
                      <input
                        type="checkbox"
                        checked={notificationSettings.travel_path.enabled}
                        onChange={(e) => setNotificationSettings(prev => ({
                          ...prev,
                          travel_path: { ...prev.travel_path, enabled: e.target.checked }
                        }))}
                        style={{ opacity: 0, width: 0, height: 0 }}
                      />
                      <span style={{
                        ...styles.toggleSlider,
                        background: notificationSettings.travel_path.enabled ? "#FF7A00" : "#D1D5DB"
                      }}>
                        <span style={{
                          position: "absolute",
                          height: "18px",
                          width: "18px",
                          left: notificationSettings.travel_path.enabled ? "23px" : "3px",
                          bottom: "3px",
                          background: "#FFFFFF",
                          transition: "0.3s",
                          borderRadius: "50%",
                          boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                        }}></span>
                      </span>
                    </label>
                  </div>
                  <p style={styles.settingDescription}>
                    Routine check reminder to follow assigned routes and visit all covered areas/stores. Sent to Tier 2 and 3 users.
                  </p>

                  {notificationSettings.travel_path.enabled && (
                    <div style={styles.settingFields}>
                      <div style={styles.fieldGroup}>
                        <label style={styles.fieldLabel}>Interval (Hours)</label>
                        <input
                          type="number"
                          min="1"
                          max="24"
                          style={styles.fieldInput}
                          value={notificationSettings.travel_path.interval_hours}
                          onChange={(e) => setNotificationSettings(prev => ({
                            ...prev,
                            travel_path: { ...prev.travel_path, interval_hours: parseInt(e.target.value) || 2 }
                          }))}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Save Button */}
                <div className="crm-modal-footer" style={styles.settingsActions}>
                  <button
                    style={styles.saveButton}
                    onClick={saveNotificationSettings}
                    disabled={savingSettings}
                  >
                    {savingSettings ? 'Saving...' : 'Save Settings'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    fontFamily: "'Inter', sans-serif",
    padding: "12px",
    background: "#FFFFFF",
    minHeight: "100vh",
    boxSizing: "border-box",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  },
  headerContainer: {
    background: "#FFFFFF",
    borderRadius: "8px",
    padding: "12px 16px",
    marginBottom: "12px",
    border: "1px solid #E5E5E5",
  },
  headerContent: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px"
  },
  headerText: {
    flex: 1
  },
  headerTitle: {
    color: "#1A1A1A",
    margin: 0,
    fontSize: "18px",
    fontWeight: 700,
    marginBottom: "2px",
  },
  headerSubtitle: {
    margin: 0,
    color: "#4B4B4B",
    fontSize: "11px",
    fontWeight: 500
  },
  headerStats: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    flexWrap: "wrap",
  },
  headerStatCard: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 10px",
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    minWidth: "auto",
  },
  headerStatCardWarning: {
    borderColor: "#FECACA",
  },
  headerStatIcon: {
    width: "24px",
    height: "24px",
    borderRadius: "4px",
    background: "#FFF5EB",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FF7A00",
    flexShrink: 0,
  },
  headerStatIconWarning: {
    background: "#FFF0F0",
    color: "#DC2626",
  },
  headerStatInfo: {
    display: "flex",
    flexDirection: "column",
    gap: 0,
    lineHeight: 1.2,
  },
  headerStatValue: {
    fontSize: "14px",
    fontWeight: 700,
    color: "#1A1A1A",
    lineHeight: 1,
  },
  headerStatLabel: {
    fontSize: "10px",
    color: "#4B4B4B",
    fontWeight: 500,
    lineHeight: 1,
    marginTop: "2px",
  },
  filterBar: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "12px 20px",
    background: "#F9FAFB",
    borderBottom: "1px solid #E5E5E5",
    flexWrap: "wrap"
  },
  filterGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "4px"
  },
  filterLabel: {
    fontSize: "0.7rem",
    fontWeight: 600,
    color: "#6B7280",
    textTransform: "uppercase"
  },
  filterSelect: {
    padding: "6px 10px",
    borderRadius: "4px",
    border: "1px solid #D1D5DB",
    background: "#FFFFFF",
    fontSize: "0.8rem",
    minWidth: "100px"
  },
  clearFilterButton: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 10px",
    background: "#FFFFFF",
    border: "1px solid #D1D5DB",
    borderRadius: "4px",
    fontSize: "0.75rem",
    color: "#6B7280",
    cursor: "pointer"
  },
  adminActions: {
    display: "flex",
    gap: "8px",
    marginLeft: "auto"
  },
  testButton: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 10px",
    background: "#EFF6FF",
    border: "1px solid #3B82F6",
    borderRadius: "4px",
    fontSize: "0.75rem",
    color: "#3B82F6",
    cursor: "pointer",
    fontWeight: 500
  },
  cleanupButton: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 10px",
    background: "#FEF2F2",
    border: "1px solid #EF4444",
    borderRadius: "4px",
    fontSize: "0.75rem",
    color: "#EF4444",
    cursor: "pointer",
    fontWeight: 500
  },
  severityStats: {
    display: "flex",
    gap: "8px",
    marginBottom: "16px",
    flexWrap: "wrap"
  },
  severityStat: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    borderRadius: "20px",
    fontSize: "0.75rem",
    fontWeight: 600
  },
  severityCount: {
    fontWeight: 700
  },
  severityLabel: {
    textTransform: "capitalize"
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: "0",
    padding: "0"
  },
  card: {
    display: "flex",
    alignItems: "flex-start",
    gap: "14px",
    padding: "14px 20px",
    background: "#FFFFFF",
    borderBottom: "1px solid #F8F8F8",
    borderLeft: "4px solid #E5E5E5",
    cursor: "pointer",
    transition: "all 0.2s ease",
    position: "relative"
  },
  unreadCard: {
    background: "#FFFBF5",
    borderLeft: "4px solid #FF7A00"
  },
  iconWrapper: {
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0
  },
  cardContent: {
    flex: 1,
    minWidth: 0
  },
  topRow: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    marginBottom: "6px",
    flexWrap: "wrap"
  },
  typeBadge: {
    fontSize: "0.7rem",
    fontWeight: 600,
    padding: "3px 8px",
    borderRadius: "4px"
  },
  severityBadge: {
    fontSize: "0.6rem",
    fontWeight: 700,
    padding: "2px 6px",
    borderRadius: "3px"
  },
  message: {
    fontSize: "0.875rem",
    color: "#1A1A1A",
    lineHeight: "1.5",
    marginBottom: "6px"
  },
  timeRow: {
    display: "flex",
    alignItems: "center",
    gap: "12px"
  },
  time: {
    fontSize: "0.75rem",
    color: "#6B7280"
  },
  actionLink: {
    fontSize: "0.75rem",
    color: "#FF7A00",
    textDecoration: "none",
    fontWeight: 600
  },
  cardActions: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: "8px",
    flexShrink: 0
  },
  unreadDot: {
    width: "10px",
    height: "10px",
    borderRadius: "50%",
    background: "#FF7A00"
  },
  deleteBtn: {
    background: "transparent",
    border: "none",
    padding: "4px",
    cursor: "pointer",
    color: "#9CA3AF",
    borderRadius: "4px",
    transition: "all 0.2s"
  },
  empty: {
    padding: "60px 40px",
    textAlign: "center",
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "8px"
  },
  emptyText: {
    fontSize: "1rem",
    fontWeight: 600,
    color: "#1A1A1A",
    margin: 0
  },
  emptySubtext: {
    fontSize: "0.85rem",
    color: "#6B7280",
    margin: 0
  },
  loadingContainer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "60px",
    gap: "16px"
  },
  spinner: {
    width: "40px",
    height: "40px",
    border: "3px solid #E5E5E5",
    borderTop: "3px solid #FF7A00",
    borderRadius: "50%",
    animation: "spin 1s linear infinite"
  },
  loadingText: {
    fontSize: "0.9rem",
    color: "#6B7280"
  },
  errorContainer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "60px",
    gap: "16px",
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5"
  },
  errorText: {
    fontSize: "0.9rem",
    color: "#EF4444",
    margin: 0
  },
  retryButton: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "8px 16px",
    background: "#FF7A00",
    color: "#FFFFFF",
    border: "none",
    borderRadius: "6px",
    fontSize: "0.85rem",
    fontWeight: 600,
    cursor: "pointer"
  },
  tabs: {
    display: "flex",
    gap: "0.5rem",
    marginBottom: "12px",
    borderBottom: "1px solid #E5E5E5"
  },
  tab: {
    padding: "0.5rem 1rem",
    background: "none",
    border: "none",
    borderBottom: "2px solid transparent",
    fontWeight: 600,
    color: "#4B4B4B",
    cursor: "pointer",
    transition: "all 0.2s",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "13px"
  },
  activeTab: {
    color: "#FF7A00",
    borderBottom: "2px solid #FF7A00"
  },
  content: {
    background: "#FFFFFF",
    borderRadius: "8px",
    border: "1px solid #E5E5E5",
    overflow: "hidden"
  },
  section: {
    minHeight: "400px"
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 20px",
    background: "#f9f9f9",
    borderBottom: "1px solid #E5E5E5"
  },
  sectionTitle: {
    fontSize: "16px",
    color: "#1A1A1A",
    margin: 0,
    fontWeight: 700
  },
  headerActions: {
    display: "flex",
    gap: "8px",
    alignItems: "center",
  },
  primaryButton: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "6px 12px",
    background: "#FF7A00",
    color: "#FFFFFF",
    border: "none",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 500,
    height: "34px",
    transition: "all 0.2s ease"
  },
  secondaryButton: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    padding: "6px 12px",
    background: "#FFFFFF",
    color: "#344054",
    border: "1px solid #D0D5DD",
    borderRadius: "6px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: 500,
    height: "34px",
    transition: "all 0.2s ease"
  },
  settingsContainer: {
    padding: "24px 20px"
  },
  settingsCard: {
    maxWidth: "800px"
  },
  settingsTitle: {
    fontSize: "1.5rem",
    fontWeight: 700,
    color: "#1A1A1A",
    margin: "0 0 8px 0"
  },
  settingsSubtitle: {
    fontSize: "0.875rem",
    color: "#6B7280",
    margin: "0 0 24px 0"
  },
  settingSection: {
    padding: "20px",
    background: "#F9FAFB",
    borderRadius: "8px",
    marginBottom: "20px",
    border: "1px solid #E5E5E5"
  },
  settingHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "8px"
  },
  settingName: {
    fontSize: "1.125rem",
    fontWeight: 600,
    color: "#1A1A1A",
    margin: 0
  },
  settingDescription: {
    fontSize: "0.875rem",
    color: "#6B7280",
    margin: "0 0 16px 0"
  },
  settingFields: {
    display: "flex",
    gap: "16px",
    flexWrap: "wrap"
  },
  fieldGroup: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    minWidth: "200px"
  },
  fieldLabel: {
    fontSize: "0.75rem",
    fontWeight: 600,
    color: "#374151",
    textTransform: "uppercase"
  },
  fieldInput: {
    padding: "8px 12px",
    borderRadius: "6px",
    border: "1px solid #D1D5DB",
    background: "#FFFFFF",
    fontSize: "0.875rem",
    color: "#1A1A1A"
  },
  toggle: {
    position: "relative",
    display: "inline-block",
    width: "44px",
    height: "24px"
  },
  toggleSlider: {
    position: "absolute",
    cursor: "pointer",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "#D1D5DB",
    transition: "0.3s",
    borderRadius: "24px"
  },
  settingsActions: {
    display: "flex",
    justifyContent: "center",
    marginTop: "24px"
  },
  saveButton: {
    padding: "10px 24px",
    background: "#FF7A00",
    color: "#FFFFFF",
    border: "none",
    borderRadius: "6px",
    fontSize: "0.875rem",
    fontWeight: 600,
    cursor: "pointer",
    transition: "background 0.2s"
  }
};
