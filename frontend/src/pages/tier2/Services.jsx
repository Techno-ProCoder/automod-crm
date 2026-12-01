import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiPlus,
  FiEdit,

  FiSearch,
  FiFilter,
  FiRefreshCw,
  FiSettings,
  FiX,
  FiSave,
  FiAlertTriangle,
  FiChevronLeft,
  FiChevronRight,
  FiEye,
  FiCheckCircle,
  FiMinusCircle
} from "react-icons/fi";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useAuth } from "../../contexts/AuthContext";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  TIER1_PAGE_INNER,
  TIER1_TABLE_SCROLL,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_SEARCH_FIELD,
} from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const PRIMARY = "#FF7A00";
const BORDER_LIGHT = "#e2e8f0";
const BACKGROUND_WHITE = "#ffffff";
const TEXT_DARK = "#0f172a";
const SURFACE_LIGHT = "#f8fafc";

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
  const editButtonHover = { background: PRIMARY, color: BACKGROUND_WHITE, border: `1px solid ${PRIMARY}` };
  const editButtonLeave = { background: BACKGROUND_WHITE, color: PRIMARY, border: `1px solid ${PRIMARY}` };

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
    border: `1px solid ${BORDER_LIGHT}`,
    color: TEXT_DARK,
  };

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  const closeConfirmation = () => {
    setConfirmationModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = async () => {
    if (confirmationModal.onConfirm) {
      await confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  // Form state
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    category: "",
    base_price: "",
    duration_minutes: "",
    location_id: "",
    is_active: true,
    image_required: false
  });

  const fetchServices = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const params = new URLSearchParams();

      if (selectedCategory) params.append('category', selectedCategory);
      if (selectedLocation) params.append('location_id', selectedLocation);
      if (showActiveOnly) params.append('active_only', 'true');

      const response = await axios.get(`${API_URL}/tier2/services?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        // Steps now come from service_steps table as normalized data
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
  }, [fetchServices]);

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier2/locations`, {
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
      const response = await axios.get(`${API_URL}/tier2/services/categories/list`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setCategories(response.data.categories || []);
      }
    } catch (err) {
      console.error('Error fetching categories:', err);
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
      image_required: false
    });
    setEditingService(null);
  };

  const openModal = (service = null) => {
    if (service) {
      setEditingService(service);
      setFormData({
        name: service.name,
        description: service.description || "",
        category: service.category || "",
        base_price: service.base_price || "",
        duration_minutes: service.duration_minutes || "",
        location_id: service.location_id || "",
        is_active: service.is_active,
        image_required: service.image_required === true
      });
    } else {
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

    if (!formData.name || !formData.category) {
      showWarning("Validation Error", "Name and category are required");
      return;
    }

    if (!formData.duration_minutes) {
      showWarning("Validation Error", "Duration is required");
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const url = editingService
        ? `${API_URL}/tier2/services/${editingService.id}`
        : `${API_URL}/tier2/services`;

      const method = editingService ? 'put' : 'post';

      // Prepare data for submission, handling empty location_id and base_price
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
        fetchCategories(); // Refresh categories in case new one was added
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



  const toggleServiceStatus = async (service) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.put(`${API_URL}/tier2/services/${service.id}`, {
        is_active: !service.is_active
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        fetchServices();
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
      <CrmSkeleton name="tier2-services" loading layout="tier2-table-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div className={TIER1_PAGE_INNER} style={{
      fontFamily: "'Inter', 'SF Pro Display', -apple-system, sans-serif",
      backgroundColor: "#f8fafc",
      minHeight: "100vh",
      padding: "1.5rem"
    }}>
      {/* Header */}
      <div className={TIER1_PAGE_HEADER} style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: "2rem",
        flexWrap: "wrap",
        gap: "1rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div style={{
            background: "linear-gradient(135deg, #FF7A00 0%, #E56B00 100%)",
            borderRadius: "12px",
            padding: "0.75rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}>
            <FiSettings size={24} color="white" />
          </div>
          <div>
            <h1 className="crm-page-header__title">
              Services Management
            </h1>
            <p className="crm-page-header__subtitle">
              Manage your company's service offerings
            </p>
          </div>
        </div>

        <div className={TIER1_PAGE_ACTIONS}>
        <button
          onClick={() => openModal()}
          style={{
            background: "linear-gradient(135deg, #FF7A00 0%, #E56B00 100%)",
            color: "white",
            border: "none",
            borderRadius: "12px",
            padding: "0.75rem 1.5rem",
            fontSize: "1rem",
            fontWeight: "600",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            boxShadow: "0 4px 12px rgba(0, 170, 255, 0.3)",
            transition: "all 0.3s ease"
          }}
          onMouseEnter={(e) => {
            e.target.style.transform = "translateY(-2px)";
            e.target.style.boxShadow = "0 8px 25px rgba(0, 170, 255, 0.4)";
          }}
          onMouseLeave={(e) => {
            e.target.style.transform = "translateY(0)";
            e.target.style.boxShadow = "0 4px 12px rgba(0, 170, 255, 0.3)";
          }}
        >
          <FiPlus size={20} />
          Add Service
        </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{
        background: "white",
        borderRadius: "16px",
        padding: "1.5rem",
        marginBottom: "2rem",
        boxShadow: "0 4px 12px rgba(0, 0, 0, 0.05)",
        border: "1px solid #e2e8f0"
      }}>
        <div className="tier1-card-grid" style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1rem",
          alignItems: "end"
        }}>
          <div>
            <label style={{
              display: "block",
              fontSize: "0.875rem",
              fontWeight: "600",
              color: "#374151",
              marginBottom: "0.5rem"
            }}>
              Search Services
            </label>
            <div className={TIER1_SEARCH_FIELD} style={{ position: "relative" }}>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name, description, or category..."
                style={{
                  width: "100%",
                  padding: "0.75rem 3rem 0.75rem 0.75rem",
                  border: "1px solid #d1d5db",
                  borderRadius: "8px",
                  fontSize: "0.875rem",
                  boxSizing: "border-box"
                }}
              />
              <FiSearch style={{
                position: "absolute",
                right: "0.75rem",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#9ca3af"
              }} />
            </div>
          </div>

          <div>
            <label style={{
              display: "block",
              fontSize: "0.875rem",
              fontWeight: "600",
              color: "#374151",
              marginBottom: "0.5rem"
            }}>
              Category
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                width: "100%",
                padding: "0.75rem",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                fontSize: "0.875rem",
                background: "white",
                boxSizing: "border-box"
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
          <div>
            <label style={{
              display: "block",
              fontSize: "0.875rem",
              fontWeight: "600",
              color: "#374151",
              marginBottom: "0.5rem"
            }}>
              Location
            </label>
            <select
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              style={{
                width: "100%",
                padding: "0.75rem",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                fontSize: "0.875rem",
                background: "white",
                boxSizing: "border-box"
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

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <input
              type="checkbox"
              id="activeOnly"
              checked={showActiveOnly}
              onChange={(e) => setShowActiveOnly(e.target.checked)}
              style={{ margin: 0 }}
            />
            <label htmlFor="activeOnly" style={{
              fontSize: "0.875rem",
              fontWeight: "600",
              color: "#374151",
              cursor: "pointer"
            }}>
              Active Only
            </label>
          </div>

          <button
            onClick={fetchServices}
            style={{
              background: "#10b981",
              color: "white",
              border: "none",
              borderRadius: "8px",
              padding: "0.75rem 1rem",
              fontSize: "0.875rem",
              fontWeight: "600",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              transition: "background-color 0.2s"
            }}
            onMouseEnter={(e) => e.target.style.background = "#059669"}
            onMouseLeave={(e) => e.target.style.background = "#10b981"}
          >
            <FiRefreshCw size={16} />
            Refresh
          </button>
        </div>
      </div>

      {/* Services table */}
      <div
        style={{
          background: "white",
          borderRadius: "16px",
          border: "1px solid #e2e8f0",
          boxShadow: "0 4px 12px rgba(0, 0, 0, 0.05)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            padding: "1rem 1.25rem",
            borderBottom: "1px solid #e2e8f0",
            background: "#f8fafc",
          }}
        >
          <span style={{ fontSize: "0.875rem", fontWeight: "700", color: "#1e293b" }}>
            Total: {totalFiltered} {totalFiltered === 1 ? "Service" : "Services"}
          </span>
        </div>

        {totalFiltered === 0 ? (
          <div style={{ textAlign: "center", padding: "3rem", color: "#64748b" }}>
            <FiSettings size={48} style={{ marginBottom: "1rem", opacity: 0.5 }} />
            <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "1.125rem", fontWeight: "600" }}>
              No services found
            </h3>
            <p style={{ margin: 0, fontSize: "0.875rem" }}>
              {searchTerm || selectedCategory || selectedLocation
                ? "Try adjusting your filters or search terms"
                : "Create your first service to get started"}
            </p>
          </div>
        ) : (
          <>
            <div className={TIER1_TABLE_SCROLL} style={{ WebkitOverflowScrolling: "touch" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "720px" }}>
                <thead>
                  <tr>
                    {[
                      "Service",
                      "Category",
                      ...(!isFranchise ? ["Location"] : []),
                      "Description",
                      "Price",
                      "Duration",
                      "Actions",
                    ].map((label) => (
                      <th
                        key={label}
                        style={{
                          textAlign: label === "Price" || label === "Duration" || label === "Actions" ? "right" : "left",
                          padding: "12px 16px",
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          color: "#64748b",
                          textTransform: "uppercase",
                          letterSpacing: "0.05em",
                          borderBottom: "1px solid #e2e8f0",
                          background: "#fff",
                        }}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginatedServices.map((service) => (
                    <tr
                      key={service.id}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "#f8fafc";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "#fff";
                      }}
                    >
                      <td
                        style={{
                          padding: "12px 16px",
                          fontSize: "0.875rem",
                          fontWeight: "600",
                          color: "#1e293b",
                          borderBottom: "1px solid #e2e8f0",
                          verticalAlign: "middle",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span>{service.name}</span>
                          {!service.is_active && (
                            <span
                              style={{
                                background: "#fef3c7",
                                color: "#92400e",
                                padding: "2px 8px",
                                borderRadius: "4px",
                                fontSize: "0.7rem",
                                fontWeight: "600",
                              }}
                            >
                              Inactive
                            </span>
                          )}
                        </div>
                      </td>
                      <td
                        style={{
                          padding: "12px 16px",
                          fontSize: "0.875rem",
                          color: "#64748b",
                          borderBottom: "1px solid #e2e8f0",
                          verticalAlign: "middle",
                        }}
                      >
                        {service.category || "—"}
                      </td>
                      {!isFranchise && (
                        <td
                          style={{
                            padding: "12px 16px",
                            fontSize: "0.8125rem",
                            color: "#64748b",
                            borderBottom: "1px solid #e2e8f0",
                            verticalAlign: "middle",
                            maxWidth: "140px",
                          }}
                        >
                          {service.location_name || "—"}
                        </td>
                      )}
                      <td
                        style={{
                          padding: "12px 16px",
                          fontSize: "0.875rem",
                          color: "#64748b",
                          borderBottom: "1px solid #e2e8f0",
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
                          padding: "12px 16px",
                          fontSize: "0.875rem",
                          fontWeight: "700",
                          color: "#1e293b",
                          borderBottom: "1px solid #e2e8f0",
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
                          padding: "12px 16px",
                          fontSize: "0.875rem",
                          fontWeight: "600",
                          color: "#1e293b",
                          borderBottom: "1px solid #e2e8f0",
                          verticalAlign: "middle",
                          textAlign: "right",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {service.duration_minutes != null ? `${service.duration_minutes}m` : "—"}
                      </td>
                      <td
                        style={{
                          padding: "12px 16px",
                          borderBottom: "1px solid #e2e8f0",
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
                padding: "12px 16px",
                borderTop: "1px solid #e2e8f0",
                background: "#f8fafc",
              }}
            >
              <span style={{ fontSize: "0.8125rem", color: "#64748b", fontWeight: "600" }}>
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
                    width: "36px",
                    height: "36px",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                    background: "#fff",
                    color: "#1e293b",
                    cursor: safePage <= 1 ? "not-allowed" : "pointer",
                    opacity: safePage <= 1 ? 0.45 : 1,
                  }}
                  aria-label="Previous page"
                >
                  <FiChevronLeft size={20} />
                </button>
                <span
                  style={{
                    fontSize: "0.8125rem",
                    fontWeight: "600",
                    color: "#1e293b",
                    minWidth: "88px",
                    textAlign: "center",
                  }}
                >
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
                    width: "36px",
                    height: "36px",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                    background: "#fff",
                    color: "#1e293b",
                    cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                    opacity: safePage >= totalPages ? 0.45 : 1,
                  }}
                  aria-label="Next page"
                >
                  <FiChevronRight size={20} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* View details */}
      {viewingService && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1001,
            padding: "1rem",
          }}
          onClick={() => setViewingService(null)}
        >
          <div
            style={{
              background: "white",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "min(96vw, 560px)",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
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
            <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Name</div>
                <div style={{ fontSize: "1rem", fontWeight: "600", color: "#1e293b" }}>{viewingService.name}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Category</div>
                  <div style={{ fontSize: "0.875rem", color: "#334155" }}>{viewingService.category || "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Status</div>
                  <div style={{ fontSize: "0.875rem", fontWeight: "600", color: viewingService.is_active ? "#166534" : "#92400e" }}>
                    {viewingService.is_active ? "Active" : "Inactive"}
                  </div>
                </div>
              </div>
              {!isFranchise && (
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Location</div>
                  <div style={{ fontSize: "0.875rem", color: "#334155" }}>{viewingService.location_name || "—"}</div>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Price</div>
                  <div style={{ fontSize: "0.875rem", fontWeight: "600", color: "#1e293b" }}>
                    {viewingService.base_price != null && viewingService.base_price !== ""
                      ? formatMoney(viewingService.base_price)
                      : "N/A"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Duration</div>
                  <div style={{ fontSize: "0.875rem", color: "#334155" }}>
                    {viewingService.duration_minutes != null ? `${viewingService.duration_minutes} minutes` : "—"}
                  </div>
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.35rem" }}>Description</div>
                <div style={{ fontSize: "0.875rem", color: "#334155", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>
                  {viewingService.description?.trim() ? viewingService.description : "—"}
                </div>
              </div>
              {Array.isArray(viewingService.steps) && viewingService.steps.length > 0 && (
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: "700", color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "0.5rem" }}>Workflow steps</div>
                  <ol style={{ margin: 0, paddingLeft: "1.25rem", fontSize: "0.8125rem", color: "#334155", lineHeight: 1.65 }}>
                    {viewingService.steps.map((step, idx) => {
                      const label = step.name || step.step_name || String(step);
                      const st = step.step_type || "work";
                      return (
                        <li key={step.id ?? idx}>
                          {label}{" "}
                          <span style={{ color: "#94a3b8", fontSize: "0.75rem" }}>({st})</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}
              <div className="crm-modal-footer" style={{ paddingTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setViewingService(null)}
                  style={{
                    padding: "0.65rem 1.25rem",
                    border: "none",
                    borderRadius: "8px",
                    background: "#FF7A00",
                    color: "white",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    cursor: "pointer",
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Service Modal */}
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
          <div style={{
            background: "white",
            borderRadius: "16px",
            padding: "2rem",
            width: "100%",
            maxWidth: "min(96vw, 1040px)",
            maxHeight: "90vh",
            overflowY: "auto",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)"
          }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingService ? 'Edit Service' : 'Add New Service'}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>

            {/* Service Form */}
            <form onSubmit={handleSubmit}>
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "1rem",
                marginBottom: "1rem"
              }}>
                <div>
                  <label style={{
                    display: "block",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    color: "#374151",
                    marginBottom: "0.5rem"
                  }}>
                    Service Name *
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="e.g., Basic Car Wash"
                    style={{
                      width: "100%",
                      padding: "0.75rem",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px",
                      fontSize: "0.875rem",
                      boxSizing: "border-box"
                    }}
                    required
                  />
                </div>

                <div>
                  <label style={{
                    display: "block",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    color: "#374151",
                    marginBottom: "0.5rem"
                  }}>
                    Category *
                  </label>
                  <input
                    type="text"
                    name="category"
                    value={formData.category}
                    onChange={handleInputChange}
                    placeholder="e.g., Wash, Detailing, Maintenance"
                    style={{
                      width: "100%",
                      padding: "0.75rem",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px",
                      fontSize: "0.875rem",
                      boxSizing: "border-box"
                    }}
                    required
                  />
                </div>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "600",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Description
                </label>
                <textarea
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  placeholder="Describe the service in detail..."
                  rows="3"
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    fontSize: "0.875rem",
                    resize: "vertical",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "1rem",
                marginBottom: "1rem"
              }}>
                <div>
                  <label style={{
                    display: "block",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    color: "#374151",
                    marginBottom: "0.5rem"
                  }}>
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
                    style={{
                      width: "100%",
                      padding: "0.75rem",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px",
                      fontSize: "0.875rem",
                      boxSizing: "border-box"
                    }}
                  />
                </div>

                <div>
                  <label style={{
                    display: "block",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    color: "#374151",
                    marginBottom: "0.5rem"
                  }}>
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
                    style={{
                      width: "100%",
                      padding: "0.75rem",
                      border: "1px solid #d1d5db",
                      borderRadius: "8px",
                      fontSize: "0.875rem",
                      boxSizing: "border-box"
                    }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "600",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Location (Optional)
                </label>
                <select
                  name="location_id"
                  value={formData.location_id}
                  onChange={handleInputChange}
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    fontSize: "0.875rem",
                    background: "white",
                    boxSizing: "border-box"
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

              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  cursor: "pointer"
                }}>
                  <input
                    type="checkbox"
                    name="image_required"
                    checked={formData.image_required}
                    onChange={handleInputChange}
                    style={{ margin: 0 }}
                  />
                  <span style={{
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    color: "#374151"
                  }}>
                    Image upload required for jobs using this service
                  </span>
                </label>
              </div>

              <div style={{ marginBottom: "2rem" }}>
                <label style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  cursor: "pointer"
                }}>
                  <input
                    type="checkbox"
                    name="is_active"
                    checked={formData.is_active}
                    onChange={handleInputChange}
                    style={{ margin: 0 }}
                  />
                  <span style={{
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    color: "#374151"
                  }}>
                    Active (available for booking)
                  </span>
                </label>
              </div>

              <div className="crm-modal-footer" style={{ gap: "1rem" }}>
                <button
                  type="button"
                  onClick={closeModal}
                  style={{
                    padding: "0.75rem 1.5rem",
                    border: "1px solid #d1d5db",
                    borderRadius: "8px",
                    background: "white",
                    color: "#374151",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    cursor: "pointer",
                    transition: "all 0.2s"
                  }}
                  onMouseEnter={(e) => {
                    e.target.style.borderColor = "#9ca3af";
                    e.target.style.background = "#f9fafb";
                  }}
                  onMouseLeave={(e) => {
                    e.target.style.borderColor = "#d1d5db";
                    e.target.style.background = "white";
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "0.75rem 1.5rem",
                    border: "none",
                    borderRadius: "8px",
                    background: "#FF7A00",
                    color: "white",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    cursor: "pointer",
                    transition: "all 0.2s",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#E56B00"}
                  onMouseLeave={(e) => e.target.style.background = "#FF7A00"}
                >
                  <FiSave size={16} />
                  {editingService ? 'Update Service' : 'Create Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={handleConfirmationAction}
        onCancel={closeConfirmation}
      />
    </div>
  );
}
