import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  FiTruck,
  FiPlus,
  FiSearch,
  FiX,
  FiAlertTriangle,
  FiCheckCircle,
  FiEye,
  FiEdit,
  FiRefreshCw,
  FiSave,
  FiMail,
  FiPhone,
  FiMapPin,
  FiFilter,
} from "react-icons/fi";
import "./Tier6Theme.css";
import PhoneInput from "../../components/shared/PhoneInput";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { useRefetchOnVisible } from "../../hooks/useRefetchOnVisible";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function StoreOwnerVendors() {
  const { defaultPhoneCountry } = useCompanyLocale();
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [formData, setFormData] = useState({
    name: "", email: "", phone: "", address: "", city: "", state: "", country: "",
  });

  const searchRef = useRef(search);
  searchRef.current = search;

  const fetchVendors = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams();
      if (searchRef.current) params.append("search", searchRef.current);
      const response = await axios.get(`${API_URL}/tier6/vendors?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.data.success) setVendors(response.data.vendors || []);
    } catch (err) {
      console.error("Error fetching vendors:", err);
      if (!silent) setError("Failed to fetch vendors");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors(false);
  }, [fetchVendors]);

  const fetchVendorsRef = useRef(fetchVendors);
  fetchVendorsRef.current = fetchVendors;

  useEffect(() => {
    const POLL_MS = 20000;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchVendorsRef.current(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  useRefetchOnVisible(() => {
    fetchVendorsRef.current(true);
  });

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) { setError("Vendor name is required"); return; }
    try {
      const token = localStorage.getItem("accessToken");
      const payload = {
        name: formData.name,
        email: formData.email || null,
        phone: formData.phone || null,
        address_json: { address: formData.address || "", city: formData.city || "", state: formData.state || "", country: formData.country || "" },
      };
      const response = await axios.post(`${API_URL}/tier6/vendors`, payload, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        setSuccess("Vendor created successfully");
        setShowCreateModal(false); resetForm(); fetchVendors(false);
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create vendor");
      setTimeout(() => setError(""), 3000);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!selectedVendor || !formData.name.trim()) { setError("Vendor name is required"); return; }
    try {
      const token = localStorage.getItem("accessToken");
      const payload = {
        name: formData.name,
        email: formData.email || null,
        phone: formData.phone || null,
        address_json: { address: formData.address || "", city: formData.city || "", state: formData.state || "", country: formData.country || "" },
      };
      const response = await axios.put(`${API_URL}/tier6/vendors/${selectedVendor.id}`, payload, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        setSuccess("Vendor updated successfully");
        setShowEditModal(false); setSelectedVendor(null); resetForm(); fetchVendors(false);
        setTimeout(() => setSuccess(""), 3000);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update vendor");
      setTimeout(() => setError(""), 3000);
    }
  };

  const resetForm = () => setFormData({ name: "", email: "", phone: "", address: "", city: "", state: "", country: "" });

  const handleEditClick = (vendor) => {
    setSelectedVendor(vendor);
    const addr = vendor.address_json || {};
    setFormData({ name: vendor.name || "", email: vendor.email || "", phone: vendor.phone || "", address: addr.address || "", city: addr.city || "", state: addr.state || "", country: addr.country || "" });
    setShowEditModal(true);
  };

  const handleViewClick = (vendor) => { setSelectedVendor(vendor); setShowViewModal(true); };

  const cityOptions = [...new Set(
    vendors.map((v) => (v.address_json?.city || "").trim()).filter(Boolean)
  )].sort((a, b) => a.localeCompare(b));

  const filteredVendors = vendors.filter((v) => {
    if (cityFilter) {
      const city = (v.address_json?.city || "").trim();
      if (city !== cityFilter) return false;
    }
    if (!search) return true;
    const s = search.toLowerCase();
    return v.name?.toLowerCase().includes(s) || v.email?.toLowerCase().includes(s) || v.phone?.toLowerCase().includes(s);
  });

  const hasActiveVendorFilters = !!search.trim() || !!cityFilter;

  const clearVendorFilters = () => {
    setSearch("");
    setCityFilter("");
  };

  const getAddressString = (vendor) => {
    const addr = vendor.address_json || {};
    return [addr.address, addr.city, addr.state, addr.country].filter(Boolean).join(", ") || "-";
  };

  const updateFormField = (field, value) => setFormData((prev) => ({ ...prev, [field]: value }));

  return (
    <div className="t6-container">
      {/* Header */}
      <div className="t6-header">
        <div className="t6-header-text">
          <h1><FiTruck /> Vendors</h1>
          <p>Manage your warehouse vendors and suppliers</p>
        </div>
        <div className="t6-header-actions">
          <button className="t6-btn t6-btn-primary" onClick={() => { resetForm(); setShowCreateModal(true); }}>
            <FiPlus size={14} /> Add Vendor
          </button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="t6-alert t6-alert-error">
          <FiAlertTriangle size={14} /><span>{error}</span>
          <button onClick={() => setError("")}><FiX size={14} /></button>
        </div>
      )}
      {success && (
        <div className="t6-alert t6-alert-success">
          <FiCheckCircle size={14} /><span>{success}</span>
          <button onClick={() => setSuccess("")}><FiX size={14} /></button>
        </div>
      )}

      {/* Stats */}
      <div className="t6-stats">
        <div className="t6-stat-card">
          <div className="t6-stat-icon"><FiTruck size={16} /></div>
          <div><div className="t6-stat-value">{vendors.length}</div><div className="t6-stat-label">Total Vendors</div></div>
        </div>
        <div className="t6-stat-card">
          <div className="t6-stat-icon info"><FiMail size={16} /></div>
          <div><div className="t6-stat-value" style={{ color: '#2563EB' }}>{vendors.filter((v) => v.email).length}</div><div className="t6-stat-label">With Email</div></div>
        </div>
        <div className="t6-stat-card">
          <div className="t6-stat-icon success"><FiPhone size={16} /></div>
          <div><div className="t6-stat-value" style={{ color: '#059669' }}>{vendors.filter((v) => v.phone).length}</div><div className="t6-stat-label">With Phone</div></div>
        </div>
      </div>

      {/* Search / Filters */}
      <div className="t6-toolbar t6-toolbar-orders">
        <FiFilter size={14} style={{ color: '#4B4B4B', flexShrink: 0 }} />
        <div className="t6-search t6-search--toolbar">
          <FiSearch size={14} />
          <input
            type="search"
            placeholder="Search name, email, or phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search vendors"
          />
          {search && (
            <button type="button" className="t6-clear" onClick={() => setSearch("")} aria-label="Clear search">
              <FiX size={12} />
            </button>
          )}
        </div>
        <select
          className="t6-select"
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          aria-label="Filter by city"
        >
          <option value="">All cities</option>
          {cityOptions.map((city) => (
            <option key={city} value={city}>{city}</option>
          ))}
        </select>
        {hasActiveVendorFilters && (
          <button type="button" className="t6-btn t6-btn-secondary t6-btn-sm" onClick={clearVendorFilters}>
            Clear filters
          </button>
        )}
        <button type="button" className="t6-btn t6-btn-secondary" onClick={() => fetchVendors(false)}>
          <FiRefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Table */}
      <div className="t6-table-wrap">
        <table className="t6-table">
          <thead>
            <tr><th>Name</th><th>Email</th><th>Phone</th><th>Address</th><th>Added</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="6" className="t6-empty" style={{ padding: 0 }}>
                  <CrmSkeleton name="tier6-vendors-table" loading layout="tier6-vendors-table">
                    <div style={{ minHeight: 220, width: "100%" }} />
                  </CrmSkeleton>
                </td>
              </tr>
            ) : filteredVendors.length === 0 ? (
              <tr>
                <td colSpan="6" className="t6-empty">
                  <FiTruck size={24} /><br />
                  {hasActiveVendorFilters
                    ? "No vendors match your search or filters."
                    : "No vendors found. Add your first vendor!"}
                </td>
              </tr>
            ) : (
              filteredVendors.map((vendor) => (
                <tr key={vendor.id}>
                  <td data-label="Name"><strong>{vendor.name}</strong></td>
                  <td data-label="Email">
                    {vendor.email ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#4B4B4B' }}><FiMail size={12} /> {vendor.email}</span>
                    ) : <span style={{ color: '#9CA3AF' }}>-</span>}
                  </td>
                  <td data-label="Phone">
                    {vendor.phone ? (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#4B4B4B' }}><FiPhone size={12} /> {vendor.phone}</span>
                    ) : <span style={{ color: '#9CA3AF' }}>-</span>}
                  </td>
                  <td data-label="Address">
                    <span style={{ color: '#4B4B4B', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                      {getAddressString(vendor)}
                    </span>
                  </td>
                  <td data-label="Added">{new Date(vendor.created_at).toLocaleDateString()}</td>
                  <td data-label="Actions">
                    <div className="t6-actions">
                      <button className="t6-btn-icon" onClick={() => handleViewClick(vendor)} title="View"><FiEye size={14} /></button>
                      <button className="t6-btn-icon" onClick={() => handleEditClick(vendor)} title="Edit"><FiEdit size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="t6-modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Add New Vendor</h2>
              </div>
              <button className="t6-modal-close" onClick={() => setShowCreateModal(false)}><FiX size={16} /></button>
            </div>
            <form onSubmit={handleCreate}>
              <div className="t6-modal-body">
                <div className="t6-form-group">
                  <label className="required">Vendor Name</label>
                  <input type="text" value={formData.name} onChange={(e) => updateFormField("name", e.target.value)} placeholder="Enter vendor name" required />
                </div>
                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label>Email</label>
                    <input type="email" value={formData.email} onChange={(e) => updateFormField("email", e.target.value)} placeholder="vendor@example.com" />
                  </div>
                  <div className="t6-form-group">
                    <PhoneInput
                      label="Phone"
                      value={formData.phone}
                      onChange={(fullPhone) => updateFormField("phone", fullPhone)}
                      defaultCountry={defaultPhoneCountry}
                    />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Street Address</label>
                  <input type="text" value={formData.address} onChange={(e) => updateFormField("address", e.target.value)} placeholder="Street address" />
                </div>
                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label>City</label>
                    <input type="text" value={formData.city} onChange={(e) => updateFormField("city", e.target.value)} placeholder="City" />
                  </div>
                  <div className="t6-form-group">
                    <label>State</label>
                    <input type="text" value={formData.state} onChange={(e) => updateFormField("state", e.target.value)} placeholder="State" />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Country</label>
                  <input type="text" value={formData.country} onChange={(e) => updateFormField("country", e.target.value)} placeholder="Country" />
                </div>
              </div>
              <div className="t6-modal-footer">
                <button type="button" className="t6-btn t6-btn-secondary" onClick={() => { setShowCreateModal(false); }}>Cancel</button>
                <button type="submit" className="t6-btn t6-btn-primary"><FiSave size={14} /> Create Vendor</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {showEditModal && selectedVendor && (
        <div className="t6-modal-overlay" onClick={() => setShowEditModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Edit Vendor</h2>
              </div>
              <button className="t6-modal-close" onClick={() => setShowEditModal(false)}><FiX size={16} /></button>
            </div>
            <form onSubmit={handleUpdate}>
              <div className="t6-modal-body">
                <div className="t6-form-group">
                  <label className="required">Vendor Name</label>
                  <input type="text" value={formData.name} onChange={(e) => updateFormField("name", e.target.value)} placeholder="Enter vendor name" required />
                </div>
                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label>Email</label>
                    <input type="email" value={formData.email} onChange={(e) => updateFormField("email", e.target.value)} placeholder="vendor@example.com" />
                  </div>
                  <div className="t6-form-group">
                    <PhoneInput
                      label="Phone"
                      value={formData.phone}
                      onChange={(fullPhone) => updateFormField("phone", fullPhone)}
                      defaultCountry={defaultPhoneCountry}
                    />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Street Address</label>
                  <input type="text" value={formData.address} onChange={(e) => updateFormField("address", e.target.value)} placeholder="Street address" />
                </div>
                <div className="t6-form-row">
                  <div className="t6-form-group">
                    <label>City</label>
                    <input type="text" value={formData.city} onChange={(e) => updateFormField("city", e.target.value)} placeholder="City" />
                  </div>
                  <div className="t6-form-group">
                    <label>State</label>
                    <input type="text" value={formData.state} onChange={(e) => updateFormField("state", e.target.value)} placeholder="State" />
                  </div>
                </div>
                <div className="t6-form-group">
                  <label>Country</label>
                  <input type="text" value={formData.country} onChange={(e) => updateFormField("country", e.target.value)} placeholder="Country" />
                </div>
              </div>
              <div className="t6-modal-footer">
                <button type="button" className="t6-btn t6-btn-secondary" onClick={() => { setShowEditModal(false); setSelectedVendor(null); }}>Cancel</button>
                <button type="submit" className="t6-btn t6-btn-primary"><FiSave size={14} /> Update Vendor</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {showViewModal && selectedVendor && (
        <div className="t6-modal-overlay" onClick={() => setShowViewModal(false)}>
          <div className="t6-modal" onClick={(e) => e.stopPropagation()}>
            <div className="t6-modal-header">
              <div>
                <h2>Vendor Details</h2>
              </div>
              <button className="t6-modal-close" onClick={() => setShowViewModal(false)}><FiX size={16} /></button>
            </div>
            <div className="t6-modal-body">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, color: '#FF7A00' }}>
                <FiTruck size={22} />
                <span style={{ fontSize: 16, fontWeight: 700, color: '#1A1A1A' }}>{selectedVendor.name}</span>
              </div>
              <div className="t6-detail-grid">
                <div className="t6-detail-item">
                  <FiMail size={14} />
                  <div><label>Email</label><span>{selectedVendor.email || "Not provided"}</span></div>
                </div>
                <div className="t6-detail-item">
                  <FiPhone size={14} />
                  <div><label>Phone</label><span>{selectedVendor.phone || "Not provided"}</span></div>
                </div>
                <div className="t6-detail-item full">
                  <FiMapPin size={14} />
                  <div><label>Address</label><span>{getAddressString(selectedVendor)}</span></div>
                </div>
              </div>
              <div className="t6-detail-meta">
                <span>Added: {new Date(selectedVendor.created_at).toLocaleDateString()}</span>
                {selectedVendor.updated_at && <span>Updated: {new Date(selectedVendor.updated_at).toLocaleDateString()}</span>}
              </div>
            </div>
            <div className="t6-modal-footer">
              <button className="t6-btn t6-btn-secondary" onClick={() => setShowViewModal(false)}>Close</button>
              <button className="t6-btn t6-btn-primary" onClick={() => { setShowViewModal(false); handleEditClick(selectedVendor); }}>
                <FiEdit size={14} /> Edit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
