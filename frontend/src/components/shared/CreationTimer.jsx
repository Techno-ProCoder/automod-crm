import React, { useState, useEffect } from 'react';
import { FiClock } from 'react-icons/fi';
import {
  getJobCreationTimeIso,
  getJobStartTimeFromDetails,
  isJobAwaitingStart,
  minutesBetweenIso,
  formatCreationTimerMinutes,
} from '../../utils/jobCreationTimer';

/**
 * Displays time from job creation until the job is started.
 * - Waiting/pending: live counter from creation → now
 * - Started/completed: fixed stored duration (creation → start)
 */
const CreationTimer = ({ job, style = {}, variant = 'default', showIdle = true }) => {
  const [liveMinutes, setLiveMinutes] = useState(null);

  const creationTime = getJobCreationTimeIso(job);
  const startTime = getJobStartTimeFromDetails(job);
  const awaiting = isJobAwaitingStart(job?.status);
  const isLive = !!(creationTime && awaiting && !startTime);

  useEffect(() => {
    if (!isLive) {
      setLiveMinutes(null);
      return;
    }

    const tick = () => {
      setLiveMinutes(minutesBetweenIso(creationTime, new Date().toISOString()));
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [creationTime, isLive]);

  let displayMinutes = null;
  if (startTime && creationTime) {
    const details = typeof job?.details === 'object' ? job.details : null;
    const stored = details?.job_creation_to_start_minutes;
    if (stored != null && Number.isFinite(Number(stored))) {
      displayMinutes = Number(stored);
    } else {
      displayMinutes = minutesBetweenIso(creationTime, startTime);
    }
  } else if (isLive) {
    displayMinutes = liveMinutes;
  }

  if (displayMinutes == null && !showIdle) return null;
  if (!creationTime && !showIdle) return null;

  const baseStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: variant === 'compact' ? '4px 8px' : variant === 'large' ? '8px 12px' : '6px 10px',
    background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
    borderRadius: '6px',
    border: '1px solid #38bdf8',
    fontSize: variant === 'compact' ? '11px' : variant === 'large' ? '14px' : '12px',
    fontWeight: 600,
    color: '#0369a1',
    ...style,
  };

  return (
    <div style={baseStyle} title="Time from job creation until job start">
      <FiClock size={variant === 'compact' ? 12 : variant === 'large' ? 16 : 14} />
      <span>
        {isLive ? 'Waiting: ' : 'Creation→Start: '}
        {formatCreationTimerMinutes(displayMinutes ?? 0)}
      </span>
    </div>
  );
};

export default CreationTimer;
