import React, { useState } from "react";
import axios from "axios";
import { FiLock, FiEye, FiEyeOff, FiSave } from "react-icons/fi";
import "./ChangePasswordSection.css";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function ChangePasswordSection({ tier = "tier1", onSuccess }) {
  const [formData, setFormData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
    setError(null);
    setSuccess(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (formData.newPassword !== formData.confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    
    if (formData.newPassword.length < 6) {
      setError("New password must be at least 6 characters long");
      return;
    }

    setLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.put(`${API_URL}/${tier}/profile/change-password`, {
        current_password: formData.currentPassword,
        new_password: formData.newPassword
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (response.data.success) {
        setSuccess(true);
        setFormData({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
        setTimeout(() => {
          setSuccess(false);
          if (onSuccess) onSuccess();
        }, 2000);
      }
    } catch (err) {
      console.error('Error changing password:', err);
      setError(err.response?.data?.message || 'Failed to change password');
    } finally {
      setLoading(false);
    }
  };

  const togglePasswordVisibility = (field) => {
    setShowPasswords({
      ...showPasswords,
      [field]: !showPasswords[field]
    });
  };

  return (
    <div className="change-password-section" style={{ padding: 0, margin: 0, border: 'none', background: 'transparent' }}>

      {error && (
        <div className="alert alert-error">
          {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success">
          Password changed successfully!
        </div>
      )}

      <form onSubmit={handleSubmit} className="change-password-form" style={{ gap: '12px' }}>
        <div className="form-group">
          <label style={{ fontSize: '0.75rem' }}>Current Password *</label>
          <div className="password-input-wrapper">
            <input
              name="currentPassword"
              type={showPasswords.current ? "text" : "password"}
              placeholder="Enter your current password"
              value={formData.currentPassword}
              onChange={handleChange}
              required
              style={{ padding: '8px 36px 8px 10px', fontSize: '0.8rem' }}
            />
            <button
              type="button"
              onClick={() => togglePasswordVisibility('current')}
              className="password-toggle"
            >
              {showPasswords.current ? <FiEyeOff size={12} /> : <FiEye size={12} />}
            </button>
          </div>
        </div>

        <div className="form-group">
          <label style={{ fontSize: '0.75rem' }}>New Password *</label>
          <div className="password-input-wrapper">
            <input
              name="newPassword"
              type={showPasswords.new ? "text" : "password"}
              placeholder="Enter your new password"
              value={formData.newPassword}
              onChange={handleChange}
              required
              style={{ padding: '8px 36px 8px 10px', fontSize: '0.8rem' }}
            />
            <button
              type="button"
              onClick={() => togglePasswordVisibility('new')}
              className="password-toggle"
            >
              {showPasswords.new ? <FiEyeOff size={12} /> : <FiEye size={12} />}
            </button>
          </div>
          <small style={{ fontSize: '0.7rem' }}>Password must be at least 6 characters long</small>
        </div>

        <div className="form-group">
          <label style={{ fontSize: '0.75rem' }}>Confirm New Password *</label>
          <div className="password-input-wrapper">
            <input
              name="confirmPassword"
              type={showPasswords.confirm ? "text" : "password"}
              placeholder="Confirm your new password"
              value={formData.confirmPassword}
              onChange={handleChange}
              required
              style={{ padding: '8px 36px 8px 10px', fontSize: '0.8rem' }}
            />
            <button
              type="button"
              onClick={() => togglePasswordVisibility('confirm')}
              className="password-toggle"
            >
              {showPasswords.confirm ? <FiEyeOff size={12} /> : <FiEye size={12} />}
            </button>
          </div>
        </div>

        <button 
          type="submit" 
          className="submit-btn"
          disabled={loading}
          style={{ padding: '10px 16px', fontSize: '0.85rem', marginTop: '4px' }}
        >
          <FiSave size={14} />
          {loading ? "Updating..." : "Update Password"}
        </button>
      </form>

      <div className="password-tips" style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #E5E5E5' }}>
        <h4 style={{ fontSize: '0.8rem', margin: '0 0 8px 0' }}>Password Security Tips</h4>
        <ul style={{ margin: 0, paddingLeft: '16px', gap: '4px', display: 'flex', flexDirection: 'column' }}>
          <li style={{ fontSize: '0.7rem', lineHeight: 1.4 }}>Use a strong password with at least 6 characters</li>
          <li style={{ fontSize: '0.7rem', lineHeight: 1.4 }}>Include a mix of letters, numbers, and special characters</li>
          <li style={{ fontSize: '0.7rem', lineHeight: 1.4 }}>Don't use the same password for multiple accounts</li>
          <li style={{ fontSize: '0.7rem', lineHeight: 1.4 }}>Change your password regularly for better security</li>
        </ul>
      </div>
    </div>
  );
}

const styles = {
  headerBackground: {
    background: "#FF7A00",
    color: "#FFFFFF",
    borderRadius: "8px 8px 0 0",
    margin: "-16px -16px 16px -16px",
    padding: "16px",
  },
  headerText: {
    flex: 1,
  }
};