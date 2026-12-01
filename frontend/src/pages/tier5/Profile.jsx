import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import { FiUser, FiMail, FiPhone, FiEdit, FiSave, FiX, FiBriefcase, FiHash, FiClock, FiLock } from "react-icons/fi";
import ChangePasswordSection from "../../components/forms/ChangePasswordSection";
import StaffDocumentUpload from "../../components/shared/StaffDocumentUpload";
import { TIER1_STATS_GRID } from "../../utils/tier1Responsive";
import { getApiUrl } from "../../utils/apiPrefix";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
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
  error: "#EF4444",
};

export default function Tier5Profile() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const [formData, setFormData] = useState({
    first_name: '',
    last_name: '',
    email: '',
    mobile: '',
    role: '',
    tier_level: 5
  });

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('profile'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const profileData = response.data.profile;
        setProfile(profileData);
        setFormData({
          first_name: profileData.first_name || '',
          last_name: profileData.last_name || '',
          email: profileData.email || '',
          mobile: profileData.mobile || '',
          role: profileData.role || '',
          tier_level: profileData.tier_level || 5
        });
        setError(null);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
      setError(err.response?.data?.message || 'Failed to fetch profile');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.put(getApiUrl('profile'), formData, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setProfile({ ...profile, ...formData });
        setEditing(false);
        const user = JSON.parse(localStorage.getItem('userData') || '{}');
        localStorage.setItem('userData', JSON.stringify({ ...user, ...formData }));
        showSuccess("Success", 'Profile updated successfully!');
      }
    } catch (err) {
      console.error('Error updating profile:', err);
      showError("Error", err.response?.data?.message || 'Failed to update profile');
    }
  };

  const handleCancel = () => {
    setFormData({
      first_name: profile?.first_name || '',
      last_name: profile?.last_name || '',
      email: profile?.email || '',
      mobile: profile?.mobile || '',
      role: profile?.role || '',
      tier_level: profile?.tier_level || 5
    });
    setEditing(false);
  };
  useLiveRefresh(fetchProfile);


  if (loading) {
    return (
      <CrmSkeleton name="tier5-profile" loading layout="tier5-profile">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '300px', gap: '8px' }}>
        <div style={{ color: COLORS.error, fontSize: '0.85rem' }}>Error: {error}</div>
      </div>
    );
  }

  const getInitials = () => {
    const first = profile?.first_name?.charAt(0) || 'U';
    const last = profile?.last_name?.charAt(0) || '';
    return `${first}${last}`.toUpperCase();
  };

  const getFullName = () => {
    return `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || 'User';
  };

  return (
    <CrmSkeleton name="tier5-profile" loading={loading} layout="tier5-profile">
    <div style={{ padding: '12px', background: COLORS.background, minHeight: '100vh', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header Banner */}
      <div style={{
        background: COLORS.primary,
        color: 'white',
        borderRadius: '6px',
        padding: '16px 18px',
        marginBottom: '12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            background: 'white',
            color: COLORS.primary,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.4rem',
            fontWeight: 700,
            flexShrink: 0,
          }}>
            {getInitials()}
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'white' }}>
              {getFullName()}
            </h2>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: 'rgba(255,255,255,0.9)' }}>
              {profile?.role || 'Mechanic'} • Tier {profile?.tier_level || 5}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          {editing ? (
            <>
              <button onClick={handleCancel} style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                background: 'rgba(255,255,255,0.2)',
                color: 'white',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '4px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}>
                <FiX size={12} /> Cancel
              </button>
              <button onClick={handleSave} style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                background: 'white',
                color: COLORS.primary,
                border: 'none',
                borderRadius: '4px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}>
                <FiSave size={12} /> Save
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setEditing(true)} style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                background: 'white',
                color: COLORS.primary,
                border: 'none',
                borderRadius: '4px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}>
                <FiEdit size={12} /> Edit
              </button>
              <button onClick={() => setShowPasswordModal(true)} style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 12px',
                background: 'rgba(255,255,255,0.2)',
                color: 'white',
                border: '1px solid rgba(255,255,255,0.3)',
                borderRadius: '4px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}>
                <FiLock size={12} /> Change Password
              </button>
            </>
          )}
        </div>
      </div>

      {/* Profile Information Section */}
      <div style={{ background: 'white', borderRadius: '6px', border: `1px solid ${COLORS.border}`, padding: '14px', marginBottom: '12px' }}>
        <h3 style={{ margin: '0 0 12px 0', fontSize: '0.9rem', fontWeight: 600, color: COLORS.primary }}>Profile Information</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }} className={TIER1_STATS_GRID}>
          {[
            { icon: FiUser, label: 'Full Name', field: null, value: getFullName(), editable: false },
            { icon: FiMail, label: 'Email Address', field: 'email', value: profile?.email },
            { icon: FiPhone, label: 'Phone Number', field: 'mobile', value: profile?.mobile },
            { icon: FiBriefcase, label: 'Role / Job Title', field: 'role', value: profile?.role || 'Not specified' },
            { icon: FiHash, label: 'Tier Level', field: null, value: `Tier ${profile?.tier_level || 5}`, editable: false },
            { icon: FiClock, label: 'Last Login', field: null, value: profile?.last_login ? new Date(profile.last_login).toLocaleString() : 'Never', editable: false },
          ].map((item, idx) => (
            <div key={idx} style={{
              background: COLORS.cards,
              border: `1px solid ${COLORS.border}`,
              borderRadius: '4px',
              padding: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              minHeight: '70px',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: COLORS.primary, fontSize: '0.7rem', fontWeight: 600 }}>
                <item.icon size={12} />
                <span>{item.label}</span>
              </div>
              {editing && item.field && item.editable !== false ? (
                <input
                  type={item.field === 'email' ? 'email' : 'text'}
                  value={formData[item.field] || ''}
                  onChange={(e) => setFormData({ ...formData, [item.field]: e.target.value })}
                  style={{
                    padding: '6px 8px',
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: '4px',
                    fontSize: '0.8rem',
                    background: 'white',
                  }}
                />
              ) : (
                <p style={{ margin: 0, fontSize: '0.85rem', color: COLORS.title, fontWeight: 500 }}>
                  {item.value || 'Not provided'}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Staff Documents Upload Section */}
      <StaffDocumentUpload tier="tier5" />

      {/* Account Information */}
      <div style={{ background: 'white', borderRadius: '6px', border: `1px solid ${COLORS.border}`, padding: '14px', marginBottom: '12px' }}>
        <h3 style={{ margin: '0 0 12px 0', fontSize: '0.9rem', fontWeight: 600, color: COLORS.primary }}>Account Information</h3>
        <div className={TIER1_STATS_GRID} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
          {[
            { label: 'User ID', value: profile?.id || 'N/A' },
            { label: 'Created', value: profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : 'N/A' },
            { label: 'Updated', value: profile?.updated_at ? new Date(profile.updated_at).toLocaleDateString() : 'N/A' },
            { label: 'Status', value: 'Active', isStatus: true },
          ].map((item, idx) => (
            <div key={idx} style={{
              background: COLORS.cards,
              border: `1px solid ${COLORS.border}`,
              borderRadius: '4px',
              padding: '10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}>
              <label style={{ fontSize: '0.7rem', fontWeight: 600, color: COLORS.muted }}>{item.label}</label>
              {item.isStatus ? (
                <span style={{
                  display: 'inline-block',
                  padding: '3px 8px',
                  background: `${COLORS.success}15`,
                  color: COLORS.success,
                  borderRadius: '4px',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  width: 'fit-content',
                }}>
                  Active
                </span>
              ) : (
                <p style={{ margin: 0, fontSize: '0.85rem', color: COLORS.title, fontWeight: 500 }}>{item.value}</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '12px',
        }} onClick={() => setShowPasswordModal(false)}>
          <div style={{
            background: 'white',
            borderRadius: '8px',
            maxWidth: '480px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.2)',
          }} onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div style={{
              background: COLORS.primary,
              color: 'white',
              padding: '14px 16px',
              borderRadius: '8px 8px 0 0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  background: 'rgba(255,255,255,0.2)',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <FiLock size={16} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Change Password</h3>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.75rem', opacity: 0.9 }}>Update your password to keep your account secure</p>
                </div>
              </div>
              <button
                onClick={() => setShowPasswordModal(false)}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  color: 'white',
                  borderRadius: '4px',
                  width: '28px',
                  height: '28px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: '1.2rem',
                }}
              >
                ×
              </button>
            </div>

            {/* Modal Content */}
            <div style={{ padding: '16px' }}>
              <ChangePasswordSection
                tier="tier5"
                onSuccess={() => {
                  setTimeout(() => setShowPasswordModal(false), 2000);
                }}
              />
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); }}`}</style>
    </div>
    </CrmSkeleton>
  );
}
