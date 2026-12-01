import React, { useState, useEffect } from 'react';
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { Building2, Plus, Search, Edit2, Trash2, MapPin, Users, Shield, X, AlertTriangle, Loader2, CheckCircle, ChevronUp, ChevronDown } from 'lucide-react';
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { tier0API } from '../../services/api';
import LocationsModal from './LocationsModal';
import TierPermissionsModal from './TierPermissionsModal';
import ConfirmationModal from '../../components/shared/ConfirmationModal';

const Companies = () => {
  const [companies, setCompanies] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showLocationsModal, setShowLocationsModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [companyStats, setCompanyStats] = useState({});
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

  const [formData, setFormData] = useState({
    name: '', subdomain: '', country_code: '', currency: 'USD', logo_url: '', is_active: true
  });

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false, title: '', message: '', onConfirm: null, type: 'danger'
  });

  const requestConfirmation = (title, message, onConfirm, type = 'danger') => {
    setConfirmationModal({ isOpen: true, title, message, onConfirm, type });
  };

  const closeConfirmation = () => {
    setConfirmationModal(prev => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = () => {
    if (confirmationModal.onConfirm) confirmationModal.onConfirm();
    closeConfirmation();
  };

  useEffect(() => { fetchCompanies(); }, []);

  useEffect(() => {
    if (success) { const t = setTimeout(() => setSuccess(''), 4000); return () => clearTimeout(t); }
  }, [success]);

  useEffect(() => {
    if (error) { const t = setTimeout(() => setError(''), 5000); return () => clearTimeout(t); }
  }, [error]);

  const fetchCompanies = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError('');
      const response = await tier0API.getAllCompanies();
      if (response.success) {
        setCompanies(response.data || []);
        const statsPromises = response.data.map(company =>
          tier0API.getCompanyStats(company.id).catch(() => ({ data: {} }))
        );
        const statsResults = await Promise.all(statsPromises);
        const statsMap = {};
        response.data.forEach((company, index) => {
          statsMap[company.id] = statsResults[index]?.data || {};
        });
        setCompanyStats(statsMap);
      }
    } catch (err) {
      console.error('Error fetching companies:', err);
      setError('Failed to fetch companies. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.subdomain) { setError('Company name and subdomain are required'); return; }
    try {
      setSubmitting(true); setError(''); setSuccess('');
      if (selectedCompany) {
        const response = await tier0API.updateCompany(selectedCompany.id, formData);
        if (response.success) { setSuccess('Company updated successfully!'); setShowModal(false); fetchCompanies(); resetForm(); }
      } else {
        const response = await tier0API.createCompany(formData);
        if (response.success) { setSuccess('Company created successfully!'); setShowModal(false); fetchCompanies(); resetForm(); }
      }
    } catch (err) {
      console.error('Error saving company:', err);
      setError(err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to save company.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (company) => {
    setSelectedCompany(company);
    setFormData({
      name: company.name || '', subdomain: company.subdomain || '',
      country_code: company.country_code || '', currency: company.currency || 'USD',
      logo_url: company.logo_url || '', is_active: company.is_active !== undefined ? company.is_active : true
    });
    setShowModal(true); setError(''); setSuccess('');
  };

  const handleDelete = (company) => {
    requestConfirmation(
      'Delete Company',
      `Are you sure you want to delete "${company.name}"? This action cannot be undone.`,
      async () => {
        try {
          setError('');
          const response = await tier0API.deleteCompany(company.id);
          if (response.success) { setSuccess(`Company "${company.name}" deleted successfully!`); fetchCompanies(); }
        } catch (err) {
          console.error('Error deleting company:', err);
          setError(err.response?.data?.message || 'Failed to delete company.');
        }
      },
      'danger'
    );
  };

  const handleManageLocations = (company) => { setSelectedCompany(company); setShowLocationsModal(true); };
  const handleManagePermissions = (company) => { setSelectedCompany(company); setShowPermissionsModal(true); };

  const resetForm = () => {
    setSelectedCompany(null);
    setFormData({ name: '', subdomain: '', country_code: '', currency: 'USD', logo_url: '', is_active: true });
    setError(''); setSuccess('');
  };

  const handleSort = (key) => {
    const direction = sortConfig.key === key && sortConfig.direction === 'asc' ? 'desc' : 'asc';
    setSortConfig({ key, direction });
  };

  const getSortIcon = (key) => {
    if (sortConfig.key !== key) return <ChevronUp className="w-3.5 h-3.5" style={{ color: 'var(--t0-text-muted)', opacity: 0.5 }} />;
    return sortConfig.direction === 'asc'
      ? <ChevronUp className="w-3.5 h-3.5" style={{ color: 'var(--t0-primary)' }} />
      : <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--t0-primary)' }} />;
  };

  const sortedAndFilteredCompanies = companies
    .filter(company =>
      company.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      company.subdomain?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      company.country_code?.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      if (!sortConfig.key) return 0;
      let aValue = a[sortConfig.key];
      let bValue = b[sortConfig.key];
      if (sortConfig.key === 'created_at') { aValue = new Date(aValue || 0); bValue = new Date(bValue || 0); }
      else if (sortConfig.key === 'is_active') { aValue = aValue ? 1 : 0; bValue = bValue ? 1 : 0; }
      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

  useLiveRefresh(fetchCompanies);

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
            <div style={{ background: 'linear-gradient(135deg, #3b82f6, #2563eb)' }}>
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1>Company Management</h1>
              <p>Manage all companies and their configurations</p>
            </div>
          </div>
          <button onClick={() => { resetForm(); setShowModal(true); }} className="tier0-btn tier0-btn-primary">
            <Plus className="w-4 h-4" /> Add Company
          </button>
        </div>
      </div>

      <div className="tier0-page-content">
        {/* Overview Stats */}
        <h2 className="tier0-section-title">Overview</h2>
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-header"><div className="stat-icon blue"><Building2 className="w-4 h-4" /></div></div>
            <p className="stat-label">Total Companies</p>
            <h3 className="stat-value">{companies.length}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header"><div className="stat-icon green"><CheckCircle className="w-4 h-4" /></div></div>
            <p className="stat-label">Active</p>
            <h3 className="stat-value">{companies.filter(c => c.is_active).length}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header"><div className="stat-icon purple"><MapPin className="w-4 h-4" /></div></div>
            <p className="stat-label">Total Locations</p>
            <h3 className="stat-value">{Object.values(companyStats).reduce((sum, stats) => sum + (stats.locations || 0), 0)}</h3>
          </div>
          <div className="stat-card">
            <div className="stat-card-header"><div className="stat-icon indigo"><Users className="w-4 h-4" /></div></div>
            <p className="stat-label">Total Users</p>
            <h3 className="stat-value">{Object.values(companyStats).reduce((sum, stats) => sum + (stats.users || 0), 0)}</h3>
          </div>
        </div>

        {/* Search & Table */}
        <h2 className="tier0-section-title">Companies</h2>
        <div className="tier0-filters">
          <div className="tier0-search-container" style={{ flex: 1 }}>
            <Search className="tier0-search-icon" />
            <input
              type="text" placeholder="Search companies by name, subdomain, or country..."
              value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
              className="tier0-search-input"
            />
          </div>
          <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>
            Showing {sortedAndFilteredCompanies.length} of {companies.length} companies
          </span>
        </div>

        {loading ? (
          <div className="tier0-loading-wrap">
            <CrmSkeleton name="tier0-companies" loading layout="tier0-companies">
              <div style={{ minHeight: "20vh", width: "100%" }} />
            </CrmSkeleton>
          </div>
        ) : (
          <div className="tier0-table">
            {sortedAndFilteredCompanies.length === 0 ? (
              <div className="tier0-empty-state">
                <Building2 className="w-10 h-10" />
                <p>{searchTerm ? 'No companies found' : 'No companies yet'}</p>
                <p>{searchTerm ? 'Try adjusting your search criteria.' : 'Get started by creating your first company.'}</p>
                {!searchTerm && (
                  <button onClick={() => { resetForm(); setShowModal(true); }} className="tier0-btn tier0-btn-primary" style={{ marginTop: '0.75rem' }}>
                    <Plus className="w-4 h-4" /> Add First Company
                  </button>
                )}
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th style={{ cursor: 'pointer' }} onClick={() => handleSort('name')}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>Company {getSortIcon('name')}</div>
                    </th>
                    <th style={{ cursor: 'pointer' }} onClick={() => handleSort('subdomain')}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>Subdomain {getSortIcon('subdomain')}</div>
                    </th>
                    <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSort('country_code')}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>Country {getSortIcon('country_code')}</div>
                    </th>
                    <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSort('currency')}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>Currency {getSortIcon('currency')}</div>
                    </th>
                    <th style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}><MapPin className="w-3 h-3" /></div>
                    </th>
                    <th style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}><Users className="w-3 h-3" /></div>
                    </th>
                    <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSort('is_active')}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>Status {getSortIcon('is_active')}</div>
                    </th>
                    <th style={{ textAlign: 'center', cursor: 'pointer' }} onClick={() => handleSort('created_at')}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>Created {getSortIcon('created_at')}</div>
                    </th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAndFilteredCompanies.map((company) => {
                    const stats = companyStats[company.id] || {};
                    return (
                      <tr key={company.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                            <div style={{ position: 'relative', flexShrink: 0 }}>
                              {company.logo_url ? (
                                <div style={{ width: '2rem', height: '2rem', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--t0-border)' }}>
                                  <img src={company.logo_url} alt={company.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                    onError={(e) => { e.target.style.display = 'none'; e.target.parentElement.innerHTML = '<div style="width:100%;height:100%;background:linear-gradient(135deg,#3b82f6,#6366f1);display:flex;align-items:center;justify-content:center"><svg width="14" height="14" fill="white" viewBox="0 0 24 24"><path d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"></path></svg></div>'; }}
                                  />
                                </div>
                              ) : (
                                <div style={{ width: '2rem', height: '2rem', borderRadius: '6px', background: 'linear-gradient(135deg, #3b82f6, #6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <Building2 className="w-3.5 h-3.5 text-white" />
                                </div>
                              )}
                              <div style={{
                                position: 'absolute', top: '-2px', right: '-2px', width: '0.5rem', height: '0.5rem',
                                borderRadius: '50%', border: '1.5px solid white',
                                background: company.is_active ? '#22c55e' : '#94a3b8'
                              }}></div>
                            </div>
                            <span style={{ fontWeight: 600, color: 'var(--t0-text)', fontSize: '0.875rem' }}>{company.name || 'No Name'}</span>
                          </div>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--t0-text-secondary)', background: '#f1f5f9', padding: '0.2rem 0.5rem', borderRadius: '4px' }}>
                            {company.subdomain || 'no-subdomain'}.app
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>{company.country_code || 'N/A'}</span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ fontSize: '0.8125rem', fontWeight: 600 }}>{company.currency || 'N/A'}</span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                            <MapPin className="w-3 h-3" style={{ color: 'var(--t0-text-muted)' }} />
                            <span style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{stats.locations || 0}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                            <Users className="w-3 h-3" style={{ color: 'var(--t0-text-muted)' }} />
                            <span style={{ fontWeight: 600, fontSize: '0.8125rem' }}>{stats.users || 0}</span>
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{
                            display: 'inline-block', padding: '0.2rem 0.5rem', borderRadius: '9999px',
                            fontSize: '0.6875rem', fontWeight: 600,
                            background: company.is_active ? '#dcfce7' : '#f1f5f9',
                            color: company.is_active ? '#166534' : '#475569'
                          }}>
                            {company.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-muted)' }}>
                            {company.created_at ? new Date(company.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Unknown'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem' }}>
                            <button onClick={() => handleManageLocations(company)} className="tier0-btn tier0-btn-secondary" style={{ padding: '0.4rem' }} title="Manage Locations">
                              <MapPin className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleManagePermissions(company)} className="tier0-btn tier0-btn-secondary" style={{ padding: '0.4rem' }} title="Manage Permissions">
                              <Shield className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleEdit(company)} className="tier0-btn tier0-btn-secondary" style={{ padding: '0.4rem' }} title="Edit Company">
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleDelete(company)} className="tier0-btn tier0-btn-secondary" style={{ padding: '0.4rem', color: '#dc2626', borderColor: '#fecaca', background: '#fef2f2' }} title="Delete Company">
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
      </div>

      {/* Company Form Modal */}
      {showModal && (
        <div className="tier0-modal-overlay">
          <div className="tier0-modal max-w-2xl">
            <div className="tier0-modal-header">
              <h2 className="tier0-modal-title">{selectedCompany ? 'Edit Company' : 'Add New Company'}</h2>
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

              <div className="tier0-form-group">
                <label className="tier0-form-label">Company Name <span style={{ color: '#ef4444' }}>*</span></label>
                <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="tier0-form-input" placeholder="e.g., ABC Motors Inc." />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="tier0-two-col-grid">
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Subdomain <span style={{ color: '#ef4444' }}>*</span></label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <input type="text" required value={formData.subdomain} onChange={(e) => setFormData({ ...formData, subdomain: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} className="tier0-form-input" placeholder="abc-motors" />
                    <span style={{ fontSize: '0.8125rem', color: 'var(--t0-text-muted)', whiteSpace: 'nowrap' }}>.app</span>
                  </div>
                  <p style={{ fontSize: '0.6875rem', color: 'var(--t0-text-muted)', marginTop: '0.25rem' }}>Lowercase letters, numbers, and hyphens only</p>
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Country Code</label>
                  <input type="text" value={formData.country_code} onChange={(e) => setFormData({ ...formData, country_code: e.target.value.toUpperCase() })} className="tier0-form-input" placeholder="US" maxLength={2} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="tier0-two-col-grid">
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Currency</label>
                  <select value={formData.currency} onChange={(e) => setFormData({ ...formData, currency: e.target.value })} className="tier0-form-select">
                    <option value="USD">USD - US Dollar</option>
                    <option value="CAD">CAD - Canadian Dollar</option>
                    <option value="GBP">GBP - British Pound</option>
                    <option value="EUR">EUR - Euro</option>
                    <option value="INR">INR - Indian Rupee</option>
                    <option value="AUD">AUD - Australian Dollar</option>
                    <option value="JPY">JPY - Japanese Yen</option>
                  </select>
                </div>
                <div className="tier0-form-group">
                  <label className="tier0-form-label">Logo URL</label>
                  <input type="url" value={formData.logo_url} onChange={(e) => setFormData({ ...formData, logo_url: e.target.value })} className="tier0-form-input" placeholder="https://example.com/logo.png" />
                </div>
              </div>

              <div className="tier0-form-group">
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={formData.is_active} onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} style={{ width: '1rem', height: '1rem', accentColor: '#2563eb' }} />
                  <span style={{ fontSize: '0.875rem', fontWeight: 500, color: 'var(--t0-text-secondary)' }}>Active Company</span>
                </label>
                <p style={{ fontSize: '0.6875rem', color: 'var(--t0-text-muted)', marginTop: '0.25rem', marginLeft: '1.5rem' }}>Inactive companies cannot be accessed by users</p>
              </div>
            </form>

            <div className="tier0-modal-footer">
              <button type="button" onClick={() => { setShowModal(false); resetForm(); }} className="tier0-btn tier0-btn-secondary" style={{ flex: 1 }} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" onClick={handleSubmit} className="tier0-btn tier0-btn-primary" style={{ flex: 1 }} disabled={submitting}>
                {submitting ? (<><Loader2 className="w-4 h-4 animate-spin" />{selectedCompany ? 'Updating...' : 'Creating...'}</>) : (selectedCompany ? 'Update Company' : 'Create Company')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showLocationsModal && selectedCompany && (
        <LocationsModal company={selectedCompany} onClose={() => { setShowLocationsModal(false); setSelectedCompany(null); fetchCompanies(); }} />
      )}

      {showPermissionsModal && selectedCompany && (
        <TierPermissionsModal company={selectedCompany} onClose={() => { setShowPermissionsModal(false); setSelectedCompany(null); }} />
      )}

      <ConfirmationModal
        isOpen={confirmationModal.isOpen} onClose={closeConfirmation} onConfirm={handleConfirmationAction}
        title={confirmationModal.title} message={confirmationModal.message} type={confirmationModal.type}
      />
    </div>
  );
};

export default Companies;
