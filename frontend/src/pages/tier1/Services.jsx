import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { useAuth } from "../../contexts/AuthContext";
import {
  FiPlus,
  FiEdit,
  FiSearch,
  FiFilter,
  FiRefreshCw,
  FiSettings,
  FiClock,
  FiDollarSign,
  FiMapPin,
  FiTag,
  FiCheck,
  FiX,
  FiSave,
  FiAlertTriangle,
  FiUpload,
  FiDownload,
  FiChevronLeft,
  FiChevronRight,
  FiEye,
  FiCheckCircle,
  FiMinusCircle
} from "react-icons/fi";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL, TIER1_PAGE_HEADER } from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function Services() {
  const { user } = useAuth();
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const isFranchise = user?.isFranchiseStaff || false;
  const [services, setServices] = useState([]);
  const [locations, setLocations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [viewingService, setViewingService] = useState(null);
  const [editingService, setEditingService] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [showActiveOnly, setShowActiveOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "danger"
  });

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    category: "",
    base_price: "",
    duration_minutes: "",
    location_id: "",
    is_active: true,
    image_required: false,
    steps: []
  });

  // Steps management
  const [currentStep, setCurrentStep] = useState("");
  const [currentStepExpertise, setCurrentStepExpertise] = useState("");
  const [currentStepType, setCurrentStepType] = useState("work");
  const [servicesModalTab, setServicesModalTab] = useState("manual");
  const [expertiseList, setExpertiseList] = useState([]);
  const servicesUploadInputRef = useRef(null);

  // Premium Color Palette
  const PRIMARY = "#FF7A00";
  const PRIMARY_HOVER = "#E56B00";
  const TEXT_DARK = "#1A1A1A";
  const TEXT_MUTED = "#4B4B4B";
  const ICON_DARK = "#2E2E2E";
  const SURFACE_LIGHT = "#F9F9F9";
  const BACKGROUND_WHITE = "#FFFFFF";
  const BORDER_LIGHT = "#E5E5E5";
  const BORDER_HOVER = "#D0D0D0";
  const DELETE_COLOR = "#FF5757";
  const DELETE_HOVER = "#E04A4A";
  const SUCCESS_GREEN = "#10B981";

  // Premium Compact Styles
  const cardBase = {
    background: BACKGROUND_WHITE,
    borderRadius: "10px",
    border: `1px solid ${BORDER_LIGHT}`,
    padding: "14px",
    transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
    cursor: "default",
    boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
  };

  const cardHoverStyle = {
    transform: "translateY(-2px)",
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.06)",
    borderColor: PRIMARY,
  };

  const cardLeaveStyle = {
    transform: "translateY(0)",
    boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
    borderColor: BORDER_LIGHT,
  };

  const primaryButtonStyle = {
    background: PRIMARY,
    color: BACKGROUND_WHITE,
    border: "none",
    borderRadius: "6px",
    padding: "8px 14px",
    fontSize: "0.8rem",
    fontWeight: "600",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    cursor: "pointer",
    transition: "all 0.2s ease",
  };

  const primaryButtonHover = {
    background: PRIMARY_HOVER,
    transform: "translateY(-1px)",
  };

  const primaryButtonLeave = {
    background: PRIMARY,
    transform: "translateY(0)",
  };

  const outlineButtonStyle = {
    background: BACKGROUND_WHITE,
    color: PRIMARY,
    border: `1px solid ${PRIMARY}`,
    borderRadius: "6px",
    padding: "8px 14px",
    fontSize: "0.8rem",
    fontWeight: "600",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    cursor: "pointer",
    transition: "all 0.2s ease",
  };

  const outlineButtonHover = {
    background: PRIMARY,
    color: BACKGROUND_WHITE,
  };

  const outlineButtonLeave = {
    background: BACKGROUND_WHITE,
    color: PRIMARY,
  };

  const deleteButtonStyle = {
    background: BACKGROUND_WHITE,
    color: DELETE_COLOR,
    border: `1px solid ${DELETE_COLOR}`,
    borderRadius: "4px",
    padding: "6px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const deleteButtonHover = {
    background: DELETE_COLOR,
    color: BACKGROUND_WHITE,
  };

  const deleteButtonLeave = {
    background: BACKGROUND_WHITE,
    color: DELETE_COLOR,
  };

  const editButtonStyle = {
    background: BACKGROUND_WHITE,
    color: PRIMARY,
    border: `1px solid ${PRIMARY}`,
    borderRadius: "4px",
    padding: "6px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const editButtonHover = {
    background: PRIMARY,
    color: BACKGROUND_WHITE,
  };

  const editButtonLeave = {
    background: BACKGROUND_WHITE,
    color: PRIMARY,
  };

  const iconActionButtonStyle = {
    background: BACKGROUND_WHITE,
    color: TEXT_DARK,
    border: `1px solid ${BORDER_LIGHT}`,
    borderRadius: "4px",
    padding: "6px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const iconActionButtonHover = {
    background: SURFACE_LIGHT,
    borderColor: PRIMARY,
    color: PRIMARY,
  };

  const iconActionButtonLeave = {
    background: BACKGROUND_WHITE,
    borderColor: BORDER_LIGHT,
    color: TEXT_DARK,
  };

  const inputStyle = {
    width: "100%",
    padding: "8px",
    border: `1px solid ${BORDER_LIGHT}`,
    borderRadius: "6px",
    fontSize: "0.8rem",
    background: BACKGROUND_WHITE,
    boxSizing: "border-box",
    transition: "all 0.2s ease",
    color: TEXT_DARK,
  };

  const inputHoverStyle = {
    borderColor: BORDER_HOVER,
  };

  const inputFocusStyle = {
    borderColor: PRIMARY,
    boxShadow: `0 0 0 3px rgba(255, 122, 0, 0.1)`,
  };

  const fetchServices = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();

      if (selectedCategory) params.append('category', selectedCategory);
      if (selectedLocation) params.append('location_id', selectedLocation);
      if (showActiveOnly) params.append('active_only', 'true');

      const response = await axios.get(getApiUrl(`services?${params}`), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const servicesWithNormalizedSteps = response.data.services.map(service => ({
          ...service,
          steps: Array.isArray(service.steps) ? service.steps.map(step => ({
            id: step.id,
            name: step.step_name || step.name,
            expertise_id: step.expertise_id,
            step_type: step.step_type || 'work',
            step_order: step.step_order
          })) : []
        }));
        setServices(servicesWithNormalizedSteps);
      }
    } catch (err) {
      console.error('Error fetching services:', err);
      setError(err.response?.data?.message || 'Failed to fetch services');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedLocation, showActiveOnly]);

  useEffect(() => {
    fetchServices();
    fetchLocations();
    fetchCategories();
    fetchExpertise();
  }, [fetchServices]);

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('locations'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setLocations(response.data.locations || []);
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
    }
  };

  const fetchCategories = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('services/categories/list'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setCategories(response.data.categories || []);
      }
    } catch (err) {
      console.error('Error fetching categories:', err);
    }
  };

  const fetchExpertise = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('expertise'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setExpertiseList(response.data.expertise || []);
      }
    } catch (err) {
      console.error('Error fetching expertise:', err);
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
      base_price: "",
      duration_minutes: "",
      location_id: "",
      is_active: true,
      image_required: false,
      steps: []
    });
    setCurrentStep("");
    setCurrentStepExpertise("");
    setCurrentStepType("work");
    setEditingService(null);
  };

  const openModal = (service = null) => {
    if (service) {
      setServicesModalTab("manual");
      setEditingService(service);

      let normalizedSteps = [];

      if (service.steps && Array.isArray(service.steps)) {
        normalizedSteps = service.steps.map((step) => ({
          name: step.name || step.step_name || '',
          expertise_id: step.expertise_id || null,
          step_type: step.step_type || 'work'
        }));
      }

      setFormData({
        name: service.name,
        description: service.description || "",
        category: service.category || "",
        base_price: service.base_price || "",
        duration_minutes: service.duration_minutes || "",
        location_id: service.location_id || "",
        is_active: service.is_active,
        image_required: service.image_required === true,
        steps: normalizedSteps
      });
    } else {
      setServicesModalTab("manual");
      setFormData({
        name: "",
        description: "",
        category: "",
        base_price: "",
        duration_minutes: "",
        location_id: "",
        is_active: true,
        image_required: false,
        steps: []
      });
      setCurrentStep("");
      setCurrentStepExpertise("");
      setCurrentStepType("work");
      setEditingService(null);
    }
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    resetForm();
  };

  const handleAddStep = () => {
    if (!currentStep.trim()) {
      showWarning("Validation Error", "Step name cannot be empty");
      return;
    }

    if (formData.steps.some(step => step.name === currentStep.trim())) {
      showWarning("Validation Error", "This step already exists");
      return;
    }

    const newStep = {
      name: currentStep.trim(),
      expertise_id: currentStepExpertise || null,
      step_type: currentStepType || 'work'
    };

    setFormData(prev => ({
      ...prev,
      steps: [...prev.steps, newStep]
    }));
    setCurrentStep("");
    setCurrentStepExpertise("");
    setCurrentStepType("work");
  };

  const handleRemoveStep = (index) => {
    setFormData(prev => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== index)
    }));
  };

  const handleMoveStep = (index, direction) => {
    const newSteps = [...formData.steps];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    if (targetIndex < 0 || targetIndex >= newSteps.length) return;

    [newSteps[index], newSteps[targetIndex]] = [newSteps[targetIndex], newSteps[index]];

    setFormData(prev => ({
      ...prev,
      steps: newSteps
    }));
  };

  const handleUpdateStepExpertise = (index, expertiseId) => {
    const newSteps = [...formData.steps];
    newSteps[index] = {
      ...newSteps[index],
      expertise_id: expertiseId || null
    };

    setFormData(prev => ({
      ...prev,
      steps: newSteps
    }));
  };

  const handleUpdateStepType = (index, stepType) => {
    const newSteps = [...formData.steps];
    newSteps[index] = {
      ...newSteps[index],
      step_type: stepType || 'work'
    };

    setFormData(prev => ({
      ...prev,
      steps: newSteps
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name || !formData.category) {
      showWarning("Validation Error", "Name and category are required");
      return;
    }

    if (!formData.duration_minutes) {
      showWarning("Validation Error", "Duration is required");
      return;
    }

    if (formData.steps.length === 0) {
      showWarning("Validation Error", "Please add at least one workflow step");
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const url = editingService
        ? getApiUrl(`services/${editingService.id}`)
        : getApiUrl('services');

      const method = editingService ? 'put' : 'post';

      const submitData = {
        ...formData,
        location_id: formData.location_id === "" ? null : formData.location_id,
        base_price: formData.base_price === "" ? 0 : formData.base_price,
        duration_minutes: formData.duration_minutes
      };

      const response = await axios[method](url, submitData, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        showSuccess(
          editingService ? 'Service Updated' : 'Service Created',
          editingService ? 'Service has been updated successfully!' : 'Service has been created successfully!'
        );
        fetchServices();
        fetchCategories();
        closeModal();
      }
    } catch (err) {
      console.error('Error saving service:', err);
      showError(
        'Save Failed',
        err.response?.data?.message || 'Failed to save service'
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
    const priceIdx = headers.findIndex((h) => h.includes('base_price') || h.includes('base price') || h.includes('price'));
    const durationIdx = headers.findIndex((h) => h.includes('duration'));
    const locationIdx = headers.findIndex((h) => h.includes('location_id') || h.includes('location id'));
    const activeIdx = headers.findIndex((h) => h.includes('active'));
    const stepsIdx = headers.findIndex((h) => h.includes('steps'));

    if (nameIdx === -1 || categoryIdx === -1) throw new Error('CSV must contain "Name" and "Category" columns');

    const parsed = [];
    for (let i = 1; i < lines.length; i++) {
      const row = parseLine(lines[i]);
      const name = row[nameIdx] || '';
      const category = row[categoryIdx] || '';
      if (!name || !category) continue;

      const activeRaw = activeIdx >= 0 ? String(row[activeIdx] || '').toLowerCase() : '';
      const stepsRaw = stepsIdx >= 0 ? String(row[stepsIdx] || '').trim() : '';
      const dynamicSteps = stepsRaw
        ? stepsRaw.split(/[|;]/).map((s) => s.trim()).filter(Boolean).map((s) => ({ name: s, expertise_id: null, step_type: 'work' }))
        : [];

      parsed.push({
        name,
        category,
        description: descriptionIdx >= 0 ? (row[descriptionIdx] || '') : '',
        base_price: priceIdx >= 0 && row[priceIdx] !== '' ? (parseFloat(row[priceIdx]) || 0) : 0,
        duration_minutes: durationIdx >= 0 && row[durationIdx] !== '' ? (parseInt(row[durationIdx], 10) || null) : null,
        location_id: locationIdx >= 0 && row[locationIdx] !== '' ? row[locationIdx] : null,
        is_active: activeIdx >= 0 ? (activeRaw === 'true' || activeRaw === 'yes' || activeRaw === '1') : true,
        steps: dynamicSteps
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

  const handleBulkServicesUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const fileName = file.name.toLowerCase();
      let parsed = [];
      if (fileName.endsWith('.csv')) parsed = parseCsvRows(await file.text());
      else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) parsed = await parseExcelRows(file);
      else throw new Error('Please upload CSV or Excel (.csv, .xlsx, .xls)');

      if (parsed.length === 0) {
        showWarning('No Data', 'No valid service rows found in file');
        return;
      }

      const token = localStorage.getItem('accessToken');
      let ok = 0;
      let failed = 0;
      for (const row of parsed) {
        try {
          await axios.post(getApiUrl('services'), row, {
            headers: { Authorization: `Bearer ${token}` }
          });
          ok++;
        } catch {
          failed++;
        }
      }

      if (ok > 0) showSuccess('Upload Complete', `${ok} service record(s) created`);
      if (failed > 0) showError('Partial Upload', `${failed} record(s) failed`);
      fetchServices();
      fetchCategories();
    } catch (err) {
      showError('Upload Failed', err.message || 'Could not upload services file');
    } finally {
      e.target.value = '';
    }
  };

  const downloadServicesTemplate = () => {
    const headers = ['Name*', 'Category*', 'Description (optional)', 'Base Price (optional)', 'Duration Minutes*', 'Location ID (optional)', 'Is Active (optional)', 'Steps (optional)'];
    const sample = ['Premium Wash', 'Wash', 'Exterior + interior premium wash', '899', '90', '', 'true', 'Foam wash|Interior vacuum|Final inspection'];
    const csv = [headers, sample]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', 'services-upload-template.csv');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const toggleServiceStatus = async (service) => {
    try {
      const token = localStorage.getItem('accessToken');
      const newStatus = !service.is_active;
      const response = await axios.put(getApiUrl(`services/${service.id}`), {
        is_active: newStatus
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        fetchServices();
        showSuccess(
          'Success',
          `Service ${newStatus ? 'activated' : 'deactivated'} successfully`
        );
      }
    } catch (err) {
      console.error('Error updating service status:', err);
      showError('Update Failed', err.response?.data?.message || 'Failed to update service status');
    }
  };

  const filteredServices = useMemo(
    () =>
      services.filter(
        (service) =>
          service.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          service.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          service.category?.toLowerCase().includes(searchTerm.toLowerCase())
      ),
    [services, searchTerm]
  );

  const totalFiltered = filteredServices.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize) || 1);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, selectedLocation, showActiveOnly]);

  useEffect(() => {
    setCurrentPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const paginatedServices = filteredServices.slice(pageStart, pageStart + pageSize);
  const rangeEnd = totalFiltered === 0 ? 0 : Math.min(pageStart + pageSize, totalFiltered);
  useLiveRefresh(fetchServices);


  if (loading) {
    return (
      <CrmSkeleton name="tier1-services" loading layout="tier1-table-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div style={{
      background: BACKGROUND_WHITE,
      minHeight: "100vh",
      padding: "12px",
      fontFamily: "system-ui, sans-serif",
      maxWidth: "100%",
      overflowX: "hidden"
    }}>
      <style>
        {`
        *::-webkit-scrollbar{width:0;height:0}
        @keyframes fadeInUp{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes cardFadeUp {from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; }}
        @keyframes fadeIn {from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); }}
        `}
      </style>

      {/* Premium Compact Header */}
      <div
        className={TIER1_PAGE_HEADER}
        style={{
          ...cardBase,
          marginBottom: "12px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 14px",
          animation: "fadeInUp 0.6s ease both"
        }}
        onMouseEnter={(e) => {
          Object.assign(e.currentTarget.style, cardHoverStyle);
        }}
        onMouseLeave={(e) => {
          Object.assign(e.currentTarget.style, cardLeaveStyle);
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div>
            <h1 className="crm-page-header__title">
              Services Management
            </h1>
            <p className="crm-page-header__subtitle">
              Manage your company's service offerings
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <button
            style={{
              background: BACKGROUND_WHITE,
              color: PRIMARY,
              border: `1px solid ${PRIMARY}`,
              borderRadius: "6px",
              padding: "6px",
              display: "flex",
              alignItems: "center",
              cursor: "pointer",
              width: "32px",
              height: "32px",
              justifyContent: "center",
              transition: "all 0.2s ease",
            }}
            onClick={fetchServices}
            disabled={loading}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = PRIMARY;
              e.currentTarget.style.color = BACKGROUND_WHITE;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = BACKGROUND_WHITE;
              e.currentTarget.style.color = PRIMARY;
            }}
          >
            <FiRefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            style={primaryButtonStyle}
            onClick={() => openModal()}
            onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
            onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}
          >
            <FiPlus size={12} /> Add Service
          </button>
        </div>
      </div>

      {/* Ultra Compact Filters */}
      <div style={{
        ...cardBase,
        marginBottom: "12px",
        display: "flex",
        gap: "10px",
        alignItems: "center",
        flexWrap: "wrap",
        padding: "10px 12px",
        animation: "fadeInUp 0.6s ease 0.1s both"
      }}
        onMouseEnter={(e) => {
          Object.assign(e.currentTarget.style, cardHoverStyle);
        }}
        onMouseLeave={(e) => {
          Object.assign(e.currentTarget.style, cardLeaveStyle);
        }}
      >
        <div style={{ position: "relative", flex: "1", minWidth: "180px" }}>
          <FiSearch style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: TEXT_MUTED }} size={14} />
          <input
            type="text"
            style={{
              ...inputStyle,
              paddingLeft: "32px",
              background: SURFACE_LIGHT
            }}
            placeholder="Search services..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onMouseEnter={(e) => {
              Object.assign(e.currentTarget.style, inputHoverStyle);
            }}
            onMouseLeave={(e) => {
              Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
            }}
            onFocus={(e) => {
              Object.assign(e.currentTarget.style, inputFocusStyle);
            }}
            onBlur={(e) => {
              Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
            }}
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm("")} style={{
              position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)",
              background: "none", border: "none", color: TEXT_MUTED, cursor: "pointer"
            }}>
              <FiX size={14} />
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <FiFilter style={{ color: TEXT_MUTED }} size={14} />
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            style={inputStyle}
            onMouseEnter={(e) => {
              Object.assign(e.currentTarget.style, inputHoverStyle);
            }}
            onMouseLeave={(e) => {
              Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
            }}
            onFocus={(e) => {
              Object.assign(e.currentTarget.style, inputFocusStyle);
            }}
            onBlur={(e) => {
              Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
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

        {!isFranchise && (
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <FiMapPin style={{ color: TEXT_MUTED }} size={14} />
          <select
            value={selectedLocation}
            onChange={(e) => setSelectedLocation(e.target.value)}
            style={inputStyle}
            onMouseEnter={(e) => {
              Object.assign(e.currentTarget.style, inputHoverStyle);
            }}
            onMouseLeave={(e) => {
              Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
            }}
            onFocus={(e) => {
              Object.assign(e.currentTarget.style, inputFocusStyle);
            }}
            onBlur={(e) => {
              Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
            }}
          >
            <option value="">All Locations</option>
            <option value="null">Company-wide</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <input
            type="checkbox"
            id="activeOnly"
            checked={showActiveOnly}
            onChange={(e) => setShowActiveOnly(e.target.checked)}
            style={{ margin: 0, accentColor: SUCCESS_GREEN }}
          />
          <label htmlFor="activeOnly" style={{
            fontSize: "0.8rem",
            fontWeight: "600",
            color: TEXT_DARK,
            cursor: "pointer"
          }}>
            Active Only
          </label>
        </div>
      </div>

      {/* Services table */}
      <div
        style={{
          ...cardBase,
          padding: 0,
          overflow: "hidden",
          animation: "fadeInUp 0.6s ease 0.15s both",
        }}
        onMouseEnter={(e) => Object.assign(e.currentTarget.style, cardHoverStyle)}
        onMouseLeave={(e) => Object.assign(e.currentTarget.style, { ...cardLeaveStyle, padding: 0 })}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            padding: "12px 14px",
            borderBottom: `1px solid ${BORDER_LIGHT}`,
            background: SURFACE_LIGHT,
          }}
        >
          <span style={{ fontSize: "0.8rem", fontWeight: "700", color: TEXT_DARK }}>
            Total: {totalFiltered} {totalFiltered === 1 ? "Service" : "Services"}
          </span>
        </div>

        {totalFiltered === 0 ? (
          <div style={{ padding: "28px 16px", textAlign: "center" }}>
            <FiSettings style={{ marginBottom: "8px", color: TEXT_MUTED, fontSize: "1.5rem" }} />
            <h3 style={{ margin: "0 0 8px 0", fontSize: "0.9rem", color: TEXT_DARK }}>
              {searchTerm ? "No services found" : "No services yet"}
            </h3>
            <p style={{ margin: "0 0 12px 0", fontSize: "0.8rem", color: TEXT_MUTED }}>
              {searchTerm ? "Try adjusting your search criteria" : "Create your first service to get started"}
            </p>
            {!searchTerm && (
              <button
                style={primaryButtonStyle}
                onClick={() => openModal()}
                onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
                onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}
              >
                <FiPlus size={12} /> Create First Service
              </button>
            )}
          </div>
        ) : (
          <>
            <div className={TIER1_TABLE_SCROLL}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: "720px",
                }}
              >
                <thead>
                  <tr style={{ background: BACKGROUND_WHITE }}>
                    <th
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        color: TEXT_MUTED,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        borderBottom: `1px solid ${BORDER_LIGHT}`,
                      }}
                    >
                      Service
                    </th>
                    <th
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        color: TEXT_MUTED,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        borderBottom: `1px solid ${BORDER_LIGHT}`,
                      }}
                    >
                      Category
                    </th>
                    {!isFranchise && (
                      <th
                        style={{
                          textAlign: "left",
                          padding: "10px 12px",
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          color: TEXT_MUTED,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                        }}
                      >
                        Location
                      </th>
                    )}
                    <th
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        color: TEXT_MUTED,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        borderBottom: `1px solid ${BORDER_LIGHT}`,
                      }}
                    >
                      Description
                    </th>
                    <th
                      style={{
                        textAlign: "right",
                        padding: "10px 12px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        color: TEXT_MUTED,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        borderBottom: `1px solid ${BORDER_LIGHT}`,
                      }}
                    >
                      Price
                    </th>
                    <th
                      style={{
                        textAlign: "right",
                        padding: "10px 12px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        color: TEXT_MUTED,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        borderBottom: `1px solid ${BORDER_LIGHT}`,
                      }}
                    >
                      Duration
                    </th>
                    <th
                      style={{
                        textAlign: "right",
                        padding: "10px 12px",
                        fontSize: "0.7rem",
                        fontWeight: "700",
                        color: TEXT_MUTED,
                        textTransform: "uppercase",
                        letterSpacing: "0.04em",
                        borderBottom: `1px solid ${BORDER_LIGHT}`,
                      }}
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedServices.map((service) => (
                    <tr
                      key={service.id}
                      style={{
                        transition: "background 0.15s ease",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = SURFACE_LIGHT;
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = BACKGROUND_WHITE;
                      }}
                    >
                      <td
                        style={{
                          padding: "10px 12px",
                          fontSize: "0.8rem",
                          fontWeight: "600",
                          color: TEXT_DARK,
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span>{service.name}</span>
                          <span
                            style={{
                              padding: "2px 6px",
                              borderRadius: "4px",
                              background: service.is_active ? "#ECFDF5" : "#FEF2F2",
                              color: service.is_active ? "#059669" : "#DC2626",
                              fontWeight: "600",
                              fontSize: "0.65rem",
                              border: `1px solid ${service.is_active ? "#D1FAE5" : "#FEE2E2"}`,
                            }}
                          >
                            {service.is_active ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          fontSize: "0.8rem",
                          color: TEXT_MUTED,
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                        }}
                      >
                        {service.category || "—"}
                      </td>
                      {!isFranchise && (
                        <td
                          style={{
                            padding: "10px 12px",
                            fontSize: "0.75rem",
                            color: TEXT_MUTED,
                            borderBottom: `1px solid ${BORDER_LIGHT}`,
                            verticalAlign: "middle",
                            maxWidth: "140px",
                          }}
                        >
                          {service.location_name || service.locations?.name || "—"}
                        </td>
                      )}
                      <td
                        style={{
                          padding: "10px 12px",
                          fontSize: "0.8rem",
                          color: TEXT_MUTED,
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                          maxWidth: "280px",
                        }}
                      >
                        <span
                          style={{
                            display: "block",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={service.description || ""}
                        >
                          {service.description?.trim() ? service.description : "—"}
                        </span>
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          fontSize: "0.8rem",
                          fontWeight: "700",
                          color: TEXT_DARK,
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {service.base_price != null && service.base_price !== ""
                          ? formatMoney(service.base_price)
                          : "N/A"}
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          fontSize: "0.8rem",
                          fontWeight: "600",
                          color: TEXT_DARK,
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {service.duration_minutes != null ? `${service.duration_minutes}m` : "—"}
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <div style={{ display: "inline-flex", gap: "6px", justifyContent: "flex-end", alignItems: "center" }}>
                          <button
                            type="button"
                            onClick={() => toggleServiceStatus(service)}
                            style={iconActionButtonStyle}
                            onMouseEnter={(e) => Object.assign(e.currentTarget.style, iconActionButtonHover)}
                            onMouseLeave={(e) => Object.assign(e.currentTarget.style, iconActionButtonLeave)}
                            title={service.is_active ? "Deactivate" : "Activate"}
                            aria-label={service.is_active ? "Deactivate service" : "Activate service"}
                          >
                            {service.is_active ? (
                              <FiMinusCircle size={14} color="#92400E" />
                            ) : (
                              <FiCheckCircle size={14} color="#15803D" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewingService(service)}
                            style={editButtonStyle}
                            onMouseEnter={(e) => Object.assign(e.currentTarget.style, editButtonHover)}
                            onMouseLeave={(e) => Object.assign(e.currentTarget.style, editButtonLeave)}
                            title="View details"
                            aria-label="View service details"
                          >
                            <FiEye size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openModal(service)}
                            style={editButtonStyle}
                            onMouseEnter={(e) => Object.assign(e.currentTarget.style, editButtonHover)}
                            onMouseLeave={(e) => Object.assign(e.currentTarget.style, editButtonLeave)}
                            title="Edit"
                            aria-label="Edit service"
                          >
                            <FiEdit size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "12px 14px",
                borderTop: `1px solid ${BORDER_LIGHT}`,
                background: SURFACE_LIGHT,
              }}
            >
              <span style={{ fontSize: "0.75rem", color: TEXT_MUTED, fontWeight: "600" }}>
                {totalFiltered === 0
                  ? "0 of 0"
                  : `${pageStart + 1}–${rangeEnd} of ${totalFiltered}`}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "32px",
                    height: "32px",
                    borderRadius: "6px",
                    border: `1px solid ${BORDER_LIGHT}`,
                    background: BACKGROUND_WHITE,
                    color: safePage <= 1 ? TEXT_MUTED : TEXT_DARK,
                    cursor: safePage <= 1 ? "not-allowed" : "pointer",
                    opacity: safePage <= 1 ? 0.5 : 1,
                  }}
                  aria-label="Previous page"
                >
                  <FiChevronLeft size={18} />
                </button>
                <span style={{ fontSize: "0.75rem", fontWeight: "600", color: TEXT_DARK, minWidth: "72px", textAlign: "center" }}>
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "32px",
                    height: "32px",
                    borderRadius: "6px",
                    border: `1px solid ${BORDER_LIGHT}`,
                    background: BACKGROUND_WHITE,
                    color: safePage >= totalPages ? TEXT_MUTED : TEXT_DARK,
                    cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                    opacity: safePage >= totalPages ? 0.5 : 1,
                  }}
                  aria-label="Next page"
                >
                  <FiChevronRight size={18} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* View details (read-only) */}
      {viewingService && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 99999,
            padding: "12px",
          }}
          onClick={() => setViewingService(null)}
        >
          <div
            style={{
              ...cardBase,
              width: "100%",
              maxWidth: "min(96vw, 560px)",
              maxHeight: "90vh",
              overflow: "auto",
              boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
              animation: "fadeInUp 0.3s ease both",
              padding: 0,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <span className="crm-modal-header-icon"><FiEye size={14} /></span>
                <h2>Service details</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => setViewingService(null)}
                aria-label="Close"
              >
                <FiX />
              </button>
            </div>
            <div style={{ padding: "14px", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Name</div>
                <div style={{ fontSize: "0.95rem", fontWeight: "600", color: TEXT_DARK }}>{viewingService.name}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Category</div>
                  <div style={{ fontSize: "0.85rem", color: TEXT_DARK }}>{viewingService.category || "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Status</div>
                  <div style={{ fontSize: "0.85rem", fontWeight: "600", color: viewingService.is_active ? "#059669" : "#DC2626" }}>
                    {viewingService.is_active ? "Active" : "Inactive"}
                  </div>
                </div>
              </div>
              {!isFranchise && (
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Location</div>
                  <div style={{ fontSize: "0.85rem", color: TEXT_DARK }}>{viewingService.location_name || "—"}</div>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Price</div>
                  <div style={{ fontSize: "0.85rem", fontWeight: "600", color: TEXT_DARK }}>
                    {viewingService.base_price != null && viewingService.base_price !== ""
                      ? formatMoney(viewingService.base_price)
                      : "N/A"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Duration</div>
                  <div style={{ fontSize: "0.85rem", color: TEXT_DARK }}>
                    {viewingService.duration_minutes != null ? `${viewingService.duration_minutes} minutes` : "—"}
                  </div>
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Description</div>
                <div style={{ fontSize: "0.85rem", color: TEXT_DARK, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                  {viewingService.description?.trim() ? viewingService.description : "—"}
                </div>
              </div>
              {Array.isArray(viewingService.steps) && viewingService.steps.length > 0 && (
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "8px" }}>Workflow steps</div>
                  <ol style={{ margin: 0, paddingLeft: "18px", fontSize: "0.8rem", color: TEXT_DARK, lineHeight: 1.6 }}>
                    {viewingService.steps.map((step, idx) => {
                      const label = step.name || step.step_name || String(step);
                      const expId = step.expertise_id;
                      const expName = expId ? expertiseList.find((e) => String(e.id) === String(expId))?.name : null;
                      const st = step.step_type || "work";
                      return (
                        <li key={step.id ?? idx}>
                          <span>{label}</span>
                          <span style={{ color: TEXT_MUTED, fontSize: "0.72rem", marginLeft: "6px" }}>
                            ({st}{expName ? ` · ${expName}` : ""})
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              <div className="crm-modal-footer" style={{ paddingTop: "8px" }}>
                <button
                  type="button"
                  onClick={() => setViewingService(null)}
                  style={primaryButtonStyle}
                  onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
                  onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Premium Modal */}
      {showModal && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: "rgba(0,0,0,0.5)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 99999,
          padding: "12px"
        }} onClick={closeModal}>
          <div style={{
            ...cardBase,
            width: "100%",
            maxWidth: "min(96vw, 1040px)",
            maxHeight: "90vh",
            overflow: "auto",
            boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
            animation: "fadeInUp 0.3s ease both",
            padding: 0
          }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <span className="crm-modal-header-icon"><FiSettings size={14} /></span>
                <h2>{editingService ? 'Edit Service' : 'Add New Service'}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>

            {!editingService && (
              <div style={{ display: "flex", gap: "8px", padding: "10px 14px", borderBottom: `1px solid ${BORDER_LIGHT}` }}>
                <button
                  type="button"
                  onClick={() => setServicesModalTab("manual")}
                  style={{
                    flex: 1,
                    padding: "8px",
                    borderRadius: "6px",
                    border: `1px solid ${BORDER_LIGHT}`,
                    background: servicesModalTab === "manual" ? PRIMARY : BACKGROUND_WHITE,
                    color: servicesModalTab === "manual" ? BACKGROUND_WHITE : TEXT_DARK,
                    fontWeight: "600",
                    cursor: "pointer"
                  }}
                >
                  Manual
                </button>
                <button
                  type="button"
                  onClick={() => setServicesModalTab("upload")}
                  style={{
                    flex: 1,
                    padding: "8px",
                    borderRadius: "6px",
                    border: `1px solid ${BORDER_LIGHT}`,
                    background: servicesModalTab === "upload" ? PRIMARY : BACKGROUND_WHITE,
                    color: servicesModalTab === "upload" ? BACKGROUND_WHITE : TEXT_DARK,
                    fontWeight: "600",
                    cursor: "pointer"
                  }}
                >
                  Upload
                </button>
              </div>
            )}

            {editingService || servicesModalTab === "manual" ? (
            <form onSubmit={handleSubmit} style={{ padding: "14px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                <div>
                  <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                    Service Name *
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="e.g., Basic Car Wash"
                    style={inputStyle}
                    required
                    onMouseEnter={(e) => {
                      Object.assign(e.currentTarget.style, inputHoverStyle);
                    }}
                    onMouseLeave={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
                    }}
                    onFocus={(e) => {
                      Object.assign(e.currentTarget.style, inputFocusStyle);
                    }}
                    onBlur={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                    Category *
                  </label>
                  <input
                    type="text"
                    name="category"
                    value={formData.category}
                    onChange={handleInputChange}
                    placeholder="e.g., Wash, Detailing, Maintenance"
                    style={inputStyle}
                    required
                    onMouseEnter={(e) => {
                      Object.assign(e.currentTarget.style, inputHoverStyle);
                    }}
                    onMouseLeave={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
                    }}
                    onFocus={(e) => {
                      Object.assign(e.currentTarget.style, inputFocusStyle);
                    }}
                    onBlur={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: "10px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                  Description
                </label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  placeholder="Describe the service in detail..."
                  rows="2"
                  style={{ ...inputStyle, resize: "vertical" }}
                  onMouseEnter={(e) => {
                    Object.assign(e.currentTarget.style, inputHoverStyle);
                  }}
                  onMouseLeave={(e) => {
                    Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
                  }}
                  onFocus={(e) => {
                    Object.assign(e.currentTarget.style, inputFocusStyle);
                  }}
                  onBlur={(e) => {
                    Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
                  }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                <div>
                  <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                    {`Base Price (${getCurrSym()}) - Optional`}
                  </label>
                  <input
                    type="number"
                    name="base_price"
                    value={formData.base_price}
                    onChange={handleInputChange}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    style={inputStyle}
                    onMouseEnter={(e) => {
                      Object.assign(e.currentTarget.style, inputHoverStyle);
                    }}
                    onMouseLeave={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
                    }}
                    onFocus={(e) => {
                      Object.assign(e.currentTarget.style, inputFocusStyle);
                    }}
                    onBlur={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                    Duration (minutes) *
                  </label>
                  <input
                    type="number"
                    name="duration_minutes"
                    value={formData.duration_minutes}
                    onChange={handleInputChange}
                    placeholder="60"
                    min="1"
                    required
                    style={inputStyle}
                    onMouseEnter={(e) => {
                      Object.assign(e.currentTarget.style, inputHoverStyle);
                    }}
                    onMouseLeave={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
                    }}
                    onFocus={(e) => {
                      Object.assign(e.currentTarget.style, inputFocusStyle);
                    }}
                    onBlur={(e) => {
                      Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: "10px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                  Location (Optional)
                </label>
                <select
                  name="location_id"
                  value={formData.location_id}
                  onChange={handleInputChange}
                  style={inputStyle}
                  onMouseEnter={(e) => {
                    Object.assign(e.currentTarget.style, inputHoverStyle);
                  }}
                  onMouseLeave={(e) => {
                    Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT });
                  }}
                  onFocus={(e) => {
                    Object.assign(e.currentTarget.style, inputFocusStyle);
                  }}
                  onBlur={(e) => {
                    Object.assign(e.currentTarget.style, { borderColor: BORDER_LIGHT, boxShadow: "none" });
                  }}
                >
                  <option value="">Company-wide (All Locations)</option>
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Workflow Steps */}
              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "500", color: TEXT_DARK }}>
                  Workflow Steps *
                </label>

                <div
                  style={{
                    marginBottom: "10px",
                    padding: "10px",
                    borderRadius: "6px",
                    border: `1px dashed ${PRIMARY}`,
                    background: "rgba(255, 122, 0, 0.06)",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.03)",
                  }}
                >
                  <div
                    style={{
                      fontSize: "0.65rem",
                      fontWeight: "700",
                      color: TEXT_MUTED,
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      marginBottom: "8px",
                    }}
                  >
                    Add new step
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1.2fr 1fr auto", gap: "6px", alignItems: "stretch" }}>
                    <input
                      type="text"
                      value={currentStep}
                      onChange={(e) => setCurrentStep(e.target.value)}
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddStep();
                        }
                      }}
                      placeholder="e.g., RECEIVED, INSPECTION, QC"
                      style={{ ...inputStyle, background: BACKGROUND_WHITE }}
                    />
                    <select
                      value={currentStepType}
                      onChange={(e) => setCurrentStepType(e.target.value)}
                      style={{ ...inputStyle, background: BACKGROUND_WHITE }}
                    >
                      <option value="pre-job">Pre-Job</option>
                      <option value="work">Work</option>
                      <option value="recheck">Recheck</option>
                      <option value="reimage">Re-Image</option>
                    </select>
                    <select
                      value={currentStepExpertise}
                      onChange={(e) => setCurrentStepExpertise(e.target.value)}
                      style={{ ...inputStyle, background: BACKGROUND_WHITE }}
                    >
                      <option value="">No Expertise</option>
                      {expertiseList.filter(exp => exp.is_active).map((expertise) => (
                        <option key={expertise.id} value={expertise.id}>
                          {expertise.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddStep}
                      style={{
                        background: PRIMARY,
                        color: BACKGROUND_WHITE,
                        border: "none",
                        borderRadius: "6px",
                        padding: "8px",
                        fontSize: "0.8rem",
                        fontWeight: "600",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        transition: "all 0.2s",
                        whiteSpace: "nowrap",
                        alignSelf: "stretch",
                        minHeight: "36px",
                      }}
                      onMouseEnter={(e) => e.target.style.background = PRIMARY_HOVER}
                      onMouseLeave={(e) => e.target.style.background = PRIMARY}
                      title="Add step"
                      aria-label="Add step to workflow"
                    >
                      <FiPlus size={14} />
                    </button>
                  </div>
                </div>

                {/* Steps List */}
                {formData.steps.length > 0 && (
                  <div style={{
                    border: `1px solid ${BORDER_LIGHT}`,
                    borderRadius: "6px",
                    padding: "10px",
                    maxHeight: "200px",
                    overflowY: "auto"
                  }}>
                    {formData.steps.map((step, index) => (
                      <div key={index} style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "6px",
                        padding: "8px",
                        background: index % 2 === 0 ? SURFACE_LIGHT : BACKGROUND_WHITE,
                        borderRadius: "4px",
                        marginBottom: "6px",
                        border: `1px solid ${BORDER_LIGHT}`
                      }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <span style={{
                            background: "#E0F2FE",
                            color: "#0369A1",
                            padding: "2px 6px",
                            borderRadius: "4px",
                            fontSize: "0.7rem",
                            fontWeight: "600",
                            minWidth: "24px",
                            textAlign: "center"
                          }}>
                            {index + 1}
                          </span>
                          <span style={{
                            flex: 1,
                            fontSize: "0.8rem",
                            color: TEXT_DARK,
                            fontWeight: "500"
                          }}>
                            {step.name || step}
                          </span>
                          <span style={{
                            background:
                              step.step_type === 'pre-job' ? '#DBEAFE' :
                                step.step_type === 'work' ? '#DCFCE7' :
                                  step.step_type === 'recheck' ? '#FEF3C7' :
                                    step.step_type === 'reimage' ? '#FCE7F3' : '#E5E7EB',
                            color:
                              step.step_type === 'pre-job' ? '#1E40AF' :
                                step.step_type === 'work' ? '#166534' :
                                  step.step_type === 'recheck' ? '#92400E' :
                                    step.step_type === 'reimage' ? '#9F1239' : TEXT_DARK,
                            padding: "2px 6px",
                            borderRadius: "4px",
                            fontSize: "0.65rem",
                            fontWeight: "600",
                            textTransform: "uppercase",
                            whiteSpace: "nowrap"
                          }}>
                            {step.step_type === 'pre-job' ? 'Pre-Job' :
                              step.step_type === 'work' ? 'Work' :
                                step.step_type === 'recheck' ? 'Recheck' :
                                  step.step_type === 'reimage' ? 'Re-Image' : 'Work'}
                          </span>
                          <div style={{ display: "flex", gap: "4px" }}>
                            <button
                              type="button"
                              onClick={() => handleMoveStep(index, 'up')}
                              disabled={index === 0}
                              style={{
                                background: index === 0 ? SURFACE_LIGHT : PRIMARY,
                                color: index === 0 ? TEXT_MUTED : BACKGROUND_WHITE,
                                border: "none",
                                borderRadius: "4px",
                                padding: "4px 6px",
                                cursor: index === 0 ? "not-allowed" : "pointer",
                                fontSize: "0.7rem"
                              }}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStep(index, 'down')}
                              disabled={index === formData.steps.length - 1}
                              style={{
                                background: index === formData.steps.length - 1 ? SURFACE_LIGHT : PRIMARY,
                                color: index === formData.steps.length - 1 ? TEXT_MUTED : BACKGROUND_WHITE,
                                border: "none",
                                borderRadius: "4px",
                                padding: "4px 6px",
                                cursor: index === formData.steps.length - 1 ? "not-allowed" : "pointer",
                                fontSize: "0.7rem"
                              }}
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStep(index)}
                              style={deleteButtonStyle}
                              onMouseEnter={(e) => Object.assign(e.currentTarget.style, deleteButtonHover)}
                              onMouseLeave={(e) => Object.assign(e.currentTarget.style, deleteButtonLeave)}
                            >
                              <FiX size={10} />
                            </button>
                          </div>
                        </div>

                        {/* Step Type and Expertise Selectors */}
                        <div style={{ paddingLeft: "28px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                            <label style={{ fontSize: "0.65rem", color: TEXT_MUTED, fontWeight: "600" }}>
                              Step Type:
                            </label>
                            <select
                              value={step.step_type || "work"}
                              onChange={(e) => handleUpdateStepType(index, e.target.value)}
                              style={{ ...inputStyle, padding: "6px", fontSize: "0.7rem" }}
                            >
                              <option value="pre-job">Pre-Job</option>
                              <option value="work">Work</option>
                              <option value="recheck">Recheck</option>
                              <option value="reimage">Re-Image</option>
                            </select>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                            <label style={{ fontSize: "0.65rem", color: TEXT_MUTED, fontWeight: "600" }}>
                              Required Expertise:
                            </label>
                            <select
                              value={step.expertise_id || ""}
                              onChange={(e) => handleUpdateStepExpertise(index, e.target.value)}
                              style={{ ...inputStyle, padding: "6px", fontSize: "0.7rem" }}
                            >
                              <option value="">No Expertise Required</option>
                              {expertiseList.filter(exp => exp.is_active).map((expertise) => (
                                <option key={expertise.id} value={expertise.id}>
                                  {expertise.name} {expertise.category ? `(${expertise.category})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {formData.steps.length === 0 && (
                  <div style={{
                    textAlign: "center",
                    padding: "14px",
                    color: TEXT_MUTED,
                    fontSize: "0.8rem",
                    border: `1px dashed ${BORDER_LIGHT}`,
                    borderRadius: "6px"
                  }}>
                    <FiAlertTriangle size={16} style={{ marginBottom: "6px", margin: "0 auto" }} />
                    <p style={{ margin: 0 }}>No workflow steps added yet</p>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: "14px" }}>
                <label style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  cursor: "pointer"
                }}>
                  <input
                    type="checkbox"
                    name="image_required"
                    checked={formData.image_required}
                    onChange={handleInputChange}
                    style={{ margin: 0, accentColor: PRIMARY }}
                  />
                  <span style={{
                    fontSize: "0.8rem",
                    fontWeight: "600",
                    color: TEXT_DARK
                  }}>
                    Image upload required for jobs using this service
                  </span>
                </label>
                <p style={{ margin: "4px 0 0", fontSize: "0.72rem", color: TEXT_MUTED, lineHeight: 1.4 }}>
                  When enabled, jobs that include this service must upload receiving, inspection, and pickup images before completing those steps.
                </p>
              </div>

              <div style={{ marginBottom: "14px" }}>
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
                    style={{ margin: 0, accentColor: SUCCESS_GREEN }}
                  />
                  <span style={{
                    fontSize: "0.8rem",
                    fontWeight: "600",
                    color: TEXT_DARK
                  }}>
                    Active (available for booking)
                  </span>
                </label>
              </div>

              <div className="crm-modal-footer" style={{ marginTop: "14px", gap: "10px" }}>
                <button
                  type="button"
                  onClick={closeModal}
                  style={{
                    background: BACKGROUND_WHITE,
                    border: `1px solid ${BORDER_LIGHT}`,
                    borderRadius: "6px",
                    padding: "8px 14px",
                    fontSize: "0.8rem",
                    fontWeight: "500",
                    color: TEXT_DARK,
                    cursor: "pointer",
                    transition: "all 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.target.style.borderColor = TEXT_MUTED;
                    e.target.style.background = SURFACE_LIGHT;
                  }}
                  onMouseLeave={(e) => {
                    e.target.style.borderColor = BORDER_LIGHT;
                    e.target.style.background = BACKGROUND_WHITE;
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    ...primaryButtonStyle,
                    opacity: loading ? 0.6 : 1,
                    pointerEvents: loading ? 'none' : 'auto'
                  }}
                  onMouseEnter={(e) => {
                    if (!loading) Object.assign(e.currentTarget.style, primaryButtonHover);
                  }}
                  onMouseLeave={(e) => {
                    if (!loading) Object.assign(e.currentTarget.style, primaryButtonLeave);
                  }}
                >
                  {loading ? <FiRefreshCw className="animate-spin" size={14} /> : <FiSave size={14} />}
                  {loading ? "Saving..." : (editingService ? 'Update Service' : 'Create Service')}
                </button>
              </div>
            </form>
            ) : (
              <div style={{ padding: "14px" }}>
                <input
                  ref={servicesUploadInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleBulkServicesUpload}
                  style={{ display: "none" }}
                />
                <div style={{ border: `1px dashed ${BORDER_LIGHT}`, borderRadius: "8px", padding: "12px", background: SURFACE_LIGHT }}>
                  <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                    <button
                      type="button"
                      onClick={downloadServicesTemplate}
                      style={{ ...outlineButtonStyle, flex: 1, justifyContent: "center" }}
                      onMouseEnter={(e) => Object.assign(e.currentTarget.style, outlineButtonHover)}
                      onMouseLeave={(e) => Object.assign(e.currentTarget.style, outlineButtonLeave)}
                    >
                      <FiDownload size={12} /> Download Template
                    </button>
                    <button
                      type="button"
                      onClick={() => servicesUploadInputRef.current?.click()}
                      style={{ ...primaryButtonStyle, flex: 1, justifyContent: "center" }}
                      onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
                      onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}
                    >
                      <FiUpload size={12} /> Upload File
                    </button>
                  </div>
                  <div style={{ fontSize: "0.75rem", color: TEXT_MUTED, lineHeight: 1.4 }}>
                    <strong>Required:</strong> Name, Category, Duration Minutes<br />
                    <strong>Optional:</strong> Description, Base Price, Location ID, Is Active, Steps
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={() => setConfirmationModal({ ...confirmationModal, isOpen: false })}
        onConfirm={confirmationModal.onConfirm}
        title={confirmationModal.title}
        message={confirmationModal.message}
        type={confirmationModal.type}
      />
    </div>
  );
}