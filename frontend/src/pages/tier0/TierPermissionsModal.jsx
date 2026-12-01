import React, { useState, useEffect } from 'react';
import { X, Shield, Check, Loader2, AlertTriangle, CheckCircle, RefreshCw, Copy } from 'lucide-react';
import { tier0API } from '../../services/api';
import ConfirmationModal from '../../components/shared/ConfirmationModal';
import CrmSkeleton from '../../components/shared/CrmSkeleton';

const TierPermissionsModal = ({ company, onClose }) => {
  const [selectedTier, setSelectedTier] = useState(1);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [hasChanges, setHasChanges] = useState(false);

  // Confirmation Modal State
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    confirmText: "Confirm",
    cancelText: "Cancel",
    type: "danger" // danger, warning, info
  });

  const requestConfirmation = (title, message, onConfirm, type = "danger", confirmText = "Confirm") => {
    setConfirmationModal({
      isOpen: true,
      title,
      message,
      onConfirm,
      type,
      confirmText
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal(prev => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) {
      confirmationModal.onConfirm();
    }
    closeConfirmation();
  };


  const tiers = [
    { level: 1, name: 'Admin', color: 'red', description: 'Full CRUD operations within company' },
    { level: 11, name: 'Tier 1A', color: 'amber', description: 'Final approver for inventory orders/transfers' },
    { level: 2, name: 'Area Manager', color: 'orange', description: 'Read-only for financials/sales, all locations' },
    { level: 3, name: 'Store Manager', color: 'yellow', description: 'Same as Tier 2, limited to own location' },
    { level: 4, name: 'Sales Rep', color: 'green', description: 'Job creation, customer/sales portal' },
    { level: 5, name: 'Operations Staff', color: 'gray', description: 'Attendance & assigned jobs only' },
    { level: 6, name: 'Store Owner / Warehouse', color: 'teal', description: 'Warehouse inventory & internal orders' },
  ];
  useEffect(() => {
    fetchPermissions();
  }, [selectedTier, company.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchPermissions = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await tier0API.getCompanyTierPermissions(company.id, selectedTier);

      if (response.success) {
        setPermissions(response.data || []);
        setHasChanges(false);

        // If no permissions exist, show a helpful message
        if (!response.data || response.data.length === 0) {
          setError('No permissions configured for this tier. Click "Reset All to Defaults" to create default permissions.');
        } else {
          setError(''); // Clear any previous error messages
        }
      }
    } catch (error) {
      console.error('Error fetching permissions:', error);
      setError('Failed to fetch permissions');
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  };

  const handlePermissionChange = (permissionId, field, value) => {
    setPermissions(prevPermissions =>
      prevPermissions.map(perm =>
        perm.id === permissionId
          ? { ...perm, [field]: value }
          : perm
      )
    );
    setHasChanges(true);
  };

  const handleSelectAll = (field, value) => {
    setPermissions(prevPermissions =>
      prevPermissions.map(perm => ({ ...perm, [field]: value }))
    );
    setHasChanges(true);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError('');
      setSuccess('');

      const permissionsToUpdate = permissions.map(perm => ({
        module: perm.module,
        can_create: perm.can_create,
        can_read: perm.can_read,
        can_update: perm.can_update,
        can_delete: perm.can_delete,
        additional_restrictions: perm.additional_restrictions
      }));

      const response = await tier0API.bulkUpdateTierPermissions(
        company.id,
        selectedTier,
        permissionsToUpdate
      );

      if (response.success) {
        setSuccess('Permissions updated successfully!');
        setHasChanges(false);
        fetchPermissions();
      }
    } catch (error) {
      console.error('Error saving permissions:', error);
      setError(error.response?.data?.message || 'Failed to save permissions');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    requestConfirmation(
      "Reset Permissions",
      "Are you sure you want to reset all tier permissions to defaults? This will affect all tiers (1-6 and 1A).",
      async () => {
        try {
          setSaving(true);
          setError('');
          setSuccess('');

          const response = await tier0API.resetCompanyPermissions(company.id);

          if (response.success) {
            setSuccess('Permissions reset to defaults successfully!');
            fetchPermissions();
          }
        } catch (error) {
          console.error('Error resetting permissions:', error);
          setError(error.response?.data?.message || 'Failed to reset permissions');
        } finally {
          setSaving(false);
        }
      },
      "danger",
      "Reset All"
    );
  };

  const getTierColor = (color) => {
    const colors = {
      red: 'bg-red-100 text-red-700 border-red-200',
      orange: 'bg-orange-100 text-orange-700 border-orange-200',
      yellow: 'bg-yellow-100 text-yellow-700 border-yellow-200',
      green: 'bg-green-100 text-green-700 border-green-200',
      blue: 'bg-blue-100 text-blue-700 border-blue-200',
    };
    return colors[color] || colors.blue;
  };

  const getSelectedTierColor = (color) => {
    const colors = {
      red: 'bg-red-600',
      orange: 'bg-orange-600',
      yellow: 'bg-yellow-600',
      green: 'bg-green-600',
      blue: 'bg-blue-600',
    };
    return colors[color] || colors.blue;
  };

  const countPermissions = () => {
    const total = permissions.length * 4; // 4 permission types per module
    const enabled = permissions.reduce((acc, perm) => {
      return acc +
        (perm.can_create ? 1 : 0) +
        (perm.can_read ? 1 : 0) +
        (perm.can_update ? 1 : 0) +
        (perm.can_delete ? 1 : 0);
    }, 0);
    return { total, enabled };
  };

  const stats = countPermissions();

  return (
    <div className="tier0-modal-overlay">
      <div className="tier0-modal max-w-6xl">
        <div className="tier0-modal-header">
          <div>
            <h2 className="tier0-modal-title">Tier Permissions Management</h2>
            <p className="text-sm text-gray-600 mt-1">{company.name}</p>
          </div>
          <button
            onClick={onClose}
            className="tier0-modal-close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="tier0-modal-body">
          {/* Alerts */}
          {error && (
            <div className="tier0-notification tier0-notification-error">
              <AlertTriangle className="tier0-notification-icon" />
              <div className="tier0-notification-content">
                <p className="tier0-notification-message">{error}</p>
              </div>
              <button onClick={() => setError('')} className="tier0-notification-close">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {success && (
            <div className="tier0-notification tier0-notification-success">
              <CheckCircle className="tier0-notification-icon" />
              <div className="tier0-notification-content">
                <p className="tier0-notification-message">{success}</p>
              </div>
              <button onClick={() => setSuccess('')} className="tier0-notification-close">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Tier Selector */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <label className="text-sm font-semibold text-gray-700">Select Tier Level</label>
              <button
                type="button"
                onClick={handleReset}
                className="tier0-btn tier0-btn-secondary"
                style={{ fontSize: '0.8125rem', background: '#fff7ed', borderColor: '#fed7aa', color: '#ea580c' }}
                disabled={saving}
              >
                <RefreshCw className="w-3 h-3" />
                Reset All to Defaults
              </button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {tiers.map(tier => (
                <button
                  key={tier.level}
                  onClick={() => {
                    const switchTier = () => {
                      setSelectedTier(tier.level);
                      setHasChanges(false);
                    };

                    if (hasChanges) {
                      requestConfirmation(
                        "Unsaved Changes",
                        "You have unsaved changes. Do you want to discard them?",
                        switchTier,
                        "warning",
                        "Discard & Switch"
                      );
                    } else {
                      switchTier();
                    }
                  }}
                  className={`p-3 rounded-lg border-2 transition-all ${selectedTier === tier.level
                    ? `${getTierColor(tier.color)} border-current shadow-md`
                    : 'bg-white border-gray-200 hover:border-gray-300'
                    }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <div className={`w-2 h-2 rounded-full ${selectedTier === tier.level ? getSelectedTierColor(tier.color) : 'bg-gray-300'
                      }`}></div>
                    <span className={`text-xs font-bold ${selectedTier === tier.level ? 'text-current' : 'text-gray-500'
                      }`}>
                      TIER {tier.level}
                    </span>
                  </div>
                  <p className={`text-sm font-semibold ${selectedTier === tier.level ? 'text-current' : 'text-gray-700'
                    }`}>
                    {tier.name}
                  </p>
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-600 mt-2">
              {tiers.find(t => t.level === selectedTier)?.description}
            </p>
          </div>

          {/* Permission Stats */}
          <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-600" />
                <span className="text-sm font-medium text-blue-900">
                  {stats.enabled} of {stats.total} permissions enabled
                </span>
              </div>
              {hasChanges && (
                <span className="text-xs font-medium text-orange-600 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  Unsaved changes
                </span>
              )}
            </div>
          </div>

          {/* Permissions Table */}
          {loading ? (
            <div className="py-8 px-2">
              <CrmSkeleton name="tier0-permissions-modal" loading layout="tier0-permissions-modal">
                <div style={{ minHeight: 320, width: "100%" }} />
              </CrmSkeleton>
            </div>
          ) : permissions.length === 0 ? (
            <div className="text-center py-12">
              <Shield className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-500">No permissions configured for this tier</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200">
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Module</th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-700">
                      <div className="flex flex-col items-center gap-1">
                        <span>Create</span>
                        <button
                          onClick={() => handleSelectAll('can_create', true)}
                          style={{
                            fontSize: '0.75rem',
                            color: '#2563EB',
                            cursor: 'pointer',
                            transition: 'color 0.2s',
                            background: 'none',
                            border: 'none',
                            padding: '0'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.color = '#1D4ED8'}
                          onMouseOut={(e) => e.currentTarget.style.color = '#2563EB'}
                        >
                          All
                        </button>
                      </div>
                    </th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-700">
                      <div className="flex flex-col items-center gap-1">
                        <span>Read</span>
                        <button
                          onClick={() => handleSelectAll('can_read', true)}
                          style={{
                            fontSize: '0.75rem',
                            color: '#2563EB',
                            cursor: 'pointer',
                            transition: 'color 0.2s',
                            background: 'none',
                            border: 'none',
                            padding: '0'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.color = '#1D4ED8'}
                          onMouseOut={(e) => e.currentTarget.style.color = '#2563EB'}
                        >
                          All
                        </button>
                      </div>
                    </th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-700">
                      <div className="flex flex-col items-center gap-1">
                        <span>Update</span>
                        <button
                          onClick={() => handleSelectAll('can_update', true)}
                          style={{
                            fontSize: '0.75rem',
                            color: '#2563EB',
                            cursor: 'pointer',
                            transition: 'color 0.2s',
                            background: 'none',
                            border: 'none',
                            padding: '0'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.color = '#1D4ED8'}
                          onMouseOut={(e) => e.currentTarget.style.color = '#2563EB'}
                        >
                          All
                        </button>
                      </div>
                    </th>
                    <th className="px-4 py-3 text-center font-semibold text-gray-700">
                      <div className="flex flex-col items-center gap-1">
                        <span>Delete</span>
                        <button
                          onClick={() => handleSelectAll('can_delete', true)}
                          style={{
                            fontSize: '0.75rem',
                            color: '#2563EB',
                            cursor: 'pointer',
                            transition: 'color 0.2s',
                            background: 'none',
                            border: 'none',
                            padding: '0'
                          }}
                          onMouseOver={(e) => e.currentTarget.style.color = '#1D4ED8'}
                          onMouseOut={(e) => e.currentTarget.style.color = '#2563EB'}
                        >
                          All
                        </button>
                      </div>
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Restrictions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {permissions.map(permission => (
                    <tr key={permission.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3">
                        <span className="font-medium text-gray-900 capitalize">
                          {permission.module}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <label className="inline-flex items-center justify-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={permission.can_create}
                            onChange={(e) => handlePermissionChange(permission.id, 'can_create', e.target.checked)}
                            className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                          />
                        </label>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <label className="inline-flex items-center justify-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={permission.can_read}
                            onChange={(e) => handlePermissionChange(permission.id, 'can_read', e.target.checked)}
                            className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                          />
                        </label>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <label className="inline-flex items-center justify-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={permission.can_update}
                            onChange={(e) => handlePermissionChange(permission.id, 'can_update', e.target.checked)}
                            className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                          />
                        </label>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <label className="inline-flex items-center justify-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={permission.can_delete}
                            onChange={(e) => handlePermissionChange(permission.id, 'can_delete', e.target.checked)}
                            className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                          />
                        </label>
                      </td>
                      <td className="px-4 py-3">
                        {permission.additional_restrictions && (
                          <div className="text-xs text-gray-600">
                            {permission.additional_restrictions.scope && (
                              <span className="inline-block px-2 py-0.5 bg-gray-100 rounded mr-1">
                                {permission.additional_restrictions.scope}
                              </span>
                            )}
                            {permission.additional_restrictions.note && (
                              <span className="text-gray-500" title={permission.additional_restrictions.note}>
                                ℹ️
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="tier0-modal-footer">
          <button
            onClick={handleSave}
            className="tier0-btn tier0-btn-primary w-full"
            disabled={saving || !hasChanges || loading}
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Save Changes
              </>
            )}
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmationModal.isOpen && (
        <ConfirmationModal
          isOpen={confirmationModal.isOpen}
          title={confirmationModal.title}
          message={confirmationModal.message}
          onConfirm={handleConfirmationAction}
          onCancel={closeConfirmation}
          confirmText={confirmationModal.confirmText}
          cancelText={confirmationModal.cancelText}
          type={confirmationModal.type}
          zIndex={10000} // Higher than this modal
        />
      )}
    </div>
  );
};

export default TierPermissionsModal;

