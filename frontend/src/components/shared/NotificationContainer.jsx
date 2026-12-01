import React, { useState, useCallback } from 'react';
import Notification from './Notification';

const NotificationContainer = () => {
  const [notifications, setNotifications] = useState([]);

  // Add notification function
  const addNotification = useCallback((notification) => {
    const id = Date.now() + Math.random();
    const newNotification = {
      id,
      type: 'success',
      duration: 5000,
      ...notification
    };
    
    setNotifications(prev => [...prev, newNotification]);
    return id;
  }, []);

  // Remove notification function
  const removeNotification = useCallback((id) => {
    setNotifications(prev => prev.filter(notification => notification.id !== id));
  }, []);

  // Clear all notifications
  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  // Expose methods globally for easy access
  React.useEffect(() => {
    window.showNotification = addNotification;
    window.clearNotifications = clearAll;
    
    return () => {
      delete window.showNotification;
      delete window.clearNotifications;
    };
  }, [addNotification, clearAll]);

  return (
    <div
      style={{
        position: 'fixed',
        top: '1rem',
        right: '1rem',
        zIndex: 100000,
        pointerEvents: 'none',
        maxWidth: '400px'
      }}
    >
      {/* Container for notifications */}
      <div style={{ pointerEvents: 'auto' }}>
        {notifications.map((notification) => (
          <Notification
            key={notification.id}
            {...notification}
            onRemove={removeNotification}
          />
        ))}
      </div>
    </div>
  );
};

// Export the component and utility functions
export default NotificationContainer;

// Utility functions for easy notification management
export const showNotification = (notification) => {
  if (window.showNotification) {
    return window.showNotification(notification);
  }
  console.warn('Notification system not initialized');
  return null;
};

export const showSuccess = (title, message) => {
  return showNotification({ type: 'success', title, message });
};

export const showError = (title, message) => {
  return showNotification({ type: 'error', title, message, duration: 7000 });
};

export const showWarning = (title, message) => {
  return showNotification({ type: 'warning', title, message, duration: 6000 });
};

export const showInfo = (title, message) => {
  return showNotification({ type: 'info', title, message });
};

export const clearNotifications = () => {
  if (window.clearNotifications) {
    window.clearNotifications();
  }
};
