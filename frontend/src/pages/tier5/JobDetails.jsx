import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { REFRESH_INTERVALS } from "../../constants/refreshIntervals";
import { useParams, useNavigate } from 'react-router-dom';
import { FiArrowLeft, FiClock, FiCheckCircle, FiAlertCircle, FiUser, FiTruck, FiMapPin, FiRefreshCw, FiSave, FiPlay, FiPause, FiSquare } from 'react-icons/fi';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import { TIER1_STATS_GRID } from "../../utils/tier1Responsive";
import CrmSkeleton from "../../components/shared/CrmSkeleton";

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

const Tier5JobDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [notes, setNotes] = useState('');
  const [showNotesModal, setShowNotesModal] = useState(false);

  useEffect(() => {
    fetchJobDetails();
  }, [id]);

  const fetchJobDetails = async (opts = {}) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier5/jobs/${id}/details`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setJob(response.data.job);
        setNotes(response.data.job.worker_notes || '');
      }
      setLoading(false);
    } catch (error) {
      console.error('Error fetching job details:', error);
      setLoading(false);
      if (error.response?.status === 404) {
        showError("Error", 'Job not found or not assigned to you');
        navigate('/tier5/jobs');
      }
    }
  };

  const updateJobStatus = async (newStatus) => {
    try {
      setUpdating(true);
      const token = localStorage.getItem('accessToken');
      await axios.patch(`${API_URL}/tier5/jobs/${id}/status`, { status: newStatus, notes: notes || undefined }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setJob(prev => ({ ...prev, status: newStatus }));
      if (newStatus === 'completed') setJob(prev => ({ ...prev, completed_at: new Date().toISOString() }));
      showSuccess("Success", `Job status updated to ${newStatus}`);
    } catch (error) {
      console.error('Error updating job status:', error);
      showError("Error", 'Failed to update job status');
    } finally {
      setUpdating(false);
    }
  };

  const acceptJob = async () => {
    try {
      setUpdating(true);
      const token = localStorage.getItem('accessToken');
      await axios.post(`${API_URL}/tier5/jobs/${id}/accept`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setJob(prev => ({ ...prev, status: 'in_progress', accepted_at: new Date().toISOString() }));
      showSuccess("Success", 'Job accepted successfully');
    } catch (error) {
      console.error('Error accepting job:', error);
      showError("Error", 'Failed to accept job');
    } finally {
      setUpdating(false);
    }
  };

  const getStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case 'completed': return COLORS.success;
      case 'in_progress': return COLORS.warning;
      case 'on_hold': return COLORS.error;
      default: return COLORS.muted;
    }
  };

  const getStatusIcon = (status) => {
    switch (status?.toLowerCase()) {
      case 'completed': return <FiCheckCircle size={12} />;
      case 'in_progress': return <FiPlay size={12} />;
      case 'on_hold': return <FiPause size={12} />;
      default: return <FiClock size={12} />;
    }
  };

  const getNextActions = (currentStatus) => {
    switch (currentStatus?.toLowerCase()) {
      case 'pending': return [{ action: 'accept', label: 'Accept Job', icon: <FiCheckCircle size={12} />, color: COLORS.success }];
      case 'in_progress': return [
        { action: 'completed', label: 'Mark Complete', icon: <FiCheckCircle size={12} />, color: COLORS.success },
        { action: 'on_hold', label: 'Put on Hold', icon: <FiPause size={12} />, color: COLORS.warning }
      ];
      case 'on_hold': return [{ action: 'in_progress', label: 'Resume Job', icon: <FiPlay size={12} />, color: '#3B82F6' }];
      default: return [];
    }
  };
  useLiveRefresh(fetchJobDetails, { interval: REFRESH_INTERVALS.OPERATIONAL });


  if (loading) {
    return (
      <CrmSkeleton name="tier5-job-details" loading layout="tier5-job-details">
        <div style={{ minHeight: 320, width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (!job) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '300px', gap: '8px', color: COLORS.muted }}>
        <FiAlertCircle size={48} />
        <h3 style={{ margin: '8px 0 4px 0', fontSize: '0.95rem' }}>Job Not Found</h3>
        <p style={{ margin: 0, fontSize: '0.8rem' }}>This job doesn't exist or is not assigned to you.</p>
        <button onClick={() => navigate('/tier5/jobs')} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '8px 14px', marginTop: '12px', background: COLORS.primary, color: 'white', border: 'none', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
          <FiArrowLeft size={12} /> Back to Jobs
        </button>
      </div>
    );
  }

  const nextActions = getNextActions(job.status);

  return (
    <div style={{ padding: '12px', background: COLORS.background, minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px', padding: '10px 12px', background: COLORS.cards, borderRadius: '6px', border: `1px solid ${COLORS.border}` }}>
        <button onClick={() => navigate('/tier5/jobs')} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 10px', background: 'white', border: `1px solid ${COLORS.border}`, borderRadius: '4px', color: COLORS.muted, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
          <FiArrowLeft size={12} /> Back
        </button>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '10px' }}>
          <h1 className="crm-page-header__title">{job.job_code || `JOB-${job.id}`}</h1>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '12px', fontSize: '0.7rem', fontWeight: 600, background: `${getStatusColor(job.status)}15`, color: getStatusColor(job.status) }}>
            {getStatusIcon(job.status)}
            {job.status?.replace('_', ' ').toUpperCase()}
          </span>
        </div>
        <button onClick={fetchJobDetails} disabled={updating} style={{ padding: '6px', background: 'white', border: `1px solid ${COLORS.border}`, borderRadius: '4px', color: COLORS.muted, cursor: updating ? 'not-allowed' : 'pointer' }}>
          <FiRefreshCw size={14} style={{ animation: updating ? 'spin 1s linear infinite' : 'none' }} />
        </button>
      </div>

      {/* Info Cards */}
      <div className={TIER1_STATS_GRID} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', marginBottom: '12px' }}>
        {/* Customer Info */}
        <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}`, borderTop: `3px solid ${COLORS.primary}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', paddingBottom: '8px', borderBottom: `1px solid ${COLORS.border}` }}>
            <FiUser size={14} color={COLORS.primary} />
            <h3 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: COLORS.title }}>Customer</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem' }}>
            {[
              { label: 'Name', value: job.customers?.name },
              { label: 'Phone', value: job.customers?.phone },
              { label: 'Email', value: job.customers?.email },
            ].map((item, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: COLORS.muted, fontWeight: 500 }}>{item.label}:</span>
                <span style={{ color: COLORS.title, textAlign: 'right' }}>{item.value || 'N/A'}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Vehicle Info */}
        <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}`, borderTop: `3px solid ${COLORS.success}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', paddingBottom: '8px', borderBottom: `1px solid ${COLORS.border}` }}>
            <FiTruck size={14} color={COLORS.success} />
            <h3 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: COLORS.title }}>Vehicle</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem' }}>
            {[
              { label: 'Make', value: job.vehicles?.make },
              { label: 'Model', value: job.vehicles?.model },
              { label: 'Year', value: job.vehicles?.year },
              { label: 'Plate', value: job.vehicles?.license_plate },
            ].map((item, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: COLORS.muted, fontWeight: 500 }}>{item.label}:</span>
                <span style={{ color: COLORS.title, textAlign: 'right' }}>{item.value || 'N/A'}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Job Details */}
        <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}`, borderTop: `3px solid ${COLORS.warning}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px', paddingBottom: '8px', borderBottom: `1px solid ${COLORS.border}` }}>
            <FiMapPin size={14} color={COLORS.warning} />
            <h3 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: COLORS.title }}>Job Details</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.8rem' }}>
            {[
              { label: 'Bay', value: job.bays?.name || 'Not assigned' },
              { label: 'Priority', value: job.priority?.toUpperCase() || 'MEDIUM', color: job.priority === 'urgent' ? COLORS.error : job.priority === 'high' ? COLORS.warning : COLORS.muted },
              { label: 'Created', value: new Date(job.created_at).toLocaleDateString() },
            ].map((item, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: COLORS.muted, fontWeight: 500 }}>{item.label}:</span>
                <span style={{ color: item.color || COLORS.title, textAlign: 'right', fontWeight: item.color ? 600 : 400 }}>{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Description */}
      <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}`, marginBottom: '12px' }}>
        <h3 style={{ margin: '0 0 8px 0', fontSize: '0.85rem', fontWeight: 600, color: COLORS.title }}>Job Description</h3>
        <div style={{ background: COLORS.cards, padding: '10px', borderRadius: '4px', color: COLORS.body, fontSize: '0.8rem', lineHeight: 1.5 }}>
          {job.description || job.service_name || 'No description provided'}
        </div>

        {job.pre_inspection && (
          <div style={{ marginTop: '10px', padding: '10px', background: '#FEF3C7', borderLeft: `3px solid ${COLORS.warning}`, borderRadius: '0 4px 4px 0' }}>
            <h4 style={{ margin: '0 0 4px 0', fontSize: '0.75rem', color: '#92400E' }}>Pre-inspection Notes:</h4>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#92400E' }}>{job.pre_inspection}</p>
          </div>
        )}
      </div>

      {/* Service Steps */}
      {job.services?.length > 0 && (
        <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}`, marginBottom: '12px' }}>
          <h3 style={{ margin: '0 0 10px 0', fontSize: '0.85rem', fontWeight: 600, color: COLORS.title }}>Service Steps</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {job.services.map((service, sIdx) => (
              <div key={`${service.id}-${sIdx}`} style={{ background: COLORS.cards, borderRadius: '4px', padding: '10px', borderLeft: `3px solid ${COLORS.primary}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', paddingBottom: '6px', borderBottom: `1px solid ${COLORS.border}` }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: COLORS.title }}>{service.name}</span>
                  <span style={{ fontSize: '0.65rem', background: '#E0F2FE', color: '#0369A1', padding: '2px 8px', borderRadius: '10px' }}>{service.steps?.length || 0} steps</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {service.steps?.map((step, stepIdx) => (
                    <div key={stepIdx} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 8px', background: 'white', borderRadius: '4px', fontSize: '0.75rem' }}>
                      <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: step.is_assigned_to_current_staff ? COLORS.primary : COLORS.border }} />
                      <span style={{ flex: 1, color: COLORS.title }}>{step.name}</span>
                      {step.is_assigned_to_current_staff && <span style={{ background: COLORS.success, color: 'white', padding: '2px 6px', borderRadius: '8px', fontSize: '0.6rem', fontWeight: 600 }}>You</span>}
                      {step.assigned_staff && <span style={{ color: COLORS.muted, fontSize: '0.65rem' }}>👤 {step.assigned_staff.name}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div style={{ background: 'white', borderRadius: '6px', padding: '12px', border: `1px solid ${COLORS.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 600, color: COLORS.title }}>Job Actions</h3>
          <button onClick={() => setShowNotesModal(true)} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '5px 10px', background: COLORS.cards, border: `1px solid ${COLORS.border}`, borderRadius: '4px', color: COLORS.body, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}>
            <FiSave size={12} /> Add Notes
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
          {nextActions.map((action, index) => (
            <button
              key={index}
              onClick={() => action.action === 'accept' ? acceptJob() : updateJobStatus(action.action)}
              disabled={updating}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', background: action.color, color: 'white', border: 'none', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600, cursor: updating ? 'not-allowed' : 'pointer', opacity: updating ? 0.6 : 1 }}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>

        {job.status === 'pending' && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', background: '#FEF3C7', borderRadius: '4px', borderLeft: `3px solid ${COLORS.warning}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#92400E' }}>
              <FiAlertCircle size={16} />
              <div>
                <h4 style={{ margin: '0 0 2px 0', fontSize: '0.8rem' }}>Job Assignment</h4>
                <p style={{ margin: 0, fontSize: '0.7rem' }}>Accept this job to start working.</p>
              </div>
            </div>
            <button onClick={acceptJob} disabled={updating} style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: '8px 14px', background: COLORS.success, color: 'white', border: 'none', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600, cursor: updating ? 'not-allowed' : 'pointer', opacity: updating ? 0.6 : 1 }}>
              <FiCheckCircle size={12} /> Accept
            </button>
          </div>
        )}
      </div>

      {/* Notes Modal */}
      {showNotesModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '12px' }}>
          <div style={{ background: 'white', borderRadius: '6px', maxWidth: '400px', width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderBottom: `1px solid ${COLORS.border}` }}>
              <h3 style={{ margin: 0, fontSize: '0.9rem', color: COLORS.title }}>Add Job Notes</h3>
              <button onClick={() => setShowNotesModal(false)} style={{ background: 'none', border: 'none', fontSize: '1.2rem', cursor: 'pointer', color: COLORS.muted }}>×</button>
            </div>
            <div style={{ padding: '14px' }}>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add your notes about this job..."
                rows={4}
                style={{ width: '100%', padding: '10px', border: `1px solid ${COLORS.border}`, borderRadius: '4px', fontSize: '0.8rem', resize: 'vertical' }}
              />
            </div>
            <div className="crm-modal-footer" style={{ gap: '8px', padding: '12px 14px' }}>
              <button onClick={() => setShowNotesModal(false)} style={{ padding: '8px 14px', background: COLORS.cards, border: 'none', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', color: COLORS.body }}>Cancel</button>
              <button onClick={() => setShowNotesModal(false)} style={{ padding: '8px 14px', background: COLORS.primary, color: 'white', border: 'none', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>Save Notes</button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); }}`}</style>
    </div>
  );
};

export default Tier5JobDetails;
