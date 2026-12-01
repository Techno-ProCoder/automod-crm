import React, { useState, useEffect, useCallback } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import {
  FiPlus,
  FiEdit,
  FiSearch,
  FiFilter,
  FiRefreshCw,
  FiTag,
  FiPercent,
  FiDollarSign,
  FiCheck,
  FiX,
  FiGift,
  FiMapPin,
  FiSliders,
  FiTrash2
} from "react-icons/fi";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useAuth } from "../../contexts/AuthContext";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { CRM_FILTER_TOOLBAR_CLASS } from "../../utils/tableDateRangeFilter";
import { TIER1_SEARCH_FIELD, TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

const PRIMARY = "#FF7A00";
const PRIMARY_HOVER = "#E56B00";
const TEXT_DARK = "#1A1A1A";
const TEXT_MUTED = "#4B4B4B";
const SURFACE_LIGHT = "#F9F9F9";
const BACKGROUND_WHITE = "#FFFFFF";
const BORDER_LIGHT = "#E5E5E5";
const SUCCESS_GREEN = "#10B981";

const OFFER_TYPE_LABELS = {
  free_service: "Free service",
  discount_percent: "Discount %",
  discount_fixed: "Discount (fixed)",
  other: "Other"
};

const cardBase = {
  background: BACKGROUND_WHITE,
  borderRadius: "10px",
  border: `1px solid ${BORDER_LIGHT}`,
  padding: "14px",
  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
  cursor: "default",
  boxShadow: "0 1px 2px rgba(0,0,0,0.02)",
};
const cardHoverStyle = { transform: "translateY(-2px)", boxShadow: "0 4px 12px rgba(0, 0, 0, 0.06)", borderColor: PRIMARY };
const cardLeaveStyle = { transform: "translateY(0)", boxShadow: "0 1px 2px rgba(0,0,0,0.02)", borderColor: BORDER_LIGHT };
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
const primaryButtonHover = { background: PRIMARY_HOVER, transform: "translateY(-1px)" };
const primaryButtonLeave = { background: PRIMARY, transform: "translateY(0)" };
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
const editButtonStyle = {
  background: BACKGROUND_WHITE,
  color: PRIMARY,
  border: `1px solid ${PRIMARY}`,
  borderRadius: "4px",
  padding: "6px",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};
const editButtonHover = { background: PRIMARY, color: BACKGROUND_WHITE };
const statusButtonStyle = {
  background: SURFACE_LIGHT,
  color: TEXT_DARK,
  border: `1px solid ${BORDER_LIGHT}`,
  borderRadius: "4px",
  padding: "4px 8px",
  fontSize: "0.7rem",
  fontWeight: "500",
  cursor: "pointer",
  transition: "all 0.2s ease",
};

// ======================== TAX RATES TAB ========================
function TaxesTab() {
  const [taxRates, setTaxRates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingTax, setEditingTax] = useState(null);
  const [formData, setFormData] = useState({ name: "", rate: "", description: "", is_active: true });
  const [saving, setSaving] = useState(false);

  const fetchTaxRates = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("accessToken");
      const res = await axios.get(getApiUrl("tax-rates?include_inactive=true"), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) setTaxRates(res.data.tax_rates || []);
    } catch (err) {
      console.error("Error fetching tax rates:", err);
      showError("Error", err.response?.data?.message || "Failed to fetch tax rates");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTaxRates(); }, [fetchTaxRates]);

  const resetForm = () => {
    setFormData({ name: "", rate: "", description: "", is_active: true });
    setEditingTax(null);
  };

  const openModal = (tax = null) => {
    if (tax) {
      setEditingTax(tax);
      setFormData({ name: tax.name, rate: String(tax.rate), description: tax.description || "", is_active: tax.is_active !== false });
    } else {
      resetForm();
    }
    setShowModal(true);
  };

  const closeModal = () => { setShowModal(false); resetForm(); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || formData.rate === "") {
      showWarning("Validation", "Name and rate are required.");
      return;
    }
    const rate = parseFloat(formData.rate);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      showWarning("Validation", "Rate must be a number between 0 and 100.");
      return;
    }
    try {
      setSaving(true);
      const token = localStorage.getItem("accessToken");
      const payload = { name: formData.name, rate, description: formData.description || null, is_active: formData.is_active };
      if (editingTax) {
        await axios.put(getApiUrl(`tax-rates/${editingTax.id}`), payload, { headers: { Authorization: `Bearer ${token}` } });
        showSuccess("Updated", "Tax rate updated.");
      } else {
        await axios.post(getApiUrl("tax-rates"), payload, { headers: { Authorization: `Bearer ${token}` } });
        showSuccess("Created", "Tax rate created.");
      }
      fetchTaxRates();
      closeModal();
    } catch (err) {
      showError("Save Failed", err.response?.data?.message || "Failed to save tax rate");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (tax) => {
    try {
      const token = localStorage.getItem("accessToken");
      await axios.put(getApiUrl(`tax-rates/${tax.id}`), { is_active: !tax.is_active }, { headers: { Authorization: `Bearer ${token}` } });
      fetchTaxRates();
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to update");
    }
  };

  return (
    <div>
      {/* Tax table header */}
      <div style={{ ...cardBase, marginBottom: "12px", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px" }}
        onMouseEnter={(e) => Object.assign(e.currentTarget.style, cardHoverStyle)}
        onMouseLeave={(e) => Object.assign(e.currentTarget.style, cardLeaveStyle)}>
        <div>
          <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: "700", color: TEXT_DARK }}>Tax Types</h2>
          <p style={{ margin: 0, color: TEXT_MUTED, fontSize: "0.75rem" }}>
            Define tax types (e.g. GST 18%, VAT 5%). These will be available as dropdowns in job forms and inventory.
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button style={{ ...primaryButtonStyle, background: "transparent", color: PRIMARY, border: `1px solid ${PRIMARY}` }}
            onClick={fetchTaxRates} disabled={loading}>
            <FiRefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
          <button style={primaryButtonStyle} onClick={() => openModal()}
            onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
            onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}>
            <FiPlus size={12} /> Add Tax Type
          </button>
        </div>
      </div>

      {/* Tax table */}
      <div style={{ ...cardBase }}>
        {loading ? (
          <CrmSkeleton name="tier1-offers-tax-types" loading layout="tier1-inline-table">
            <div style={{ minHeight: 160, width: "100%" }} />
          </CrmSkeleton>
        ) : taxRates.length === 0 ? (
          <div style={{ padding: "32px", textAlign: "center" }}>
            <FiSliders size={32} color={TEXT_MUTED} style={{ marginBottom: "12px" }} />
            <h3 style={{ margin: "0 0 8px", fontSize: "0.9rem", color: TEXT_DARK }}>No tax types defined</h3>
            <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: TEXT_MUTED }}>Create your first tax type to use in job forms and inventory.</p>
            <button style={primaryButtonStyle} onClick={() => openModal()}
              onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
              onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}>
              <FiPlus size={12} /> Add First Tax Type
            </button>
          </div>
        ) : (
          <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
              <thead>
                <tr style={{ background: SURFACE_LIGHT }}>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontWeight: "600", color: TEXT_MUTED, borderBottom: `1px solid ${BORDER_LIGHT}` }}>Name</th>
                  <th style={{ padding: "8px 12px", textAlign: "center", fontWeight: "600", color: TEXT_MUTED, borderBottom: `1px solid ${BORDER_LIGHT}` }}>Rate (%)</th>
                  <th style={{ padding: "8px 12px", textAlign: "left", fontWeight: "600", color: TEXT_MUTED, borderBottom: `1px solid ${BORDER_LIGHT}` }}>Description</th>
                  <th style={{ padding: "8px 12px", textAlign: "center", fontWeight: "600", color: TEXT_MUTED, borderBottom: `1px solid ${BORDER_LIGHT}` }}>Status</th>
                  <th style={{ padding: "8px 12px", textAlign: "center", fontWeight: "600", color: TEXT_MUTED, borderBottom: `1px solid ${BORDER_LIGHT}` }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {taxRates.map((tax) => (
                  <tr key={tax.id} style={{ borderBottom: `1px solid ${BORDER_LIGHT}` }}
                    onMouseEnter={(e) => e.currentTarget.style.background = SURFACE_LIGHT}
                    onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}>
                    <td style={{ padding: "10px 12px", fontWeight: "600", color: TEXT_DARK }}>{tax.name}</td>
                    <td style={{ padding: "10px 12px", textAlign: "center" }}>
                      <span style={{ background: "#FFF3E6", color: PRIMARY, padding: "2px 8px", borderRadius: "20px", fontWeight: "700" }}>{tax.rate}%</span>
                    </td>
                    <td style={{ padding: "10px 12px", color: TEXT_MUTED }}>{tax.description || "—"}</td>
                    <td style={{ padding: "10px 12px", textAlign: "center" }}>
                      <span style={{
                        background: tax.is_active ? "#D1FAE5" : "#FEE2E2",
                        color: tax.is_active ? "#065F46" : "#991B1B",
                        padding: "2px 8px", borderRadius: "20px", fontSize: "0.7rem", fontWeight: "600"
                      }}>
                        {tax.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "center" }}>
                      <div style={{ display: "flex", gap: "6px", justifyContent: "center" }}>
                        <button style={statusButtonStyle} onClick={() => toggleActive(tax)}>
                          {tax.is_active ? "Deactivate" : "Activate"}
                        </button>
                        <button style={editButtonStyle} onClick={() => openModal(tax)}
                          onMouseEnter={(e) => Object.assign(e.currentTarget.style, editButtonHover)}
                          onMouseLeave={(e) => Object.assign(e.currentTarget.style, { background: BACKGROUND_WHITE, color: PRIMARY })}>
                          <FiEdit size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px" }}
          onClick={closeModal}>
          <div style={{ background: BACKGROUND_WHITE, borderRadius: "12px", maxWidth: "400px", width: "100%", overflow: "hidden", boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}
            onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingTax ? "Edit Tax Type" : "Create Tax Type"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleSubmit} style={{ padding: "20px" }}>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Name *</label>
                <input type="text" style={inputStyle} value={formData.name}
                  onChange={(e) => setFormData(f => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. GST 18%" required />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Rate (%) *</label>
                <input type="number" step="0.01" min="0" max="100" style={inputStyle} value={formData.rate}
                  onChange={(e) => setFormData(f => ({ ...f, rate: e.target.value }))}
                  placeholder="e.g. 18" required />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Description</label>
                <textarea style={{ ...inputStyle, minHeight: "60px", resize: "vertical" }} value={formData.description}
                  onChange={(e) => setFormData(f => ({ ...f, description: e.target.value }))}
                  placeholder="Optional description" />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px", cursor: "pointer" }}>
                <input type="checkbox" checked={formData.is_active}
                  onChange={(e) => setFormData(f => ({ ...f, is_active: e.target.checked }))}
                  style={{ margin: 0, accentColor: SUCCESS_GREEN }} />
                <span style={{ fontSize: "0.8rem", color: TEXT_DARK }}>Active</span>
              </label>
              <div className="crm-modal-footer" style={{ gap: "8px" }}>
                <button type="button" onClick={closeModal}
                  style={{ ...primaryButtonStyle, background: "transparent", color: TEXT_DARK, border: `1px solid ${BORDER_LIGHT}` }}>
                  <FiX size={14} /> Cancel
                </button>
                <button type="submit" disabled={saving} style={primaryButtonStyle}
                  onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
                  onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}>
                  <FiCheck size={14} /> {saving ? "Saving..." : editingTax ? "Update" : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ======================== OFFERS TAB ========================
function OffersTab() {
  const { user } = useAuth();
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const isFranchise = user?.isFranchiseStaff || false;
  const [offers, setOffers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [services, setServices] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [selectedType, setSelectedType] = useState("");
  const [showActiveOnly, setShowActiveOnly] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingOffer, setEditingOffer] = useState(null);
  const [confirmationModal, setConfirmationModal] = useState({ isOpen: false, title: "", message: "", onConfirm: null, type: "danger" });

  const [formData, setFormData] = useState({
    name: "", description: "", offer_type: "free_service",
    service_id: "", discount_value: "", location_id: "", valid_days: "", is_active: true,
  });

  const fetchOffers = useCallback(async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams();
      if (selectedLocation) params.append("location_id", selectedLocation);
      if (showActiveOnly) params.append("active_only", "true");
      const url = params.toString() ? getApiUrl(`offers?${params}`) : getApiUrl("offers");
      const response = await axios.get(url, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) setOffers(response.data.offers || []);
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to fetch offers");
    } finally {
      setLoading(false);
    }
  }, [selectedLocation, showActiveOnly]);

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl("locations"), { headers: { Authorization: `Bearer ${token}` } });
      if (response.data?.success) setLocations(response.data.locations || []);
    } catch (err) { console.error("Error fetching locations:", err); }
  };

  const fetchServices = async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl("services?active_only=true"), { headers: { Authorization: `Bearer ${token}` } });
      if (response.data?.success) setServices(response.data.services || []);
    } catch (err) { console.error("Error fetching services:", err); }
  };

  const fetchCategories = async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(getApiUrl("offers/categories/list"), { headers: { Authorization: `Bearer ${token}` } });
      if (response.data?.success) setCategories(response.data.categories || []);
    } catch (err) { console.error("Error fetching categories:", err); }
  };

  useEffect(() => { fetchOffers(); }, [fetchOffers]);
  useEffect(() => { fetchLocations(); fetchServices(); fetchCategories(); }, []);

  const resetForm = () => {
    setFormData({ name: "", description: "", offer_type: "free_service", service_id: "", discount_value: "", location_id: "", valid_days: "", is_active: true });
    setEditingOffer(null);
  };

  const openModal = (offer = null) => {
    if (offer) {
      setEditingOffer(offer);
      setFormData({
        name: offer.name, description: offer.description || "", offer_type: offer.offer_type || "free_service",
        service_id: offer.service_id || "", discount_value: offer.discount_value != null ? String(offer.discount_value) : "",
        location_id: offer.location_id || "", valid_days: offer.valid_days != null ? String(offer.valid_days) : "",
        is_active: offer.is_active !== false,
      });
    } else { resetForm(); }
    setShowModal(true);
  };

  const closeModal = () => { setShowModal(false); resetForm(); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.offer_type) { showWarning("Validation", "Name and offer type are required."); return; }
    if (formData.offer_type === "free_service" && !formData.service_id) { showWarning("Validation", "Please select a service."); return; }
    if ((formData.offer_type === "discount_percent" || formData.offer_type === "discount_fixed") && (formData.discount_value === "" || formData.discount_value == null)) {
      showWarning("Validation", "Discount value is required."); return;
    }
    try {
      const token = localStorage.getItem("accessToken");
      const url = editingOffer ? getApiUrl(`offers/${editingOffer.id}`) : getApiUrl("offers");
      const method = editingOffer ? "put" : "post";
      const payload = {
        name: formData.name, description: formData.description || null, offer_type: formData.offer_type,
        service_id: formData.offer_type === "free_service" ? formData.service_id || null : null,
        discount_value: (formData.offer_type === "discount_percent" || formData.offer_type === "discount_fixed") ? (formData.discount_value !== "" ? Number(formData.discount_value) : null) : null,
        location_id: formData.location_id || null,
        valid_days: formData.valid_days !== "" ? Number(formData.valid_days) : null,
        is_active: formData.is_active,
      };
      const response = await axios[method](url, payload, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) {
        showSuccess(editingOffer ? "Offer Updated" : "Offer Created", editingOffer ? "Offer updated." : "Offer created.");
        fetchOffers(); closeModal();
      }
    } catch (err) { showError("Save Failed", err.response?.data?.message || "Failed to save offer"); }
  };

  const toggleActive = async (offer) => {
    try {
      const token = localStorage.getItem("accessToken");
      await axios.put(getApiUrl(`offers/${offer.id}`), { is_active: !offer.is_active }, { headers: { Authorization: `Bearer ${token}` } });
      fetchOffers();
    } catch (err) { showError("Update Failed", err.response?.data?.message || "Failed to update offer"); }
  };

  const filteredOffers = offers.filter((o) => {
    const matchSearch = !searchTerm || o.name?.toLowerCase().includes(searchTerm.toLowerCase()) || o.description?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchType = !selectedType || o.offer_type === selectedType;
    return matchSearch && matchType;
  });
  useLiveRefresh(fetchOffers);


  if (loading && offers.length === 0) {
    return (
      <CrmSkeleton name="tier1-offers" loading layout="tier1-offers-page">
        <div style={{ minHeight: "calc(100vh - 64px)", width: "100%" }} />
      </CrmSkeleton>
    );
  }

  return (
    <div>
      {/* Filters */}
      <div
        className={`${CRM_FILTER_TOOLBAR_CLASS} tier1-tabs-scroll`}
        style={{ ...cardBase, marginBottom: "12px", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", padding: "10px 12px" }}
        onMouseEnter={(e) => Object.assign(e.currentTarget.style, cardHoverStyle)}
        onMouseLeave={(e) => Object.assign(e.currentTarget.style, cardLeaveStyle)}>
        <div className={TIER1_SEARCH_FIELD} style={{ position: "relative", flex: "1", minWidth: "180px" }}>
          <FiSearch style={{ position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)", color: TEXT_MUTED }} size={14} />
          <input type="text" style={{ ...inputStyle, paddingLeft: "32px", background: SURFACE_LIGHT }}
            placeholder="Search offers..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <FiFilter size={14} color={TEXT_MUTED} />
          <select value={selectedType} onChange={(e) => setSelectedType(e.target.value)} style={{ ...inputStyle, minWidth: "140px" }}>
            <option value="">All types</option>
            {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        {!isFranchise && (
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <FiMapPin size={14} color={TEXT_MUTED} />
            <select value={selectedLocation} onChange={(e) => setSelectedLocation(e.target.value)} style={{ ...inputStyle, minWidth: "140px" }}>
              <option value="">All locations</option>
              <option value="null">Company-wide</option>
              {locations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
            </select>
          </div>
        )}
        <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.8rem", cursor: "pointer", whiteSpace: "nowrap" }}>
          <input type="checkbox" checked={showActiveOnly} onChange={(e) => setShowActiveOnly(e.target.checked)} style={{ margin: 0, accentColor: SUCCESS_GREEN }} />
          Active only
        </label>
        <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
          <button style={{ ...primaryButtonStyle, background: "transparent", color: PRIMARY, border: `1px solid ${PRIMARY}` }}
            onClick={fetchOffers} disabled={loading}>
            <FiRefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
          <button style={primaryButtonStyle} onClick={() => openModal()}
            onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
            onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}>
            <FiPlus size={12} /> Create Offer
          </button>
        </div>
      </div>

      {/* Offers grid */}
      <div className="tier1-card-grid">
        {filteredOffers.length === 0 ? (
          <div style={{ ...cardBase, padding: "24px", textAlign: "center", gridColumn: "1 / -1" }}>
            <FiGift style={{ marginBottom: "8px", color: TEXT_MUTED, fontSize: "1.5rem" }} />
            <h3 style={{ margin: "0 0 8px 0", fontSize: "0.9rem", color: TEXT_DARK }}>
              {searchTerm || selectedType ? "No offers found" : "No offers yet"}
            </h3>
            <p style={{ margin: "0 0 12px", fontSize: "0.8rem", color: TEXT_MUTED }}>
              {!searchTerm && !selectedType ? "Create offers like free car wash or 10% discount." : "Try adjusting filters."}
            </p>
            {!searchTerm && !selectedType && (
              <button style={primaryButtonStyle} onClick={() => openModal()}
                onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
                onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}>
                <FiPlus size={12} /> Create First Offer
              </button>
            )}
          </div>
        ) : (
          filteredOffers.map((offer, index) => (
            <div key={offer.id} style={{ ...cardBase, animation: `cardFadeUp 0.8s cubic-bezier(0.25, 1, 0.5, 1) forwards ${index * 0.05}s` }}
              onMouseEnter={(e) => Object.assign(e.currentTarget.style, cardHoverStyle)}
              onMouseLeave={(e) => Object.assign(e.currentTarget.style, cardLeaveStyle)}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
                <div style={{ flex: 1 }}>
                  <h3 style={{ margin: "0 0 6px", fontSize: "0.95rem", fontWeight: "700", color: TEXT_DARK, display: "flex", alignItems: "center", gap: "6px" }}>
                    {offer.name}
                    {!offer.is_active && <span style={{ background: "#FEF3C7", color: "#92400E", padding: "2px 6px", borderRadius: "4px", fontSize: "0.65rem", fontWeight: "500" }}>Inactive</span>}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                    <FiTag size={12} color={TEXT_MUTED} />
                    <span style={{ fontSize: "0.75rem", color: TEXT_MUTED }}>{OFFER_TYPE_LABELS[offer.offer_type] || offer.offer_type}</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: "4px" }}>
                  <button style={statusButtonStyle} onClick={() => toggleActive(offer)}>{offer.is_active ? "Deactivate" : "Activate"}</button>
                  <button style={editButtonStyle} onClick={() => openModal(offer)}
                    onMouseEnter={(e) => Object.assign(e.currentTarget.style, editButtonHover)}
                    onMouseLeave={(e) => Object.assign(e.currentTarget.style, { background: BACKGROUND_WHITE, color: PRIMARY })}>
                    <FiEdit size={12} />
                  </button>
                </div>
              </div>
              {offer.description && <p style={{ margin: "0 0 10px", fontSize: "0.8rem", color: TEXT_MUTED, lineHeight: "1.4" }}>{offer.description}</p>}
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                {offer.offer_type === "free_service" && (offer.service_name || offer.service_id) && (
                  <span style={{ fontSize: "0.8rem", color: TEXT_DARK }}><FiGift size={12} /> {offer.service_name || "Free service"}</span>
                )}
                {(offer.offer_type === "discount_percent" || offer.offer_type === "discount_fixed") && offer.discount_value != null && (
                  <span style={{ fontSize: "0.8rem", color: TEXT_DARK }}>
                    {offer.offer_type === "discount_percent" ? <><FiPercent size={12} /> {offer.discount_value}%</> : <><FiDollarSign size={12} /> {formatMoney(offer.discount_value)}</>}
                  </span>
                )}
                {offer.valid_days != null && offer.valid_days > 0 && <span style={{ fontSize: "0.75rem", color: TEXT_MUTED }}>Valid {offer.valid_days} days</span>}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Create/Edit modal */}
      {showModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px" }}
          onClick={closeModal}>
          <div style={{ background: BACKGROUND_WHITE, borderRadius: "12px", maxWidth: "440px", width: "100%", maxHeight: "90vh", overflow: "hidden", boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}
            onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingOffer ? "Edit Offer" : "Create Offer"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleSubmit} style={{ padding: "20px", maxHeight: "calc(90vh - 56px)", overflowY: "auto" }}>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Name *</label>
                <input type="text" style={inputStyle} value={formData.name} onChange={(e) => setFormData(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Free car wash" required />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Description</label>
                <textarea style={{ ...inputStyle, minHeight: "60px", resize: "vertical" }} value={formData.description} onChange={(e) => setFormData(f => ({ ...f, description: e.target.value }))} placeholder="Optional details" />
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Offer type *</label>
                <select style={inputStyle} value={formData.offer_type} onChange={(e) => setFormData(f => ({ ...f, offer_type: e.target.value }))} required>
                  {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
              {formData.offer_type === "free_service" && (
                <div style={{ marginBottom: "12px" }}>
                  <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Service *</label>
                  <select style={inputStyle} value={formData.service_id} onChange={(e) => setFormData(f => ({ ...f, service_id: e.target.value }))} required>
                    <option value="">Select service</option>
                    {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              )}
              {(formData.offer_type === "discount_percent" || formData.offer_type === "discount_fixed") && (
                <div style={{ marginBottom: "12px" }}>
                  <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>
                    {formData.offer_type === "discount_percent" ? "Discount % *" : "Discount amount *"}
                  </label>
                  <input type="number" step="0.01" min="0" style={inputStyle} value={formData.discount_value}
                    onChange={(e) => setFormData(f => ({ ...f, discount_value: e.target.value }))}
                    placeholder={formData.offer_type === "discount_percent" ? "e.g. 10" : "e.g. 50"}
                    required={formData.offer_type === "discount_percent" || formData.offer_type === "discount_fixed"} />
                </div>
              )}
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Location</label>
                <select style={inputStyle} value={formData.location_id} onChange={(e) => setFormData(f => ({ ...f, location_id: e.target.value }))}>
                  <option value="">Company-wide</option>
                  {locations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                </select>
              </div>
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", marginBottom: "4px", fontSize: "0.8rem", fontWeight: "600", color: TEXT_DARK }}>Valid (days) – optional</label>
                <input type="number" min="0" style={inputStyle} value={formData.valid_days} onChange={(e) => setFormData(f => ({ ...f, valid_days: e.target.value }))} placeholder="e.g. 30" />
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px", cursor: "pointer" }}>
                <input type="checkbox" checked={formData.is_active} onChange={(e) => setFormData(f => ({ ...f, is_active: e.target.checked }))} style={{ margin: 0, accentColor: SUCCESS_GREEN }} />
                <span style={{ fontSize: "0.8rem", color: TEXT_DARK }}>Active</span>
              </label>
              <div className="crm-modal-footer" style={{ gap: "8px" }}>
                <button type="button" style={{ ...primaryButtonStyle, background: "transparent", color: TEXT_DARK, border: `1px solid ${BORDER_LIGHT}` }} onClick={closeModal}>
                  <FiX size={14} /> Cancel
                </button>
                <button type="submit" style={primaryButtonStyle}
                  onMouseEnter={(e) => Object.assign(e.currentTarget.style, primaryButtonHover)}
                  onMouseLeave={(e) => Object.assign(e.currentTarget.style, primaryButtonLeave)}>
                  <FiCheck size={14} /> {editingOffer ? "Update" : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationModal isOpen={confirmationModal.isOpen} title={confirmationModal.title} message={confirmationModal.message}
        type={confirmationModal.type} onConfirm={confirmationModal.onConfirm}
        onClose={() => setConfirmationModal(c => ({ ...c, isOpen: false }))} />
    </div>
  );
}

// ======================== MAIN PAGE ========================
export default function CustomerOfferings() {
  const [activeTab, setActiveTab] = useState("offers");
  useTabFromUrl(setActiveTab, ["offers", "taxes"]);

  const tabStyle = (isActive) => ({
    padding: "8px 20px",
    fontSize: "0.85rem",
    fontWeight: isActive ? "700" : "500",
    color: isActive ? PRIMARY : "#4B4B4B",
    background: isActive ? "#FFF3E6" : "transparent",
    border: "none",
    borderBottom: isActive ? `2px solid ${PRIMARY}` : "2px solid transparent",
    cursor: "pointer",
    transition: "all 0.2s ease",
    display: "flex",
    alignItems: "center",
    gap: "6px",
  });

  return (
    <div style={{ background: BACKGROUND_WHITE, minHeight: "100vh", padding: "12px", fontFamily: "system-ui, sans-serif", maxWidth: "100%", overflowX: "hidden" }}>
      <style>{`
        *::-webkit-scrollbar{width:0;height:0}
        @keyframes fadeInUp{0%{opacity:0;transform:translateY(6px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes cardFadeUp{from{transform:translateY(20px);opacity:0}to{transform:translateY(0);opacity:1}}
      `}</style>

      {/* Header */}
      <div style={{ ...cardBase, marginBottom: "4px", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", animation: "fadeInUp 0.6s ease both" }}
        onMouseEnter={(e) => Object.assign(e.currentTarget.style, cardHoverStyle)}
        onMouseLeave={(e) => Object.assign(e.currentTarget.style, cardLeaveStyle)}>
        <div>
          <h1 className="crm-page-header__title">Customer Offerings</h1>
          <p style={{ margin: 0, color: TEXT_MUTED, fontSize: "0.75rem" }}>
            Manage customer offers and define tax types for services and inventory items.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", borderBottom: `1px solid ${BORDER_LIGHT}`, marginBottom: "12px", background: BACKGROUND_WHITE }}>
        <button style={tabStyle(activeTab === "offers")} onClick={() => setActiveTab("offers")}>
          <FiGift size={14} /> Offers
        </button>
        <button style={tabStyle(activeTab === "taxes")} onClick={() => setActiveTab("taxes")}>
          <FiSliders size={14} /> Taxes
        </button>
      </div>

      {/* Tab content */}
      {activeTab === "offers" ? <OffersTab /> : <TaxesTab />}
    </div>
  );
}
