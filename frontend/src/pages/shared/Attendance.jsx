import React, { useState, useEffect, useCallback, useRef } from 'react';
import { FiCalendar, FiClock, FiCheck, FiX, FiUser } from 'react-icons/fi';
import axios from 'axios';
import { showSuccess, showError } from '../../components/shared/NotificationContainer';
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { nowLocalTimeString } from '../../utils/attendanceLocalDay';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const Attendance = () => {
  const [attendanceRecords, setAttendanceRecords] = useState([]);
  const [todayRecord, setTodayRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(new Date());

  const fetchAttendance = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier1/attendance/my-records`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        let records = response.data.records || [];
        const todayRec = response.data.todayRecord || null;

        // Add today's placeholder if no record exists
        const today = new Date().toISOString().split('T')[0];
        const hasTodayRecord = records.some(record => {
          const recordDate = new Date(record.created_at).toISOString().split('T')[0];
          return recordDate === today;
        });

        if (!hasTodayRecord && !todayRec) {
          const user = JSON.parse(localStorage.getItem('userData') || '{}');
          const placeholderRecord = {
            id: 'today-placeholder',
            status: 'absent',
            created_at: new Date().toISOString(),
            in_time: null,
            out_time: null,
            staff: {
              first_name: user.first_name || 'You',
              last_name: user.last_name || '',
              role: user.role || 'Staff'
            },
            isPlaceholder: true
          };
          records = [placeholderRecord, ...records];
        }

        setAttendanceRecords(records);
        setTodayRecord(todayRec);
      }
    } catch (error) {
      console.error('Error fetching attendance:', error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const fetchAttendanceRef = useRef(fetchAttendance);
  fetchAttendanceRef.current = fetchAttendance;

  useEffect(() => {
    fetchAttendance(false);
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, [fetchAttendance]);

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchAttendanceRef.current(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const markCheckIn = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/tier1/attendance/check-in`, {
        type: 'check_in',
        local_time: nowLocalTimeString(),
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        fetchAttendance(true);
      }
    } catch (error) {
      console.error('Error marking check-in:', error);
      showError("Error", 'Failed to check in');
    }
  };

  const markCheckOut = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/tier1/attendance/check-out`, {
        type: 'check_out',
        local_time: nowLocalTimeString(),
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        fetchAttendance(true);
      }
    } catch (error) {
      console.error('Error marking check-out:', error);
      showError("Error", 'Failed to check out');
    }
  };

  const formatTime = (timeString, localTimeStr) => {
    if (localTimeStr) return localTimeStr;
    if (!timeString) return '--:--';
    const date = new Date(timeString);
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const calculateHours = (checkIn, checkOut) => {
    if (!checkIn || !checkOut) return '--';
    const diff = new Date(checkOut) - new Date(checkIn);
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${minutes}m`;
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'present': return '#10b981';
      case 'absent': return '#ef4444';
      case 'late': return '#f59e0b';
      case 'half-day': return '#3b82f6';
      default: return '#6b7280';
    }
  };

  return (
    <div className="attendance-container">
      {/* Current Time Card */}
      <div className="time-card">
        <div className="current-time">
          <FiClock className="time-icon" />
          <div>
            <h2>{currentTime.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</h2>
            <p>{currentTime.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
          </div>
        </div>

        {todayRecord ? (
          <div className="today-status">
            <div className="status-info">
              <div className="status-item">
                <label>Check In</label>
                <span className="time-badge">
                  <FiCheck /> {formatTime(todayRecord.check_in_time, todayRecord.local_in_time)}
                </span>
              </div>
              {todayRecord.check_out_time && (
                <div className="status-item">
                  <label>Check Out</label>
                  <span className="time-badge">
                    <FiX /> {formatTime(todayRecord.check_out_time, todayRecord.local_out_time)}
                  </span>
                </div>
              )}
              {todayRecord.check_out_time && (
                <div className="status-item">
                  <label>Total Hours</label>
                  <span className="time-badge">
                    <FiClock /> {calculateHours(todayRecord.check_in_time, todayRecord.check_out_time)}
                  </span>
                </div>
              )}
            </div>
            {!todayRecord.check_out_time && (
              <button onClick={markCheckOut} className="btn-checkout">
                Check Out
              </button>
            )}
          </div>
        ) : (
          <button onClick={markCheckIn} className="btn-checkin">
            <FiCheck /> Check In Now
          </button>
        )}
      </div>

      {/* Attendance History */}
      <div className="history-section">
        <h2>Attendance History</h2>

        {loading ? (
          <CrmSkeleton name="shared-attendance-history" loading layout="shared-attendance-history">
            <div style={{ minHeight: "32vh", width: "100%" }} />
          </CrmSkeleton>
        ) : attendanceRecords.length > 0 ? (
          <div className="records-table">
            <div className="table-header">
              <div>Date</div>
              <div>Check In</div>
              <div>Check Out</div>
              <div>Total Hours</div>
              <div>Status</div>
            </div>
            {attendanceRecords.map((record, index) => (
              <div key={index} className="table-row" style={{ background: record.isPlaceholder ? '#FEF3E2' : 'transparent' }}>
                <div>
                  <FiCalendar />
                  {formatDate(record.date)}
                  {record.isPlaceholder && (
                    <span style={{ marginLeft: '8px', fontSize: '0.7rem', padding: '2px 8px', background: '#F59E0B', color: 'white', borderRadius: '4px', fontWeight: 600 }}>TODAY</span>
                  )}
                </div>
                <div>{formatTime(record.check_in_time, record.local_in_time)}</div>
                <div>{formatTime(record.check_out_time, record.local_out_time)}</div>
                <div>{calculateHours(record.check_in_time, record.check_out_time)}</div>
                <div>
                  <span
                    className="status-badge"
                    style={{
                      background: record.isPlaceholder ? '#FFE5CC' : `${getStatusColor(record.status)}20`,
                      color: record.isPlaceholder ? '#F59E0B' : getStatusColor(record.status)
                    }}
                  >
                    {record.isPlaceholder ? 'NOT MARKED YET' : record.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <FiUser size={64} />
            <h3>No attendance records</h3>
            <p>Your attendance history will appear here</p>
          </div>
        )}
      </div>

      <style jsx>{`
        .attendance-container {
          max-width: 1200px;
          margin: 0 auto;
          padding: 2rem;
        }

        .time-card {
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          color: white;
          border-radius: 16px;
          padding: 2rem;
          margin-bottom: 2rem;
          box-shadow: 0 8px 24px rgba(102, 126, 234, 0.3);
        }

        .current-time {
          display: flex;
          align-items: center;
          gap: 1.5rem;
          margin-bottom: 2rem;
        }

        .time-icon {
          width: 64px;
          height: 64px;
          padding: 16px;
          background: rgba(255, 255, 255, 0.2);
          border-radius: 50%;
        }

        .current-time h2 {
          margin: 0;
          font-size: 3rem;
          font-weight: 700;
        }

        .current-time p {
          margin: 0.5rem 0 0 0;
          opacity: 0.9;
        }

        .today-status {
          background: rgba(255, 255, 255, 0.15);
          backdrop-filter: blur(10px);
          border-radius: 12px;
          padding: 1.5rem;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 2rem;
        }

        .status-info {
          display: flex;
          gap: 2rem;
          flex-wrap: wrap;
        }

        .status-item {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }

        .status-item label {
          font-size: 0.875rem;
          opacity: 0.9;
        }

        .time-badge {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 1rem;
          background: rgba(255, 255, 255, 0.2);
          border-radius: 8px;
          font-size: 1.125rem;
          font-weight: 600;
        }

        .btn-checkin, .btn-checkout {
          padding: 1rem 2rem;
          background: white;
          color: #667eea;
          border: none;
          border-radius: 12px;
          font-size: 1.125rem;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          transition: all 0.3s;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
        }

        .btn-checkin:hover, .btn-checkout:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
        }

        .btn-checkout {
          background: #10b981;
          color: white;
        }

        .history-section {
          background: white;
          border-radius: 12px;
          padding: 2rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
        }

        .history-section h2 {
          margin: 0 0 1.5rem 0;
          color: #1e293b;
          font-size: 1.5rem;
        }

        .records-table {
          overflow-x: auto;
        }

        .table-header, .table-row {
          display: grid;
          grid-template-columns: 2fr 1fr 1fr 1fr 1fr;
          gap: 1rem;
          padding: 1rem;
          align-items: center;
        }

        .table-header {
          background: #f8fafc;
          border-radius: 8px;
          font-weight: 600;
          color: #64748b;
          font-size: 0.875rem;
        }

        .table-row {
          border-bottom: 1px solid #f1f5f9;
          transition: background 0.2s;
        }

        .table-row:hover {
          background: #f9fafb;
        }

        .table-row div {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 0.875rem;
          color: #1e293b;
        }

        .status-badge {
          padding: 0.5rem 1rem;
          border-radius: 20px;
          font-size: 0.75rem;
          font-weight: 600;
          text-transform: capitalize;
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
          .attendance-container {
            padding: 1rem;
          }

          .current-time {
            flex-direction: column;
            text-align: center;
          }

          .current-time h2 {
            font-size: 2rem;
          }

          .today-status {
            flex-direction: column;
          }

          .status-info {
            width: 100%;
          }

          .btn-checkin, .btn-checkout {
            width: 100%;
            justify-content: center;
          }

          .table-header, .table-row {
            grid-template-columns: 1fr;
            gap: 0.5rem;
          }

          .table-header {
            display: none;
          }

          .table-row div::before {
            content: attr(data-label);
            font-weight: 600;
            margin-right: 0.5rem;
          }
        }
      `}</style>
    </div>
  );
};

export default Attendance;







