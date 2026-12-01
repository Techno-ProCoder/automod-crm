import React, { useState, useEffect } from 'react';
import { FiClock } from 'react-icons/fi';

/**
 * LiveTimer Component
 * Displays a live running timer showing net elapsed time (wall clock minus buffer).
 *
 * Counts while the job is actively open: in_progress OR waiting (between steps).
 * Waiting must keep the clock running — it is not a pause.
 *
 * @param {string} startTime - ISO timestamp string of when the timer should start
 * @param {string} status - Job status
 * @param {number} [bufferMinutes=0] - Inter-step idle buffer minutes to subtract from wall clock
 * @param {object} style - Optional custom styles
 * @param {string} variant - Display variant: 'compact' | 'default' | 'large'
 * @param {boolean} showIdle - When true, show 00:00 while job is open but not yet counting
 */
function isJobLiveTimerActive(status) {
  const n = String(status || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  return n === 'in_progress' || n === 'waiting';
}

const LiveTimer = ({ startTime, status, bufferMinutes = 0, style = {}, variant = 'default', showIdle = false }) => {
  const [elapsed, setElapsed] = useState(0);

  const bufferSeconds = Math.max(0, Math.round((Number(bufferMinutes) || 0) * 60));
  const canCount = !!(startTime && isJobLiveTimerActive(status));

  useEffect(() => {
    if (!canCount) {
      setElapsed(0);
      return;
    }

    const calculateElapsed = () => {
      const start = new Date(startTime);
      const now = new Date();
      const wallSeconds = Math.max(0, Math.floor((now - start) / 1000));
      setElapsed(Math.max(0, wallSeconds - bufferSeconds));
    };

    calculateElapsed();

    const interval = setInterval(calculateElapsed, 1000);

    return () => clearInterval(interval);
  }, [startTime, canCount, bufferSeconds]);

  if (!canCount && !showIdle) {
    return null;
  }

  const formatTime = (seconds) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const baseStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: variant === 'compact' ? '4px 8px' : variant === 'large' ? '8px 12px' : '6px 10px',
    background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
    borderRadius: '6px',
    border: '1px solid #f59e0b',
    fontSize: variant === 'compact' ? '11px' : variant === 'large' ? '14px' : '12px',
    fontWeight: 600,
    color: '#92400e',
    ...style
  };

  return (
    <div style={baseStyle}>
      <FiClock size={variant === 'compact' ? 12 : variant === 'large' ? 16 : 14} />
      <span>{formatTime(elapsed)}</span>
    </div>
  );
};

export default LiveTimer;
export { isJobLiveTimerActive };
