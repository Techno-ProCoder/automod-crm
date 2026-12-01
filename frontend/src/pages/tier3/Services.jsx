import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiSearch,
  FiX,
  FiMapPin,
  FiSave,
  FiRefreshCw,
  FiFilter,
  FiEdit,
  FiChevronLeft,
  FiChevronRight,
  FiEye,
  FiCheckCircle,
  FiMinusCircle
} from "react-icons/fi";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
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

export default function Tier3Services() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [viewingService, setViewingService] = useState(null);
  const [editingService, setEditingService] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [userLocation, setUserLocation] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  const [categories, setCategories] = useState([]);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    duration: '',
    category: '',
    is_active: true,
    image_required: false
  });

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  const requestConfirmation = (title, message, onConfirm) => {
    setConfirmationModal({
      isOpen: true,
      title,
      message,
      onConfirm,
    });
  };

  const closeConfirmation = () => {
    setConfirmationModal((prev) => ({ ...prev, isOpen: false }));
  };

  const handleConfirmationAction = async () => {
    if (confirmationModal.onConfirm) {
      await confirmationModal.onConfirm();
    }
    closeConfirmation();
  };

  const fetchCategories = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/tier1/services/categories/list`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (response.data.success) {
        const fromApi = response.data.categories || [];
        setCategories((prev) => {
          const merged = [...new Set([...prev, ...fromApi].filter(Boolean))];
          return merged.sort((a, b) => a.localeCompare(b));
        });
      }
    } catch (err) {
      console.error('Error fetching categories:', err);
    }
  };

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    fetchServices();
    fetchCategories();
  }, []);

  const fetchServices = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      // Using Tier 1 endpoint as established in previous functionality
      const response = await axios.get(`${API_URL}/tier1/services`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const list = response.data.services || [];
        setServices(
          list.map((s) => ({
            ...s,
            steps: Array.isArray(s.steps)
              ? s.steps.map((step) => ({
                  ...step,
                  name: step.step_name || step.name,
                  step_type: step.step_type || "work",
                }))
              : [],
          }))
        );
        // Keep filter options in sync with actual service categories
        const fromServices = [
          ...new Set(
            list.map((s) => s.category).filter((c) => typeof c === "string" && c.trim())
          ),
        ].sort((a, b) => a.localeCompare(b));
        if (fromServices.length) {
          setCategories((prev) => {
            const merged = [...new Set([...prev, ...fromServices])];
            return merged.sort((a, b) => a.localeCompare(b));
          });
        }
      }
    } catch (err) {
      console.error('Error fetching services:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.duration) {
      showError("Validation Error", "Duration is required");
      return;
    }
    try {
      const token = localStorage.getItem('accessToken');
      const payload = {
        ...formData,
        base_price: formData.price === '' ? 0 : parseFloat(formData.price),
        duration_minutes: parseInt(formData.duration, 10),
      };
      delete payload.price;
      delete payload.duration;

      if (editingService) {
        await axios.put(
          `${API_URL}/tier1/services/${editingService.id}`,
          payload,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } else {
        await axios.post(
          `${API_URL}/tier1/services`,
          payload,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }

      fetchServices();
      fetchCategories();
      setShowModal(false);
      resetForm();
      showSuccess("Success", "Service saved successfully");
    } catch (err) {
      console.error('Error saving service:', err);
      showError("Error", err.response?.data?.message || 'Failed to save service');
    }
  };



  const handleEdit = (service) => {
    setEditingService(service);
    const priceVal = service.base_price ?? service.price;
    const durVal = service.duration_minutes ?? service.duration;
    setFormData({
      name: service.name || '',
      description: service.description || '',
      price: priceVal !== undefined && priceVal !== null ? String(priceVal) : '',
      duration: durVal !== undefined && durVal !== null ? String(durVal) : '',
      category: service.category || '',
      is_active: service.is_active !== undefined ? service.is_active : true,
      image_required: service.image_required === true
    });
    setShowModal(true);
  };

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      price: '',
      duration: '',
      category: '',
      is_active: true,
      image_required: false
    });
    setEditingService(null);
  };

  const toggleDeactivate = async (service) => {
    try {
      const token = localStorage.getItem('accessToken');
      const newStatus = !service.is_active;
      await axios.put(
        `${API_URL}/tier1/services/${service.id}`,
        { is_active: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchServices();
      showSuccess("Success", `Service ${newStatus ? 'activated' : 'deactivated'} successfully`);
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to update status");
    }
  };

  const filteredServices = useMemo(() => {
    const q = searchTerm.toLowerCase();
    const selected = selectedCategory.toLowerCase();
    return services.filter((service) => {
      const matchesSearch =
        `${service.name || ""} ${service.description || ""} ${service.category || ""}`
          .toLowerCase()
          .includes(q);
      const matchesCategory = selected
        ? (service.category || "").toLowerCase() === selected
        : true;
      return matchesSearch && matchesCategory;
    });
  }, [services, searchTerm, selectedCategory]);

  const totalFiltered = filteredServices.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize) || 1);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory]);

  useEffect(() => {
    setCurrentPage((p) => Math.min(p, totalPages));
  }, [totalPages]);

  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const paginatedServices = filteredServices.slice(pageStart, pageStart + pageSize);
  const rangeEnd = totalFiltered === 0 ? 0 : Math.min(pageStart + pageSize, totalFiltered);

  // Premium Styling Constants matching Tier 1
  const PRIMARY = "#FF7A00";
  const PRIMARY_HOVER = "#E56B00";
  const TEXT_DARK = "#1A1A1A";
  const TEXT_MUTED = "#4B4B4B";
  const BACKGROUND_WHITE = "#FFFFFF";
  const BORDER_LIGHT = "#E5E5E5";
  const SURFACE_LIGHT = "#F9F9F9";
  const DELETE_COLOR = "#FF5757";

  useLiveRefresh(fetchServices);

  return (
    <div className={TIER1_PAGE_INNER} style={{
      background: BACKGROUND_WHITE,
      minHeight: "100vh",
      padding: "12px",
      fontFamily: "'Inter', sans-serif",
    }}>
      {/* Header */}
      <div style={{
        background: BACKGROUND_WHITE,
        borderRadius: "10px",
        border: `1px solid ${BORDER_LIGHT}`,
        padding: "12px 14px",
        marginBottom: "12px",
        boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
      }}>
        <div className={TIER1_PAGE_HEADER} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div>
              <h1 className="crm-page-header__title">
                Store Services Management
              </h1>
              <p className="crm-page-header__subtitle">
                Manage your store's service offerings
              </p>
            </div>
            {userLocation && (
              <div style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "4px 10px",
                background: "#FFF5EB",
                color: PRIMARY,
                borderRadius: "16px",
                fontSize: "11px",
                fontWeight: 600,
                border: `1px solid ${PRIMARY}`
              }}>
                <FiMapPin size={12} />
                <span>{userLocation}</span>
              </div>
            )}
          </div>

          <div className={TIER1_PAGE_ACTIONS} style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={fetchServices}
              style={{
                background: BACKGROUND_WHITE,
                color: PRIMARY,
                border: `1px solid ${PRIMARY}`,
                borderRadius: "6px",
                padding: "6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "32px",
                height: "32px",
                cursor: "pointer",
                transition: "all 0.2s ease"
              }}
            >
              <FiRefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={{
        background: BACKGROUND_WHITE,
        borderRadius: "10px",
        border: `1px solid ${BORDER_LIGHT}`,
        padding: "10px 12px",
        marginBottom: "12px",
        display: "flex",
        gap: "10px",
        alignItems: "center",
        flexWrap: "wrap",
        boxShadow: "0 1px 2px rgba(0,0,0,0.02)"
      }}>
        <div className={TIER1_SEARCH_FIELD} style={{ position: "relative", flex: "1", minWidth: 0 }}>
          <FiSearch style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: TEXT_MUTED }} size={14} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search services..."
            style={{
              width: "100%",
              padding: "8px 8px 8px 32px",
              border: `1px solid ${BORDER_LIGHT}`,
              borderRadius: "6px",
              fontSize: "0.8rem",
              background: SURFACE_LIGHT,
              boxSizing: "border-box",
              outline: "none"
            }}
          />
          {searchTerm && (
            <button onClick={() => setSearchTerm("")} style={{ position: "absolute", right: "10px", top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: TEXT_MUTED, cursor: "pointer" }}>
              <FiX size={14} />
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <FiFilter style={{ color: TEXT_MUTED }} size={14} />
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            style={{
              padding: "8px",
              border: `1px solid ${BORDER_LIGHT}`,
              borderRadius: "6px",
              fontSize: "0.8rem",
              background: BACKGROUND_WHITE,
              color: TEXT_DARK,
              outline: "none"
            }}
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Services table */}
      <div
        style={{
          background: BACKGROUND_WHITE,
          borderRadius: "10px",
          border: `1px solid ${BORDER_LIGHT}`,
          overflow: "hidden",
          boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
        }}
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
            Total:{" "}
            {loading
              ? "—"
              : `${totalFiltered} ${totalFiltered === 1 ? "Service" : "Services"}`}
          </span>
        </div>

        {loading ? (
          <CrmSkeleton name="tier3-services" loading layout="tier3-services">
            <div style={{ minHeight: 260, width: "100%" }} />
          </CrmSkeleton>
        ) : totalFiltered === 0 ? (
          <div style={{ textAlign: "center", padding: "40px", color: TEXT_MUTED }}>
            No services found
          </div>
        ) : (
          <>
            <div className={TIER1_TABLE_SCROLL} style={{ WebkitOverflowScrolling: "touch" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: "640px" }}>
                <thead>
                  <tr style={{ background: BACKGROUND_WHITE }}>
                    {["Service", "Category", "Description", "Price", "Duration", "Actions"].map((label) => (
                      <th
                        key={label}
                        style={{
                          textAlign: label === "Price" || label === "Duration" || label === "Actions" ? "right" : "left",
                          padding: "10px 12px",
                          fontSize: "0.7rem",
                          fontWeight: "700",
                          color: TEXT_MUTED,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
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
                          textTransform: "capitalize",
                        }}
                      >
                        {service.category || "—"}
                      </td>
                      <td
                        style={{
                          padding: "10px 12px",
                          fontSize: "0.8rem",
                          color: TEXT_MUTED,
                          borderBottom: `1px solid ${BORDER_LIGHT}`,
                          verticalAlign: "middle",
                          maxWidth: "260px",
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
                        {(service.base_price != null && service.base_price !== "") || (service.price != null && service.price !== "")
                          ? formatMoney(service.base_price ?? service.price)
                          : "—"}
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
                        {service.duration_minutes != null || service.duration != null
                          ? `${service.duration_minutes ?? service.duration}m`
                          : "—"}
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
                            onClick={() => toggleDeactivate(service)}
                            style={{
                              background: SURFACE_LIGHT,
                              border: `1px solid ${BORDER_LIGHT}`,
                              borderRadius: "6px",
                              padding: "6px",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                            title={service.is_active ? "Deactivate" : "Activate"}
                            aria-label={service.is_active ? "Deactivate service" : "Activate service"}
                          >
                            {service.is_active ? (
                              <FiMinusCircle size={16} color="#DC2626" />
                            ) : (
                              <FiCheckCircle size={16} color="#059669" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewingService(service)}
                            style={{
                              background: BACKGROUND_WHITE,
                              color: PRIMARY,
                              border: `1px solid ${PRIMARY}`,
                              borderRadius: "4px",
                              padding: "6px",
                              cursor: "pointer",
                              transition: "all 0.2s ease",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = PRIMARY;
                              e.currentTarget.style.color = BACKGROUND_WHITE;
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = BACKGROUND_WHITE;
                              e.currentTarget.style.color = PRIMARY;
                            }}
                            title="View details"
                            aria-label="View service details"
                          >
                            <FiEye size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(service)}
                            style={{
                              background: BACKGROUND_WHITE,
                              color: PRIMARY,
                              border: `1px solid ${PRIMARY}`,
                              borderRadius: "4px",
                              padding: "6px",
                              cursor: "pointer",
                              transition: "all 0.2s ease",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = PRIMARY;
                              e.currentTarget.style.color = BACKGROUND_WHITE;
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = BACKGROUND_WHITE;
                              e.currentTarget.style.color = PRIMARY;
                            }}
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

      {/* View details */}
      {viewingService && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1001,
            padding: "12px",
          }}
          onClick={() => setViewingService(null)}
        >
          <div
            style={{
              background: BACKGROUND_WHITE,
              borderRadius: "10px",
              width: "100%",
              maxWidth: "min(96vw, 560px)",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
              border: `1px solid ${BORDER_LIGHT}`,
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
            <div style={{ padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Name</div>
                <div style={{ fontSize: "0.95rem", fontWeight: "600", color: TEXT_DARK }}>{viewingService.name}</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Category</div>
                  <div style={{ fontSize: "0.85rem", color: TEXT_DARK, textTransform: "capitalize" }}>{viewingService.category || "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Status</div>
                  <div style={{ fontSize: "0.85rem", fontWeight: "600", color: viewingService.is_active ? "#059669" : "#DC2626" }}>
                    {viewingService.is_active ? "Active" : "Inactive"}
                  </div>
                </div>
              </div>
              {viewingService.location_name && (
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Location</div>
                  <div style={{ fontSize: "0.85rem", color: TEXT_DARK }}>{viewingService.location_name}</div>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Price</div>
                  <div style={{ fontSize: "0.85rem", fontWeight: "600", color: TEXT_DARK }}>
                    {(viewingService.base_price != null && viewingService.base_price !== "") || (viewingService.price != null && viewingService.price !== "")
                      ? formatMoney(viewingService.base_price ?? viewingService.price)
                      : "—"}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: "0.65rem", fontWeight: "700", color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: "4px" }}>Duration</div>
                  <div style={{ fontSize: "0.85rem", color: TEXT_DARK }}>
                    {viewingService.duration_minutes != null || viewingService.duration != null
                      ? `${viewingService.duration_minutes ?? viewingService.duration} minutes`
                      : "—"}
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
                      const st = step.step_type || "work";
                      return (
                        <li key={step.id ?? idx}>
                          {label}{" "}
                          <span style={{ color: TEXT_MUTED, fontSize: "0.72rem" }}>({st})</span>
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
                  style={{
                    padding: "8px 16px",
                    borderRadius: "6px",
                    border: "none",
                    background: PRIMARY,
                    color: "white",
                    cursor: "pointer",
                    fontWeight: "600",
                    fontSize: "0.85rem",
                  }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal - Preserved logic, slightly cleaner style */}
      {showModal && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)",
          display: "flex", justifyContent: "center", alignItems: "center", zIndex: 1000
        }}>
          <div style={{
            background: BACKGROUND_WHITE, borderRadius: "10px", width: "100%", maxWidth: "min(96vw, 640px)",
            maxHeight: "90vh", overflowY: "auto", boxShadow: "0 10px 25px rgba(0,0,0,0.1)"
          }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingService ? "Edit Service" : "Add New Service"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => { setShowModal(false); resetForm(); }} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleSubmit} style={{ padding: "20px" }}>
              <div style={{ display: "grid", gap: "16px" }}>
                <div>
                  <label style={{ display: "block", marginBottom: "6px", fontSize: "0.85rem", fontWeight: "600" }}>Service Name *</label>
                  <input required type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} style={{ width: "100%", padding: "10px", borderRadius: "6px", border: `1px solid ${BORDER_LIGHT}`, boxSizing: "border-box" }} placeholder="e.g. Oil Change" />
                </div>
                <div>
                  <label style={{ display: "block", marginBottom: "6px", fontSize: "0.85rem", fontWeight: "600" }}>Description</label>
                  <textarea value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} style={{ width: "100%", padding: "10px", borderRadius: "6px", border: `1px solid ${BORDER_LIGHT}`, minHeight: "80px", boxSizing: "border-box" }} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                  <div>
                    <label style={{ display: "block", marginBottom: "6px", fontSize: "0.85rem", fontWeight: "600" }}>{`Price (${getCurrSym()})`}</label>
                    <input type="number" min="0" step="0.01" value={formData.price} onChange={e => setFormData({ ...formData, price: e.target.value })} style={{ width: "100%", padding: "10px", borderRadius: "6px", border: `1px solid ${BORDER_LIGHT}`, boxSizing: "border-box" }} placeholder="0.00" />
                  </div>
                  <div>
                    <label style={{ display: "block", marginBottom: "6px", fontSize: "0.85rem", fontWeight: "600" }}>Duration (min) *</label>
                    <input required type="number" min="1" value={formData.duration} onChange={e => setFormData({ ...formData, duration: e.target.value })} style={{ width: "100%", padding: "10px", borderRadius: "6px", border: `1px solid ${BORDER_LIGHT}`, boxSizing: "border-box" }} />
                  </div>
                </div>
                <div>
                  <label style={{ display: "block", marginBottom: "6px", fontSize: "0.85rem", fontWeight: "600" }}>Category *</label>
                  <select required value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })} style={{ width: "100%", padding: "10px", borderRadius: "6px", border: `1px solid ${BORDER_LIGHT}`, boxSizing: "border-box" }}>
                    <option value="">Select Category</option>
                    {formData.category && !categories.includes(formData.category) && (
                      <option value={formData.category}>{formData.category}</option>
                    )}
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input type="checkbox" checked={formData.image_required} onChange={e => setFormData({ ...formData, image_required: e.target.checked })} />
                    <span style={{ fontSize: "0.9rem" }}>Image upload required for jobs using this service</span>
                  </label>
                </div>
                <div>
                  <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input type="checkbox" checked={formData.is_active} onChange={e => setFormData({ ...formData, is_active: e.target.checked })} />
                    <span style={{ fontSize: "0.9rem" }}>Active Service</span>
                  </label>
                </div>
              </div>
              <div className="crm-modal-footer" style={{ marginTop: "24px", gap: "12px" }}>
                <button type="button" onClick={() => { setShowModal(false); resetForm(); }} style={{ padding: "8px 16px", borderRadius: "6px", border: `1px solid ${BORDER_LIGHT}`, background: BACKGROUND_WHITE, cursor: "pointer", fontWeight: "600" }}>Cancel</button>
                <button type="submit" style={{ padding: "8px 16px", borderRadius: "6px", border: "none", background: PRIMARY, color: "white", cursor: "pointer", fontWeight: "600", display: "flex", alignItems: "center", gap: "6px" }}>
                  <FiSave size={14} /> Save Service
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
