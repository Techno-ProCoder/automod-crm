import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiPlus,
  FiEdit,
  FiSearch,
  FiFilter,
  FiRefreshCw,
  FiAward,
  FiTag,
  FiCheck,
  FiX,
  FiSave,
  FiUpload,
  FiDownload,
  FiCheckCircle,
  FiMinusCircle
} from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  TIER1_PAGE_INNER,
  TIER1_TABLE_SCROLL,
  TIER1_STATS_GRID,
  TIER1_PAGE_HEADER,
  TIER1_SEARCH_FIELD,
  TIER1_TWO_COL_GRID,
} from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const isExpertiseActive = (exp) => exp?.is_active === true || exp?.is_active === 'true';

// Theme Colors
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
  const [showModal, setShowModal] = useState(false);
  const [editingExpertise, setEditingExpertise] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [showActiveOnly, setShowActiveOnly] = useState(true);
  const [staff, setStaff] = useState([]);
  const [viewStaffModalOpen, setViewStaffModalOpen] = useState(false);
  const [staffWithExpertise, setStaffWithExpertise] = useState([]);
  const [selectedExpertiseForView, setSelectedExpertiseForView] = useState(null);
  const [selectedStaffIds, setSelectedStaffIds] = useState([]);
  const [availableStaff, setAvailableStaff] = useState([]);
  const [staffSearchTerm, setStaffSearchTerm] = useState("");
  const [expertiseModalTab, setExpertiseModalTab] = useState("manual");
  const expertiseUploadInputRef = useRef(null);

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    category: "",
    is_active: true
  });

  // Hide scrollbars (Firefox/IE + class for WebKit — pseudo-elements cannot go in inline style)
  const hideScrollbarStyle = {
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  };

  const fetchExpertise = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();

      if (selectedCategory) params.append('category', selectedCategory);
      params.append('active_only', showActiveOnly ? 'true' : 'false');

      const response = await axios.get(getApiUrl(`expertise?${params}`), {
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
      const response = await axios.get(getApiUrl('expertise/categories/list'), {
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

    // Fetch staff first
    try {
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      const res = await axios.get(getApiUrl('staff'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      // Shared /staff endpoint returns a plain array of staff
      const rawStaff = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data?.staff)
          ? res.data.staff
          : [];

      // Normalize services and expertise_tags similar to tier1 Staff page
      const allStaff = rawStaff.map((employee) => ({
        ...employee,
        services: Array.isArray(employee.services)
          ? employee.services
          : typeof employee.services === "string"
            ? employee.services
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
            : [],
        expertise_tags: Array.isArray(employee.expertise_tags) ? employee.expertise_tags : []
      }));

      // Filter staff that have this expertise
      const filteredStaff = allStaff.filter(s =>
        Array.isArray(s.expertise_tags) && s.expertise_tags.includes(exp.id)
      );
      const available = allStaff.filter(s =>
        !Array.isArray(s.expertise_tags) || !s.expertise_tags.includes(exp.id)
      );

      setStaffWithExpertise(filteredStaff);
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
        if (!staffRec) {
          errorCount++;
          continue;
        }

        // Merge expertise IDs
        const currentTags = Array.isArray(staffRec.expertise_tags) ? staffRec.expertise_tags : [];

        // Check if already assigned
        if (currentTags.includes(selectedExpertiseForView.id)) {
          errorCount++;
          continue;
        }

        const nextTags = [...currentTags, selectedExpertiseForView.id];

        try {
          // Use Tier 2 expertise-only endpoint to avoid approval workflow and update tags directly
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
      const nextTags = currentTags.filter(tagId => tagId !== selectedExpertiseForView.id);

      // Use Tier 2 expertise-only endpoint to avoid approval workflow and update tags directly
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

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      category: "",
      is_active: true
    });
    setEditingExpertise(null);
  };

  const openModal = (expertise = null) => {
    if (expertise) {
      setExpertiseModalTab("manual");
      setEditingExpertise(expertise);
      setFormData({
        name: expertise.name,
        description: expertise.description || "",
        category: expertise.category || "",
        is_active: expertise.is_active
      });
    } else {
      setExpertiseModalTab("manual");
      resetForm();
    }
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    resetForm();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name) {
      showWarning("Validation Error", "Name is required");
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const url = editingExpertise
        ? getApiUrl(`expertise/${editingExpertise.id}`)
        : getApiUrl('expertise');

      const method = editingExpertise ? 'put' : 'post';

      const response = await axios[method](url, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        showSuccess(
          editingExpertise ? 'Expertise Updated' : 'Expertise Created',
          editingExpertise ? 'Expertise has been updated successfully!' : 'Expertise has been created successfully!'
        );
        fetchExpertise();
        fetchCategories();
        closeModal();
      }
    } catch (err) {
      console.error('Error saving expertise:', err);
      showError(
        'Save Failed',
        err.response?.data?.message || 'Failed to save expertise'
      );
    }
  };

  const parseCsvRows = (text) => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return [];

    const parseLine = (line) => {
      const result = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else current += ch;
      }
      result.push(current.trim());
      return result.map((v) => v.replace(/^"|"$/g, '').trim());
    };

    const headers = parseLine(lines[0]).map((h) => h.toLowerCase());
    const nameIdx = headers.findIndex((h) => h.includes('name'));
    const categoryIdx = headers.findIndex((h) => h.includes('category'));
    const descriptionIdx = headers.findIndex((h) => h.includes('description'));
    const activeIdx = headers.findIndex((h) => h.includes('active'));

    if (nameIdx === -1) throw new Error('CSV must contain "Name" column');

    const parsed = [];
    for (let i = 1; i < lines.length; i++) {
      const row = parseLine(lines[i]);
      const name = row[nameIdx] || '';
      if (!name) continue;
      const activeRaw = activeIdx >= 0 ? String(row[activeIdx] || '').toLowerCase() : '';
      parsed.push({
        name,
        category: categoryIdx >= 0 ? (row[categoryIdx] || '') : '',
        description: descriptionIdx >= 0 ? (row[descriptionIdx] || '') : '',
        is_active: activeIdx >= 0 ? (activeRaw === 'true' || activeRaw === 'yes' || activeRaw === '1') : true
      });
    }
    return parsed;
  };

  const parseExcelRows = async (file) => {
    let XLSX;
    try {
      XLSX = await import('xlsx');
    } catch {
      throw new Error('Excel parsing requires xlsx library');
    }
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(data), { type: 'array' });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
    const csvText = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    return parseCsvRows(csvText);
  };

  const handleBulkExpertiseUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const fileName = file.name.toLowerCase();
      let parsed = [];
      if (fileName.endsWith('.csv')) parsed = parseCsvRows(await file.text());
      else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) parsed = await parseExcelRows(file);
      else throw new Error('Please upload CSV or Excel (.csv, .xlsx, .xls)');

      if (parsed.length === 0) {
        showWarning('No Data', 'No valid expertise rows found in file');
        return;
      }

      const token = localStorage.getItem('accessToken');
      let ok = 0;
      let failed = 0;
      for (const row of parsed) {
        try {
          await axios.post(getApiUrl('expertise'), row, {
            headers: { Authorization: `Bearer ${token}` }
          });
          ok++;
        } catch {
          failed++;
        }
      }

      if (ok > 0) showSuccess('Upload Complete', `${ok} expertise record(s) created`);
      if (failed > 0) showError('Partial Upload', `${failed} record(s) failed`);
      fetchExpertise();
      fetchCategories();
    } catch (err) {
      showError('Upload Failed', err.message || 'Could not upload expertise file');
    } finally {
      e.target.value = '';
    }
  };

  const downloadExpertiseTemplate = () => {
    const headers = ['Name*', 'Category (optional)', 'Description (optional)', 'Is Active (optional)'];
    const sample = ['Ceramic Coating', 'Detailing', 'Expert in long-life coating application', 'true'];
    const csv = [headers, sample]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', 'expertise-upload-template.csv');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const toggleExpertiseStatus = async (expertiseItem) => {
    const nextActive = !isExpertiseActive(expertiseItem);

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.put(getApiUrl(`expertise/${expertiseItem.id}`), {
        is_active: nextActive
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        showSuccess(
          nextActive ? 'Expertise Activated' : 'Expertise Deactivated',
          `"${expertiseItem.name}" is now ${nextActive ? 'active' : 'inactive'}. Turn off "Active Only" to view inactive records.`
        );
        fetchExpertise();
      }
    } catch (err) {
      console.error('Error updating expertise status:', err);
      showError('Update Failed', err.response?.data?.message || 'Failed to update expertise status');
    }
  };

  // Filter expertise based on search term
  const filteredExpertise = expertise.filter(exp =>
    exp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    exp.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    exp.category?.toLowerCase().includes(searchTerm.toLowerCase())
  );
  useLiveRefresh(fetchExpertise);


  if (loading) {
    return (
      <CrmSkeleton name="tier1-expertise" loading layout="tier1-table-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <>
      <style>{`
        .expertise-scrollbar-hidden::-webkit-scrollbar {
          display: none;
        }
        @media (max-width: 768px) {
          .expertise-page-header {
            padding: 10px 12px !important;
          }
        }
      `}</style>
    <div
      className="expertise-scrollbar-hidden"
      style={{
      fontFamily: "'Inter', 'SF Pro Display', -apple-system, sans-serif",
      backgroundColor: COLORS.background,
      minHeight: "100vh",
      padding: "1rem",
      ...hideScrollbarStyle
    }}>
      {/* Header - Compact Container */}
      <div
        className="expertise-page-header page-header-row"
        style={{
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
              Define skills and expertise to assign to staff members
            </p>
          </div>
        </div>

        <button
          onClick={() => openModal()}
          style={{
            background: COLORS.primary,
            color: COLORS.background,
            border: "none",
            borderRadius: "6px",
            padding: "6px 12px",
            fontSize: "0.85rem",
            fontWeight: "600",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "4px",
            transition: "all 0.2s ease",
            whiteSpace: "nowrap"
          }}
          onMouseEnter={(e) => {
            e.target.style.background = COLORS.primaryHover;
          }}
          onMouseLeave={(e) => {
            e.target.style.background = COLORS.primary;
          }}
        >
          <FiPlus size={16} />
          Add Expertise
        </button>
      </div>

      {/* Filters - Compact Container */}
      <div
        className="expertise-scrollbar-hidden"
        style={{
        background: COLORS.background,
        border: `1px solid ${COLORS.borders}`,
        borderRadius: "8px",
        padding: "10px",
        marginBottom: "14px",
        ...hideScrollbarStyle
      }}>
        <div className={TIER1_STATS_GRID} style={{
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
            <div style={{ position: "relative" }}>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, description, or category..."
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
      <div
        className="expertise-scrollbar-hidden"
        style={{
        background: COLORS.background,
        borderRadius: '8px',
        border: `1px solid ${COLORS.borders}`,
        padding: '8px',
        ...hideScrollbarStyle
      }}>
        <div className={TIER1_TABLE_SCROLL} style={{ overflowX: 'auto', ...hideScrollbarStyle }}>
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
                <th style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  fontWeight: '600',
                  color: COLORS.textSecondary
                }}>Name</th>
                <th style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  fontWeight: '600',
                  color: COLORS.textSecondary
                }}>Category</th>
                <th style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  fontWeight: '600',
                  color: COLORS.textSecondary
                }}>Description</th>
                <th style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  fontWeight: '600',
                  color: COLORS.textSecondary
                }}>Status</th>
                <th style={{
                  textAlign: 'right',
                  padding: '10px 12px',
                  fontWeight: '600',
                  color: COLORS.textSecondary
                }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredExpertise.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{
                    padding: '20px',
                    textAlign: 'center',
                    color: COLORS.textSecondary,
                    fontSize: '0.85rem'
                  }}>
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
                    <tr key={exp.id} style={{
                      borderBottom: `1px solid ${COLORS.borders}`,
                      height: '48px'
                    }}>
                      <td style={{
                        padding: '10px 12px',
                        fontWeight: 600,
                        color: COLORS.textPrimary
                      }}>{exp.name}</td>
                      <td style={{
                        padding: '10px 12px',
                        color: COLORS.textSecondary
                      }}>{exp.category || '-'}</td>
                      <td style={{
                        padding: '10px 12px',
                        color: COLORS.textSecondary,
                        maxWidth: '200px'
                      }}>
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
                        <div style={{
                          display: 'flex',
                          gap: '6px',
                          justifyContent: 'flex-end',
                          flexWrap: 'wrap'
                        }}>
                          <button
                            onClick={() => openViewStaffModal(exp)}
                            style={{
                              padding: '4px 8px',
                              borderRadius: '6px',
                              border: 'none',
                              background: COLORS.buttonLight,
                              color: COLORS.primary,
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              transition: 'background 0.2s',
                              whiteSpace: 'nowrap'
                            }}
                            onMouseEnter={(e) => e.target.style.background = COLORS.buttonLightHover}
                            onMouseLeave={(e) => e.target.style.background = COLORS.buttonLight}
                          >
                            View Staff
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleExpertiseStatus(exp)}
                            style={{
                              padding: '6px',
                              borderRadius: '6px',
                              border: `1px solid ${COLORS.borders}`,
                              background: COLORS.background,
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            title={isExpertiseActive(exp) ? 'Deactivate' : 'Activate'}
                            aria-label={isExpertiseActive(exp) ? 'Deactivate expertise' : 'Activate expertise'}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.borderColor = COLORS.primary;
                              e.currentTarget.style.background = COLORS.buttonLight;
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.borderColor = COLORS.borders;
                              e.currentTarget.style.background = COLORS.background;
                            }}
                          >
                            {isExpertiseActive(exp) ? (
                              <FiMinusCircle size={14} color="#92400E" />
                            ) : (
                              <FiCheckCircle size={14} color="#15803D" />
                            )}
                          </button>
                          <button
                            onClick={() => openModal(exp)}
                            style={{
                              padding: '4px 6px',
                              borderRadius: '6px',
                              border: `1px solid ${COLORS.primary}`,
                              background: COLORS.background,
                              color: COLORS.primary,
                              cursor: 'pointer',
                              transition: 'all 0.2s',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                            onMouseEnter={(e) => {
                              e.target.style.background = COLORS.primary;
                              e.target.style.color = COLORS.background;
                            }}
                            onMouseLeave={(e) => {
                              e.target.style.background = COLORS.background;
                              e.target.style.color = COLORS.primary;
                            }}
                          >
                            <FiEdit size={12} />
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

      {/* Expertise Modal */}
      {showModal && (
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
          <div className="crm-modal-panel expertise-scrollbar-hidden" style={{ width: "100%", maxWidth: "480px", maxHeight: "90vh", ...hideScrollbarStyle }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiAward size={18} />
                <h2>{editingExpertise ? 'Edit Expertise' : 'Add New Expertise'}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>

            <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
            {!editingExpertise && (
              <div style={{ display: "flex", gap: "8px", marginBottom: "1rem" }}>
                <button
                  type="button"
                  onClick={() => setExpertiseModalTab("manual")}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: `1px solid ${COLORS.borders}`,
                    background: expertiseModalTab === "manual" ? COLORS.primary : COLORS.background,
                    color: expertiseModalTab === "manual" ? "#fff" : COLORS.textPrimary,
                    fontSize: "0.8rem",
                    fontWeight: "600",
                    cursor: "pointer"
                  }}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setExpertiseModalTab("upload")}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: `1px solid ${COLORS.borders}`,
                    background: expertiseModalTab === "upload" ? COLORS.primary : COLORS.background,
                    color: expertiseModalTab === "upload" ? "#fff" : COLORS.textPrimary,
                    fontSize: "0.8rem",
                    fontWeight: "600",
                    cursor: "pointer"
                  }}
                >
                  Upload
                </button>
              </div>
            )}

            {editingExpertise || expertiseModalTab === "manual" ? (
            <form id="expertise-form" onSubmit={handleSubmit}>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.8rem",
                  fontWeight: "600",
                  color: COLORS.textPrimary,
                  marginBottom: "4px"
                }}>
                  Expertise Name *
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder="e.g., Window Tinting, Ceramic Coating Expert"
                  style={{
                    width: "100%",
                    padding: "8px",
                    border: `1px solid ${COLORS.borders}`,
                    borderRadius: "6px",
                    fontSize: "0.8rem",
                    boxSizing: "border-box"
                  }}
                  required
                />
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.8rem",
                  fontWeight: "600",
                  color: COLORS.textPrimary,
                  marginBottom: "4px"
                }}>
                  Category
                </label>
                <input
                  type="text"
                  name="category"
                  value={formData.category}
                  onChange={handleInputChange}
                  placeholder="e.g., Detailing, Electronics, Maintenance"
                  style={{
                    width: "100%",
                    padding: "8px",
                    border: `1px solid ${COLORS.borders}`,
                    borderRadius: "6px",
                    fontSize: "0.8rem",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.8rem",
                  fontWeight: "600",
                  color: COLORS.textPrimary,
                  marginBottom: "4px"
                }}>
                  Description
                </label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  placeholder="Describe this expertise in detail..."
                  rows="3"
                  style={{
                    width: "100%",
                    padding: "8px",
                    border: `1px solid ${COLORS.borders}`,
                    borderRadius: "6px",
                    fontSize: "0.8rem",
                    resize: "vertical",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  cursor: "pointer"
                }}>
                  <input
                    type="checkbox"
                    name="is_active"
                    checked={formData.is_active}
                    onChange={handleInputChange}
                    style={{ margin: 0, accentColor: COLORS.primary }}
                  />
                  <span style={{
                    fontSize: "0.8rem",
                    fontWeight: "600",
                    color: COLORS.textPrimary
                  }}>
                    Active (available for assignment)
                  </span>
                </label>
              </div>
            </form>
            ) : (
              <div>
                <input
                  ref={expertiseUploadInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleBulkExpertiseUpload}
                  style={{ display: "none" }}
                />
                <div style={{ padding: "12px", border: `1px dashed ${COLORS.borders}`, borderRadius: "8px", background: COLORS.lightSurface }}>
                  <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                    <button
                      type="button"
                      onClick={downloadExpertiseTemplate}
                      style={{ flex: 1, padding: "8px", borderRadius: "6px", border: `1px solid ${COLORS.primary}`, background: COLORS.background, color: COLORS.primary, fontWeight: "600", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                    >
                      <FiDownload size={14} /> Download Template
                    </button>
                    <button
                      type="button"
                      onClick={() => expertiseUploadInputRef.current?.click()}
                      style={{ flex: 1, padding: "8px", borderRadius: "6px", border: "none", background: COLORS.primary, color: "#fff", fontWeight: "600", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px" }}
                    >
                      <FiUpload size={14} /> Upload File
                    </button>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: COLORS.textSecondary }}>
                    <strong>Required:</strong> Name<br />
                    <strong>Optional:</strong> Category, Description, Is Active
                  </div>
                </div>
              </div>
            )}
            </div>

            {(editingExpertise || expertiseModalTab === "manual") && (
              <div className="crm-modal-footer">
                <button type="button" className="crm-modal-btn crm-modal-btn-cancel" onClick={closeModal}>
                  Cancel
                </button>
                <button type="submit" form="expertise-form" className="crm-modal-btn crm-modal-btn-primary">
                  {editingExpertise ? 'Update Expertise' : 'Create Expertise'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* View/Manage Staff Modal - Split View (same as Tier 2) + Search */}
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
                      {selectedExpertiseForView.description || 'No description'}
                    </p>
                  </div>
                </div>
                <button type="button" className="crm-modal-close" onClick={closeViewStaffModal} aria-label="Close">
                  <FiX />
                </button>
              </div>

              <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
              <div className={`tier1-edit-customer-grid ${TIER1_TWO_COL_GRID}`} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', minHeight: '360px' }}>
                {/* Left - Add Staff + Search */}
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
                                onChange={() => {}}
                                style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#3b82f6' }}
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
                          if (selectedStaffIds.length > 0) e.target.style.background = '#0284c7';
                        }}
                        onMouseLeave={(e) => {
                          if (selectedStaffIds.length > 0) e.target.style.background = '#0ea5e9';
                        }}
                      >
                        <FiPlus size={18} />
                        Add Selected ({selectedStaffIds.length})
                      </button>
                    </div>
                  )}
                </div>

                {/* Right - Assigned Staff */}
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
    </div>
    </>
  );
}