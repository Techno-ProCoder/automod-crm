import React, { useState, useEffect, useCallback } from 'react';
import {
  FiBell,
  FiCheck,
  FiAlertCircle,
  FiInfo,
  FiCheckCircle,
  FiClock
} from 'react-icons/fi';
import axios from 'axios';
import { getApiUrl } from '../../utils/apiPrefix';
import { notifyNavbarStatsRefresh } from '../../contexts/NotificationStatsContext';
import { resolveNotificationLinkForCurrentUser } from '../../utils/notificationActionLink';
import { useNavigate } from 'react-router-dom';
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { timestampInDateRange } from "../../utils/tableDateRangeFilter";
import { formatAttendanceNotificationMessage } from "../../utils/attendanceNotificationMessage";

function formatNotificationTitle(type) {
  if (!type || typeof type !== 'string') return 'Notification';
  return type
    .split('_')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

const Notifications = () => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState('all'); // all, unread, read
  const [notifDateFrom, setNotifDateFrom] = useState('');
  const [notifDateTo, setNotifDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchNotifications = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const headers = { Authorization: `Bearer ${token}` };
      const [response, unreadCountResponse] = await Promise.all([
        axios.get(getApiUrl('notifications'), { headers }),
        axios.get(getApiUrl('notifications/unread-count'), { headers }).catch(() => null),
      ]);
      const list = response.data?.success
        ? (response.data.notifications || [])
        : (Array.isArray(response.data) ? response.data : []);
      setNotifications(list);
      if (unreadCountResponse?.data?.success) {
        setUnreadCount(unreadCountResponse.data.unreadCount ?? 0);
      } else if (response.data?.success) {
        setUnreadCount(list.filter((n) => n.is_read !== true).length);
      }
      if (!silent) setLoading(false);
    } catch (error) {
      console.error('Error fetching notifications:', error);
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications(false);
  }, [fetchNotifications]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchNotifications(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [fetchNotifications]);

  const markAsRead = async (id) => {
    try {
      const token = localStorage.getItem('accessToken');
      await axios.patch(getApiUrl(`notifications/${id}/read`), {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      notifyNavbarStatsRefresh();
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const markAllAsRead = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      await axios.patch(getApiUrl('notifications/mark-all-read'), {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      notifyNavbarStatsRefresh();
    } catch (error) {
      console.error('Error marking all as read:', error);
    }
  };



  const getNotificationIcon = (type) => {
    switch (type) {
      case 'success': return <FiCheckCircle className="icon-success" />;
      case 'warning': return <FiAlertCircle className="icon-warning" />;
      case 'error': return <FiAlertCircle className="icon-error" />;
      default: return <FiInfo className="icon-info" />;
    }
  };

  const filteredNotifications = notifications.filter(n => {
    if (filter === 'unread' && n.is_read) return false;
    if (filter === 'read' && !n.is_read) return false;
    return timestampInDateRange(n.created_at, notifDateFrom, notifDateTo);
  });

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInMinutes = Math.floor((now - date) / (1000 * 60));

    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}h ago`;

    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) return `${diffInDays}d ago`;

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <div className="notifications-container">
      <div className="notifications-header">
        <div className="header-left">
          <h1>
            <FiBell className="header-icon" />
            Notifications
            {unreadCount > 0 && (
              <span className="unread-badge">{unreadCount}</span>
            )}
          </h1>
        </div>
        <div className="header-actions">
          {unreadCount > 0 && (
            <button onClick={markAllAsRead} className="btn-mark-all">
              <FiCheck /> Mark all as read
            </button>
          )}
        </div>
      </div>

      <div className="filter-tabs">
        <button
          className={filter === 'all' ? 'active' : ''}
          onClick={() => setFilter('all')}
        >
          All ({notifications.length})
        </button>
        <button
          className={filter === 'unread' ? 'active' : ''}
          onClick={() => setFilter('unread')}
        >
          Unread ({unreadCount})
        </button>
        <button
          className={filter === 'read' ? 'active' : ''}
          onClick={() => setFilter('read')}
        >
          Read ({notifications.length - unreadCount})
        </button>
        <span className="filter-tabs-date-label">Date</span>
        <input
          type="date"
          className="filter-tabs-date-input"
          value={notifDateFrom}
          onChange={(e) => setNotifDateFrom(e.target.value)}
          title="From"
        />
        <input
          type="date"
          className="filter-tabs-date-input"
          value={notifDateTo}
          onChange={(e) => setNotifDateTo(e.target.value)}
          title="To"
        />
      </div>

      <div className="notifications-list">
        {loading ? (
          <CrmSkeleton name="shared-notifications" loading layout="shared-notifications">
            <div style={{ minHeight: "40vh", width: "100%" }} />
          </CrmSkeleton>
        ) : filteredNotifications.length > 0 ? (
          filteredNotifications.map((notification) => (
            <div
              key={notification.id}
              className={`notification-item ${!notification.is_read ? 'unread' : ''}`}
            >
              <div className="notification-icon">
                {getNotificationIcon(notification.type)}
              </div>
              <div className="notification-content">
                <h3>{notification.title || formatNotificationTitle(notification.type)}</h3>
                <p>{formatAttendanceNotificationMessage(notification.message)}</p>
                <span className="notification-time">
                  <FiClock size={12} />
                  {formatTime(notification.created_at)}
                </span>
                {notification.action_link && (
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ marginLeft: '0.75rem', width: 'auto', padding: '0 0.5rem', fontSize: '0.75rem', fontWeight: 600, color: '#3b82f6' }}
                    onClick={() => {
                      const link = resolveNotificationLinkForCurrentUser(notification.action_link);
                      if (link) navigate(link);
                    }}
                  >
                    View →
                  </button>
                )}
              </div>
              <div className="notification-actions">
                {!notification.is_read && (
                  <button
                    onClick={() => markAsRead(notification.id)}
                    className="btn-icon"
                    title="Mark as read"
                  >
                    <FiCheck />
                  </button>
                )}

              </div>
            </div>
          ))
        ) : (
          <div className="empty-state">
            <FiBell size={64} />
            <h3>No notifications</h3>
            <p>You're all caught up! Check back later for updates.</p>
          </div>
        )}
      </div>

      <style jsx>{`
        .notifications-container {
          max-width: 1000px;
          margin: 0 auto;
          padding: 2rem;
        }

        .notifications-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 2rem;
        }

        .header-left h1 {
          margin: 0;
          color: #1e293b;
          font-size: 2rem;
          display: flex;
          align-items: center;
          gap: 0.75rem;
        }

        .header-icon {
          color: #3b82f6;
        }

        .unread-badge {
          padding: 0.25rem 0.75rem;
          background: #ef4444;
          color: white;
          border-radius: 20px;
          font-size: 0.875rem;
          font-weight: 600;
        }

        .header-actions {
          display: flex;
          gap: 0.75rem;
        }

        .btn-mark-all {
          padding: 0.75rem 1.5rem;
          background: #3b82f6;
          color: white;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          transition: background 0.2s;
        }

        .btn-mark-all:hover {
          background: #2563eb;
        }

        .filter-tabs {
          display: flex;
          flex-wrap: nowrap;
          align-items: center;
          gap: 0.5rem;
          margin-bottom: 1.5rem;
          padding: 0.5rem;
          background: white;
          border-radius: 12px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
          overflow-x: auto;
          max-width: 100%;
        }

        .filter-tabs-date-label {
          margin-left: 0.5rem;
          font-size: 0.75rem;
          color: #64748b;
          font-weight: 600;
          white-space: nowrap;
          flex-shrink: 0;
        }

        .filter-tabs-date-input {
          flex-shrink: 0;
          width: auto;
          min-width: 124px;
          max-width: 152px;
          padding: 6px 8px;
          border-radius: 6px;
          border: 1px solid #e2e8f0;
          font-size: 12px;
          box-sizing: border-box;
        }

        .filter-tabs button {
          flex: 0 0 auto;
          padding: 0.75rem 1rem;
          background: transparent;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          color: #64748b;
          cursor: pointer;
          transition: all 0.2s;
        }

        .filter-tabs button.active {
          background: #3b82f6;
          color: white;
        }

        .notifications-list {
          background: white;
          border-radius: 12px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
          overflow: hidden;
        }

        .notification-item {
          display: flex;
          gap: 1rem;
          padding: 1.5rem;
          border-bottom: 1px solid #f1f5f9;
          transition: background 0.2s;
        }

        .notification-item:last-child {
          border-bottom: none;
        }

        .notification-item.unread {
          background: #f0f9ff;
          border-left: 4px solid #3b82f6;
        }

        .notification-item:hover {
          background: #f9fafb;
        }

        .notification-icon {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        .icon-success {
          color: #10b981;
          font-size: 1.5rem;
        }

        .icon-warning {
          color: #f59e0b;
          font-size: 1.5rem;
        }

        .icon-error {
          color: #ef4444;
          font-size: 1.5rem;
        }

        .icon-info {
          color: #3b82f6;
          font-size: 1.5rem;
        }

        .notification-content {
          flex: 1;
        }

        .notification-content h3 {
          margin: 0 0 0.5rem 0;
          color: #1e293b;
          font-size: 1rem;
          font-weight: 600;
        }

        .notification-content p {
          margin: 0 0 0.5rem 0;
          color: #64748b;
          font-size: 0.875rem;
          line-height: 1.5;
        }

        .notification-time {
          display: flex;
          align-items: center;
          gap: 0.25rem;
          color: #9ca3af;
          font-size: 0.75rem;
        }

        .notification-actions {
          display: flex;
          gap: 0.5rem;
          align-items: flex-start;
        }

        .btn-icon {
          width: 36px;
          height: 36px;
          border: none;
          background: #f1f5f9;
          color: #64748b;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.2s;
        }

        .btn-icon:hover {
          background: #e2e8f0;
        }



        .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 4rem 2rem;
          color: #9ca3af;
        }

        .empty-state h3 {
          margin: 1rem 0 0.5rem 0;
          color: #64748b;
        }

        .empty-state p {
          margin: 0;
          color: #9ca3af;
          font-size: 0.875rem;
        }

        .loading {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 4rem 2rem;
          gap: 1rem;
        }

        .spinner {
          width: 40px;
          height: 40px;
          border: 4px solid #e5e7eb;
          border-top-color: #3b82f6;
          border-radius: 50%;
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        @media (max-width: 768px) {
          .notifications-container {
            padding: 1rem;
          }

          .notifications-header {
            flex-direction: column;
            align-items: flex-start;
            gap: 1rem;
          }

          .filter-tabs {
            flex-direction: column;
          }

          .notification-item {
            flex-direction: column;
          }

          .notification-actions {
            align-self: flex-end;
          }
        }
      `}</style>
    </div>
  );
};

export default Notifications;







