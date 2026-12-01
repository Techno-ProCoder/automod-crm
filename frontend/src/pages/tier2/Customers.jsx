import React, { useState, useEffect, useCallback } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  FiSearch,
  FiUser,
  FiPhone,
  FiMail,
  FiPlus,
  FiEdit,

  FiX,
  FiSave,
  FiAlertCircle,
  FiCheckCircle,
  FiUsers,
  FiCalendar,
  FiEye,
  FiFilter,
  FiRefreshCw,
  FiGift,
  FiCalendar,
} from "react-icons/fi";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { FaCar, FaUserFriends, FaChartLine } from "react-icons/fa";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { customersAPI } from "../../services/api";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import PhoneInput from "../../components/shared/PhoneInput";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { normalizeVehicleRecord, formatVehicleDetailValue, getVehicleRecordId } from "../../utils/vehicleDisplay";
import { BehaviourSelectOptions, normalizeBehaviourForForm, formatBehaviourDisplay } from "../../utils/customerBehaviourOptions";
import {
  emptyVehicleDraft,
  validateVehicleDraftsForSave,
  normalizeVehicleDraftField,
} from "../../utils/customerVehicleDraft";
import { VEHICLE_FIELD_MAX } from "../../utils/vehicleInputLimits";
import VehicleTypeSelect from "../../components/forms/VehicleTypeSelect";
import { postNewVehiclesForCustomer, updateExistingVehicle } from "../../utils/customerVehicleApi";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
} from "../../components/shared/staffTableUi";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { timestampInDateRange } from "../../utils/tableDateRangeFilter";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

function customerRowKey(c, index) {
  const id = c.customer_id ?? c.id;
  return id != null ? String(id) : `row-${index}`;
}

function vehiclesSummary(vehicles) {
  const v = Array.isArray(vehicles) ? vehicles : [];
  if (v.length === 0) return { text: "—", title: "" };
  const parts = v.map((x) => {
    const nv = normalizeVehicleRecord(x);
    const p = (nv.plate || "").trim();
    const m = (nv.model || "").trim();
    if (p && m) return `${p} · ${m}`;
    return p || m || "—";
  });
  const title = parts.join(" · ");
  if (parts.length <= 2) return { text: `${v.length} · ${title}`, title };
  return { text: `${v.length} · ${parts[0]}; +${parts.length - 1} more`, title };
}

export default function Customers() {
  const { defaultPhoneCountry } = useCompanyLocale();
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  // Removed local error/success states in favor of NotificationContainer
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showOnboardForm, setShowOnboardForm] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [customerDateFrom, setCustomerDateFrom] = useState("");
  const [customerDateTo, setCustomerDateTo] = useState("");
  const [locations, setLocations] = useState([]);
  const [customersPage, setCustomersPage] = useState(1);

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    behaviour: "",
    tag: "normal",
  });

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  const _requestConfirmation = (title, message, onConfirm) => {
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

  const [onboardForm, setOnboardForm] = useState({
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    customerAddress: "",
    customerBehaviour: "",
    customerTag: "normal",
    vehicles: [emptyVehicleDraft()],
    locationId: "",
  });
  const [editNewVehicles, setEditNewVehicles] = useState([]);
  const [detailCustomerOffers, setDetailCustomerOffers] = useState([]);
  const [loadingDetailOffers, setLoadingDetailOffers] = useState(false);
  const [showGrantOfferModal, setShowGrantOfferModal] = useState(false);
  const [grantOfferCustomer, setGrantOfferCustomer] = useState(null);
  const [grantOfferList, setGrantOfferList] = useState([]);
  const [selectedGrantOfferId, setSelectedGrantOfferId] = useState("");
  const [grantOfferQuantity, setGrantOfferQuantity] = useState(1);
  const [loadingGrantOffers, setLoadingGrantOffers] = useState(false);
  const [grantingOffer, setGrantingOffer] = useState(false);
  const [vehicleInlineEdit, setVehicleInlineEdit] = useState(null);
  const [savingVehicleEdit, setSavingVehicleEdit] = useState(false);

  // Fetch customers
  const fetchCustomers = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const data = await customersAPI.getAll();
      setCustomers(Array.isArray(data) ? data : (data?.customers || []));
    } catch (err) {
      console.error("Error fetching customers:", err);
      showError("Error", "Failed to fetch customers");
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  };

  // Fetch locations
  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
      const response = await fetch(`${API_URL}/tier2/locations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) {
        setLocations(data.locations || []);
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
    }
  };

  useEffect(() => {
    fetchCustomers();
    fetchLocations();
  }, []);

  useEffect(() => {
    setCustomersPage(1);
  }, [search, filterStatus, sortBy, customerDateFrom, customerDateTo]);

  const loadCustomerDetailOffers = useCallback(async (customerId) => {
    if (!customerId) return;
    setLoadingDetailOffers(true);
    try {
      const token = localStorage.getItem("accessToken");
      const res = await axios.get(getApiUrl(`offers/customer/${customerId}`), {
        headers: { Authorization: `Bearer ${token}` },
        params: { include_depleted: "1" },
      });
      setDetailCustomerOffers(res.data?.customer_offers || []);
    } catch {
      setDetailCustomerOffers([]);
    } finally {
      setLoadingDetailOffers(false);
    }
  }, []);

  useEffect(() => {
    if (!showDetailsModal || !selectedCustomer) {
      setDetailCustomerOffers([]);
      return;
    }
    const id = selectedCustomer.customer_id ?? selectedCustomer.id;
    if (!id) return;
    loadCustomerDetailOffers(id);
  }, [showDetailsModal, selectedCustomer?.customer_id, selectedCustomer?.id, loadCustomerDetailOffers]);

  const openGrantOfferForCustomer = async (customer) => {
    setGrantOfferCustomer(customer);
    setShowGrantOfferModal(true);
    setSelectedGrantOfferId("");
    setGrantOfferQuantity(1);
    setLoadingGrantOffers(true);
    try {
      const token = localStorage.getItem("accessToken");
      const res = await axios.get(getApiUrl("offers"), {
        headers: { Authorization: `Bearer ${token}` },
        params: { active_only: "true" },
      });
      setGrantOfferList(res.data?.success && Array.isArray(res.data.offers) ? res.data.offers : []);
    } catch {
      setGrantOfferList([]);
      showError("Failed", "Could not load offers.");
    } finally {
      setLoadingGrantOffers(false);
    }
  };

  const handleGrantOfferSubmit = async () => {
    if (!selectedGrantOfferId || !grantOfferCustomer) return;
    const customerId = grantOfferCustomer.customer_id ?? grantOfferCustomer.id;
    if (!customerId) return;
    setGrantingOffer(true);
    try {
      const token = localStorage.getItem("accessToken");
      const res = await axios.post(
        getApiUrl("offers/grant"),
        {
          customer_id: customerId,
          offer_id: selectedGrantOfferId,
          earned_from_job_id: null,
          quantity: Math.max(1, parseInt(grantOfferQuantity, 10) || 1),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.success) {
        showSuccess("Offer granted", "Customer can use this offer on their next visit.");
        setShowGrantOfferModal(false);
        setGrantOfferCustomer(null);
        const selId = selectedCustomer?.customer_id ?? selectedCustomer?.id;
        if (showDetailsModal && selId === customerId) {
          loadCustomerDetailOffers(customerId);
        }
        fetchCustomers();
      }
    } catch (err) {
      showError("Failed", err.response?.data?.message || "Could not grant offer.");
    } finally {
      setGrantingOffer(false);
    }
  };

  // Calculate statistics
  const stats = {
    total: customers.length,
    withVehicles: customers.filter(c => (c.vehicles || []).length > 0).length,
    vip: customers.filter(c => normalizeBehaviourForForm(c.behaviour) === "VIP").length,
    recent: customers.filter(c => {
      const createdDate = new Date(c.created_at || c.updated_at);
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      return createdDate > thirtyDaysAgo;
    }).length
  };

  // Filter and sort customers
  const filteredCustomers = (Array.isArray(customers) ? customers : [])
    .filter((c) => {
      const q = search.toLowerCase();
      const matchesSearch = (
        (c.name || c.customer_name || "").toLowerCase().includes(q) ||
        (c.mobile || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.vehicles || []).some((v) =>
          (v.plate || "").toLowerCase().includes(q)
        )
      );

      if (filterStatus === "all") return matchesSearch;
      if (filterStatus === "withVehicles") return matchesSearch && (c.vehicles || []).length > 0;
      if (filterStatus === "vip") return matchesSearch && normalizeBehaviourForForm(c.behaviour) === "VIP";
      return matchesSearch;
    })
    .filter((c) => timestampInDateRange(c.created_at || c.updated_at, customerDateFrom, customerDateTo))
    .sort((a, b) => {
      switch (sortBy) {
        case "name":
          return (a.name || a.customer_name || "").localeCompare(b.name || b.customer_name || "");
        case "recent":
          return new Date(b.created_at || b.updated_at) - new Date(a.created_at || a.updated_at);
        case "vehicles":
          return (b.vehicles || []).length - (a.vehicles || []).length;
        default:
          return 0;
      }
    });

  const { slice: pagedCustomers, total: customersFilteredTotal, startIndex: customersStartIndex } = usePagedSlice(
    filteredCustomers,
    customersPage,
    STAFF_TABLE_PAGE_SIZE
  );

  const tableUi = {
    tableContainer: {
      overflowX: "auto",
      background: "#FFFFFF",
      borderRadius: "8px",
      border: "1px solid #E5E5E5",
      position: "relative",
    },
    table: { width: "100%", borderCollapse: "collapse", minWidth: 0 },
    tr: { borderBottom: "1px solid #E5E5E5", transition: "background 0.15s ease" },
    td: { padding: "12px 16px", fontSize: "13px", color: "#1A1A1A", verticalAlign: "middle" },
    badge: { display: "inline-block", padding: "3px 8px", borderRadius: "4px", fontSize: "11px", fontWeight: "500" },
    badgeVIP: { backgroundColor: "#FFF7ED", color: "#C2410C", border: "1px solid #FDBA74" },
    badgeRegular: { backgroundColor: "#EFF6FF", color: "#1E40AF", border: "1px solid #BFDBFE" },
    badgeProblematic: { backgroundColor: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA" },
    badgeCount: { backgroundColor: "#FF7A00", color: "#FFFFFF", padding: "2px 6px", borderRadius: "3px", fontSize: "10px", fontWeight: "600" },
  };

  const behaviourBadgeStyleFor = (raw) => {
    const b = normalizeBehaviourForForm(raw);
    if (b === "VIP") return tableUi.badgeVIP;
    if (b === "Premium") return { backgroundColor: "#F0FDF4", color: "#15803D", border: "1px solid #BBF7D0" };
    if (b === "Problematic") return tableUi.badgeProblematic;
    return tableUi.badgeRegular;
  };

  const handleOpenModal = (customer = null) => {
    setEditNewVehicles([]);
    setVehicleInlineEdit(null);
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        name: customer.name || customer.customer_name || "",
        phone: customer.phone || customer.mobile || "",
        email: customer.email || "",
        behaviour: normalizeBehaviourForForm(customer.behaviour || ""),
        tag: customer.tag || "normal",
      });
    } else {
      setEditingCustomer(null);
      setFormData({
        name: "",
        phone: "",
        email: "",
        behaviour: "",
        tag: "normal",
      });
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingCustomer(null);
    setEditNewVehicles([]);
    setVehicleInlineEdit(null);
  };

  const beginVehicleInlineEdit = (vehicle) => {
    const vid = getVehicleRecordId(vehicle);
    if (!vid) {
      showError(
        "Cannot edit",
        "This vehicle has no saved record ID (e.g. legacy placeholder). Add a new vehicle below or refresh after backend update."
      );
      return;
    }
    const nv = normalizeVehicleRecord(vehicle);
    setVehicleInlineEdit({
      vehicleId: vid,
      draft: {
        model: nv.model || "",
        year: nv.year != null ? String(nv.year) : "",
        plate: nv.plate || "",
        vin: nv.vin || "",
        color: nv.color || "",
        vehicle_type: nv.vehicle_type || "",
        odometer: nv.odometer != null ? String(nv.odometer) : "",
      },
    });
  };

  const updateVehicleInlineDraft = (field, value) => {
    const normalized = normalizeVehicleDraftField(field, value);
    setVehicleInlineEdit((prev) =>
      prev ? { ...prev, draft: { ...prev.draft, [field]: normalized } } : null
    );
  };

  const saveVehicleInlineEdit = async () => {
    if (!vehicleInlineEdit) return;
    const { vehicleId, draft } = vehicleInlineEdit;
    setSavingVehicleEdit(true);
    try {
      const updated = await updateExistingVehicle(vehicleId, draft);
      setEditingCustomer((prev) => {
        if (!prev?.vehicles) return prev;
        const nextVehicles = prev.vehicles.map((v) => {
          if (String(getVehicleRecordId(v)) !== String(vehicleId)) return v;
          return {
            ...v,
            id: updated.id ?? v.id,
            plate: updated.plate ?? draft.plate,
            model: updated.model ?? draft.model,
            year: updated.year != null ? updated.year : (draft.year ? Number(draft.year) : null),
            color: updated.color ?? draft.color,
            vin: updated.vin ?? draft.vin,
            vehicle_type: updated.vehicle_type ?? draft.vehicle_type,
            odometer: updated.odometer != null ? updated.odometer : v.odometer,
          };
        });
        return { ...prev, vehicles: nextVehicles };
      });
      setVehicleInlineEdit(null);
      showSuccess("Saved", "Vehicle updated.");
      fetchCustomers();
    } catch (err) {
      showError("Error", err?.message || "Failed to update vehicle");
    } finally {
      setSavingVehicleEdit(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const customerId = editingCustomer?.customer_id ?? editingCustomer?.id;
      if (editingCustomer) {
        await customersAPI.update(customerId, formData);
        const extraCheck = validateVehicleDraftsForSave(editNewVehicles);
        if (!extraCheck.ok) {
          showError("Validation Error", extraCheck.message);
          setLoading(false);
          return;
        }
        if (extraCheck.ready.length > 0) {
          await postNewVehiclesForCustomer(customerId, editNewVehicles, null);
        }
        showSuccess("Success", extraCheck.ready.length ? "Customer updated and new vehicles added" : "Customer updated successfully");
      } else {
        await customersAPI.create(formData);
        showSuccess("Success", "Customer added successfully");
      }

      fetchCustomers();
      setTimeout(() => {
        handleCloseModal();
      }, 1500);
    } catch (err) {
      console.error("Error saving customer:", err);
      showError("Error", err?.message || "Failed to save customer");
    } finally {
      setLoading(false);
    }
  };

  const updateOnboardVehicle = (index, field, value) => {
    const normalized = normalizeVehicleDraftField(field, value);
    setOnboardForm((prev) => {
      const vehicles = [...(prev.vehicles || [])];
      vehicles[index] = { ...vehicles[index], [field]: normalized };
      return { ...prev, vehicles };
    });
  };

  const addOnboardVehicleRow = () => {
    setOnboardForm((prev) => ({
      ...prev,
      vehicles: [...(prev.vehicles || []), emptyVehicleDraft()],
    }));
  };

  const removeOnboardVehicleRow = (index) => {
    setOnboardForm((prev) => {
      const vehicles = [...(prev.vehicles || [])];
      if (vehicles.length <= 1) return prev;
      vehicles.splice(index, 1);
      return { ...prev, vehicles };
    });
  };

  const updateEditNewVehicle = (index, field, value) => {
    const normalized = normalizeVehicleDraftField(field, value);
    setEditNewVehicles((rows) => {
      const next = [...rows];
      next[index] = { ...next[index], [field]: normalized };
      return next;
    });
  };

  const addEditVehicleRow = () => {
    setEditNewVehicles((rows) => [...rows, emptyVehicleDraft()]);
  };

  const removeEditVehicleRow = (index) => {
    setEditNewVehicles((rows) => rows.filter((_, i) => i !== index));
  };

  // Delete customer


  // View customer details
  const handleViewDetails = (customer) => {
    setSelectedCustomer(customer);
    setShowDetailsModal(true);
  };

  // Handle opening onboarding form
  const handleOpenOnboardForm = () => {
    setOnboardForm({
      customerName: "",
      customerEmail: "",
      customerPhone: "",
      customerAddress: "",
      customerBehaviour: "",
      customerTag: "normal",
      vehicles: [emptyVehicleDraft()],
      locationId: "",
    });
    setShowOnboardForm(true);
  };

  // Handle closing onboarding form
  const handleCloseOnboardForm = () => {
    setShowOnboardForm(false);
  };

  // Handle onboarding form input changes
  const handleOnboardFormChange = (e) => {
    const { name, value } = e.target;
    setOnboardForm(prev => ({ ...prev, [name]: value }));
  };

  // Handle onboarding form submission
  const handleOnboardSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Validate required fields
      if (!onboardForm.customerName || !onboardForm.customerPhone) {
        showError("Validation Error", "Please fill in customer name and phone number");
        setLoading(false);
        return;
      }
      const vehicleCheck = validateVehicleDraftsForSave(onboardForm.vehicles || []);
      if (vehicleCheck.ready.length === 0) {
        showError("Validation Error", "Add at least one vehicle with model and plate number");
        setLoading(false);
        return;
      }
      if (!vehicleCheck.ok) {
        showError("Validation Error", vehicleCheck.message);
        setLoading(false);
        return;
      }

      const customerData = {
        name: onboardForm.customerName,
        email: onboardForm.customerEmail,
        phone: onboardForm.customerPhone,
        mobile: onboardForm.customerPhone,
        address: onboardForm.customerAddress,
        behaviour: onboardForm.customerBehaviour,
        tag: onboardForm.customerTag,
      };

      const customerResponse = await customersAPI.create(customerData);

      if (customerResponse && customerResponse.id) {
        await postNewVehiclesForCustomer(
          customerResponse.id,
          onboardForm.vehicles,
          onboardForm.locationId || null
        );
        showSuccess("Success", "Customer and vehicles onboarded successfully");
        fetchCustomers();
        setTimeout(() => {
          handleCloseOnboardForm();
        }, 1500);
      } else {
        throw new Error("Failed to create customer");
      }
    } catch (err) {
      console.error('Error onboarding customer:', err);
      showError("Error", 'Failed to onboard customer: ' + (err.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  useLiveRefresh(fetchCustomers);

  return (
    <div className="tier2-layout-content customers-container">
      {/* Page Header */}
      <div className="tier0-compact-card customers-header">
        <div className="customers-header-content">
          <div className="customers-header-left">
            <div className="customers-header-icon">
              <FiUsers />
            </div>
            <div className="customers-header-text">
              <h1>Customers</h1>
              <p>Manage customer information</p>
            </div>
          </div>
          <div className="customers-header-actions">
            <button
              className="tier0-btn tier0-btn-secondary customers-header-btn"
              onClick={fetchCustomers}
              disabled={loading}
            >
              <FiRefreshCw className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            <button
              className="tier0-btn tier0-btn-primary customers-header-btn"
              onClick={handleOpenOnboardForm}
            >
              <FiPlus /> Onboard Customer
            </button>
          </div>
        </div>
      </div>

      {/* Statistics Cards */}
      <div className="customers-stats-grid">
        <div className="tier0-compact-card customers-stat-card crm-primary">
          <div className="customers-stat-content">
            <div className="customers-stat-text">
              <p>Total</p>
              <p>{stats.total}</p>
            </div>
            <div className="customers-stat-icon crm-primary">
              <FiUsers />
            </div>
          </div>
        </div>

        <div className="tier0-compact-card customers-stat-card green">
          <div className="customers-stat-content">
            <div className="customers-stat-text">
              <p>With Vehicles</p>
              <p>{stats.withVehicles}</p>
            </div>
            <div className="customers-stat-icon green">
              <FaCar />
            </div>
          </div>
        </div>

        <div className="tier0-compact-card customers-stat-card orange">
          <div className="customers-stat-content">
            <div className="customers-stat-text">
              <p>VIP</p>
              <p>{stats.vip}</p>
            </div>
            <div className="customers-stat-icon orange">
              <FaUserFriends />
            </div>
          </div>
        </div>

        <div className="tier0-compact-card customers-stat-card purple">
          <div className="customers-stat-content">
            <div className="customers-stat-text">
              <p>Recent</p>
              <p>{stats.recent}</p>
            </div>
            <div className="customers-stat-icon purple">
              <FaChartLine />
            </div>
          </div>
        </div>
      </div>

      {/* Notifications handled globally via NotificationContainer */}

      {/* Filters and Search */}
      <div className="tier0-compact-card customers-filters">
        <div className="customers-filters-content">
          {/* Search */}
          <div className="tier0-search-container customers-search-container">
            <FiSearch className="tier0-search-icon" />
            <input
              type="text"
              className="tier0-search-input customers-search-input"
              placeholder="Search customers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                className="customers-search-clear"
                onClick={() => setSearch("")}
              >
                <FiX />
              </button>
            )}
          </div>

          {/* Filter */}
          <div className="customers-filter-group">
            <FiFilter className="customers-filter-icon" />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="tier0-form-select customers-filter-select"
            >
              <option value="all">All</option>
              <option value="withVehicles">With Vehicles</option>
              <option value="vip">VIP</option>
            </select>
          </div>

          {/* Sort */}
          <div className="customers-sort-group">
            <span className="customers-sort-label">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="tier0-form-select customers-sort-select"
            >
              <option value="name">Name</option>
              <option value="recent">Recent</option>
              <option value="vehicles">Vehicles</option>
            </select>
          </div>

          <div className="customers-date-range-group">
            <FiCalendar className="customers-filter-icon" />
            <span className="customers-sort-label">Added</span>
            <input
              type="date"
              value={customerDateFrom}
              onChange={(e) => setCustomerDateFrom(e.target.value)}
              title="From"
              className="tier0-form-select customers-sort-select customers-date-input"
            />
            <input
              type="date"
              value={customerDateTo}
              onChange={(e) => setCustomerDateTo(e.target.value)}
              title="To"
              className="tier0-form-select customers-sort-select customers-date-input"
            />
          </div>
        </div>
      </div>

      {/* Customers table */}
      <div style={{ ...tableUi.tableContainer, ...staffTableSurface, overflow: "hidden", padding: 0 }}>
        <div className={TIER1_TABLE_SCROLL} style={{ ...staffTableScrollWrap, maxHeight: "min(65vh, 640px)" }}>
          <table style={{ ...tableUi.table, ...staffTableLayout, minWidth: 760 }}>
            <thead>
              <tr>
                <th style={staffStickyTh({ width: "4%", textAlign: "center" })}>#</th>
                <th style={staffStickyTh({ width: "18%" })}>Customer</th>
                <th style={staffStickyTh({ width: "14%" })}>Phone</th>
                <th style={staffStickyTh({ width: "20%" })}>Email</th>
                <th style={staffStickyTh({ width: "10%" })}>Behaviour</th>
                <th style={staffStickyTh({ width: "22%" })}>Vehicles</th>
                <th style={staffStickyTh({ width: "12%", textAlign: "center" })}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !customers.length ? (
                <tr>
                  <td colSpan={7} style={{ padding: 0 }}>
                    <CrmSkeleton name="tier2-customers-table" loading layout="tier2-table-page">
                      <div style={{ minHeight: 260, width: "100%" }} />
                    </CrmSkeleton>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ ...tableUi.td, padding: "40px 16px", textAlign: "center", color: "#667085" }}>
                    <FiUsers style={{ fontSize: 36, marginBottom: 8, opacity: 0.5 }} />
                    <h3 style={{ margin: "0 0 6px 0", fontSize: 16, color: "#1A1A1A", fontWeight: 600 }}>
                      {search ? "No customers found" : "No customers yet"}
                    </h3>
                    <p style={{ margin: 0, fontSize: 13 }}>
                      {search ? "Try adjusting your search criteria" : "Add your first customer to get started"}
                    </p>
                  </td>
                </tr>
              ) : (
                pagedCustomers.map((customer, idx) => {
                  const vInfo = vehiclesSummary(customer.vehicles);
                  const displayName = customer.name || customer.customer_name || "Unknown Customer";
                  const rowNum = customersStartIndex + idx + 1;
                  return (
                    <tr
                      key={customerRowKey(customer, idx)}
                      style={{ ...tableUi.tr, background: idx % 2 === 0 ? "#ffffff" : "#f9f9f9" }}
                    >
                      <td style={{ ...tableUi.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>
                        {rowNum}
                      </td>
                      <td style={{ ...tableUi.td, ...staffTdFixed() }} title={displayName}>
                        <span style={{ fontWeight: 600, color: "#1A1A1A" }}>{displayName}</span>
                        {customer.tag && customer.tag !== "normal" && (
                          <span style={{ display: "block", fontSize: 10, color: "#667085", marginTop: 2 }}>{customer.tag}</span>
                        )}
                      </td>
                      <td style={{ ...tableUi.td, ...staffTdFixed() }} title={customer.mobile || customer.phone || ""}>
                        {customer.mobile || customer.phone || "—"}
                      </td>
                      <td style={{ ...tableUi.td, ...staffTdFixed() }} title={customer.email || ""}>
                        {customer.email || "—"}
                      </td>
                      <td style={{ ...tableUi.td, ...staffTdFixed() }}>
                        {customer.behaviour ? (
                          <span
                            style={{
                              ...tableUi.badge,
                              ...behaviourBadgeStyleFor(customer.behaviour),
                            }}
                          >
                            {formatBehaviourDisplay(customer.behaviour)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={{ ...tableUi.td, ...staffTdFixed() }} title={vInfo.title || undefined}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                          {(customer.vehicles || []).length > 0 && (
                            <span style={tableUi.badgeCount}>{(customer.vehicles || []).length}</span>
                          )}
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {vInfo.text}
                          </span>
                        </span>
                      </td>
                      <td style={{ ...tableUi.td, ...staffTdFixed(), textAlign: "center", whiteSpace: "nowrap", overflow: "visible" }}>
                        <button
                          type="button"
                          title="View details"
                          style={{
                            padding: "8px",
                            marginRight: 4,
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #D0D5DD",
                            borderRadius: 6,
                            color: "#344054",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minWidth: 36,
                          }}
                          onClick={() => handleViewDetails(customer)}
                        >
                          <FiEye size={16} />
                        </button>
                        <button
                          type="button"
                          title="Edit customer"
                          style={{
                            padding: "8px",
                            marginRight: 4,
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #FF7A00",
                            borderRadius: 6,
                            color: "#FF7A00",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minWidth: 36,
                          }}
                          onClick={() => handleOpenModal(customer)}
                        >
                          <FiEdit size={16} />
                        </button>
                        <button
                          type="button"
                          title="Grant offer to customer"
                          style={{
                            padding: "8px",
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #D0D5DD",
                            borderRadius: 6,
                            color: "#FF7A00",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            minWidth: 36,
                          }}
                          onClick={() => openGrantOfferForCustomer(customer)}
                        >
                          <FiGift size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {customersFilteredTotal > 0 && (
          <TablePagination
            page={customersPage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={customersFilteredTotal}
            onPageChange={setCustomersPage}
            itemLabel="customers"
          />
        )}
      </div>

      {/* Add/Edit Customer Modal */}
      {showModal && (
        <div className="tier0-modal-overlay" onClick={handleCloseModal} style={{ zIndex: 99999 }}>
          <div className="tier0-modal" style={{ maxWidth: editingCustomer ? "1040px" : "500px", width: "100%" }} onClick={(e) => e.stopPropagation()}>
            <div className="tier0-modal-header">
              <div className="customers-modal-header">
                <div className="customers-modal-header-icon">
                  <FiUser />
                </div>
                <h2 className="tier0-modal-title customers-modal-title">
                  {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
                </h2>
              </div>
              <button className="tier0-modal-close" onClick={handleCloseModal}>
                <FiX />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="tier0-modal-body customers-modal-form">
                {editingCustomer ? (
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(280px, 1fr)", gap: 24, alignItems: "start" }}>
                    <div className="customers-modal-form-grid">
                      <div className="tier0-form-group customers-modal-form-group">
                        <label className="tier0-form-label customers-modal-form-label">
                          Customer Name
                          <span className="customers-modal-form-label-required">*</span>
                        </label>
                        <input
                          type="text"
                          className="tier0-form-input customers-modal-form-input"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          required
                          placeholder="e.g., John Doe"
                        />
                      </div>
                      <div className="tier0-form-group">
                        <PhoneInput
                          label="Phone"
                          value={formData.phone}
                          onChange={(fullPhone) => setFormData((prev) => ({ ...prev, phone: fullPhone }))}
                          defaultCountry={defaultPhoneCountry}
                        />
                      </div>
                      <div className="tier0-form-group customers-modal-form-group">
                        <label className="tier0-form-label customers-modal-form-label">Email</label>
                        <input
                          type="email"
                          className="tier0-form-input customers-modal-form-input"
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          placeholder="e.g., john@example.com"
                        />
                      </div>
                      <div className="tier0-form-group customers-modal-form-group">
                        <label className="tier0-form-label customers-modal-form-label">Behaviour</label>
                        <select
                          className="tier0-form-select customers-modal-form-select"
                          value={formData.behaviour}
                          onChange={(e) => setFormData({ ...formData, behaviour: e.target.value })}
                        >
                          <BehaviourSelectOptions />
                        </select>
                      </div>
                      <div className="tier0-form-group customers-modal-form-group">
                        <label className="tier0-form-label customers-modal-form-label">Priority</label>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.5rem" }}>
                          <span style={{ fontSize: "0.875rem", color: formData.tag === "normal" ? "#10b981" : "#94a3b8", fontWeight: formData.tag === "normal" ? "600" : "400" }}>
                            Normal
                          </span>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, tag: formData.tag === "normal" ? "high" : "normal" })}
                            style={{
                              width: "60px",
                              height: "30px",
                              borderRadius: "15px",
                              border: "none",
                              background: formData.tag === "high" ? "#ef4444" : "#d1d5db",
                              position: "relative",
                              cursor: "pointer",
                              transition: "background-color 0.3s ease",
                              padding: 0,
                            }}
                          >
                            <div
                              style={{
                                width: "26px",
                                height: "26px",
                                borderRadius: "50%",
                                background: "white",
                                position: "absolute",
                                top: "2px",
                                left: formData.tag === "high" ? "32px" : "2px",
                                transition: "left 0.3s ease",
                                boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                              }}
                            />
                          </button>
                          <span style={{ fontSize: "0.875rem", color: formData.tag === "high" ? "#ef4444" : "#94a3b8", fontWeight: formData.tag === "high" ? "600" : "400" }}>
                            High Priority
                          </span>
                        </div>
                      </div>
                    </div>
                    <div style={{ borderLeft: "1px solid #e2e8f0", paddingLeft: 20, minWidth: 0 }}>
                      <h4 style={{ margin: "0 0 12px 0", fontSize: 13, fontWeight: 600, color: "#334155", display: "flex", alignItems: "center", gap: 6 }}>
                        <FaCar style={{ fontSize: 14, color: "#64748b" }} /> Current vehicles
                      </h4>
                      <p style={{ margin: "0 0 10px 0", fontSize: 11, color: "#64748b" }}>
                        Double-click a vehicle to edit details.
                      </p>
                      {(editingCustomer.vehicles || []).length === 0 ? (
                        <p style={{ margin: "0 0 16px 0", fontSize: 12, color: "#64748b" }}>No vehicles on file yet.</p>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                          {(editingCustomer.vehicles || []).map((vehicle, vi) => {
                            const vid = getVehicleRecordId(vehicle);
                            const nv = normalizeVehicleRecord(vehicle);
                            const isEditing =
                              vehicleInlineEdit && String(vehicleInlineEdit.vehicleId) === String(vid);
                            if (isEditing) {
                              const d = vehicleInlineEdit.draft;
                              return (
                                <div
                                  key={String(vid ?? `idx-${vi}`)}
                                  style={{
                                    border: "2px solid #FF7A00",
                                    borderRadius: 8,
                                    padding: 10,
                                    background: "#FFFBF7",
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
                                    <span style={{ fontSize: 12, fontWeight: 600, color: "#1e293b" }}>Edit vehicle</span>
                                    <div style={{ display: "flex", gap: 8 }}>
                                      <button
                                        type="button"
                                        className="tier0-btn tier0-btn-secondary"
                                        style={{ padding: "4px 10px", fontSize: 12 }}
                                        disabled={savingVehicleEdit}
                                        onClick={() => setVehicleInlineEdit(null)}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        className="tier0-btn tier0-btn-primary"
                                        style={{ padding: "4px 12px", fontSize: 12 }}
                                        disabled={savingVehicleEdit}
                                        onClick={saveVehicleInlineEdit}
                                      >
                                        {savingVehicleEdit ? "Saving…" : "Save vehicle"}
                                      </button>
                                    </div>
                                  </div>
                                  <VehicleTypeSelect
                                    required
                                    value={d.vehicle_type || ""}
                                    onChange={(vehicle_type) => updateVehicleInlineDraft("vehicle_type", vehicle_type)}
                                    style={{ marginBottom: 8 }}
                                    selectStyle={{ padding: "8px 12px" }}
                                  />
                                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                    <input className="tier0-form-input customers-modal-form-input" placeholder="Model *" value={d.model} maxLength={VEHICLE_FIELD_MAX.MODEL} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => updateVehicleInlineDraft("model", e.target.value)} />
                                    <input className="tier0-form-input customers-modal-form-input" placeholder="Year" value={d.year} maxLength={VEHICLE_FIELD_MAX.YEAR_DIGITS} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => updateVehicleInlineDraft("year", e.target.value)} />
                                    <input className="tier0-form-input customers-modal-form-input" style={{ gridColumn: "1 / -1" }} placeholder="Plate *" value={d.plate} maxLength={VEHICLE_FIELD_MAX.PLATE} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => updateVehicleInlineDraft("plate", e.target.value)} />
                                    <input className="tier0-form-input customers-modal-form-input" placeholder="VIN" value={d.vin} maxLength={VEHICLE_FIELD_MAX.VIN} autoCapitalize="characters" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => updateVehicleInlineDraft("vin", e.target.value)} />
                                    <input className="tier0-form-input customers-modal-form-input" placeholder="Color" value={d.color} maxLength={VEHICLE_FIELD_MAX.COLOR} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => updateVehicleInlineDraft("color", e.target.value)} />
                                    <input className="tier0-form-input customers-modal-form-input" style={{ gridColumn: "1 / -1" }} placeholder="Odometer" value={d.odometer} maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS} inputMode="numeric" onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} onChange={(e) => updateVehicleInlineDraft("odometer", e.target.value)} />
                                  </div>
                                </div>
                              );
                            }
                            return (
                              <div
                                key={String(vid ?? `idx-${vi}`)}
                                role="button"
                                tabIndex={0}
                                title={vid ? "Double-click to edit" : "Cannot edit — no vehicle record ID"}
                                onDoubleClick={() => beginVehicleInlineEdit(vehicle)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    beginVehicleInlineEdit(vehicle);
                                  }
                                }}
                                style={{
                                  border: "1px solid #e2e8f0",
                                  borderRadius: 8,
                                  padding: 10,
                                  background: "#f8fafc",
                                  cursor: vid ? "pointer" : "not-allowed",
                                  opacity: vid ? 1 : 0.85,
                                }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                  <span style={{ fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{nv.model || "Vehicle"}</span>
                                  <span style={tableUi.badgeCount}>{formatVehicleDetailValue(nv.plate, "—")}</span>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, color: "#64748b" }}>
                                  <span>Year: {formatVehicleDetailValue(nv.year)}</span>
                                  <span>Color: {formatVehicleDetailValue(nv.color)}</span>
                                  <span>VIN: {formatVehicleDetailValue(nv.vin)}</span>
                                  <span>Odo: {formatVehicleDetailValue(nv.odometer)}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                          <label className="tier0-form-label customers-modal-form-label" style={{ marginBottom: 0 }}>
                            Add another vehicle
                          </label>
                          <button
                            type="button"
                            className="tier0-btn tier0-btn-secondary"
                            style={{ padding: "4px 10px", fontSize: 12 }}
                            onClick={addEditVehicleRow}
                          >
                            <FiPlus size={14} /> Add another vehicle
                          </button>
                        </div>
                        <p style={{ margin: "0 0 10px 0", fontSize: 12, color: "#64748b" }}>
                          Model and plate required per row. Saved when you update the customer.
                        </p>
                        {editNewVehicles.map((v, idx) => (
                          <div
                            key={`t2-ev-${idx}`}
                            style={{
                              border: "1px solid #e2e8f0",
                              borderRadius: 8,
                              padding: 10,
                              marginBottom: 10,
                              background: "#ffffff",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                              <span style={{ fontSize: 12, fontWeight: 600 }}>New vehicle {idx + 1}</span>
                              <button type="button" style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }} onClick={() => removeEditVehicleRow(idx)}>
                                <FiX size={16} />
                              </button>
                            </div>
                            <VehicleTypeSelect
                              required
                              value={v.vehicle_type || ""}
                              onChange={(vehicle_type) => updateEditNewVehicle(idx, "vehicle_type", vehicle_type)}
                              style={{ marginBottom: 8 }}
                              selectStyle={{ padding: "8px 12px" }}
                            />
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              <input className="tier0-form-input customers-modal-form-input" placeholder="Model *" value={v.model} maxLength={VEHICLE_FIELD_MAX.MODEL} onChange={(e) => updateEditNewVehicle(idx, "model", e.target.value)} />
                              <input className="tier0-form-input customers-modal-form-input" placeholder="Year" value={v.year} maxLength={VEHICLE_FIELD_MAX.YEAR_DIGITS} onChange={(e) => updateEditNewVehicle(idx, "year", e.target.value)} />
                              <input className="tier0-form-input customers-modal-form-input" style={{ gridColumn: "1 / -1" }} placeholder="Plate *" value={v.plate} maxLength={VEHICLE_FIELD_MAX.PLATE} onChange={(e) => updateEditNewVehicle(idx, "plate", e.target.value)} />
                              <input className="tier0-form-input customers-modal-form-input" placeholder="VIN" value={v.vin} maxLength={VEHICLE_FIELD_MAX.VIN} autoCapitalize="characters" onChange={(e) => updateEditNewVehicle(idx, "vin", e.target.value)} />
                              <input className="tier0-form-input customers-modal-form-input" placeholder="Color" value={v.color} maxLength={VEHICLE_FIELD_MAX.COLOR} onChange={(e) => updateEditNewVehicle(idx, "color", e.target.value)} />
                              <input className="tier0-form-input customers-modal-form-input" style={{ gridColumn: "1 / -1" }} placeholder="Odometer" value={v.odometer} maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS} inputMode="numeric" onChange={(e) => updateEditNewVehicle(idx, "odometer", e.target.value)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="customers-modal-form-grid">
                    <div className="tier0-form-group customers-modal-form-group">
                      <label className="tier0-form-label customers-modal-form-label">
                        Customer Name
                        <span className="customers-modal-form-label-required">*</span>
                      </label>
                      <input
                        type="text"
                        className="tier0-form-input customers-modal-form-input"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                        placeholder="e.g., John Doe"
                      />
                    </div>
                    <div className="tier0-form-group">
                      <PhoneInput
                        label="Phone"
                        value={formData.phone}
                        onChange={(fullPhone) => setFormData((prev) => ({ ...prev, phone: fullPhone }))}
                        defaultCountry={defaultPhoneCountry}
                      />
                    </div>
                    <div className="tier0-form-group customers-modal-form-group">
                      <label className="tier0-form-label customers-modal-form-label">Email</label>
                      <input
                        type="email"
                        className="tier0-form-input customers-modal-form-input"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="e.g., john@example.com"
                      />
                    </div>
                    <div className="tier0-form-group customers-modal-form-group">
                      <label className="tier0-form-label customers-modal-form-label">Behaviour</label>
                      <select
                        className="tier0-form-select customers-modal-form-select"
                        value={formData.behaviour}
                        onChange={(e) => setFormData({ ...formData, behaviour: e.target.value })}
                      >
                        <BehaviourSelectOptions />
                      </select>
                    </div>
                    <div className="tier0-form-group customers-modal-form-group">
                      <label className="tier0-form-label customers-modal-form-label">Priority</label>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.5rem" }}>
                        <span style={{ fontSize: "0.875rem", color: formData.tag === "normal" ? "#10b981" : "#94a3b8", fontWeight: formData.tag === "normal" ? "600" : "400" }}>
                          Normal
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, tag: formData.tag === "normal" ? "high" : "normal" })}
                          style={{
                            width: "60px",
                            height: "30px",
                            borderRadius: "15px",
                            border: "none",
                            background: formData.tag === "high" ? "#ef4444" : "#d1d5db",
                            position: "relative",
                            cursor: "pointer",
                            transition: "background-color 0.3s ease",
                            padding: 0,
                          }}
                        >
                          <div
                            style={{
                              width: "26px",
                              height: "26px",
                              borderRadius: "50%",
                              background: "white",
                              position: "absolute",
                              top: "2px",
                              left: formData.tag === "high" ? "32px" : "2px",
                              transition: "left 0.3s ease",
                              boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
                            }}
                          />
                        </button>
                        <span style={{ fontSize: "0.875rem", color: formData.tag === "high" ? "#ef4444" : "#94a3b8", fontWeight: formData.tag === "high" ? "600" : "400" }}>
                          High Priority
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="tier0-modal-footer customers-modal-footer">
                <button
                  type="button"
                  className="tier0-btn tier0-btn-secondary customers-modal-footer-btn"
                  onClick={handleCloseModal}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="tier0-btn tier0-btn-primary customers-modal-footer-btn customers-modal-footer-btn-primary"
                  disabled={loading}
                >
                  <FiSave />
                  {loading ? 'Saving...' : (editingCustomer ? 'Update' : 'Create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Details Modal */}
      {showDetailsModal && selectedCustomer && (
        <div className="tier0-modal-overlay" onClick={() => setShowDetailsModal(false)} style={{ zIndex: 99999 }}>
          <div className="tier0-modal" style={{ maxWidth: "800px", width: "100%" }} onClick={(e) => e.stopPropagation()}>
            <div className="tier0-modal-header">
              <div className="customers-modal-header">
                <div className="customers-modal-header-icon">
                  <FiUser />
                </div>
                <h2 className="tier0-modal-title customers-modal-title">
                  Customer Details
                </h2>
              </div>
              <button className="tier0-modal-close" onClick={() => setShowDetailsModal(false)}>
                <FiX />
              </button>
            </div>

            <div className="tier0-modal-body" style={{ padding: '1rem' }}>
              {/* Customer Info Header */}
              <div style={{
                marginBottom: '1rem',
                padding: '0.75rem',
                background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%)',
                borderRadius: '8px',
                border: '1px solid rgba(59, 130, 246, 0.1)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <h3 style={{ margin: 0, fontSize: '1.125rem', color: '#1e293b', fontWeight: '700' }}>
                    {selectedCustomer.name || selectedCustomer.customer_name || "Unknown"}
                  </h3>
                  {selectedCustomer.behaviour && (
                    <span
                      style={{
                        ...tableUi.badge,
                        ...behaviourBadgeStyleFor(selectedCustomer.behaviour),
                        fontSize: "0.625rem",
                        padding: "0.125rem 0.375rem",
                      }}
                    >
                      {formatBehaviourDisplay(selectedCustomer.behaviour)}
                    </span>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      background: 'rgba(59, 130, 246, 0.1)',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FiPhone style={{ fontSize: '0.75rem', color: '#3b82f6' }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Phone</div>
                      <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>
                        {selectedCustomer.mobile || selectedCustomer.phone || "—"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      background: 'rgba(34, 197, 94, 0.1)',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FiMail style={{ fontSize: '0.75rem', color: '#22c55e' }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Email</div>
                      <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>
                        {selectedCustomer.email || "—"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{
                      width: '24px',
                      height: '24px',
                      background: 'rgba(168, 85, 247, 0.1)',
                      borderRadius: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FaCar style={{ fontSize: '0.75rem', color: '#a855f7' }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Vehicles</div>
                      <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>
                        {(selectedCustomer.vehicles || []).length} registered
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Vehicles Section */}
              <div style={{ marginBottom: '1rem' }}>
                <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem', color: '#1e293b', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <FaCar style={{ fontSize: '0.875rem' }} /> Vehicles
                </h3>
                {(selectedCustomer.vehicles || []).length === 0 ? (
                  <div className="tier0-compact-card" style={{
                    textAlign: 'center',
                    padding: '1.5rem 0.75rem',
                    color: '#64748b',
                    background: 'linear-gradient(135deg, rgba(156, 163, 175, 0.05) 0%, rgba(107, 114, 128, 0.05) 100%)',
                    border: '1px solid rgba(156, 163, 175, 0.1)'
                  }}>
                    <FaCar size={32} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: '0.75rem' }}>No vehicles registered yet.</p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.75rem' }}>
                    {(selectedCustomer.vehicles || []).map((vehicle, i) => {
                      const nv = normalizeVehicleRecord(vehicle);
                      return (
                      <div key={i} className="tier0-compact-card" style={{
                        background: 'linear-gradient(135deg, rgba(255,255,255,0.9) 0%, rgba(248,250,252,0.9) 100%)',
                        border: '1px solid rgba(226,232,240,0.6)',
                        transition: 'all 0.2s ease',
                        padding: '0.75rem'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                          <h4 style={{ margin: 0, fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.25rem', color: '#1e293b' }}>
                            <FaCar style={{ color: '#667085', fontSize: '0.75rem' }} /> {nv.model || "Unknown Model"}
                          </h4>
                          <span className="tier0-badge tier0-badge-info" style={{ fontSize: '0.625rem', padding: '0.125rem 0.375rem' }}>
                            {formatVehicleDetailValue(nv.plate, "No Plate")}
                          </span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
                          <div>
                            <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.125rem' }}>Year</div>
                            <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>{formatVehicleDetailValue(nv.year)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.125rem' }}>Color</div>
                            <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>{formatVehicleDetailValue(nv.color)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.125rem' }}>VIN</div>
                            <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>{formatVehicleDetailValue(nv.vin)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.625rem', color: '#64748b', fontWeight: '600', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.125rem' }}>Odometer</div>
                            <div style={{ fontSize: '0.75rem', color: '#1e293b', fontWeight: '500' }}>{formatVehicleDetailValue(nv.odometer)}</div>
                          </div>
                        </div>
                      </div>
                    );})}
                  </div>
                )}
              </div>

              <div style={{ marginBottom: "1rem" }}>
                <h3 style={{ margin: "0 0 0.75rem 0", fontSize: "1rem", color: "#1e293b", fontWeight: "600", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                  <FiGift style={{ fontSize: "0.875rem" }} />{" "}Offers & discounts (wallet)
                </h3>
                {loadingDetailOffers ? (
                  <CrmSkeleton name="tier2-customer-wallet" loading layout="tier2-card-block">
                    <div style={{ minHeight: 120, width: "100%" }} />
                  </CrmSkeleton>
                ) : detailCustomerOffers.length === 0 ? (
                  <div
                    className="tier0-compact-card"
                    style={{
                      textAlign: "center",
                      padding: "1.25rem 0.75rem",
                      color: "#64748b",
                      background: "linear-gradient(135deg, rgba(156, 163, 175, 0.05) 0%, rgba(107, 114, 128, 0.05) 100%)",
                      border: "1px solid rgba(156, 163, 175, 0.1)",
                    }}
                  >
                    <FiGift size={28} style={{ marginBottom: "0.5rem", opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: "0.75rem" }}>No offers in this customer&apos;s wallet yet.</p>
                  </div>
                ) : (
                  <div className="tier0-compact-card" style={{ padding: 0, overflow: "hidden" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: "#f7fafc" }}>
                          <th style={{ padding: "8px 10px", textAlign: "left", color: "#64748b", fontWeight: 600 }}>Offer</th>
                          <th style={{ padding: "8px 10px", textAlign: "left", color: "#64748b", fontWeight: 600 }}>Type</th>
                          <th style={{ padding: "8px 10px", textAlign: "right", color: "#64748b", fontWeight: 600 }}>Qty</th>
                          <th style={{ padding: "8px 10px", textAlign: "right", color: "#64748b", fontWeight: 600 }}>Remaining</th>
                          <th style={{ padding: "8px 10px", textAlign: "left", color: "#64748b", fontWeight: 600 }}>Granted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailCustomerOffers.map((co) => {
                          let typeLabel = co.offer_type || "—";
                          if (co.offer_type === "free_service") typeLabel = "Free service";
                          else if (co.offer_type === "discount_percent" && co.discount_value != null) typeLabel = `${co.discount_value}% off`;
                          else if (co.offer_type === "discount_fixed" && co.discount_value != null) typeLabel = `Fixed ${co.discount_value}`;
                          const earned = co.earned_at
                            ? new Date(co.earned_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
                            : "—";
                          const depleted = co.remaining === 0;
                          return (
                            <tr key={co.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "8px 10px", fontWeight: 600, color: "#1e293b" }}>{co.name || "Offer"}</td>
                              <td style={{ padding: "8px 10px", color: "#475569" }}>{typeLabel}</td>
                              <td style={{ padding: "8px 10px", textAlign: "right", color: "#475569" }}>{co.quantity ?? "—"}</td>
                              <td
                                style={{
                                  padding: "8px 10px",
                                  textAlign: "right",
                                  color: depleted ? "#b91c1c" : "#15803d",
                                  fontWeight: 600,
                                }}
                              >
                                {co.remaining != null ? co.remaining : "—"}
                              </td>
                              <td style={{ padding: "8px 10px", color: "#64748b" }}>{earned}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Job History Section */}
              <div>
                <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem', color: '#1e293b', fontWeight: '600', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <FiCalendar style={{ fontSize: '0.875rem' }} /> Service History
                </h3>
                {(selectedCustomer.jobs || []).length === 0 ? (
                  <div className="tier0-compact-card" style={{
                    textAlign: 'center',
                    padding: '1.5rem 0.75rem',
                    color: '#64748b',
                    background: 'linear-gradient(135deg, rgba(156, 163, 175, 0.05) 0%, rgba(107, 114, 128, 0.05) 100%)',
                    border: '1px solid rgba(156, 163, 175, 0.1)'
                  }}>
                    <FiCalendar size={32} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: '0.75rem' }}>No service history available.</p>
                  </div>
                ) : (
                  <div className="tier0-compact-card" style={{ marginTop: 0, background: 'transparent', padding: 0 }}>
                    <div className="tier0-table" style={{ margin: 0, background: 'transparent' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: '#f7fafc' }}>
                            <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.625rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4a5568', borderBottom: '2px solid #e2e8f0' }}>Date</th>
                            <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.625rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4a5568', borderBottom: '2px solid #e2e8f0' }}>Vehicle</th>
                            <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.625rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4a5568', borderBottom: '2px solid #e2e8f0' }}>Job ID</th>
                            <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.625rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#4a5568', borderBottom: '2px solid #e2e8f0' }}>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(selectedCustomer.jobs || []).map((job, i) => (
                            <tr key={i} style={{ transition: 'all 0.2s ease' }}>
                              <td style={{ padding: '0.75rem', fontSize: '0.75rem', color: '#1a202c', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}>
                                {job.created_at ? new Date(job.created_at).toLocaleDateString('en-GB', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric'
                                }) : '—'}
                              </td>
                              <td style={{ padding: '0.75rem', fontSize: '0.75rem', color: '#1a202c', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}>
                                {job.vehicle || "— • —"}
                              </td>
                              <td style={{ padding: '0.75rem', fontSize: '0.75rem', color: '#1a202c', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}>
                                <span style={{ color: '#FF7A00', fontWeight: 600 }}>
                                  #{job.job_id}
                                </span>
                              </td>
                              <td style={{ padding: '0.75rem', fontSize: '0.75rem', color: '#1a202c', borderBottom: '1px solid #f1f5f9', verticalAlign: 'middle' }}>
                                <span className={`tier0-badge ${job.status === 'completed' || job.status === 'Completed' ? 'tier0-badge-success' :
                                  job.status === 'in_progress' || job.status === 'In Progress' ? 'tier0-badge-warning' :
                                    job.status === 'waiting' || job.status === 'Waiting' || job.status === 'pending' || job.status === 'Pending' ? 'tier0-badge-info' : 'tier0-badge-neutral'
                                  }`} style={{ fontSize: '0.625rem', padding: '0.125rem 0.375rem', textTransform: 'capitalize' }}>
                                  {job.status ? (job.status.charAt(0).toUpperCase() + job.status.slice(1).replace('_', ' ')) : 'Unknown'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="tier0-modal-footer" style={{ padding: '0.75rem 1rem' }}>
              <button
                className="tier0-btn tier0-btn-secondary"
                onClick={() => setShowDetailsModal(false)}
                style={{ padding: '0.5rem 0.75rem', fontSize: '0.75rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Onboard Customer Modal */}
      {showOnboardForm && (
        <div className="tier0-modal-overlay" onClick={handleCloseOnboardForm} style={{ zIndex: 99999 }}>
          <div className="tier0-modal" style={{ maxWidth: '900px' }} onClick={(e) => e.stopPropagation()}>
            <div className="tier0-modal-header">
              <div className="customers-modal-header">
                <div className="customers-modal-header-icon">
                  <FiUser />
                </div>
                <h2 className="tier0-modal-title customers-modal-title">
                  Onboard New Customer
                </h2>
              </div>
              <button className="tier0-modal-close" onClick={handleCloseOnboardForm}>
                <FiX />
              </button>
            </div>

            <form onSubmit={handleOnboardSubmit}>
              <div className="tier0-modal-body" style={{ padding: '1rem' }}>
                {/* Customer and Vehicle Form Grid */}
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "2rem"
                }}>
                  {/* Customer Details - Left Side */}
                  <div>
                    <h3 style={{
                      margin: "0 0 1rem 0",
                      fontSize: "1rem",
                      fontWeight: "600",
                      color: "#374151",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem"
                    }}>
                      <FiUser />
                      Customer Details
                    </h3>

                    <div style={{ display: "grid", gap: "0.75rem" }}>
                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                          Name *
                        </label>
                        <input
                          type="text"
                          name="customerName"
                          value={onboardForm.customerName}
                          onChange={handleOnboardFormChange}
                          placeholder="Customer name"
                          maxLength={100}
                          style={{
                            width: "100%",
                            padding: "0.5rem",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            fontSize: "0.875rem",
                            boxSizing: "border-box"
                          }}
                          required
                        />
                      </div>

                      <div>
                        <PhoneInput
                          label="Phone *"
                          value={onboardForm.customerPhone}
                          onChange={(fullPhone) => setOnboardForm(prev => ({ ...prev, customerPhone: fullPhone }))}
                          defaultCountry={defaultPhoneCountry}
                        />
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                          Email
                        </label>
                        <input
                          type="email"
                          name="customerEmail"
                          value={onboardForm.customerEmail}
                          onChange={handleOnboardFormChange}
                          placeholder="customer@example.com"
                          maxLength={254}
                          style={{
                            width: "100%",
                            padding: "0.5rem",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            fontSize: "0.875rem",
                            boxSizing: "border-box"
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                          Behaviour
                        </label>
                        <select
                          name="customerBehaviour"
                          value={onboardForm.customerBehaviour}
                          onChange={handleOnboardFormChange}
                          style={{
                            width: "100%",
                            padding: "0.5rem",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            fontSize: "0.875rem",
                            backgroundColor: "white",
                            boxSizing: "border-box"
                          }}
                        >
                          <BehaviourSelectOptions />
                        </select>
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.5rem" }}>
                          Priority
                        </label>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <span style={{ fontSize: "0.875rem", color: onboardForm.customerTag === "normal" ? "#10b981" : "#94a3b8", fontWeight: onboardForm.customerTag === "normal" ? "600" : "400" }}>
                            Normal
                          </span>
                          <button
                            type="button"
                            onClick={() => setOnboardForm({ ...onboardForm, customerTag: onboardForm.customerTag === "normal" ? "high" : "normal" })}
                            style={{
                              width: "60px",
                              height: "30px",
                              borderRadius: "15px",
                              border: "none",
                              background: onboardForm.customerTag === "high" ? "#ef4444" : "#d1d5db",
                              position: "relative",
                              cursor: "pointer",
                              transition: "background-color 0.3s ease",
                              padding: 0
                            }}
                          >
                            <div style={{
                              width: "26px",
                              height: "26px",
                              borderRadius: "50%",
                              background: "white",
                              position: "absolute",
                              top: "2px",
                              left: onboardForm.customerTag === "high" ? "32px" : "2px",
                              transition: "left 0.3s ease",
                              boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                            }} />
                          </button>
                          <span style={{ fontSize: "0.875rem", color: onboardForm.customerTag === "high" ? "#ef4444" : "#94a3b8", fontWeight: onboardForm.customerTag === "high" ? "600" : "400" }}>
                            High Priority
                          </span>
                        </div>
                      </div>

                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                          Address
                        </label>
                        <textarea
                          name="customerAddress"
                          value={onboardForm.customerAddress}
                          onChange={handleOnboardFormChange}
                          placeholder="Customer address"
                          rows="2"
                          maxLength={200}
                          style={{
                            width: "100%",
                            padding: "0.5rem",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            fontSize: "0.875rem",
                            resize: "vertical",
                            boxSizing: "border-box"
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem", flexWrap: "wrap", gap: 8 }}>
                      <h3 style={{
                        margin: 0,
                        fontSize: "1rem",
                        fontWeight: "600",
                        color: "#374151",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                      }}>
                        <FaCar />
                        Vehicles
                      </h3>
                      <button
                        type="button"
                        className="tier0-btn tier0-btn-secondary"
                        style={{ padding: "4px 10px", fontSize: 12 }}
                        onClick={addOnboardVehicleRow}
                      >
                        <FiPlus size={14} /> Add vehicle
                      </button>
                    </div>

                    <div style={{ display: "grid", gap: "0.75rem" }}>
                      {(onboardForm.vehicles || []).map((v, idx) => (
                        <div
                          key={`t2-ob-v-${idx}`}
                          style={{
                            border: "1px solid #e2e8f0",
                            borderRadius: 8,
                            padding: "0.75rem",
                            background: "#f8fafc",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: "#475569" }}>Vehicle {idx + 1}</span>
                            {(onboardForm.vehicles || []).length > 1 && (
                              <button type="button" style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b" }} onClick={() => removeOnboardVehicleRow(idx)}>
                                <FiX size={16} />
                              </button>
                            )}
                          </div>
                          <VehicleTypeSelect
                            required
                            value={v.vehicle_type || ""}
                            onChange={(vehicle_type) => updateOnboardVehicle(idx, "vehicle_type", vehicle_type)}
                            style={{ marginBottom: 8 }}
                            labelStyle={{ fontSize: "0.75rem", fontWeight: "600" }}
                            selectStyle={{ padding: "0.5rem", fontSize: "0.875rem" }}
                          />
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                            <div>
                              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>Model *</label>
                              <input
                                type="text"
                                value={v.model}
                                onChange={(e) => updateOnboardVehicle(idx, "model", e.target.value)}
                                placeholder="e.g., Toyota Camry"
                                maxLength={VEHICLE_FIELD_MAX.MODEL}
                                style={{ width: "100%", padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.875rem", boxSizing: "border-box" }}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>Year</label>
                              <input
                                type="number"
                                value={v.year}
                                onChange={(e) => updateOnboardVehicle(idx, "year", e.target.value)}
                                placeholder="2020"
                                min="1900"
                                max={new Date().getFullYear() + 1}
                                style={{ width: "100%", padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.875rem", boxSizing: "border-box" }}
                              />
                            </div>
                            <div style={{ gridColumn: "1 / -1" }}>
                              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>Plate *</label>
                              <input
                                type="text"
                                value={v.plate}
                                onChange={(e) => updateOnboardVehicle(idx, "plate", e.target.value)}
                                placeholder="ABC-123"
                                maxLength={VEHICLE_FIELD_MAX.PLATE}
                                style={{ width: "100%", padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.875rem", boxSizing: "border-box" }}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>VIN (max {VEHICLE_FIELD_MAX.VIN})</label>
                              <input
                                type="text"
                                value={v.vin}
                                onChange={(e) => updateOnboardVehicle(idx, "vin", e.target.value)}
                                placeholder="Up to 17 letters & digits"
                                maxLength={VEHICLE_FIELD_MAX.VIN}
                                autoCapitalize="characters"
                                style={{ width: "100%", padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.875rem", boxSizing: "border-box" }}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>Color</label>
                              <input
                                type="text"
                                value={v.color}
                                onChange={(e) => updateOnboardVehicle(idx, "color", e.target.value)}
                                placeholder="Blue"
                                maxLength={VEHICLE_FIELD_MAX.COLOR}
                                style={{ width: "100%", padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.875rem", boxSizing: "border-box" }}
                              />
                            </div>
                            <div style={{ gridColumn: "1 / -1" }}>
                              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>Odometer</label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={v.odometer}
                                onChange={(e) => updateOnboardVehicle(idx, "odometer", e.target.value)}
                                placeholder="50000"
                                maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS}
                                style={{ width: "100%", padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "6px", fontSize: "0.875rem", boxSizing: "border-box" }}
                              />
                            </div>
                          </div>
                        </div>
                      ))}

                      <div>
                        <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                          Location (all new vehicles)
                        </label>
                        <select
                          name="locationId"
                          value={onboardForm.locationId}
                          onChange={handleOnboardFormChange}
                          style={{
                            width: "100%",
                            padding: "0.5rem",
                            border: "1px solid #d1d5db",
                            borderRadius: "6px",
                            fontSize: "0.875rem",
                            backgroundColor: "white",
                            boxSizing: "border-box"
                          }}
                        >
                          <option value="">Select location (optional)</option>
                          {locations.map((location) => (
                            <option key={location.id} value={location.id}>
                              {location.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="tier0-modal-footer customers-modal-footer">
                <button
                  type="button"
                  className="tier0-btn tier0-btn-secondary customers-modal-footer-btn"
                  onClick={handleCloseOnboardForm}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="tier0-btn tier0-btn-primary customers-modal-footer-btn customers-modal-footer-btn-primary"
                  disabled={loading}
                >
                  <FiSave />
                  {loading ? 'Onboarding...' : 'Onboard Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showGrantOfferModal && (
        <div
          className="tier0-modal-overlay"
          style={{ zIndex: 100000 }}
          onClick={() => {
            setShowGrantOfferModal(false);
            setGrantOfferCustomer(null);
          }}
        >
          <div
            className="crm-modal-panel"
            style={{ maxWidth: 420, width: "100%" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiGift size={18} />
                <h2>Grant offer</h2>
              </div>
              <button
                type="button"
                className="crm-modal-close"
                onClick={() => {
                  setShowGrantOfferModal(false);
                  setGrantOfferCustomer(null);
                }}
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="crm-modal-body-pad">
            {grantOfferCustomer && (
              <p style={{ margin: "0 0 12px 0", fontSize: 12, color: "#64748b" }}>
                {grantOfferCustomer.name || grantOfferCustomer.customer_name || "Customer"}
              </p>
            )}
            <p style={{ margin: "0 0 12px 0", fontSize: 13, color: "#475569" }}>Adds an offer to this customer&apos;s wallet for a future visit.</p>
            {loadingGrantOffers ? (
              <CrmSkeleton name="tier2-grant-offer" loading layout="tier2-modal-form">
                <div style={{ minHeight: 120, width: "100%" }} />
              </CrmSkeleton>
            ) : (
              <>
                <label className="tier0-form-label" style={{ display: "block", marginBottom: 6 }}>
                  Select offer
                </label>
                <select
                  className="tier0-form-select"
                  value={selectedGrantOfferId}
                  onChange={(e) => setSelectedGrantOfferId(e.target.value)}
                  style={{ width: "100%", marginBottom: 12, boxSizing: "border-box" }}
                >
                  <option value="">Choose an offer</option>
                  {grantOfferList.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                      {o.offer_type === "free_service" && o.service_name ? ` (${o.service_name})` : ""}
                      {o.offer_type === "discount_percent" && o.discount_value != null ? ` (${o.discount_value}%)` : ""}
                      {o.offer_type === "discount_fixed" && o.discount_value != null ? ` (${o.discount_value})` : ""}
                    </option>
                  ))}
                </select>
                <label className="tier0-form-label" style={{ display: "block", marginBottom: 6 }}>
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  className="tier0-form-input"
                  value={grantOfferQuantity}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setGrantOfferQuantity(Number.isNaN(val) || val < 1 ? 1 : val);
                  }}
                  style={{ width: "100%", marginBottom: 0, boxSizing: "border-box" }}
                />
              </>
            )}
            </div>
            {!loadingGrantOffers && (
              <div className="crm-modal-footer">
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-cancel"
                  onClick={() => {
                    setShowGrantOfferModal(false);
                    setGrantOfferCustomer(null);
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={!selectedGrantOfferId || grantingOffer}
                  onClick={handleGrantOfferSubmit}
                >
                  {grantingOffer ? "Granting…" : "Grant offer"}
                </button>
              </div>
            )}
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