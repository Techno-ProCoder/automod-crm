import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { MapPin, Plus, Search, Building2, Users, Wrench, X, AlertTriangle, CheckCircle, Loader2, Edit2, Trash2 } from 'lucide-react';
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { tier0API } from '../../services/api';
import ConfirmationModal from '../../components/shared/ConfirmationModal';

const Locations = () => {
  const [locations, setLocations] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCompany, setFilterCompany] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [locationStats, setLocationStats] = useState({});
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false, title: "", message: "", onConfirm: null, type: "warning"
  });

  const requestConfirmation = (title, message, onConfirm, type = "warning") => {
    setConfirmationModal({ isOpen: true, title, message, onConfirm, type });
  };

  const closeConfirmation = () => {
    setConfirmationModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = async () => {
    if (confirmationModal.onConfirm) await confirmationModal.onConfirm();
    closeConfirmation();
  };

  const [formData, setFormData] = useState({
    company_id: '', name: '', branch_code: '', street_address: '',
    city: '', state: '', zip_code: '', country: 'USA',
    time_zone: 'America/New_York', bays_count: 1, is_active: true
  });

  useEffect(() => {
    fetchLocations();
    fetchCompanies();
  }, []);

  useEffect(() => {
    if (success) { const t = setTimeout(() => setSuccess(''), 4000); return () => clearTimeout(t); }
  }, [success]);

  useEffect(() => {
    if (error) { const t = setTimeout(() => setError(''), 5000); return () => clearTimeout(t); }
  }, [error]);

  const fetchCompanies = async () => {
    try {
      const response = await tier0API.getAllCompanies();
      if (response.success) setCompanies(response.data || []);
    } catch (err) {
      console.error('Error fetching companies:', err);
      setError('Failed to fetch companies.');
    }
  };

  const fetchLocations = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError('');
      const response = await tier0API.getAllLocations();
      if (response.success) {
        setLocations(response.data || []);
        const statsPromises = response.data.map(location =>
          tier0API.getLocationStats(location.id).catch(() => ({ data: {} }))
        );
        const statsResults = await Promise.all(statsPromises);
        const statsMap = {};
        response.data.forEach((location, index) => {
          statsMap[location.id] = statsResults[index]?.data || {};
        });
        setLocationStats(statsMap);
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
      setError('Failed to fetch locations.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.company_id) { setError('Location name and company are required'); return; }
    try {
      setSubmitting(true); setError(''); setSuccess('');
      if (selectedLocation) {
        const response = await tier0API.updateLocation(selectedLocation.id, formData);
        if (response.success) { setSuccess('Location updated successfully!'); setShowModal(false); fetchLocations(); resetForm(); }
      } else {
        const response = await tier0API.createLocation(formData);
        if (response.success) { setSuccess('Location created successfully!'); setShowModal(false); fetchLocations(); resetForm(); }
      }
    } catch (err) {
      console.error('Error saving location:', err);
      setError(err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to save location.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (location) => {
    setSelectedLocation(location);
    setFormData({
      company_id: location.company_id || '', name: location.name || '',
      branch_code: location.branch_code || '', street_address: location.street_address || '',
      city: location.city || '', state: location.state || '', zip_code: location.zip_code || '',
      country: location.country || 'USA', time_zone: location.time_zone || 'America/New_York',
      bays_count: location.bays_count || 1, is_active: location.is_active !== undefined ? location.is_active : true
    });
    setShowModal(true);
    setError(''); setSuccess('');
  };

  const handleDelete = (location) => {
    requestConfirmation(
      "Delete Location",
      `Are you sure you want to delete "${location.name}"? This action cannot be undone.`,
      async () => {
        try {
          setError('');
          const response = await tier0API.deleteLocation(location.id);
          if (response.success) { setSuccess(`Location "${location.name}" deleted successfully!`); fetchLocations(); }
        } catch (err) {
          console.error('Error deleting location:', err);
          setError(err.response?.data?.message || 'Failed to delete location.');
        }
      },
      "danger"
    );
  };

  const resetForm = () => {
    setSelectedLocation(null);
    setFormData({
      company_id: '', name: '', branch_code: '', street_address: '',
      city: '', state: '', zip_code: '', country: 'USA',
      time_zone: 'America/New_York', bays_count: 1, is_active: true
    });
    setError(''); setSuccess('');
  };

  const filteredLocations = locations.filter(location => {
    const matchesSearch = location.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      location.branch_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      location.city?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCompany = filterCompany === 'all' || location.company_id === filterCompany;
    return matchesSearch && matchesCompany;
  });

  const getCompanyName = (companyId) => {
    return companies.find(c => c.id === companyId)?.name || 'Unknown Company';
  };

  useLiveRefresh(fetchLocations);

  return (
    <div className="tier0-page-container">
      {/* Floating Toasts */}
      <div className="tier0-toast-container">
        {error && (
          <div className="tier0-notification tier0-notification-error tier0-toast">
            <AlertTriangle className="tier0-notification-icon" />
            <div className="tier0-notification-content"><p className="tier0-notification-message">{error}</p></div>
            <button onClick={() => setError('')} className="tier0-notification-close"><X className="w-4 h-4" /></button>
          </div>
        )}
        {success && (
          <div className="tier0-notification tier0-notification-success tier0-toast">
            <CheckCircle className="tier0-notification-icon" />
            <div className="tier0-notification-content"><p className="tier0-notification-message">{success}</p></div>
            <button onClick={() => setSuccess('')} className="tier0-notification-close"><X className="w-4 h-4" /></button>
          </div>
        )}
      </div>

      {/* Header */}
      <div className="tier0-page-header">
        <div className="tier0-page-header-content">
          <div className="tier0-page-title">
            <div style={{ background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)' }}>
              <MapPin className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>Location Management</h1>
              <p>Manage all service locations across companies</p>
            </div>
          </div>
          <button onClick={() => { resetForm(); setShowModal(true); }} className="tier0-btn tier0-btn-primary">
            <Plus className="w-4 h-4" />
            Add Location
          </button>
        </div>
      </div>

      <div className="tier0-page-content">
        <h2 className="tier0-section-title">Locations</h2>

        {/* Filters */}
        <div className="tier0-filters">
          <div className="tier0-search-container" style={{ flex: 1 }}>
            <Search className="tier0-search-icon" />
            <input
              type="text"
              placeholder="Search locations by name, branch code, or city..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="tier0-search-input"
            />
          </div>
          <select value={filterCompany} onChange={(e) => setFilterCompany(e.target.value)} className="tier0-filter-select">
            <option value="all">All Companies</option>
            {companies.map(company => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="tier0-loading-wrap">
            <CrmSkeleton name="tier0-locations" loading layout="tier0-locations">
              <div style={{ minHeight: "20vh", width: "100%" }} />
            </CrmSkeleton>
          </div>
        ) : (
          <div className="tier0-table">
            {filteredLocations.length === 0 ? (
              <div className="tier0-empty-state">
                <MapPin className="w-12 h-12" />
                <p>{searchTerm || filterCompany !== 'all' ? 'No locations found' : 'No locations yet'}</p>
                <p>{searchTerm || filterCompany !== 'all' ? 'Try adjusting your search criteria.' : 'Get started by creating your first location.'}</p>
                {!searchTerm && filterCompany === 'all' && (
                  <button onClick={() => { resetForm(); setShowModal(true); }} className="tier0-btn tier0-btn-primary" style={{ marginTop: '0.75rem' }}>
                    <Plus className="w-4 h-4" /> Add First Location
                  </button>
                )}
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Location</th>
                    <th>Company</th>
                    <th>Branch Code</th>
                    <th>City / State</th>
                    <th style={{ textAlign: 'center' }}>Bays</th>
                    <th style={{ textAlign: 'center' }}>Users</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLocations.map((location) => {
                    const stats = locationStats[location.id] || {};
                    return (
                      <tr key={location.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{
                              width: '2.25rem', height: '2.25rem', borderRadius: '8px',
                              background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                            }}>
                              <MapPin className="w-4 h-4 text-white" />
                            </div>
                            <span style={{ fontWeight: 600, color: 'var(--t0-text)', fontSize: '0.875rem' }}>
                              {location.name || 'No Name'}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Building2 className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)', flexShrink: 0 }} />
                            <span style={{ fontSize: '0.8125rem' }}>{getCompanyName(location.company_id)}</span>
                          </div>
                        </td>
                        <td>
                          <span style={{
                            fontSize: '0.75rem', fontFamily: 'monospace', fontWeight: 600,
                            color: 'var(--t0-text-secondary)', background: '#f1f5f9',
                            padding: '0.25rem 0.5rem', borderRadius: '6px'
                          }}>
                            {location.branch_code || 'N/A'}
                          </span>
                        </td>
                        <td>
                          <div>
                            <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500, color: 'var(--t0-text)' }}>{location.city || 'N/A'}</p>
                            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--t0-text-muted)' }}>{location.state || ''}</p>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--t0-text)' }}>
                            <Wrench className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)' }} />
                            {location.bays_count || 0}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.8125rem', fontWeight: 600, color: 'var(--t0-text)' }}>
                            <Users className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)' }} />
                            {stats.users || 0}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{
                            display: 'inline-block', padding: '0.25rem 0.625rem', borderRadius: '9999px',
                            fontSize: '0.6875rem', fontWeight: 600,
                            background: location.is_active ? '#dcfce7' : '#f1f5f9',
                            color: location.is_active ? '#166534' : '#475569'
                          }}>
                            {location.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem' }}>
                            <button
                              onClick={() => handleEdit(location)}
                              className="tier0-btn tier0-btn-secondary"
                              style={{ padding: '0.4rem' }}
                              title="Edit Location"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(location)}
                              className="tier0-btn tier0-btn-secondary"
                              style={{ padding: '0.4rem', color: '#dc2626', borderColor: '#fecaca', background: '#fef2f2' }}
                              title="Delete Location"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        <div style={{ marginTop: '0.75rem', fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>
          Showing {filteredLocations.length} of {locations.length} locations
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="tier0-modal-overlay">
          <div className="tier0-modal max-w-2xl">
            <div className="tier0-modal-header">
              <h2 className="tier0-modal-title">{selectedLocation ? 'Edit Location' : 'Add New Location'}</h2>
              <button onClick={() => { setShowModal(false); resetForm(); }} className="tier0-modal-close">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="tier0-modal-body">
              {error && (
                <div className="tier0-notification tier0-notification-error" style={{ marginBottom: '1rem' }}>
                  <AlertTriangle className="tier0-notification-icon" />
                  <div className="tier0-notification-content"><p className="tier0-notification-message">{error}</p></div>
                  <button onClick={() => setError('')} className="tier0-notification-close"><X className="w-4 h-4" /></button>
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="tier0-two-col-grid">
                <div className="tier0-form-group" style={{ gridColumn: 'span 2' }}>
                  <label className="tier0-form-label">Company <span style={{ color: '#ef4444' }}>*</span></label>
                  <select required value={formData.company_id} onChange={(e) => setFormData({ ...formData, company_id: e.target.value })} className="tier0-form-select">
                    <option value="">Select a company</option>
                    {companies.map(company => (<option key={company.id} value={company.id}>{company.name}</option>))}
                  </select>
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Location Name <span style={{ color: '#ef4444' }}>*</span></label>
                  <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="tier0-form-input" placeholder="e.g., Downtown Branch" />
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Branch Code <span style={{ color: '#ef4444' }}>*</span></label>
                  <input type="text" required value={formData.branch_code} onChange={(e) => setFormData({ ...formData, branch_code: e.target.value.toUpperCase() })} className="tier0-form-input" placeholder="ABC-XYZ-001" />
                </div>
                <div className="tier0-form-group" style={{ gridColumn: 'span 2' }}>
                  <label className="tier0-form-label">Street Address</label>
                  <input type="text" value={formData.street_address} onChange={(e) => setFormData({ ...formData, street_address: e.target.value })} className="tier0-form-input" placeholder="123 Main Street" />
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">City</label>
                  <input type="text" value={formData.city} onChange={(e) => setFormData({ ...formData, city: e.target.value })} className="tier0-form-input" placeholder="New York" />
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">State/Province</label>
                  <input type="text" value={formData.state} onChange={(e) => setFormData({ ...formData, state: e.target.value })} className="tier0-form-input" placeholder="NY" />
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">ZIP Code</label>
                  <input type="text" value={formData.zip_code} onChange={(e) => setFormData({ ...formData, zip_code: e.target.value })} className="tier0-form-input" placeholder="10001" />
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Country</label>
                  <select value={formData.country} onChange={(e) => setFormData({ ...formData, country: e.target.value })} className="tier0-form-select">
                    <option value="USA">USA</option>
                    <option value="Canada">Canada</option>
                    <option value="UK">United Kingdom</option>
                    <option value="India">India</option>
                    <option value="Australia">Australia</option>
                    <option value="Germany">Germany</option>
                    <option value="France">France</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Time Zone</label>
                  <select value={formData.time_zone} onChange={(e) => setFormData({ ...formData, time_zone: e.target.value })} className="tier0-form-select">
                    <option value="America/New_York">Eastern Time</option>
                    <option value="America/Chicago">Central Time</option>
                    <option value="America/Denver">Mountain Time</option>
                    <option value="America/Los_Angeles">Pacific Time</option>
                    <option value="America/Toronto">Toronto</option>
                    <option value="Europe/London">London</option>
                    <option value="Asia/Kolkata">Kolkata</option>
                  </select>
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Number of Bays <span style={{ color: '#ef4444' }}>*</span></label>
                  <input type="number" required min="1" value={formData.bays_count} onChange={(e) => setFormData({ ...formData, bays_count: parseInt(e.target.value) || 1 })} className="tier0-form-input" />
                </div>
              </div>
              <div className="tier0-form-group" style={{ marginTop: '0.5rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={formData.is_active} onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} style={{ width: '1rem', height: '1rem', accentColor: '#2563eb' }} />
                  <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--t0-text-secondary)' }}>Active Location</span>
                </label>
                <p style={{ fontSize: '0.75rem', color: 'var(--t0-text-muted)', marginTop: '0.25rem', marginLeft: '1.5rem' }}>Inactive locations cannot be accessed by users</p>
              </div>
            </form>

            <div className="tier0-modal-footer">
              <button type="button" onClick={() => { setShowModal(false); resetForm(); }} className="tier0-btn tier0-btn-secondary" style={{ flex: 1 }}>Cancel</button>
              <button type="submit" onClick={handleSubmit} className="tier0-btn tier0-btn-primary" style={{ flex: 1 }} disabled={submitting}>
                {submitting ? (<><Loader2 className="w-4 h-4 animate-spin" />{selectedLocation ? 'Updating...' : 'Creating...'}</>) : (selectedLocation ? 'Update Location' : 'Create Location')}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={closeConfirmation}
        onConfirm={handleConfirmationAction}
        title={confirmationModal.title}
        message={confirmationModal.message}
        type={confirmationModal.type}
      />
    </div>
  );
};

export default Locations;
