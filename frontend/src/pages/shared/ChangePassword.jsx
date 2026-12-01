import React, { useState } from 'react';
import { FiLock, FiEye, FiEyeOff, FiCheck } from 'react-icons/fi';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const ChangePassword = () => {
  const [formData, setFormData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage({ type: '', text: '' });

    if (formData.newPassword !== formData.confirmPassword) {
      setMessage({ type: 'error', text: 'New passwords do not match' });
      return;
    }

    if (formData.newPassword.length < 8) {
      setMessage({ type: 'error', text: 'Password must be at least 8 characters long' });
      return;
    }

    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      await axios.post(`${API_URL}/auth/change-password`, {
        currentPassword: formData.currentPassword,
        newPassword: formData.newPassword
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setMessage({ type: 'success', text: 'Password changed successfully!' });
      setFormData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error) {
      setMessage({ 
        type: 'error', 
        text: error.response?.data?.error || 'Failed to change password' 
      });
    } finally {
      setLoading(false);
    }
  };

  const getPasswordStrength = (password) => {
    if (!password) return { level: 0, text: '', color: '' };
    
    let strength = 0;
    if (password.length >= 8) strength++;
    if (password.length >= 12) strength++;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) strength++;
    if (/[0-9]/.test(password)) strength++;
    if (/[^a-zA-Z0-9]/.test(password)) strength++;

    const levels = [
      { level: 1, text: 'Weak', color: '#ef4444' },
      { level: 2, text: 'Fair', color: '#f59e0b' },
      { level: 3, text: 'Good', color: '#3b82f6' },
      { level: 4, text: 'Strong', color: '#10b981' },
      { level: 5, text: 'Very Strong', color: '#059669' }
    ];

    return levels[strength - 1] || levels[0];
  };

  const passwordStrength = getPasswordStrength(formData.newPassword);

  return (
    <div className="change-password-container">
      <div className="change-password-card">
        <div className="card-header">
          <FiLock className="header-icon" />
          <h1>Change Password</h1>
          <p>Update your password to keep your account secure</p>
        </div>

        {message.text && (
          <div className={`alert alert-${message.type}`}>
            {message.type === 'success' && <FiCheck />}
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Current Password</label>
            <div className="input-wrapper">
              <FiLock className="input-icon" />
              <input
                type={showPasswords.current ? 'text' : 'password'}
                value={formData.currentPassword}
                onChange={(e) => setFormData({...formData, currentPassword: e.target.value})}
                required
                placeholder="Enter current password"
              />
              <button
                type="button"
                className="toggle-password"
                onClick={() => setShowPasswords({...showPasswords, current: !showPasswords.current})}
              >
                {showPasswords.current ? <FiEyeOff /> : <FiEye />}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label>New Password</label>
            <div className="input-wrapper">
              <FiLock className="input-icon" />
              <input
                type={showPasswords.new ? 'text' : 'password'}
                value={formData.newPassword}
                onChange={(e) => setFormData({...formData, newPassword: e.target.value})}
                required
                placeholder="Enter new password"
              />
              <button
                type="button"
                className="toggle-password"
                onClick={() => setShowPasswords({...showPasswords, new: !showPasswords.new})}
              >
                {showPasswords.new ? <FiEyeOff /> : <FiEye />}
              </button>
            </div>
            {formData.newPassword && (
              <div className="password-strength">
                <div className="strength-bar">
                  <div 
                    className="strength-fill" 
                    style={{ 
                      width: `${(passwordStrength.level / 5) * 100}%`,
                      background: passwordStrength.color 
                    }}
                  />
                </div>
                <span style={{ color: passwordStrength.color }}>{passwordStrength.text}</span>
              </div>
            )}
          </div>

          <div className="form-group">
            <label>Confirm New Password</label>
            <div className="input-wrapper">
              <FiLock className="input-icon" />
              <input
                type={showPasswords.confirm ? 'text' : 'password'}
                value={formData.confirmPassword}
                onChange={(e) => setFormData({...formData, confirmPassword: e.target.value})}
                required
                placeholder="Confirm new password"
              />
              <button
                type="button"
                className="toggle-password"
                onClick={() => setShowPasswords({...showPasswords, confirm: !showPasswords.confirm})}
              >
                {showPasswords.confirm ? <FiEyeOff /> : <FiEye />}
              </button>
            </div>
          </div>

          <button type="submit" className="btn-submit" disabled={loading}>
            {loading ? 'Changing Password...' : 'Change Password'}
          </button>
        </form>

        <div className="password-requirements">
          <h3>Password Requirements:</h3>
          <ul>
            <li className={formData.newPassword.length >= 8 ? 'valid' : ''}>
              At least 8 characters long
            </li>
            <li className={/[a-z]/.test(formData.newPassword) && /[A-Z]/.test(formData.newPassword) ? 'valid' : ''}>
              Contains both uppercase and lowercase letters
            </li>
            <li className={/[0-9]/.test(formData.newPassword) ? 'valid' : ''}>
              Contains at least one number
            </li>
            <li className={/[^a-zA-Z0-9]/.test(formData.newPassword) ? 'valid' : ''}>
              Contains at least one special character
            </li>
          </ul>
        </div>
      </div>

      <style jsx>{`
        .change-password-container {
          max-width: 600px;
          margin: 2rem auto;
          padding: 2rem;
        }

        .change-password-card {
          background: white;
          border-radius: 12px;
          padding: 2rem;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
        }

        .card-header {
          text-align: center;
          margin-bottom: 2rem;
        }

        .header-icon {
          width: 48px;
          height: 48px;
          padding: 12px;
          background: #f0f9ff;
          color: #3b82f6;
          border-radius: 50%;
          margin: 0 auto 1rem;
        }

        .card-header h1 {
          margin: 0 0 0.5rem 0;
          color: #1e293b;
          font-size: 1.875rem;
        }

        .card-header p {
          margin: 0;
          color: #64748b;
          font-size: 0.875rem;
        }

        .alert {
          padding: 1rem;
          border-radius: 8px;
          margin-bottom: 1.5rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 0.875rem;
        }

        .alert-success {
          background: #d1fae5;
          color: #065f46;
        }

        .alert-error {
          background: #fee2e2;
          color: #991b1b;
        }

        .form-group {
          margin-bottom: 1.5rem;
        }

        .form-group label {
          display: block;
          margin-bottom: 0.5rem;
          color: #374151;
          font-weight: 600;
          font-size: 0.875rem;
        }

        .input-wrapper {
          position: relative;
          display: flex;
          align-items: center;
        }

        .input-icon {
          position: absolute;
          left: 12px;
          color: #9ca3af;
        }

        .input-wrapper input {
          width: 100%;
          padding: 0.75rem 3rem 0.75rem 2.5rem;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          font-size: 1rem;
          transition: border-color 0.2s;
        }

        .input-wrapper input:focus {
          outline: none;
          border-color: #3b82f6;
        }

        .toggle-password {
          position: absolute;
          right: 12px;
          background: none;
          border: none;
          color: #9ca3af;
          cursor: pointer;
          padding: 4px;
        }

        .password-strength {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          margin-top: 0.5rem;
        }

        .strength-bar {
          flex: 1;
          height: 6px;
          background: #e5e7eb;
          border-radius: 3px;
          overflow: hidden;
        }

        .strength-fill {
          height: 100%;
          transition: width 0.3s, background 0.3s;
        }

        .password-strength span {
          font-size: 0.75rem;
          font-weight: 600;
        }

        .btn-submit {
          width: 100%;
          padding: 0.875rem;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          color: white;
          border: none;
          border-radius: 8px;
          font-size: 1rem;
          font-weight: 600;
          cursor: pointer;
          transition: transform 0.2s, box-shadow 0.2s;
        }

        .btn-submit:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
        }

        .btn-submit:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }

        .password-requirements {
          margin-top: 2rem;
          padding-top: 2rem;
          border-top: 1px solid #e5e7eb;
        }

        .password-requirements h3 {
          margin: 0 0 1rem 0;
          color: #374151;
          font-size: 0.875rem;
          font-weight: 600;
        }

        .password-requirements ul {
          list-style: none;
          padding: 0;
          margin: 0;
        }

        .password-requirements li {
          padding: 0.5rem 0;
          color: #64748b;
          font-size: 0.875rem;
        }

        .password-requirements li.valid {
          color: #10b981;
        }

        .password-requirements li::before {
          content: "○";
          margin-right: 0.5rem;
        }

        .password-requirements li.valid::before {
          content: "✓";
          color: #10b981;
          font-weight: bold;
        }

        @media (max-width: 768px) {
          .change-password-container {
            padding: 1rem;
          }

          .change-password-card {
            padding: 1.5rem;
          }
        }
      `}</style>
    </div>
  );
};

export default ChangePassword;







