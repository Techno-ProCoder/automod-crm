import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Briefcase,
  CheckCircle,
  Clock,
  Calendar,
  User,
  Eye,
  MapPin,
  Target
} from 'lucide-react';

import { getApiUrl } from "../../utils/apiPrefix";
import { showError } from "../../components/shared/NotificationContainer";
import { localDayToUtcBoundsISO, todayLocalDateStr, nowLocalTimeString } from "../../utils/attendanceLocalDay";
import { formatStoredAttendanceTime } from "../../utils/attendanceNotificationMessage";
import { liveTotalWorkingSeconds, useNowTickWhileOpen } from "../../utils/attendanceLiveTotal";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { formatJobStatusLabel } from "../../utils/jobStageSteps";

// Tier1 Color Scheme
const COLORS = {
  background: "#FFFFFF",
  cards: "#F9F9F9",
  border: "#E5E5E5",
  title: "#1A1A1A",
  body: "#4B4B4B",
  muted: "#6B7280",
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
};

const Tier5Dashboard = () => {
  const navigate = useNavigate();
  const [assignedJobs, setAssignedJobs] = useState([]);
  const [attendanceToday, setAttendanceToday] = useState(null);
  const [jobStats, setJobStats] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    fetchMyData();
  }, []);

  const fetchMyData = async (opts = {}) => {
    try {
      const token = localStorage.getItem('accessToken');
      const todayBounds = localDayToUtcBoundsISO(todayLocalDateStr());
      const [jobsRes, attendanceRes, statsRes] = await Promise.allSettled([
        axios.get(getApiUrl('jobs/my-assigned'), { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(getApiUrl('attendance/today'), {
          headers: { Authorization: `Bearer ${token}` },
          params: {
            day_start: todayBounds.start,
            day_end: todayBounds.end,
          },
        }),
        axios.get(getApiUrl('jobs/stats/my-jobs'), { headers: { Authorization: `Bearer ${token}` } })
      ]);

      if (jobsRes.status === 'fulfilled') setAssignedJobs(jobsRes.value.data?.jobs || []);
      if (attendanceRes.status === 'fulfilled') setAttendanceToday(attendanceRes.value.data?.success ? attendanceRes.value.data : null);
      if (statsRes.status === 'fulfilled') setJobStats(statsRes.value.data?.stats || null);

      setLoading(false);
    } catch (err) {
      console.error('Error fetching data:', err);
      setLoading(false);
    }
  };

  const totalAssigned = assignedJobs.length;
  const completed = assignedJobs.filter(j => j.status === 'completed').length;
  const inProgress = assignedJobs.filter(j => j.status === 'in_progress').length;
  const pending = assignedJobs.filter(j => {
    const s = String(j.status || '').toLowerCase().replace(/\s+/g, '_');
    return s === 'pending' || s === 'not_started' || !s;
  }).length;
  const completionRateDisplay =
    jobStats?.completion_rate != null && jobStats.completion_rate !== ''
      ? `${jobStats.completion_rate}%`
      : totalAssigned > 0
        ? `${((completed / totalAssigned) * 100).toFixed(2)}%`
        : '0%';

  const markCheckIn = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const todayBounds = localDayToUtcBoundsISO(todayLocalDateStr());
      await axios.post(
        getApiUrl('attendance/check-in'),
        {
          local_time: nowLocalTimeString(),
          ...(todayBounds ? { day_start: todayBounds.start, day_end: todayBounds.end } : {}),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchMyData();
    } catch (error) {
      console.error('Error marking check-in:', error);
      showError("Error", error.response?.data?.message || 'Failed to check in');
    }
  };

  const formatTotalToday = (sec) => {
    if (sec == null || sec < 0) return '0m';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h <= 0) return `${m}m`;
    return `${h}h ${m}m`;
  };

  const sessions = attendanceToday?.sessions || [];
  const openSession = attendanceToday?.openSession;
  const totalWorkingSeconds = attendanceToday?.totalWorkingSeconds ?? 0;
  const nowMs = useNowTickWhileOpen(openSession);
  const totalWorkingSecondsDisplay = liveTotalWorkingSeconds(totalWorkingSeconds, openSession, nowMs);
  const hasAttendanceActivity = Boolean(openSession || sessions.length > 0);

  useLiveRefresh(fetchMyData, { interval: REFRESH_INTERVALS.OPERATIONAL });

  return (
    <CrmSkeleton name="tier5-dashboard" loading={loading} layout="tier5-dashboard">
    <div style={{ padding: '12px', background: COLORS.background, minHeight: '100vh', fontFamily: 'system-ui, sans-serif', minWidth: 0 }}>
      <style>
        {`
        .tier5-dashboard-stats {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
          gap: 10px;
          margin-bottom: 12px;
          min-width: 0;
        }
        @media (max-width: 640px) {
          .tier5-dashboard-stats {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        @media (max-width: 380px) {
          .tier5-dashboard-stats {
            grid-template-columns: 1fr;
          }
        }
        .tier5-dashboard-attendance {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        @media (max-width: 480px) {
          .tier5-dashboard-attendance {
            flex-direction: column;
            align-items: stretch;
            text-align: center;
          }
        }
        `}
      </style>
      {/* Header */}
      <div style={{ marginBottom: '12px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ minWidth: 0 }}>
            <h1 className="crm-page-header__title">Operations Dashboard</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: COLORS.muted, fontSize: '0.75rem' }}>
                <MapPin size={12} />
                <span>{userLocation}</span>
              </div>
              <span style={{ color: COLORS.border }}>•</span>
              <span style={{ fontSize: '0.75rem', color: COLORS.muted }}>View your jobs and track attendance</span>
            </div>
          </div>
        </div>
      </div>

      {/* Attendance Card */}
      <div
        className="tier5-dashboard-attendance"
        style={{
          background: COLORS.primary,
          color: 'white',
          borderRadius: '6px',
          padding: '12px 14px',
          marginBottom: '12px',
        }}
      >
        {/* Calendar Icon - Leftmost */}
        <div style={{ width: '32px', height: '32px', background: 'rgba(255,255,255,0.2)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Calendar size={16} />
        </div>

        {/* Title and Date - Center */}
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600 }}>Today's Attendance</h2>
          <p style={{ margin: '2px 0 0 0', fontSize: '0.75rem', opacity: 0.9 }}>
            {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          </p>
        </div>

        {/* Check-in / session summary — check-out with rating is on Attendance page */}
        {hasAttendanceActivity ? (
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', background: 'rgba(255,255,255,0.15)', borderRadius: '4px', padding: '10px', flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <div style={{ fontSize: '0.65rem', opacity: 0.95, textAlign: 'right' }}>
              <div>Total logged: <strong>{formatTotalToday(totalWorkingSecondsDisplay)}</strong></div>
              {sessions.length > 0 && (
                <div style={{ opacity: 0.85 }}>{sessions.length} completed session{sessions.length !== 1 ? 's' : ''}</div>
              )}
            </div>
            {openSession ? (
              <>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <Clock size={14} />
                  <div>
                    <p style={{ margin: 0, fontSize: '0.65rem', opacity: 0.9 }}>Active session</p>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>In {formatStoredAttendanceTime(openSession.in_time, openSession.local_in_time)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/tier5/attendance')}
                  style={{
                    padding: '6px 14px',
                    background: 'white',
                    color: COLORS.primary,
                    border: 'none',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Check out & rate
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={markCheckIn}
                style={{
                  padding: '6px 14px',
                  background: 'white',
                  color: COLORS.primary,
                  border: 'none',
                  borderRadius: '4px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Check in again
              </button>
            )}
          </div>
        ) : (
          <button onClick={markCheckIn} style={{
            padding: '8px 16px',
            background: 'white',
            color: COLORS.primary,
            border: 'none',
            borderRadius: '4px',
            fontSize: '0.75rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0,
          }}>
            <CheckCircle size={14} /> Check In Now
          </button>
        )}
      </div>

      {/* Stats Cards - Fluid grid, responsive to any screen size */}
      <div className="tier5-dashboard-stats">
        {[
          { icon: Briefcase, label: 'Assigned', value: totalAssigned, color: '#3B82F6', subtitle: 'Total jobs' },
          { icon: CheckCircle, label: 'Completed', value: completed, color: COLORS.success, subtitle: 'Jobs done' },
          { icon: Clock, label: 'In Progress', value: inProgress, color: COLORS.warning, subtitle: 'Working on' },
          { icon: Clock, label: 'Not Started', value: pending, color: COLORS.muted, subtitle: 'Awaiting start' },
          { icon: Target, label: 'Completion Rate', value: completionRateDisplay, color: '#3B82F6', subtitle: 'Of assigned jobs' },
        ].map((stat, idx) => (
          <div key={idx} style={{
            background: 'white',
            borderRadius: '6px',
            padding: '10px',
            border: `1px solid ${COLORS.border}`,
            borderLeft: `3px solid ${stat.color}`,
            display: 'flex',
            gap: '10px',
            minWidth: 0,
          }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '6px', background: `${stat.color}15`, color: stat.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <stat.icon size={16} />
            </div>
            <div>
              <p style={{ fontSize: '0.65rem', color: COLORS.muted, margin: '0 0 2px 0', fontWeight: 500 }}>{stat.label}</p>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: COLORS.title, margin: '0 0 1px 0' }}>{stat.value}</h3>
              <p style={{ fontSize: '0.6rem', color: COLORS.muted, margin: 0 }}>{stat.subtitle}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Assigned Jobs */}
      <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}`, minWidth: 0 }}>
        <h2 style={{ margin: '0 0 10px 0', color: COLORS.title, fontSize: '0.9rem', fontWeight: 600 }}>My Assigned Jobs</h2>
        {assignedJobs.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {assignedJobs.slice(0, 5).map((job, index) => (
              <div key={index} style={{
                padding: '10px',
                background: COLORS.cards,
                borderRadius: '4px',
                borderLeft: `3px solid ${job.status === 'completed' ? COLORS.success : job.status === 'in_progress' ? COLORS.warning : COLORS.muted}`,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <h3 style={{ margin: 0, color: COLORS.title, fontSize: '0.85rem', fontWeight: 600 }}>{job.human_code || job.job_code || `Job #${job.id}`}</h3>
                  <span style={{
                    padding: '2px 8px',
                    borderRadius: '10px',
                    fontSize: '0.65rem',
                    fontWeight: 600,
                    background: job.status === 'completed' ? `${COLORS.success}15` : job.status === 'in_progress' ? `${COLORS.warning}15` : '#F3F4F6',
                    color: job.status === 'completed' ? COLORS.success : job.status === 'in_progress' ? COLORS.warning : COLORS.muted,
                  }}>{formatJobStatusLabel(job.status)}</span>
                </div>
                <div style={{ fontSize: '0.75rem', color: COLORS.muted, marginBottom: '6px' }}>
                  <p style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <User size={12} />
                    <strong>Customer:</strong> {job.customers?.name || job.customer_name || 'N/A'}
                  </p>
                  <p style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Briefcase size={12} />
                    <strong>Vehicle:</strong> {job.vehicle || 'N/A'}
                  </p>
                </div>
                <div 
                  onClick={() => navigate(`/tier5/jobs?jobId=${job.id}`)}
                  style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  color: COLORS.primary,
                  textDecoration: 'none',
                  fontWeight: 600,
                  fontSize: '0.7rem',
                  padding: '4px 8px',
                  background: `${COLORS.primary}10`,
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}>
                  <Eye size={12} /> View Details →
                </div>
              </div>
            ))}
            {assignedJobs.length > 5 && (
              <div style={{ textAlign: 'center', padding: '6px' }}>
                <button onClick={() => navigate('/tier5/jobs')} style={{
                  color: COLORS.primary,
                  background: COLORS.cards,
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: '0.7rem',
                  padding: '6px 12px',
                  fontWeight: 600,
                }}>
                  View {assignedJobs.length - 5} more jobs →
                </button>
              </div>
            )}
          </div>
        ) : (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '24px',
            color: COLORS.muted,
            background: COLORS.cards,
            borderRadius: '4px',
            border: `1px dashed ${COLORS.border}`
          }}>
            <div style={{ width: '36px', height: '36px', background: COLORS.border, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '8px' }}>
              <User size={18} />
            </div>
            <h3 style={{ margin: '0 0 4px 0', color: COLORS.muted, fontSize: '0.85rem', fontWeight: 600 }}>No assigned jobs</h3>
            <p style={{ margin: 0, fontSize: '0.7rem' }}>You don't have any jobs assigned at the moment</p>
          </div>
        )}
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); }}`}</style>
    </div>
    </CrmSkeleton>
  );
};

export default Tier5Dashboard;
