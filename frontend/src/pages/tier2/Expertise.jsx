import React, { useState, useEffect, useCallback } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiSearch,
  FiFilter,
  FiRefreshCw,
  FiAward,
  FiTag,
  FiX,
  FiLock,
  FiPlus,
  FiCheck
} from "react-icons/fi";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  TIER1_PAGE_INNER,
  TIER1_TABLE_SCROLL,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_SEARCH_FIELD,
} from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const isExpertiseActive = (exp) => exp?.is_active === true || exp?.is_active === 'true';

// Theme Colors (Matched to Tier 1)
const COLORS = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  icon: "#2E2E2E",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  lightSurface: "#F9F9F9",
  borders: "#E5E5E5",
  background: "#FFFFFF",
  statusBg: "#FFE9D6",
  statusText: "#E56B00",
  buttonLight: "#FFF3E6",
  buttonLightHover: "#FFE1C2"
};

export default function Expertise() {
  const [expertise, setExpertise] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [showActiveOnly, setShowActiveOnly] = useState(true);
  const [staff, setStaff] = useState([]);
  const [viewStaffModalOpen, setViewStaffModalOpen] = useState(false);
  const [staffWithExpertise, setStaffWithExpertise] = useState([]);
  const [selectedExpertiseForView, setSelectedExpertiseForView] = useState(null);
  const [viewDetailsModalOpen, setViewDetailsModalOpen] = useState(false);
  const [selectedExpertiseDetails, setSelectedExpertiseDetails] = useState(null);
  const [selectedStaffIds, setSelectedStaffIds] = useState([]);
  const [availableStaff, setAvailableStaff] = useState([]);
  const [staffSearchTerm, setStaffSearchTerm] = useState("");

  const fetchExpertise = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();

      if (selectedCategory) params.append('category', selectedCategory);
      params.append('active_only', showActiveOnly ? 'true' : 'false');

      const response = await axios.get(`${API_URL}/tier2/expertise?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setExpertise(response.data.expertise);
      }
    } catch (err) {
      console.error('Error fetching expertise:', err);
      setError(err.response?.data?.message || 'Failed to fetch expertise');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, showActiveOnly]);

  useEffect(() => {
    fetchExpertise();
    fetchCategories();
  }, [fetchExpertise]);

  const fetchCategories = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier2/expertise/categories/list`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setCategories(response.data.categories || []);
      }
    } catch (err) {
      console.error('Error fetching categories:', err);
    }
  };

  const openViewStaffModal = async (exp) => {
    setSelectedExpertiseForView(exp);
    setSelectedStaffIds([]);

    // Fetch staff (same pattern as tier1: normalize response and expertise_tags)
    try {
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      const res = await axios.get(`${API_URL}/tier2/staff`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      // Handle both array and { success, staff } response
      const rawStaff = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.staff)
          ? res.data.staff
          : [];

      // Normalize expertise_tags so filtering works (IDs may be string or number from API)
      const allStaff = rawStaff.map((employee) => ({
        ...employee,
        services: Array.isArray(employee.services)
          ? employee.services
          : typeof employee.services === "string"
            ? employee.services.split(",").map((s) => s.trim()).filter(Boolean)
            : [],
        expertise_tags: Array.isArray(employee.expertise_tags) ? employee.expertise_tags : []
      }));

      const expIdStr = String(exp.id);
      const hasExpertise = (s) =>
        Array.isArray(s.expertise_tags) &&
        s.expertise_tags.some((tagId) => String(tagId) === expIdStr);

      const assigned = allStaff.filter(hasExpertise);
      const available = allStaff.filter((s) => !hasExpertise(s));

      setStaffWithExpertise(assigned);
      setAvailableStaff(available);
      setStaff(allStaff);
    } catch (err) {
      console.error('Error fetching staff', err);
      setStaffWithExpertise([]);
      setAvailableStaff([]);
    }

    setViewStaffModalOpen(true);
  };

  const closeViewStaffModal = () => {
    setViewStaffModalOpen(false);
    setSelectedExpertiseForView(null);
    setStaffWithExpertise([]);
    setAvailableStaff([]);
    setSelectedStaffIds([]);
    setStaffSearchTerm("");
  };

  const toggleStaffSelection = (staffId) => {
    setSelectedStaffIds(prev => {
      if (prev.includes(staffId)) {
        return prev.filter(id => id !== staffId);
      } else {
        return [...prev, staffId];
      }
    });
  };

  const addSelectedStaff = async () => {
    if (selectedStaffIds.length === 0 || !selectedExpertiseForView) return;

    try {
      const token = localStorage.getItem('accessToken');
      let successCount = 0;
      let errorCount = 0;

      for (const staffId of selectedStaffIds) {
        const staffRec = staff.find(s => String(s.id) === String(staffId));
        if (!staffRec) continue;

        const currentTags = Array.isArray(staffRec.expertise_tags) ? staffRec.expertise_tags : [];
        const expIdStr = String(selectedExpertiseForView.id);

        // Skip if already assigned (type-safe compare)
        if (currentTags.some((t) => String(t) === expIdStr)) {
          continue;
        }

        const nextTags = [...currentTags, selectedExpertiseForView.id];

        try {
          // Use Tier 2 specific endpoint for updating expertise
          await axios.patch(`${API_URL}/tier2/staff/${staffRec.id}/expertise`, {
            expertiseTags: nextTags
          }, {
            headers: { Authorization: `Bearer ${token}` }
          });
          successCount++;
        } catch (err) {
          console.error('Failed to assign expertise to staff:', staffRec.id, err);
          errorCount++;
        }
      }

      if (successCount > 0) {
        showSuccess('Staff Added', `Successfully added ${successCount} staff member(s) to this expertise`);
      }
      if (errorCount > 0) {
        showError('Some Assignments Failed', `Failed to add ${errorCount} staff member(s)`);
      }

      // Refresh the modal data
      await openViewStaffModal(selectedExpertiseForView);
      setSelectedStaffIds([]);
    } catch (err) {
      console.error('Add staff failed:', err);
      showError('Add Failed', 'Could not add staff to expertise');
    }
  };

  const removeStaffFromExpertise = async (staffId) => {
    if (!selectedExpertiseForView) return;

    try {
      const token = localStorage.getItem('accessToken');
      const staffRec = staff.find(s => String(s.id) === String(staffId));
      if (!staffRec) {
        showError('Staff Not Found', 'Selected staff member not found');
        return;
      }

      const currentTags = Array.isArray(staffRec.expertise_tags) ? staffRec.expertise_tags : [];
      const expIdStr = String(selectedExpertiseForView.id);
      const nextTags = currentTags.filter((tagId) => String(tagId) !== expIdStr);

      // Use Tier 2 specific endpoint for updating expertise
      await axios.patch(`${API_URL}/tier2/staff/${staffRec.id}/expertise`, {
        expertiseTags: nextTags
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      showSuccess('Staff Removed', 'Staff member removed from this expertise');

      // Refresh the modal data
      await openViewStaffModal(selectedExpertiseForView);
    } catch (err) {
      console.error('Remove staff failed:', err);
      const errorMsg = err.response?.data?.error || err.response?.data?.message || 'Could not remove staff from expertise';
      showError('Remove Failed', errorMsg);
    }
  };

  const openDetailsModal = (exp) => {
    setSelectedExpertiseDetails(exp);
    setViewDetailsModalOpen(true);
  };

  const closeDetailsModal = () => {
    setViewDetailsModalOpen(false);
    setSelectedExpertiseDetails(null);
  };

  // Filter expertise based on search term
  const filteredExpertise = expertise.filter(exp =>
    exp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    exp.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    exp.category?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Invisible scrollbar styles
  const scrollbarStyles = {
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
    '&::-webkit-scrollbar': {
      display: 'none'
    }
  };
  useLiveRefresh(fetchExpertise);


  if (loading) {
    return (
      <CrmSkeleton name="tier2-expertise" loading layout="tier2-table-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className={TIER1_PAGE_INNER} style={{
      fontFamily: "'Inter', 'SF Pro Display', -apple-system, sans-serif",
      backgroundColor: COLORS.background,
      minHeight: "100vh",
      padding: "1rem",
      ...scrollbarStyles
    }}>
      {/* Header - Compact Container */}
      <div className={TIER1_PAGE_HEADER} style={{
        background: COLORS.background,
        border: `1px solid ${COLORS.borders}`,
        borderRadius: "8px",
        padding: "12px",
        marginBottom: "14px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "0.75rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div>
            <h1 className="crm-page-header__title">
              Expertise Management
            </h1>
            <p className="crm-page-header__subtitle">
              View skills and expertise, and assign them to staff members
            </p>
          </div>
        </div>

        {/* Can Assign Badge/Button Style */}
        <div style={{
          background: COLORS.buttonLight,
          color: COLORS.primary,
          border: `1px solid ${COLORS.statusBg}`,
          borderRadius: "6px",
          padding: "6px 12px",
          fontSize: "0.85rem",
          fontWeight: "600",
          display: "flex",
          alignItems: "center",
          gap: "6px",
          cursor: "default"
        }}>
          <FiLock size={14} />
          Can Assign to Staff (Tier 2)
        </div>
      </div>

      {/* Filters - Compact Container */}
      <div style={{
        background: COLORS.background,
        border: `1px solid ${COLORS.borders}`,
        borderRadius: "8px",
        padding: "10px",
        marginBottom: "14px",
        ...scrollbarStyles
      }}>
        <div className={`tier1-card-grid ${TIER1_STATS_GRID}`} style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "8px",
          alignItems: "end"
        }}>
          <div>
            <label style={{
              display: "block",
              fontSize: "0.75rem",
              fontWeight: "600",
              color: COLORS.textPrimary,
              marginBottom: "4px"
            }}>
              Search Expertise
            </label>
            <div className={TIER1_SEARCH_FIELD} style={{ position: "relative" }}>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, description..."
                style={{
                  width: "100%",
                  padding: "8px 32px 8px 8px",
                  border: `1px solid ${COLORS.borders}`,
                  borderRadius: "6px",
                  fontSize: "0.8rem",
                  boxSizing: "border-box",
                  background: COLORS.lightSurface,
                  height: "36px"
                }}
              />
              <FiSearch style={{
                position: "absolute",
                right: "8px",
                top: "50%",
                transform: "translateY(-50%)",
                color: COLORS.icon
              }} />
            </div>
          </div>

          <div>
            <label style={{
              display: "block",
              fontSize: "0.75rem",
              fontWeight: "600",
              color: COLORS.textPrimary,
              marginBottom: "4px"
            }}>
              Category
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                width: "100%",
                padding: "8px",
                border: `1px solid ${COLORS.borders}`,
                borderRadius: "6px",
                fontSize: "0.8rem",
                background: COLORS.background,
                boxSizing: "border-box",
                height: "36px"
              }}
            >
              <option value="">All Categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px", height: "36px" }}>
            <input
              type="checkbox"
              id="activeOnly"
              checked={showActiveOnly}
              onChange={(e) => setShowActiveOnly(e.target.checked)}
              style={{
                margin: 0,
                accentColor: COLORS.primary
              }}
            />
            <label htmlFor="activeOnly" style={{
              fontSize: "0.8rem",
              fontWeight: "600",
              color: COLORS.textPrimary,
              cursor: "pointer",
              whiteSpace: "nowrap"
            }}>
              Active Only
            </label>
          </div>

          <button
            onClick={fetchExpertise}
            style={{
              background: COLORS.lightSurface,
              color: COLORS.primary,
              border: `1px solid ${COLORS.primary}`,
              borderRadius: "6px",
              padding: "8px 12px",
              fontSize: "0.8rem",
              fontWeight: "600",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              transition: "all 0.2s",
              height: "36px",
              whiteSpace: "nowrap"
            }}
            onMouseEnter={(e) => {
              e.target.style.background = COLORS.primary;
              e.target.style.color = COLORS.background;
            }}
            onMouseLeave={(e) => {
              e.target.style.background = COLORS.lightSurface;
              e.target.style.color = COLORS.primary;
            }}
          >
            <FiRefreshCw size={14} />
            Refresh
          </button>
        </div>
      </div>

      {/* Expertise Table - Ultra Compact */}
      <div style={{
        background: COLORS.background,
        borderRadius: '8px',
        border: `1px solid ${COLORS.borders}`,
        padding: '8px',
        ...scrollbarStyles
      }}>
        <div className={TIER1_TABLE_SCROLL} style={{ overflowX: 'auto', ...scrollbarStyles }}>
          <table style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: '0.8rem'
          }}>
            <thead>
              <tr style={{
                background: COLORS.lightSurface,
                borderBottom: `1px solid ${COLORS.borders}`
              }}>
                <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: '600', color: COLORS.textSecondary }}>Name</th>
                <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: '600', color: COLORS.textSecondary }}>Category</th>
                <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: '600', color: COLORS.textSecondary }}>Description</th>
                <th style={{ textAlign: 'left', padding: '10px 12px', fontWeight: '600', color: COLORS.textSecondary }}>Status</th>
                <th style={{ textAlign: 'right', padding: '10px 12px', fontWeight: '600', color: COLORS.textSecondary }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpertise.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '20px', textAlign: 'center', color: COLORS.textSecondary, fontSize: '0.85rem' }}>
                    No expertise found
                  </td>
                </tr>
              ) : (
                filteredExpertise.map((exp) => {
                  const truncateText = (text, maxLength = 50) => {
                    if (!text) return '-';
                    if (text.length <= maxLength) return text;
                    return text.substring(0, maxLength) + '...';
                  };

                  return (
                    <tr key={exp.id} style={{ borderBottom: `1px solid ${COLORS.borders}`, height: '48px' }}>
                      <td style={{ padding: '10px 12px', fontWeight: 600, color: COLORS.textPrimary }}>{exp.name}</td>
                      <td style={{ padding: '10px 12px', color: COLORS.textSecondary }}>{exp.category || '-'}</td>
                      <td style={{ padding: '10px 12px', color: COLORS.textSecondary, maxWidth: '200px' }}>
                        {truncateText(exp.description)}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        {isExpertiseActive(exp) ? (
                          <span style={{
                            background: COLORS.statusBg,
                            color: COLORS.statusText,
                            padding: '2px 10px',
                            borderRadius: '20px',
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            display: 'inline-block'
                          }}>Active</span>
                        ) : (
                          <span style={{
                            background: '#F5F5F5',
                            color: COLORS.textSecondary,
                            padding: '2px 10px',
                            borderRadius: '20px',
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            display: 'inline-block'
                          }}>Inactive</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button
                            onClick={() => openViewStaffModal(exp)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              border: 'none',
                              background: COLORS.buttonLight,
                              color: COLORS.primary,
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              display: 'flex', alignItems: 'center', gap: '4px'
                            }}
                            onMouseEnter={(e) => e.target.style.background = COLORS.buttonLightHover}
                            onMouseLeave={(e) => e.target.style.background = COLORS.buttonLight}
                          >
                            View Staff
                          </button>
                          <button
                            onClick={() => openDetailsModal(exp)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              border: `1px solid ${COLORS.borders}`,
                              background: 'white',
                              color: COLORS.textSecondary,
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              transition: 'all 0.2s'
                            }}
                            onMouseEnter={(e) => e.target.style.background = COLORS.lightSurface}
                            onMouseLeave={(e) => e.target.style.background = 'white'}
                          >
                            Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* View/Manage Staff Modal - Split View + Search */}
      {viewStaffModalOpen && selectedExpertiseForView && (() => {
        const q = (staffSearchTerm || '').toLowerCase().trim();
        const filteredAvailableStaff = q
          ? availableStaff.filter(s => {
              const name = `${s.first_name || ''} ${s.last_name || ''}`.toLowerCase();
              const email = (s.email || '').toLowerCase();
              const role = (s.role || '').toLowerCase();
              return name.includes(q) || email.includes(q) || role.includes(q);
            })
          : availableStaff;
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
            <div className="crm-modal-panel" style={{ width: '100%', maxWidth: 860, maxHeight: '80vh' }}>
              <div className="crm-modal-header">
                <div className="crm-modal-header-center">
                  <FiAward size={18} />
                  <div>
                    <h2>Staff with "{selectedExpertiseForView.name}"</h2>
                    <p className="crm-modal-header-subtitle">
                      {selectedExpertiseForView.description || 'Expert in custom part fabrication and modifications'}
                    </p>
                  </div>
                </div>
                <button type="button" className="crm-modal-close" onClick={closeViewStaffModal} aria-label="Close">
                  <FiX />
                </button>
              </div>

              <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
              {/* Split View Container */}
              <div className="tier1-edit-customer-grid content-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', minHeight: '360px' }}>
                {/* Left Section - Available Staff + Search */}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ marginBottom: '0.75rem', paddingBottom: '0.6rem', borderBottom: '1px solid #e2e8f0' }}>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#475569', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <FiPlus size={18} />
                      Add Staff ({availableStaff.length} available)
                    </h4>
                  </div>
                  <div style={{ marginBottom: '0.5rem', position: 'relative' }}>
                    <FiSearch style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8', fontSize: '0.9rem' }} />
                    <input
                      type="text"
                      value={staffSearchTerm}
                      onChange={(e) => setStaffSearchTerm(e.target.value)}
                      placeholder="Search staff by name, email, role..."
                      style={{
                        width: '100%',
                        padding: '8px 10px 8px 32px',
                        border: '1px solid #e2e8f0',
                        borderRadius: 8,
                        fontSize: '0.8rem',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                  <div style={{ flex: 1, overflowY: 'auto', maxHeight: '320px' }}>
                  {filteredAvailableStaff.length === 0 ? (
                    <div style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8', background: '#f8fafc', borderRadius: 8 }}>
                      <FiCheck size={32} style={{ opacity: 0.3, marginBottom: '0.35rem' }} />
                      <p style={{ margin: 0, fontSize: '0.8rem' }}>{q ? 'No staff match your search' : 'All staff members are assigned'}</p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {filteredAvailableStaff.map(s => {
                        const isSelected = selectedStaffIds.includes(s.id);
                        return (
                          <div
                            key={s.id}
                            onClick={() => toggleStaffSelection(s.id)}
                            style={{
                              padding: '0.75rem',
                              background: isSelected ? '#dbeafe' : '#f8fafc',
                              borderRadius: 8,
                              border: `2px solid ${isSelected ? '#3b82f6' : '#e2e8f0'}`,
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.65rem'
                            }}
                            onMouseEnter={(e) => {
                              if (!isSelected) {
                                e.currentTarget.style.borderColor = '#cbd5e1';
                                e.currentTarget.style.background = '#f1f5f9';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (!isSelected) {
                                e.currentTarget.style.borderColor = '#e2e8f0';
                                e.currentTarget.style.background = '#f8fafc';
                              }
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => { }}
                              style={{
                                width: '16px',
                                height: '16px',
                                cursor: 'pointer',
                                accentColor: '#3b82f6'
                              }}
                            />
                            <div style={{ flex: 1 }}>
                              <div style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.85rem' }}>
                                {s.first_name || 'N/A'} {s.last_name || ''}
                              </div>
                              <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.1rem' }}>
                                {s.role || 'No role'} • {s.email || 'No email'}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Add Selected Button */}
                {availableStaff.length > 0 && (
                  <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid #e2e8f0' }}>
                    <button
                      onClick={addSelectedStaff}
                      disabled={selectedStaffIds.length === 0}
                      style={{
                        width: '100%',
                        padding: '0.65rem 0.9rem',
                        border: 'none',
                        background: selectedStaffIds.length > 0 ? '#0ea5e9' : '#cbd5e1',
                        color: 'white',
                        borderRadius: 8,
                        fontWeight: 600,
                        cursor: selectedStaffIds.length > 0 ? 'pointer' : 'not-allowed',
                        fontSize: '0.85rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.45rem',
                        transition: 'all 0.2s'
                      }}
                      onMouseEnter={(e) => {
                        if (selectedStaffIds.length > 0) {
                          e.target.style.background = '#0284c7';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (selectedStaffIds.length > 0) {
                          e.target.style.background = '#0ea5e9';
                        }
                      }}
                    >
                      <FiPlus size={18} />
                      Add Selected ({selectedStaffIds.length})
                    </button>
                  </div>
                )}
              </div>

              {/* Right Section - Assigned Staff */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ marginBottom: '0.75rem', paddingBottom: '0.6rem', borderBottom: '1px solid #e2e8f0' }}>
                  <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#475569', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <FiCheck size={18} />
                    Assigned Staff ({staffWithExpertise.length})
                  </h4>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', maxHeight: '360px' }}>
                  {staffWithExpertise.length === 0 ? (
                    <div style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8', background: '#f8fafc', borderRadius: 8 }}>
                      <FiAward size={32} style={{ opacity: 0.3, marginBottom: '0.35rem' }} />
                      <p style={{ margin: 0, fontSize: '0.8rem' }}>No staff assigned yet</p>
                      <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.7rem', color: '#cbd5e1' }}>Select staff from the left to add</p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {staffWithExpertise.map(s => (
                        <div
                          key={s.id}
                          style={{
                            padding: '0.75rem',
                            background: '#dcfce7',
                            borderRadius: 8,
                            border: '2px solid #86efac',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, color: '#1e293b', fontSize: '0.85rem' }}>
                              {s.first_name || 'N/A'} {s.last_name || ''}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#16a34a', marginTop: '0.1rem' }}>
                              {s.role || 'No role'} • {s.email || 'No email'}
                            </div>
                          </div>
                          <button
                            onClick={() => removeStaffFromExpertise(s.id)}
                            style={{
                              background: '#ef4444',
                              color: 'white',
                              border: 'none',
                              borderRadius: 6,
                              width: '26px',
                              height: '26px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '1rem',
                              fontWeight: 'bold',
                              transition: 'all 0.2s',
                              flexShrink: 0
                            }}
                            onMouseEnter={(e) => {
                              e.target.style.background = '#dc2626';
                              e.target.style.transform = 'scale(1.05)';
                            }}
                            onMouseLeave={(e) => {
                              e.target.style.background = '#ef4444';
                              e.target.style.transform = 'scale(1)';
                            }}
                            title="Remove staff from this expertise"
                          >
                            −
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              </div>
              </div>

            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={closeViewStaffModal}
              >
                Close
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* View Details Modal */}
      {viewDetailsModalOpen && selectedExpertiseDetails && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0, 0, 0, 0.5)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 1000,
          padding: "1rem"
        }}>
          <div className="crm-modal-panel" style={{ width: "100%", maxWidth: "500px", maxHeight: "90vh" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiAward size={18} />
                <h2>Expertise Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeDetailsModal} aria-label="Close">
                <FiX />
              </button>
            </div>

            <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
            {/* Details Content */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div>
                <label style={{
                  display: "block",
                  fontSize: "0.75rem",
                  fontWeight: "600",
                  color: "#64748b",
                  marginBottom: "0.5rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em"
                }}>
                  Expertise Name
                </label>
                <p style={{
                  margin: 0,
                  fontSize: "1.125rem",
                  fontWeight: "600",
                  color: "#1e293b"
                }}>
                  {selectedExpertiseDetails.name}
                </p>
              </div>

              <div>
                <label style={{
                  display: "block",
                  fontSize: "0.75rem",
                  fontWeight: "600",
                  color: "#64748b",
                  marginBottom: "0.5rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em"
                }}>
                  Category
                </label>
                <p style={{
                  margin: 0,
                  fontSize: "1rem",
                  color: "#1e293b"
                }}>
                  {selectedExpertiseDetails.category || 'Not categorized'}
                </p>
              </div>

              <div>
                <label style={{
                  display: "block",
                  fontSize: "0.75rem",
                  fontWeight: "600",
                  color: "#64748b",
                  marginBottom: "0.5rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em"
                }}>
                  Description
                </label>
                <p style={{
                  margin: 0,
                  fontSize: "1rem",
                  color: "#475569",
                  lineHeight: "1.6"
                }}>
                  {selectedExpertiseDetails.description || 'No description provided'}
                </p>
              </div>

              <div>
                <label style={{
                  display: "block",
                  fontSize: "0.75rem",
                  fontWeight: "600",
                  color: "#64748b",
                  marginBottom: "0.5rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em"
                }}>
                  Status
                </label>
                {isExpertiseActive(selectedExpertiseDetails) ? (
                  <span style={{
                    background: '#dcfce7',
                    color: '#166534',
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    display: 'inline-block'
                  }}>
                    Active
                  </span>
                ) : (
                  <span style={{
                    background: '#fee2e2',
                    color: '#991b1b',
                    padding: '6px 12px',
                    borderRadius: 8,
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    display: 'inline-block'
                  }}>
                    Inactive
                  </span>
                )}
              </div>

              {/* Limited Access Notice */}
              <div style={{
                background: '#e0f2fe',
                border: '1px solid #bae6fd',
                borderRadius: '8px',
                padding: '1rem',
                display: 'flex',
                alignItems: 'start',
                gap: '0.75rem'
              }}>
                <FiLock size={20} color="#0369a1" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: '#0369a1' }}>
                    Limited Access (Tier 2)
                  </p>
                  <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#0369a1' }}>
                    You can view expertise and assign them to staff (Tier 2+), but cannot create, edit, or delete expertise records. Contact an administrator to modify expertise definitions.
                  </p>
                </div>
              </div>
            </div>
            </div>

            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={closeDetailsModal}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
