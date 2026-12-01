import React, { useState, useEffect } from 'react';
import { FiCheck, FiX, FiAlertTriangle, FiInfo, FiAlertCircle } from 'react-icons/fi';
import { formatAttendanceNotificationMessage } from '../../utils/attendanceNotificationMessage';

const Notification = ({ 
  id, 
  type = 'success', 
  title, 
  message, 
  duration = 5000, 
  onRemove 
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    // Show notification with animation
    const showTimer = setTimeout(() => setIsVisible(true), 100);
    
    // Auto-hide notification
    const hideTimer = setTimeout(() => {
      handleRemove();
    }, duration);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, [duration]);

  const handleRemove = () => {
    setIsRemoving(true);
    setTimeout(() => {
      onRemove(id);
    }, 300); // Match animation duration
  };

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <FiCheck size={20} />;
      case 'error':
        return <FiX size={20} />;
      case 'warning':
        return <FiAlertTriangle size={20} />;
      case 'info':
        return <FiInfo size={20} />;
      default:
        return <FiAlertCircle size={20} />;
    }
  };

  const getColors = () => {
    switch (type) {
      case 'success':
        return {
          bg: '#f0fdf4',
          border: '#bbf7d0',
          icon: '#22c55e',
          text: '#166534'
        };
      case 'error':
        return {
          bg: '#fef2f2',
          border: '#fecaca',
          icon: '#ef4444',
          text: '#991b1b'
        };
      case 'warning':
        return {
          bg: '#fffbeb',
          border: '#fed7aa',
          icon: '#f59e0b',
          text: '#92400e'
        };
      case 'info':
        return {
          bg: '#eff6ff',
          border: '#bfdbfe',
          icon: '#3b82f6',
          text: '#1e40af'
        };
      default:
        return {
          bg: '#f8fafc',
          border: '#e2e8f0',
          icon: '#64748b',
          text: '#475569'
        };
    }
  };

  const colors = getColors();

  return (
    <div
      style={{
        background: colors.bg,
        border: `1px solid ${colors.border}`,
        borderRadius: '12px',
        padding: '1rem',
        marginBottom: '0.75rem',
        boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
        minWidth: 0,
        width: 'min(100vw - 2rem, 400px)',
        maxWidth: 'min(100vw - 2rem, 400px)',
        transform: isRemoving ? 'translateX(100%)' : isVisible ? 'translateX(0)' : 'translateX(100%)',
        opacity: isRemoving ? 0 : isVisible ? 1 : 0,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        position: 'relative',
        overflow: 'hidden'
      }}
    >
      {/* Close button */}
      <button
        onClick={handleRemove}
        style={{
          position: 'absolute',
          top: '0.5rem',
          right: '0.5rem',
          background: 'none',
          border: 'none',
          color: colors.icon,
          cursor: 'pointer',
          padding: '0.25rem',
          borderRadius: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background-color 0.2s'
        }}
        onMouseEnter={(e) => e.target.style.background = 'rgba(0, 0, 0, 0.1)'}
        onMouseLeave={(e) => e.target.style.background = 'none'}
      >
        <FiX size={16} />
      </button>

      {/* Content */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
        {/* Icon */}
        <div
          style={{
            color: colors.icon,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            marginTop: '0.125rem'
          }}
        >
          {getIcon()}
        </div>

        {/* Text content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {title && (
            <h4
              style={{
                margin: '0 0 0.25rem 0',
                fontSize: '0.875rem',
                fontWeight: '600',
                color: colors.text,
                lineHeight: '1.25'
              }}
            >
              {title}
            </h4>
          )}
          {message && (
            <p
              style={{
                margin: 0,
                fontSize: '0.8125rem',
                color: colors.text,
                lineHeight: '1.4',
                opacity: 0.9
              }}
            >
              {formatAttendanceNotificationMessage(message)}
            </p>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          height: '3px',
          background: colors.icon,
          width: '100%',
          transformOrigin: 'left',
          animation: `shrink ${duration}ms linear forwards`
        }}
      />

      <style>{`
        @keyframes shrink {
          from {
            transform: scaleX(1);
          }
          to {
            transform: scaleX(0);
          }
        }
      `}</style>
    </div>
  );
};

export default Notification;
