import React, { useState, useEffect } from 'react';
import { X, Plus, MapPin, Edit2, Clock, Loader2, AlertTriangle, CheckCircle } from 'lucide-react';
import { tier0API } from '../../services/api';
import ConfirmationModal from '../../components/shared/ConfirmationModal';
import CrmSkeleton from '../../components/shared/CrmSkeleton';

const LocationsModal = ({ company, onClose }) => {
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingLocation, setEditingLocation] = useState(null);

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

  const [formData, setFormData] = useState({
    name: '',
    branch_code: '',
    address_json: {
      street: '',
      city: '',
      state: '',
      zip: '',
      country: ''
    },
    time_zone: 'Asia/Kolkata',
    bays_count: 1,
    is_active: true
  });

  useEffect(() => {
    fetchLocations();
  }, [company.id]);

  const fetchLocations = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await tier0API.getAllLocations({ company_id: company.id });

      if (response.success) {
        setLocations(response.data || []);
      }
    } catch (error) {
      console.error('Error fetching locations:', error);
      setError('Failed to fetch locations');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name) {
      setError('Location name is required');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setSuccess('');

      const locationData = {
        ...formData,
        company_id: company.id,
        address_json: formData.address_json
      };

      if (editingLocation) {
        const response = await tier0API.updateLocation(editingLocation.id, locationData);
        if (response.success) {
          setSuccess('Location updated successfully!');
          fetchLocations();
          resetForm();
        }
      } else {
        const response = await tier0API.createLocation(locationData);
        if (response.success) {
          setSuccess('Location created successfully!');
          fetchLocations();
          resetForm();
        }
      }
    } catch (error) {
      console.error('Error saving location:', error);
      setError(error.response?.data?.message || 'Failed to save location');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (location) => {
    setEditingLocation(location);
    setFormData({
      name: location.name || '',
      branch_code: location.branch_code || '',
      address_json: location.address_json || {
        street: '',
        city: '',
        state: '',
        zip: '',
        country: ''
      },
      time_zone: location.time_zone || 'Asia/Kolkata',
      bays_count: location.bays_count || 1,
      is_active: location.is_active !== undefined ? location.is_active : true
    });
    setShowForm(true);
    setError('');
    setSuccess('');
  };



  const resetForm = () => {
    setEditingLocation(null);
    setFormData({
      name: '',
      branch_code: '',
      address_json: {
        street: '',
        city: '',
        state: '',
        zip: '',
        country: ''
      },
      time_zone: 'Asia/Kolkata',
      bays_count: 1,
      is_active: true
    });
    setShowForm(false);
    setError('');
  };

  const timeZones = [
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Los_Angeles',
    'America/Toronto',
    'Europe/London',
    'Europe/Paris',
    'Asia/Kolkata',
    'Asia/Dubai',
    'Asia/Tokyo',
    'Australia/Sydney',
  ];

  return (
    <div className="tier0-modal-overlay">
      <div className="tier0-modal max-w-4xl">
        <div className="tier0-modal-header">
          <div>
            <h2 className="tier0-modal-title">Manage Locations</h2>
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

          {/* Add Location Button */}
          {!showForm && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className="tier0-btn tier0-btn-secondary w-full mb-4"
              style={{ padding: '0.75rem 1rem' }}
            >
              <Plus className="w-4 h-4" />
              Add New Location
            </button>
          )}

          {/* Location Form */}
          {showForm && (
            <form onSubmit={handleSubmit} className="mb-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-gray-900">
                  {editingLocation ? 'Edit Location' : 'New Location'}
                </h3>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="tier0-form-group">
                    <label className="tier0-form-label">
                      Location Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="tier0-form-input"
                      placeholder="Downtown Branch"
                    />
                  </div>

                  <div className="tier0-form-group">
                    <label className="tier0-form-label">Branch Code</label>
                    <input
                      type="text"
                      value={formData.branch_code}
                      onChange={(e) => setFormData({ ...formData, branch_code: e.target.value })}
                      className="tier0-form-input"
                      placeholder="DT-001"
                    />
                  </div>
                </div>

                <div className="tier0-form-group">
                  <label className="tier0-form-label">Street Address</label>
                  <input
                    type="text"
                    value={formData.address_json.street}
                    onChange={(e) => setFormData({
                      ...formData,
                      address_json: { ...formData.address_json, street: e.target.value }
                    })}
                    className="tier0-form-input"
                    placeholder="123 Main Street"
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="tier0-form-group">
                    <label className="tier0-form-label">City</label>
                    <input
                      type="text"
                      value={formData.address_json.city}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, city: e.target.value }
                      })}
                      className="tier0-form-input"
                      placeholder="New York"
                    />
                  </div>

                  <div className="tier0-form-group">
                    <label className="tier0-form-label">State</label>
                    <input
                      type="text"
                      value={formData.address_json.state}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, state: e.target.value }
                      })}
                      className="tier0-form-input"
                      placeholder="NY"
                    />
                  </div>

                  <div className="tier0-form-group">
                    <label className="tier0-form-label">ZIP Code</label>
                    <input
                      type="text"
                      value={formData.address_json.zip}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, zip: e.target.value }
                      })}
                      className="tier0-form-input"
                      placeholder="10001"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="tier0-form-group">
                    <label className="tier0-form-label">Country</label>
                    <input
                      type="text"
                      value={formData.address_json.country}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, country: e.target.value }
                      })}
                      className="tier0-form-input"
                      placeholder="USA"
                    />
                  </div>

                  <div className="tier0-form-group">
                    <label className="tier0-form-label">Time Zone</label>
                    <select
                      value={formData.time_zone}
                      onChange={(e) => setFormData({ ...formData, time_zone: e.target.value })}
                      className="tier0-form-select"
                    >
                      {timeZones.map(tz => (
                        <option key={tz} value={tz}>{tz}</option>
                      ))}
                    </select>
                  </div>

                  <div className="tier0-form-group">
                    <label className="tier0-form-label">Number of Bays</label>
                    <input
                      type="number"
                      min="1"
                      value={formData.bays_count}
                      onChange={(e) => setFormData({ ...formData, bays_count: parseInt(e.target.value) || 1 })}
                      className="tier0-form-input"
                    />
                  </div>
                </div>

                <div className="tier0-form-group">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.is_active}
                      onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                      className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                    />
                    <span className="text-sm font-medium text-gray-700">Active Location</span>
                  </label>
                </div>
              </div>

              <div className="flex gap-2 mt-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="tier0-btn tier0-btn-secondary flex-1"
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="tier0-btn tier0-btn-primary flex-1"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    editingLocation ? 'Update Location' : 'Create Location'
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Locations List */}
          {loading ? (
            <div className="py-8 px-2">
              <CrmSkeleton name="tier0-locations-modal-list" loading layout="tier0-locations-modal-list">
                <div style={{ minHeight: 240, width: "100%" }} />
              </CrmSkeleton>
            </div>
          ) : (
            <div className="space-y-3">
              {locations.length === 0 ? (
                <div className="text-center py-8">
                  <MapPin className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-500">No locations yet</p>
                  <p className="text-sm text-gray-400 mt-1">Add your first location to get started</p>
                </div>
              ) : (
                locations.map(location => (
                  <div key={location.id} className="p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md transition-shadow">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h4 className="font-semibold text-gray-900">{location.name}</h4>
                          {location.branch_code && (
                            <span className="px-2 py-0.5 text-xs font-mono bg-gray-100 text-gray-600 rounded">
                              {location.branch_code}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 text-xs font-medium rounded ${location.is_active
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-600'
                            }`}>
                            {location.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        {location.address_json && (
                          <p className="text-sm text-gray-600">
                            {[
                              location.address_json.street,
                              location.address_json.city,
                              location.address_json.state,
                              location.address_json.zip
                            ].filter(Boolean).join(', ')}
                          </p>
                        )}
                        <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {location.time_zone}
                          </span>
                          <span>
                            Bays: {location.bays_count || 0}
                          </span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleEdit(location)}
                          className="tier0-btn tier0-btn-secondary"
                          style={{ padding: '0.5rem' }}
                          title="Edit Location"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="tier0-modal-footer">
          <button
            onClick={onClose}
            className="tier0-btn tier0-btn-secondary w-full"
          >
            Close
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

export default LocationsModal;

