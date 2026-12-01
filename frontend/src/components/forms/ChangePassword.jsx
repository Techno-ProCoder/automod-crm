import React, { useState } from "react";
import axios from "axios";
import { FiLock, FiEye, FiEyeOff } from "react-icons/fi";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function ChangePassword({ tier = "tier1" }) {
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
    <div className="change-password-container">
      <div className="change-password-card">
      
        <div className="change-password-header">
          <div className="change-password-icon">
            <FiLock />
          </div>
          <h2 className="change-password-title">
            Change Password
          </h2>
        </div>

        <div className="change-password-content">
          {error && (
            <div className="change-password-error">
              {error}
            </div>
          )}

          {success && (
            <div className="change-password-success">
              Password changed successfully!
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="change-password-form"
          >
            <div className="change-password-field">
              <label className="change-password-label">
                Current Password *
              </label>
              <div className="change-password-input-wrapper">
                <input
                  name="currentPassword"
                  type={showPasswords.current ? "text" : "password"}
                  placeholder="Enter your current password"
                  value={formData.currentPassword}
                  onChange={handleChange}
                  className="change-password-input"
                  required
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('current')}
                  className="change-password-toggle-btn"
                >
                  {showPasswords.current ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>
            </div>

            <div className="change-password-field">
              <label className="change-password-label">
                New Password *
              </label>
              <input
                name="newPassword"
                type={showPasswords.new ? "text" : "password"}
                placeholder="Enter your new password"
                value={formData.newPassword}
                onChange={handleChange}
                className="change-password-input"
                required
              />
              <small className="change-password-help-text">
                Password must be at least 6 characters long
              </small>
            </div>

            <div className="change-password-field">
              <label className="change-password-label">
                Confirm New Password *
              </label>
              <input
                name="confirmPassword"
                type={showPasswords.confirm ? "text" : "password"}
                placeholder="Confirm your new password"
                value={formData.confirmPassword}
                onChange={handleChange}
                className="change-password-input"
                required
              />
            </div>

            <button 
              type="submit" 
              className="change-password-submit-btn"
              disabled={loading}
            >
              {loading ? "Updating..." : "Update Password"}
            </button>
          </form>

          <div className="change-password-tips">
            <h4 className="change-password-tips-title">
              Password Security Tips
            </h4>
            <ul className="change-password-tips-list">
              <li>Use a strong password with at least 6 characters</li>
              <li>Include a mix of letters, numbers, and special characters</li>
              <li>Don't use the same password for multiple accounts</li>
              <li>Change your password regularly for better security</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

