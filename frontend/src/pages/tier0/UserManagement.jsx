import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { Users, Search, Shield, Building2, RefreshCw, X, Save, Mail, Edit2, MapPin, Key, Eye, EyeOff } from 'lucide-react';
import { tier0API } from '../../services/api';
import { normalizeEmail } from '../../utils/emailNormalize';
import { showSuccess, showError } from '../../components/shared/NotificationContainer';
import CrmSkeleton from "../../components/shared/CrmSkeleton";

const TIERS = [
  { level: 0, name: 'Superadmin', abbr: 'T0', gradient: 'linear-gradient(135deg, #ef4444, #dc2626)' },
  { level: 1, name: 'Admin', abbr: 'T1', gradient: 'linear-gradient(135deg, #f97316, #ea580c)' },
  { level: 11, name: 'Tier 1A — Inventory Approver', abbr: 'T11', gradient: 'linear-gradient(135deg, #f59e0b, #d97706)' },
  { level: 2, name: 'Area Manager', abbr: 'T2', gradient: 'linear-gradient(135deg, #3b82f6, #2563eb)' },
  { level: 3, name: 'Store Manager', abbr: 'T3', gradient: 'linear-gradient(135deg, #8b5cf6, #7c3aed)' },
  { level: 4, name: 'Sales Rep', abbr: 'T4', gradient: 'linear-gradient(135deg, #22c55e, #16a34a)' },
  { level: 5, name: 'Operations Staff', abbr: 'T5', gradient: 'linear-gradient(135deg, #3b82f6, #6366f1)' },
  { level: 6, name: 'Store Owner / Warehouse Mgr', abbr: 'T6', gradient: 'linear-gradient(135deg, #14b8a6, #0d9488)' },
  { level: 7, name: 'Command Station', abbr: 'T7', gradient: 'linear-gradient(135deg, #6366f1, #4f46e5)' },
  { level: 8, name: 'Driver / SKH', abbr: 'T8', gradient: 'linear-gradient(135deg, #0ea5e9, #0284c7)' }
];

const UserManagement = () => {
  const [users, setUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTier, setFilterTier] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [locations, setLocations] = useState([]);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [passwordUser, setPasswordUser] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    fetchUsers();
    fetchUserStats();
    fetchCompanies();
    fetchLocations();
  }, []);

  const fetchCompanies = async () => {
    try {
      const response = await tier0API.getAllCompanies();
      if (response.success) setCompanies(response.data);
    } catch (err) {
      console.error('Error fetching companies:', err);
    }
  };

  const fetchLocations = async () => {
    try {
      const response = await tier0API.getAllLocations();
      if (response.success) setLocations(response.data);
    } catch (err) {
      console.error('Error fetching locations:', err);
    }
  };

  const fetchUsers = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError(null);
      const response = await tier0API.getAllUsers();

      if (response.success) {
        const transformedUsers = response.data.map(user => ({
          id: user.id,
          name: user.name,
          email: user.email,
          tier_level: user.tier_level,
          tier_name: user.tier?.tier_name || 'Unknown',
          company: user.company?.name || 'Unassigned',
          company_id: user.company_id,
          location: user.location?.name || 'Unassigned',
          location_id: user.location_id,
          status: user.status,
          created_at: user.created_at
        }));
        setUsers(transformedUsers);
      } else {
        throw new Error(response.message || 'Failed to fetch users');
      }
    } catch (err) {
      console.error('Error fetching users:', err);
      setError(err.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  const fetchUserStats = async () => {
    try {
      const response = await tier0API.getUserStatsByTier();
      if (response.success) setUserStats(response.data);
    } catch (err) {
      console.error('Error fetching user stats:', err);
    }
  };

  const handleEditUser = (user) => {
    setEditingUser({
      ...user,
      name: user.name || '',
      email: user.email || '',
      tier_level: user.tier_level || 0,
      company_id: user.company_id || '',
      location_id: user.location_id || '',
      status: user.status || 'active'
    });
    setEditModalOpen(true);
  };

  const handleChangePassword = (user) => {
    setPasswordUser(user);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setPasswordModalOpen(true);
  };

  const handleSavePassword = async () => {
    if (newPassword.length < 6) {
      showError('Error', 'Password must be at least 6 characters long');
      return;
    }
    if (newPassword !== confirmPassword) {
      showError('Error', 'Passwords do not match');
      return;
    }

    try {
      setChangingPassword(true);
      const response = await tier0API.changeUserPassword(passwordUser.id, newPassword, confirmPassword);

      if (response.success) {
        showSuccess('Success', `Password updated for ${passwordUser.name}`);
        setPasswordModalOpen(false);
        setPasswordUser(null);
        setNewPassword('');
        setConfirmPassword('');
      } else {
        throw new Error(response.message || 'Failed to change password');
      }
    } catch (err) {
      console.error('Error changing password:', err);
      showError('Error', err.response?.data?.message || err.message || 'Failed to change password');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSaveUser = async () => {
    try {
      const updateData = {
        name: editingUser.name,
        email: normalizeEmail(editingUser.email),
        tier_level: parseInt(editingUser.tier_level),
        company_id: editingUser.company_id || null,
        location_id: editingUser.location_id || null,
        status: editingUser.status
      };

      const response = await tier0API.updateUser(editingUser.id, updateData);

      if (response.success) {
        setEditModalOpen(false);
        setEditingUser(null);
        fetchUsers();
        fetchUserStats();

        const companyName = companies.find(c => c.id === editingUser.company_id)?.name || 'the company';
        if (editingUser.company_id) {
          showSuccess("Success", `User updated successfully! A staff record has been automatically created for ${editingUser.name} in ${companyName}.`);
        } else {
          showSuccess("Success", 'User updated successfully!');
        }
      } else {
        throw new Error(response.message || 'Failed to update user');
      }
    } catch (err) {
      console.error('Error updating user:', err);
      showError("Error", 'Failed to update user: ' + err.message);
    }
  };

  const getTierInfo = (tierLevel) => {
    return TIERS.find(t => t.level === tierLevel) || { name: 'Unknown', abbr: '?', gradient: 'linear-gradient(135deg, #64748b, #475569)' };
  };

  const filteredUsers = users.filter(user => {
    const matchesSearch = user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesTier = filterTier === 'all' || user.tier_level.toString() === filterTier;
    return matchesSearch && matchesTier;
  });

  useLiveRefresh(async (opts) => {
    await fetchUsers(opts);
    await fetchUserStats();
  });

  return (
    <div className="tier0-page-container">
      {/* Header */}
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #6366f1, #4f46e5)' }}>
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>User Management</h1>
              <p>Manage users across all tiers and companies</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              onClick={async () => {
                try {
                  const response = await tier0API.fixStaffUserIds();
                  if (response.success) {
                    showSuccess("Success", `Fixed ${response.data.fixed} staff records. ${response.data.skipped} were skipped.`);
                    fetchUsers();
                    fetchUserStats();
                  } else {
                    showError("Error", 'Failed to fix staff records: ' + response.message);
                  }
                } catch (err) {
                  console.error('Error fixing staff records:', err);
                  showError("Error", 'Error fixing staff records: ' + err.message);
                }
              }}
              className="tier0-btn tier0-btn-secondary"
              disabled={loading}
            >
              <Shield className="w-4 h-4" />
              Fix Staff Links
            </button>
            <button
              onClick={() => { fetchUsers(); fetchUserStats(); }}
              className="tier0-btn tier0-btn-secondary"
              disabled={loading}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="tier0-page-content">
        {/* Tier Summary */}
        <h2 className="tier0-section-title tier-kpi-heading">
          Users by tier
          {!loading && !error && (
            <span className="tier-kpi-total">{userStats?.total || users.length} total</span>
          )}
        </h2>
        <div className="tier-kpi-grid">
          {!loading && !error && TIERS.map((tier) => {
            const count = userStats?.by_tier?.[tier.level]?.total || users.filter(u => u.tier_level === tier.level).length;
            const isActive = filterTier === tier.level.toString();
            return (
              <button
                key={tier.level}
                type="button"
                className={`tier-kpi-card${isActive ? ' is-active' : ''}`}
                title={tier.name}
                onClick={() => setFilterTier(isActive ? 'all' : tier.level.toString())}
              >
                <span className="tier-kpi-badge" style={{ background: tier.gradient }}>{tier.abbr}</span>
                <span className="tier-kpi-name">{tier.name}</span>
                <span className="tier-kpi-count">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="tier0-users-section-header">
          <h2 className="tier0-section-title">All users</h2>
          {filterTier !== 'all' && (
            <button
              type="button"
              className="tier-filter-clear"
              onClick={() => setFilterTier('all')}
            >
              Clear tier filter
            </button>
          )}
        </div>
        <div className="tier0-filters tier0-users-filters">
          <div className="tier0-search-container">
            <Search className="tier0-search-icon" />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="tier0-search-input"
            />
          </div>
          <select
            value={filterTier}
            onChange={(e) => setFilterTier(e.target.value)}
            className="tier0-filter-select"
          >
            <option value="all">All Tiers</option>
            {TIERS.map(tier => (
              <option key={tier.level} value={tier.level}>{tier.abbr} — {tier.name}</option>
            ))}
          </select>
        </div>

        {/* Users Table */}
        <div className="tier0-table">
          {loading ? (
            <div className="tier0-loading-wrap" style={{ minHeight: "20vh" }}>
              <CrmSkeleton name="tier0-users" loading layout="tier0-users">
                <div style={{ minHeight: "20vh", width: "100%" }} />
              </CrmSkeleton>
            </div>
          ) : error ? (
            <div className="tier0-empty-state">
              <Users className="w-12 h-12" />
              <p>Error loading users</p>
              <p style={{ marginBottom: '1rem' }}>{error}</p>
              <button onClick={fetchUsers} className="tier0-btn tier0-btn-primary">Try again</button>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="tier0-empty-state">
              <Users className="w-12 h-12" />
              <p>No users found</p>
              <p>{searchTerm || filterTier !== 'all' ? 'Try adjusting your search or filters.' : 'No users have been created yet.'}</p>
            </div>
          ) : (
            <div className="tier0-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Email</th>
                    <th>Tier</th>
                    <th>Company</th>
                    <th>Location</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => {
                    const tierInfo = getTierInfo(user.tier_level);
                    return (
                      <tr key={user.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{
                              width: '2.25rem', height: '2.25rem', borderRadius: '8px',
                              background: tierInfo.gradient,
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                              color: '#fff', fontWeight: 700, fontSize: '0.8125rem', flexShrink: 0
                            }}>
                              {user.name.charAt(0).toUpperCase()}
                            </div>
                            <div style={{ minWidth: 0 }}>
                              <p style={{ margin: 0, fontWeight: 600, color: 'var(--t0-text)', fontSize: '0.875rem' }}>{user.name}</p>
                              <p style={{ margin: 0, fontSize: '0.6875rem', color: 'var(--t0-text-muted)' }}>ID: {user.id}</p>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                            <Mail className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)', flexShrink: 0 }} />
                            <span style={{ fontSize: '0.8125rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={user.email}>{user.email}</span>
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              display: 'inline-block', padding: '0.25rem 0.625rem', borderRadius: '9999px',
                              fontSize: '0.6875rem', fontWeight: 700, background: tierInfo.gradient, color: '#fff',
                              whiteSpace: 'nowrap'
                            }}
                            title={tierInfo.name}
                          >
                            {tierInfo.abbr}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Building2 className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)', flexShrink: 0 }} />
                            <span style={{ fontSize: '0.8125rem' }}>{user.company}</span>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <MapPin className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)', flexShrink: 0 }} />
                            <span style={{ fontSize: '0.8125rem' }}>{user.location}</span>
                          </div>
                        </td>
                        <td>
                          <span style={{
                            display: 'inline-block', padding: '0.25rem 0.625rem', borderRadius: '9999px',
                            fontSize: '0.6875rem', fontWeight: 600, textTransform: 'capitalize',
                            background: user.status === 'active' ? '#dcfce7' : '#f1f5f9',
                            color: user.status === 'active' ? '#166534' : '#475569'
                          }}>
                            {user.status}
                          </span>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-muted)', whiteSpace: 'nowrap' }}>
                            {new Date(user.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.375rem' }}>
                            <button
                              onClick={() => handleChangePassword(user)}
                              className="tier0-btn tier0-btn-secondary tier0-table-action-btn"
                              title="Change password"
                            >
                              <Key className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleEditUser(user)}
                              className="tier0-btn tier0-btn-secondary tier0-table-action-btn"
                              title="Edit user"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ marginTop: '0.75rem', fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>
          Showing {filteredUsers.length} of {users.length} users
        </div>
      </div>

      {/* Change Password Modal */}
      {passwordModalOpen && passwordUser && (
        <div className="tier0-modal-overlay" onClick={() => !changingPassword && setPasswordModalOpen(false)}>
          <div className="tier0-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tier0-modal-header">
              <h2 className="tier0-modal-title">Change Password</h2>
              <button
                onClick={() => setPasswordModalOpen(false)}
                className="tier0-modal-close"
                disabled={changingPassword}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="tier0-modal-body">
              <p style={{ fontSize: '0.875rem', color: 'var(--t0-text-muted)', marginBottom: '1rem' }}>
                Set a new password for <strong>{passwordUser.name}</strong> ({passwordUser.email})
              </p>
              <div className="tier0-form-group">
                <label className="tier0-form-label">New Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value.slice(0, 128))}
                    className="tier0-form-input"
                    placeholder="Enter new password (min 6 characters)"
                    disabled={changingPassword}
                    minLength={6}
                    maxLength={128}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    style={{
                      position: 'absolute', right: '0.75rem', top: '50%',
                      transform: 'translateY(-50%)', background: 'none', border: 'none',
                      cursor: 'pointer', color: 'var(--t0-text-muted)', padding: 0
                    }}
                    disabled={changingPassword}
                  >
                    {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="tier0-form-group">
                <label className="tier0-form-label">Confirm Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value.slice(0, 128))}
                    className="tier0-form-input"
                    placeholder="Confirm new password"
                    disabled={changingPassword}
                    minLength={6}
                    maxLength={128}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={{
                      position: 'absolute', right: '0.75rem', top: '50%',
                      transform: 'translateY(-50%)', background: 'none', border: 'none',
                      cursor: 'pointer', color: 'var(--t0-text-muted)', padding: 0
                    }}
                    disabled={changingPassword}
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="tier0-modal-footer">
              <button
                onClick={() => setPasswordModalOpen(false)}
                className="tier0-btn tier0-btn-secondary"
                style={{ flex: 1 }}
                disabled={changingPassword}
              >
                Cancel
              </button>
              <button
                onClick={handleSavePassword}
                className="tier0-btn tier0-btn-primary"
                style={{ flex: 1 }}
                disabled={changingPassword || !newPassword || !confirmPassword}
              >
                <Key className="w-4 h-4" />
                {changingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editModalOpen && editingUser && (
        <div className="tier0-modal-overlay" onClick={() => setEditModalOpen(false)}>
          <div className="tier0-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tier0-modal-header">
              <h2 className="tier0-modal-title">Edit User</h2>
              <button onClick={() => setEditModalOpen(false)} className="tier0-modal-close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="tier0-modal-body">
              <div className="tier0-form-group">
                <label className="tier0-form-label">Name</label>
                <input
                  type="text"
                  value={editingUser.name}
                  onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                  className="tier0-form-input"
                  placeholder="Enter user name"
                />
              </div>
              <div className="tier0-form-group">
                <label className="tier0-form-label">Email</label>
                <input
                  type="email"
                  value={editingUser.email}
                  onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                  className="tier0-form-input"
                  placeholder="Enter email address"
                />
              </div>
              <div className="tier0-form-group">
                <label className="tier0-form-label">Tier Level</label>
                <select
                  value={editingUser.tier_level}
                  onChange={(e) => setEditingUser({ ...editingUser, tier_level: e.target.value })}
                  className="tier0-form-select"
                >
                  {TIERS.map(tier => (
                    <option key={tier.level} value={tier.level}>Tier {tier.level} - {tier.name}</option>
                  ))}
                </select>
              </div>
              <div className="tier0-form-group">
                <label className="tier0-form-label">Company</label>
                <select
                  value={editingUser.company_id || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, company_id: e.target.value })}
                  className="tier0-form-select"
                >
                  <option value="">No Company</option>
                  {companies.map(company => (
                    <option key={company.id} value={company.id}>{company.name}</option>
                  ))}
                </select>
              </div>
              <div className="tier0-form-group">
                <label className="tier0-form-label">Location</label>
                <select
                  value={editingUser.location_id || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, location_id: e.target.value })}
                  className="tier0-form-select"
                  disabled={!editingUser.company_id}
                >
                  <option value="">No Location</option>
                  {locations
                    .filter(location => !editingUser.company_id || location.company_id === editingUser.company_id)
                    .map(location => (
                      <option key={location.id} value={location.id}>{location.name}</option>
                    ))}
                </select>
                {!editingUser.company_id && (
                  <p style={{ fontSize: '0.75rem', color: 'var(--t0-text-muted)', marginTop: '0.25rem' }}>Select a company first to choose a location</p>
                )}
              </div>
              <div className="tier0-form-group">
                <label className="tier0-form-label">Status</label>
                <select
                  value={editingUser.status}
                  onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value })}
                  className="tier0-form-select"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div className="tier0-modal-footer">
              <button onClick={() => setEditModalOpen(false)} className="tier0-btn tier0-btn-secondary" style={{ flex: 1 }}>
                Cancel
              </button>
              <button onClick={handleSaveUser} className="tier0-btn tier0-btn-primary" style={{ flex: 1 }}>
                <Save className="w-4 h-4" />
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserManagement;
