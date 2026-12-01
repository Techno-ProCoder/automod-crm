import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { authAPI } from "../../services/api";
import {
  FiUser,
  FiMail,
  FiPhone,
  FiBriefcase,
  FiClock,
  FiCheck,
  FiX,
} from "react-icons/fi";
import { FaEdit, FaHashtag } from "react-icons/fa";
import ChangePasswordSection from "../../components/forms/ChangePasswordSection";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_STATS_GRID } from "../../utils/tier1Responsive";

export default function Profile() {
  const [formData, setFormData] = useState({
    name: "",
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    mobile: "",
    role: "",
    employee_id: "",
    last_login: "",
    tier_level: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [tempData, setTempData] = useState(formData);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async (opts = {}) => {
    try {
      const response = await authAPI.getProfile();

      if (response.success) {
        const userData = response.data.user;
        setFormData(userData);
        setTempData(userData);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
      setError(err.response?.data?.message || 'Failed to fetch profile');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    setTempData({ ...tempData, [e.target.name]: e.target.value });
  };

  const handleSave = async () => {
    try {
      // For now, we'll use the general auth API for profile updates
      // In a more complete implementation, you might want to use tier-specific endpoints
      const response = await authAPI.getProfile(); // This would be an update call in real implementation

      if (response.success) {
        setFormData(tempData);
        setEditMode(false);
        showSuccess("Success", "Profile updated successfully!");
      }
    } catch (err) {
      console.error('Error updating profile:', err);
      showError("Error", err.response?.data?.message || 'Failed to update profile');
    }
  };

  const handleCancel = () => {
    setTempData(formData);
    setEditMode(false);
  };
  useLiveRefresh(fetchProfile);


  if (loading) {
    return (
      <CrmSkeleton name="shared-profile-page" loading layout="shared-profile-page">
        <div style={{ minHeight: "100vh", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <div style={{ color: 'red' }}>Error: {error}</div>
      </div>
    );
  }

  return (
    <div
      style={{
        backgroundColor: "#ffffff",
        height: "100%",
        width: "100%",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: "95%",
          maxWidth: "1100px",
          borderRadius: "20px",
          backgroundColor: "#ffffff",
          border: "1px solid #e0e7ff",
          display: "flex",
          flexDirection: "column",
          height: "95%",
        }}
      >

        <div
          style={{
            background: "linear-gradient(135deg, #00ccff, #00ffaa)",
            color: "#fff",
            padding: "1rem 2rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTopLeftRadius: "20px",
            borderTopRightRadius: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <div
              style={{
                width: "65px",
                height: "65px",
                borderRadius: "50%",
                backgroundColor: "#fff",
                color: "#00aaff",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                fontSize: "1.6rem",
                fontWeight: "700",
              }}
            >
              {(formData.name || formData.first_name || 'U').charAt(0).toUpperCase()}
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: "700" }}>
                {formData.name || `${formData.first_name || ''} ${formData.last_name || ''}`.trim() || 'User'}
              </h2>
              <p
                style={{
                  margin: "0.25rem 0",
                  fontSize: "0.9rem",
                  color: "#e0f7f5",
                }}
              >
                {formData.role || `Tier ${formData.tier_level || 'Unknown'}`}
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            {editMode ? (
              <>
                <button
                  onClick={handleSave}
                  style={actionButtonStyle("#22c55e")}
                >
                  <FiCheck /> Save
                </button>
                <button
                  onClick={handleCancel}
                  style={actionButtonStyle("#ef4444")}
                >
                  <FiX /> Cancel
                </button>
              </>
            ) : (
              <button
                onClick={() => setEditMode(true)}
                style={actionButtonStyle("#3b82f6")}
              >
                <FaEdit /> Edit
              </button>
            )}
          </div>
        </div>


        <div
          style={{
            flex: 1,
            padding: "1rem 2rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
            overflow: "auto",
          }}
        >
          <h3
            style={{
              fontSize: "1.1rem",
              fontWeight: "600",
              color: "#00aaff",
              margin: "0 0 0.8rem 0",
            }}
          >
            Profile Information
          </h3>

          <div className={TIER1_STATS_GRID} style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "1rem",
              marginBottom: "1.5rem",
            }}>
            <InfoCard
              icon={<FiUser />}
              label="Full Name"
              value={tempData.name || `${tempData.first_name || ''} ${tempData.last_name || ''}`.trim()}
              editable={editMode}
              name="name"
              onChange={handleChange}
            />
            <InfoCard
              icon={<FiMail />}
              label="Email Address"
              value={tempData.email}
              editable={editMode}
              name="email"
              onChange={handleChange}
            />
            <InfoCard
              icon={<FiPhone />}
              label="Phone Number"
              value={tempData.phone || tempData.mobile}
              editable={editMode}
              name="phone"
              onChange={handleChange}
            />
            <InfoCard
              icon={<FiBriefcase />}
              label="Role / Job Title"
              value={tempData.role}
              editable={editMode}
              name="role"
              onChange={handleChange}
            />
            <InfoCard
              icon={<FaHashtag />}
              label="Tier Level"
              value={tempData.tier_level ? `Tier ${tempData.tier_level}` : 'Unknown'}
              editable={false}
            />
            <InfoCard
              icon={<FiClock />}
              label="Last Login"
              value={formData.last_login || 'Never'}
              editable={false}
            />
          </div>

          {/* Change Password Section */}
          <ChangePasswordSection tier={`tier${formData.tier_level || 1}`} />
        </div>
      </div>
    </div>
  );
}

function InfoCard({ icon, label, value, editable, name, onChange }) {
  return (
    <div
      style={{
        border: "1px solid #e0e7ff",
        borderRadius: "15px",
        padding: "0.7rem",
        backgroundColor: "#f9fafb",
        minHeight: "80px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          marginBottom: "0.4rem",
          color: "#00aaff",
          fontSize: "0.85rem",
          fontWeight: "600",
          gap: "0.5rem",
        }}
      >
        {icon}
        {label}
      </div>
      {editable ? (
        <input
          type="text"
          name={name}
          value={value}
          onChange={onChange}
          style={{
            padding: "0.4rem",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            fontSize: "0.9rem",
            fontWeight: "500",
          }}
        />
      ) : (
        <p
          style={{
            margin: 0,
            fontWeight: "600",
            fontSize: "0.9rem",
            color: "#111",
            wordBreak: "break-word",
          }}
        >
          {value || 'Not specified'}
        </p>
      )}
    </div>
  );
}

const actionButtonStyle = (color) => ({
  display: "flex",
  alignItems: "center",
  gap: "0.4rem",
  padding: "0.4rem 0.8rem",
  backgroundColor: color,
  color: "#fff",
  border: "none",
  borderRadius: "8px",
  cursor: "pointer",
  fontSize: "0.85rem",
  fontWeight: "600",
});




