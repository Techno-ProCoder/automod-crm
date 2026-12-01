import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiUser,
  FiMail,
  FiPhone,
  FiBriefcase,
  FiClock,
  FiCheck,
  FiX,
  FiLock,
} from "react-icons/fi";
import { FaEdit, FaHashtag } from "react-icons/fa";
import ChangePasswordSection from "../../components/forms/ChangePasswordSection";
import StaffDocumentUpload from "../../components/shared/StaffDocumentUpload";
import {
  showSuccess,
  showError,
} from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_STATS_GRID } from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function Tier2Profile() {
  const [formData, setFormData] = useState({
    first_name: "",
    last_name: "",
    email: "",
    mobile: "",
    phone: "",
    role: "",
    employee_id: "",
    last_login: "",
    sin: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [tempData, setTempData] = useState(formData);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError(null);
      const token = localStorage.getItem("accessToken");

      if (!token) {
        setError("No authentication token found. Please login again.");
        setLoading(false);
        return;
      }

      const response = await axios.get(`${API_URL}/tier2/profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data && response.data.success) {
        const profileData = response.data.profile || {};
        const normalizedData = {
          first_name: profileData.first_name || "",
          last_name: profileData.last_name || "",
          email: profileData.email || "",
          mobile: profileData.mobile || profileData.phone || "",
          phone: profileData.phone || profileData.mobile || "",
          role: profileData.role || "",
          employee_id: profileData.employee_id || "",
          last_login: profileData.last_login || "",
          sin: profileData.sin || "",
        };
        setFormData(normalizedData);
        setTempData(normalizedData);
      } else {
        setError(response.data?.message || "Failed to fetch profile");
      }
    } catch (err) {
      console.error("Error fetching profile:", err);
      const errorMessage =
        err.response?.data?.message || err.message || "Failed to fetch profile";
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    setTempData({ ...tempData, [e.target.name]: e.target.value });
  };

  const handleSave = async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.put(
        `${API_URL}/tier2/profile`,
        {
          first_name: tempData.first_name,
          last_name: tempData.last_name,
          email: tempData.email,
          mobile: tempData.mobile || tempData.phone,
          role: tempData.role,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.data.success) {
        const profileData = response.data.profile || tempData;
        const normalizedData = {
          first_name: profileData.first_name || tempData.first_name,
          last_name: profileData.last_name || tempData.last_name,
          email: profileData.email || tempData.email,
          mobile: profileData.mobile || tempData.mobile || tempData.phone,
          phone: profileData.phone || tempData.phone || tempData.mobile,
          role: profileData.role || tempData.role,
          employee_id: formData.employee_id || profileData.employee_id || "",
          last_login: profileData.last_login || formData.last_login || "",
          sin: profileData.sin || tempData.sin || "",
        };
        setFormData(normalizedData);
        setTempData(normalizedData);
        setEditMode(false);
        showSuccess("Profile Updated", "Profile updated successfully!");
      }
    } catch (err) {
      console.error("Error updating profile:", err);
      showError(
        "Update Failed",
        err.response?.data?.message || "Failed to update profile"
      );
    }
  };

  const handleCancel = () => {
    setTempData(formData);
    setEditMode(false);
  };

  const getFullName = () => {
    const firstName = formData.first_name || "";
    const lastName = formData.last_name || "";
    return `${firstName} ${lastName}`.trim() || "User";
  };

  const getInitials = () => {
    const firstName = formData.first_name || "";
    const lastName = formData.last_name || "";
    if (firstName && lastName) {
      return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
    }
    return (firstName.charAt(0) || lastName.charAt(0) || "U").toUpperCase();
  };
  useLiveRefresh(fetchProfile);


  if (loading) {
    return (
      <CrmSkeleton name="tier2-profile-page" loading layout="tier2-profile">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  if (error) {
    return (
      <div style={styles.errorContainer}>
        <div style={styles.errorMessage}>
          <strong>Error loading profile:</strong>
          <br />
          {error}
        </div>
        <button onClick={fetchProfile} style={styles.retryButton}>
          Retry
        </button>
        <style>{`@keyframes spin { to { transform: rotate(360deg); }}`}</style>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <div style={styles.content}>
        {/* Profile Header Card */}
        <div style={styles.profileCard}>
          <div style={styles.profileHeader}>
            <div style={styles.profileInfo}>
              <div style={styles.avatar}>{getInitials()}</div>
              <div>
                <h2 style={styles.profileName}>{getFullName()}</h2>
                <p style={styles.profileRole}>
                  {formData.role || "Area Manager"} • Tier 2
                </p>
              </div>
            </div>

            <div style={styles.actionButtons}>
              {editMode ? (
                <>
                  <button
                    onClick={handleSave}
                    style={actionButtonStyle("#1F8A46")}
                  >
                    <FiCheck size={14} /> Save
                  </button>
                  <button
                    onClick={handleCancel}
                    style={actionButtonStyle("#DC2626")}
                  >
                    <FiX size={14} /> Cancel
                  </button>
                </>
              ) : (
                <button
                  onClick={() => setEditMode(true)}
                  style={actionButtonStyle("#FF7A00")}
                >
                  <FaEdit size={12} /> Edit
                </button>
              )}
            </div>
          </div>

          <div style={styles.profileContent}>
            <h3 style={styles.sectionTitle}>Profile Information</h3>

            <div className={`tier1-stats-grid-fluid ${TIER1_STATS_GRID}`} style={styles.infoGrid}>
              <InfoCard
                icon={<FiUser size={14} />}
                label="First Name"
                value={tempData.first_name}
                editable={editMode}
                name="first_name"
                onChange={handleChange}
              />
              <InfoCard
                icon={<FiUser size={14} />}
                label="Last Name"
                value={tempData.last_name}
                editable={editMode}
                name="last_name"
                onChange={handleChange}
              />
              <InfoCard
                icon={<FiMail size={14} />}
                label="Email Address"
                value={tempData.email}
                editable={editMode}
                name="email"
                onChange={handleChange}
              />
              <InfoCard
                icon={<FiPhone size={14} />}
                label="Phone Number"
                value={tempData.mobile || tempData.phone}
                editable={editMode}
                name="mobile"
                onChange={handleChange}
              />
              <InfoCard
                icon={<FaHashtag size={12} />}
                label="SIN Number"
                value={tempData.sin || "Not provided"}
                editable={false}
                name="sin"
                onChange={handleChange}
              />
              <InfoCard
                icon={<FiBriefcase size={14} />}
                label="Role / Job Title"
                value={tempData.role}
                editable={editMode}
                name="role"
                onChange={handleChange}
              />
              <InfoCard
                icon={<FiClock size={14} />}
                label="Last Login"
                value={formData.last_login || "N/A"}
                editable={false}
              />
              <InfoCard
                icon={<FaHashtag size={12} />}
                label="Employee ID"
                value={formData.employee_id || "N/A"}
                editable={false}
              />
            </div>
          </div>
        </div>

        {/* Staff Documents Upload Section */}
        <StaffDocumentUpload tier="tier2" />

        {/* Change Password Section (Tier 3-style card + modal) */}
        <div style={styles.passwordCard}>
          <div style={styles.passwordHeader}>
            <div style={styles.passwordIcon}>
              <FiLock size={16} />
            </div>
            <div>
              <h3 style={styles.passwordTitle}>Password Security</h3>
              <p style={styles.passwordSubtitle}>
                Update your password to keep your account secure
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowPasswordModal(true)}
            style={styles.changePasswordBtn}
          >
            <FiLock size={14} /> Change Password
          </button>
        </div>
      </div>

      {/* Change Password Modal (wraps shared ChangePasswordSection) */}
      {showPasswordModal && (
        <div
          style={modalStyles.overlay}
          onClick={() => setShowPasswordModal(false)}
        >
          <div
            style={modalStyles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={modalStyles.header}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div style={modalStyles.headerIcon}>
                  <FiLock size={16} />
                </div>
                <div>
                  <h3 style={modalStyles.headerTitle}>Change Password</h3>
                  <p style={modalStyles.headerSubtitle}>
                    Update your password to keep your account secure
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPasswordModal(false)}
                style={modalStyles.closeBtn}
              >
                ×
              </button>
            </div>

            <div style={modalStyles.body}>
              <ChangePasswordSection
                tier="tier2"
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
  );
}

function InfoCard({ icon, label, value, editable, name, onChange }) {
  return (
    <div style={styles.infoCard}>
      <div style={styles.infoHeader}>
        {icon}
        {label}
      </div>
      {editable ? (
        <input
          type="text"
          name={name}
          value={value || ""}
          onChange={onChange}
          style={styles.editableInput}
        />
      ) : (
        <p style={styles.infoValue}>{value || "Not provided"}</p>
      )}
    </div>
  );
}

const actionButtonStyle = (color) => ({
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "8px 12px",
  backgroundColor: color,
  color: "#fff",
  border: "none",
  borderRadius: "6px",
  cursor: "pointer",
  fontSize: "12px",
  fontWeight: "600",
  transition: "all 0.2s ease",
});

const styles = {
  container: {
    backgroundColor: "#F9F9F9",
    minHeight: "100vh",
    width: "100%",
    padding: "16px",
    boxSizing: "border-box",
  },
  content: {
    maxWidth: "1200px",
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  },
  profileCard: {
    borderRadius: "12px",
    backgroundColor: "#ffffff",
    border: "1px solid #E5E5E5",
    overflow: "hidden",
  },
  profileHeader: {
    background: "#FF7A00",
    color: "#fff",
    padding: "16px 20px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  profileInfo: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  avatar: {
    width: "60px",
    height: "60px",
    borderRadius: "50%",
    backgroundColor: "#fff",
    color: "#FF7A00",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    fontSize: "18px",
    fontWeight: "700",
  },
  profileName: {
    margin: 0,
    fontSize: "18px",
    fontWeight: "700",
  },
  profileRole: {
    margin: "4px 0",
    fontSize: "13px",
    color: "#FFF3E6",
  },
  actionButtons: {
    display: "flex",
    gap: "8px",
  },
  profileContent: {
    padding: "16px 20px",
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#FF7A00",
    margin: "0 0 12px 0",
  },
  infoGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
    gap: "12px",
  },
  infoCard: {
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    padding: "12px",
    backgroundColor: "#F9F9F9",
    minHeight: "80px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
  },
  infoHeader: {
    display: "flex",
    alignItems: "center",
    marginBottom: "6px",
    color: "#FF7A00",
    fontSize: "12px",
    fontWeight: "600",
    gap: "6px",
  },
  infoValue: {
    margin: 0,
    fontWeight: "600",
    fontSize: "13px",
    color: "#1A1A1A",
    wordBreak: "break-word",
  },
  editableInput: {
    padding: "6px",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    fontSize: "13px",
    fontWeight: "500",
  },
  loadingContainer: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    height: "100vh",
    gap: "12px",
  },
  spinner: {
    width: "32px",
    height: "32px",
    border: "3px solid #E5E5E5",
    borderTop: "3px solid #FF7A00",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },
  loadingText: {
    fontSize: "14px",
    color: "#4B4B4B",
  },
  errorContainer: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    height: "100vh",
    gap: "12px",
  },
  errorMessage: {
    color: "#DC2626",
    fontSize: "14px",
    padding: "12px",
    backgroundColor: "#FEF2F2",
    borderRadius: "8px",
    border: "1px solid #FECACA",
    maxWidth: "500px",
    textAlign: "center",
  },
  retryButton: {
    padding: "10px 16px",
    backgroundColor: "#FF7A00",
    color: "white",
    border: "none",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "600",
    fontSize: "13px",
  },
  passwordCard: {
    borderRadius: "12px",
    backgroundColor: "#ffffff",
    border: "1px solid #E5E5E5",
    padding: "14px 20px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  passwordHeader: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  passwordIcon: {
    width: "36px",
    height: "36px",
    borderRadius: "8px",
    background: "#FFF3E6",
    color: "#FF7A00",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  passwordTitle: {
    margin: 0,
    fontSize: "14px",
    fontWeight: "600",
    color: "#1A1A1A",
  },
  passwordSubtitle: {
    margin: "2px 0 0 0",
    fontSize: "12px",
    color: "#6B7280",
  },
  changePasswordBtn: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    padding: "10px 16px",
    background: "#FF7A00",
    color: "white",
    border: "none",
    borderRadius: "6px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
  },
};

const modalStyles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "16px",
  },
  modal: {
    background: "white",
    borderRadius: "12px",
    maxWidth: "450px",
    width: "100%",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
  },
  header: {
    background: "#FF7A00",
    color: "white",
    padding: "14px 16px",
    borderRadius: "12px 12px 0 0",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerIcon: {
    width: "32px",
    height: "32px",
    borderRadius: "6px",
    background: "rgba(255,255,255,0.2)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    margin: 0,
    fontSize: 18,
    fontWeight: "700",
  },
  headerSubtitle: {
    margin: "2px 0 0 0",
    fontSize: "11px",
    opacity: 0.9,
  },
  closeBtn: {
    background: "rgba(255,255,255,0.2)",
    border: "none",
    color: "white",
    borderRadius: "6px",
    width: "28px",
    height: "28px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontSize: "18px",
  },
  body: {
    padding: "16px",
  },
};
