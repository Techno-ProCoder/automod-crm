import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import PhoneInput from "../../components/shared/PhoneInput";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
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
  FiEye,
  FiFilter,
  FiRefreshCw,
  FiGift,
  FiCalendar,
} from "react-icons/fi";
import axios from "axios";
import { FaCar, FaUserFriends, FaChartLine } from "react-icons/fa";
import { getApiUrl } from "../../utils/apiPrefix";
import { customersAPI } from "../../services/api";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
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
import {
  timestampInDateRange,
  customerAddedTimestamp,
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_CLASS,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
  CRM_FILTER_DATE_ROW,
  crmFilterDateInputStyle,
} from "../../utils/tableDateRangeFilter";
import {
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_TABLE_SCROLL,
} from "../../utils/tier1Responsive";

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
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(
    () => searchParams.get("search") || searchParams.get("q") || ""
  );
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const tableScrollRef = useRef(null);
  const tableScrollTopRef = useRef(0);

  // Confirmation Modal state
  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "danger"
  });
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

  // Country options from unified config (already imported via PhoneInput)

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    behaviour: "",
    tag: "normal",
  });

  const [onboardForm, setOnboardForm] = useState({
    customerName: "",
    customerEmail: "",
    customerAddress: "",
    customerBehaviour: "",
    customerTag: "normal",
    fullPhone: "",
    vehicles: [emptyVehicleDraft()],
    locationId: "",
  });
  /** Extra vehicles to create when saving edit modal (existing customer only) */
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
  /** { vehicleId, draft } when editing an existing vehicle in the edit modal */
  const [vehicleInlineEdit, setVehicleInlineEdit] = useState(null);
  const [savingVehicleEdit, setSavingVehicleEdit] = useState(false);

  const fetchCustomers = async (opts = {}) => {
    const silent = opts && typeof opts === "object" && opts.silent === true;
    if (tableScrollRef.current) {
      tableScrollTopRef.current = tableScrollRef.current.scrollTop;
    }
    try {
      if (!silent) setLoading(true);
      const data = await customersAPI.getAll();
      setCustomers(Array.isArray(data) ? data : (data?.customers || []));
    } catch (err) {
      console.error("Error fetching customers:", err);
      showError("Error", "Failed to fetch customers");
      setCustomers([]);
    } finally {
      if (!silent) setLoading(false);
      requestAnimationFrame(() => {
        if (tableScrollRef.current) {
          tableScrollRef.current.scrollTop = tableScrollTopRef.current;
        }
      });
    }
  };

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
      const response = await fetch(getApiUrl('locations'), {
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

  // Prefill search from notification / deep links (?search= or ?q=)
  useEffect(() => {
    const q = searchParams.get("search") || searchParams.get("q");
    if (q != null && q !== "") {
      setSearch(q);
    }
  }, [searchParams]);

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
        setShowGrantOfferModal(false);
        setGrantOfferCustomer(null);
        showSuccess("Offer granted", "Customer can use this offer on their next visit.");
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
    .filter((c) =>
      timestampInDateRange(customerAddedTimestamp(c), customerDateFrom, customerDateTo)
    )
    .sort((a, b) => {
      switch (sortBy) {
        case "name":
          return (a.name || a.customer_name || "").localeCompare(b.name || b.customer_name || "");
        case "recent":
          return new Date(customerAddedTimestamp(b) || 0) - new Date(customerAddedTimestamp(a) || 0);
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
    setSaving(true);

    try {
      const customerId = editingCustomer?.customer_id ?? editingCustomer?.id;
      if (editingCustomer) {
        await customersAPI.update(customerId, formData);
        const extraCheck = validateVehicleDraftsForSave(editNewVehicles);
        if (!extraCheck.ok) {
          showError("Validation Error", extraCheck.message);
          setSaving(false);
          return;
        }
        if (extraCheck.ready.length > 0) {
          await postNewVehiclesForCustomer(customerId, editNewVehicles, null);
        }
        handleCloseModal();
        showSuccess("Success", extraCheck.ready.length ? "Customer updated and new vehicles added" : "Customer updated successfully");
      } else {
        await customersAPI.create(formData);
        handleCloseModal();
        showSuccess("Success", "Customer added successfully");
      }

      fetchCustomers({ silent: true });
    } catch (err) {
      console.error("Error saving customer:", err);
      showError("Error", err?.message || "Failed to save customer");
    } finally {
      setSaving(false);
    }
  };

  const handleViewDetails = (customer) => {
    setSelectedCustomer(customer);
    setShowDetailsModal(true);
  };

  const handleOpenOnboardForm = () => {
    setOnboardForm({
      customerName: "",
      customerEmail: "",
      customerAddress: "",
      customerBehaviour: "",
      customerTag: "normal",
      fullPhone: "",
      vehicles: [emptyVehicleDraft()],
      locationId: "",
    });
    setShowOnboardForm(true);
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

  const handleCloseOnboardForm = () => {
    setShowOnboardForm(false);
  };

  const handleOnboardFormChange = (e) => {
    const { name, value } = e.target;
    setOnboardForm(prev => ({ ...prev, [name]: value }));
  };

  const handleOnboardPhoneChange = (fullPhone) => {
    setOnboardForm(prev => ({ ...prev, fullPhone }));
  };

  const handleOnboardSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);

    try {
      if (!onboardForm.customerName || !onboardForm.fullPhone) {
        showError("Validation Error", "Please fill in customer name and phone number");
        setSaving(false);
        return;
      }
      const vehicleCheck = validateVehicleDraftsForSave(onboardForm.vehicles || []);
      if (vehicleCheck.ready.length === 0) {
        showError("Validation Error", "Add at least one vehicle with model and plate number");
        setSaving(false);
        return;
      }
      if (!vehicleCheck.ok) {
        showError("Validation Error", vehicleCheck.message);
        setSaving(false);
        return;
      }

      const formattedPhone = onboardForm.fullPhone;

      const customerData = {
        name: onboardForm.customerName,
        email: onboardForm.customerEmail,
        phone: formattedPhone,
        mobile: formattedPhone,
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
        handleCloseOnboardForm();
        showSuccess("Success", "Customer and vehicles onboarded successfully");
        fetchCustomers({ silent: true });
      } else {
        throw new Error("Failed to create customer");
      }
    } catch (err) {
      console.error('Error onboarding customer:', err);
      showError("Error", 'Failed to onboard customer: ' + (err.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  // Compact styling constants
  const styles = {
    // Layout
    container: {
      backgroundColor: '#FFFFFF',
      padding: '16px',
      minHeight: '100vh',
      maxWidth: '100%',
      boxSizing: 'border-box',
      overflowX: 'hidden',
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    },

    // Cards
    card: {
      backgroundColor: '#FFFFFF',
      border: '1px solid #E8E8E8',
      borderRadius: '8px',
      padding: '16px',
      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
      transition: 'box-shadow 0.2s ease'
    },

    // Typography
    title: {
      fontSize: 18,
      fontWeight: 700,
      color: '#1A1A1A',
      margin: 0,
      fontFamily: 'Inter, sans-serif'
    },
    subtitle: {
      fontSize: 11,
      color: '#4B4B4B',
      margin: '2px 0 0 0',
      fontWeight: 500
    },
    sectionTitle: {
      fontSize: '14px',
      fontWeight: '600',
      color: '#1A1A1A',
      margin: '0 0 12px 0'
    },

    // Buttons
    primaryButton: {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      padding: '8px 16px',
      backgroundColor: '#FF7A00',
      border: '1px solid #FF7A00',
      borderRadius: '6px',
      color: '#FFFFFF',
      fontSize: '13px',
      fontWeight: '500',
      cursor: 'pointer',
      fontFamily: 'Inter, sans-serif'
    },
    secondaryButton: {
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      padding: '8px 16px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      color: '#344054',
      fontSize: '13px',
      fontWeight: '500',
      cursor: 'pointer',
      fontFamily: 'Inter, sans-serif'
    },
    ghostButton: {
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      padding: '6px 12px',
      backgroundColor: '#F9FAFB',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      color: '#344054',
      fontSize: '13px',
      fontWeight: '500',
      cursor: 'pointer',
      fontFamily: 'Inter, sans-serif'
    },

    // Inputs
    input: {
      width: '100%',
      padding: '8px 12px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '13px',
      color: '#1A1A1A',
      fontFamily: 'Inter, sans-serif'
    },
    searchInput: {
      width: '100%',
      padding: '8px 12px 8px 36px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '13px',
      color: '#1A1A1A',
      fontFamily: 'Inter, sans-serif'
    },
    select: {
      width: '100%',
      padding: '8px 12px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '13px',
      color: '#1A1A1A',
      fontFamily: 'Inter, sans-serif'
    },

    tableContainer: {
      overflowX: "auto",
      background: "#FFFFFF",
      borderRadius: "8px",
      border: "1px solid #E5E5E5",
      position: "relative",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      minWidth: 0,
    },
    tr: {
      borderBottom: "1px solid #E5E5E5",
      transition: "background 0.15s ease",
    },
    td: {
      padding: "12px 16px",
      fontSize: "13px",
      color: "#1A1A1A",
      verticalAlign: "middle",
    },

    // Modal
    modalOverlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1100,
      padding: '16px'
    },
    modalContent: {
      backgroundColor: '#FFFFFF',
      borderRadius: '8px',
      width: '100%',
      maxWidth: '600px',
      maxHeight: '90vh',
      overflow: 'auto',
      boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)'
    },
    modalHeader: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '16px 20px',
      borderBottom: '1px solid #E8E8E8'
    },
    modalBody: {
      padding: '20px'
    },
    modalFooter: {
      display: 'flex',
      gap: '10px',
      justifyContent: 'center',
      padding: '16px 20px',
      borderTop: '1px solid #E8E8E8'
    },

    // Alerts
    alertError: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '12px',
      backgroundColor: '#FEF2F2',
      border: '1px solid #FECACA',
      borderRadius: '6px',
      marginBottom: '16px'
    },
    alertSuccess: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '12px',
      backgroundColor: '#F0FDF4',
      border: '1px solid #BBF7D0',
      borderRadius: '6px',
      marginBottom: '16px'
    },

    // Badges
    badge: {
      display: 'inline-block',
      padding: '3px 8px',
      borderRadius: '4px',
      fontSize: '11px',
      fontWeight: '500'
    },
    badgeVIP: {
      backgroundColor: '#FFF7ED',
      color: '#C2410C',
      border: '1px solid #FDBA74'
    },
    badgeRegular: {
      backgroundColor: '#EFF6FF',
      color: '#1E40AF',
      border: '1px solid #BFDBFE'
    },
    badgeProblematic: {
      backgroundColor: '#FEF2F2',
      color: '#B91C1C',
      border: '1px solid #FECACA'
    },
    badgeCount: {
      backgroundColor: '#FF7A00',
      color: '#FFFFFF',
      padding: '2px 6px',
      borderRadius: '3px',
      fontSize: '10px',
      fontWeight: '600'
    },

    // Phone Input Styles - UPDATED
    phoneInputContainer: {
      display: 'flex',
      gap: '8px',
      alignItems: 'stretch',
      width: '100%'
    },
    countrySelect: {
      width: '55px',        // <-- THIS is guaranteed to apply
      padding: '4px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '12px',
      textAlign: 'center'
    }
    ,
    countryCodeInput: {
      width: '35px',        // <-- FIX: force exact width
      padding: '4px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '12px',
      textAlign: 'center'
    },
    phoneNumberInput: {
      flex: 1,
      padding: '8px 12px',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '13px'
    }
  };

  const behaviourBadgeStyleFor = (raw) => {
    const b = normalizeBehaviourForForm(raw);
    if (b === "VIP") return styles.badgeVIP;
    if (b === "Premium") return { backgroundColor: "#F0FDF4", color: "#15803D", border: "1px solid #BBF7D0" };
    if (b === "Problematic") return styles.badgeProblematic;
    return styles.badgeRegular;
  };

  useLiveRefresh(fetchCustomers);

  return (
    <div style={styles.container}>
      {/* Page Header */}
      <div style={{ ...styles.card, marginBottom: '16px' }}>
        <div className={TIER1_PAGE_HEADER} style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <h1 style={styles.title}>Customers</h1>
            <p style={styles.subtitle}>Manage customer information and vehicle details</p>
          </div>
          <div className={TIER1_PAGE_ACTIONS} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              style={{
                ...styles.ghostButton,
                opacity: loading ? 0.7 : 1,
                cursor: loading ? "wait" : "pointer",
              }}
              onClick={() => fetchCustomers()}
              disabled={loading}
              title="Reload customers"
            >
              <FiRefreshCw
                style={{
                  fontSize: "14px",
                  animation: loading ? "spin 0.8s linear infinite" : "none",
                }}
              />
              Refresh
            </button>
            <button
              type="button"
              style={styles.primaryButton}
              onClick={handleOpenOnboardForm}
            >
              <FiPlus style={{ fontSize: '14px' }} />
              Onboard Customer
            </button>
          </div>
        </div>
      </div>

      {/* Inline Alerts Removed in favor of NotificationContainer */}

      {/* Filters and Search */}
      <div style={{ ...styles.card, marginBottom: '16px' }}>
        <div className={CRM_FILTER_TOOLBAR_CLASS} style={CRM_FILTER_TOOLBAR_ROW}>
          {/* Search */}
          <div className="tier1-search-field" style={{
            ...CRM_FILTER_TOOLBAR_SEARCH_WRAP,
            minWidth: 0,
          }}>
            <FiSearch style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: '16px',
              color: '#667085'
            }} />
            <input
              type="text"
              style={styles.searchInput}
              placeholder="Search customers by name, phone, email, or vehicle plate..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#667085'
                }}
                onClick={() => setSearch("")}
              >
                <FiX style={{ fontSize: '16px' }} />
              </button>
            )}
          </div>

          {/* Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <FiFilter style={{ fontSize: '16px', color: '#667085' }} />
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              style={{
                ...styles.select,
                width: "auto",
                minWidth: '120px'
              }}
            >
              <option value="all">All Customers</option>
              <option value="withVehicles">With Vehicles</option>
              <option value="vip">VIP Customers</option>
            </select>
          </div>

          {/* Sort */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
            <span style={{ fontSize: '13px', color: '#667085', fontWeight: '500' }}>Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                ...styles.select,
                width: "auto",
                minWidth: '100px'
              }}
            >
              <option value="name">Name</option>
              <option value="recent">Most Recent</option>
              <option value="vehicles">Vehicle Count</option>
            </select>
          </div>

          <div style={CRM_FILTER_DATE_ROW}>
            <FiCalendar style={{ fontSize: "16px", color: "#667085", flexShrink: 0 }} />
            <span style={{ fontSize: "13px", color: "#667085", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0 }}>Added</span>
            <input
              type="date"
              value={customerDateFrom}
              onChange={(e) => setCustomerDateFrom(e.target.value)}
              title="From"
              style={{ ...styles.select, ...crmFilterDateInputStyle({ padding: "8px 10px" }) }}
            />
            <input
              type="date"
              value={customerDateTo}
              onChange={(e) => setCustomerDateTo(e.target.value)}
              title="To"
              style={{ ...styles.select, ...crmFilterDateInputStyle({ padding: "8px 10px" }) }}
            />
          </div>
        </div>
      </div>

      {/* Customers table */}
      <div style={{ ...styles.tableContainer, ...staffTableSurface, overflow: "hidden", padding: 0 }}>
        <div
          ref={tableScrollRef}
          className={TIER1_TABLE_SCROLL}
          style={{ ...staffTableScrollWrap, maxHeight: "min(65vh, 640px)", overscrollBehavior: "contain" }}
        >
          <table style={{ ...styles.table, ...staffTableLayout, minWidth: 760 }}>
            <thead>
              <tr>
                <th style={staffStickyTh({ width: "4%", textAlign: "center" })}>#</th>
                <th style={staffStickyTh({ width: "18%", textAlign: "center" })}>Customer</th>
                <th style={staffStickyTh({ width: "14%", textAlign: "center" })}>Phone</th>
                <th style={staffStickyTh({ width: "20%", textAlign: "center" })}>Email</th>
                <th style={staffStickyTh({ width: "10%", textAlign: "center" })}>Behaviour</th>
                <th style={staffStickyTh({ width: "22%", textAlign: "center" })}>Vehicles</th>
                <th style={staffStickyTh({ width: "12%", textAlign: "center" })}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !customers.length ? (
                <tr>
                  <td colSpan={7} style={{ padding: 0 }}>
                    <CrmSkeleton name="tier1-customers-table" loading layout="tier1-table-page">
                      <div style={{ minHeight: 260, width: "100%" }} />
                    </CrmSkeleton>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ ...styles.td, padding: "40px 16px", textAlign: "center", color: "#667085" }}>
                    <FiUser style={{ fontSize: 36, marginBottom: 8, opacity: 0.5 }} />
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
                      style={{ ...styles.tr, background: idx % 2 === 0 ? "#ffffff" : "#f9f9f9" }}
                    >
                      <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>
                        {rowNum}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={displayName}>
                        <span style={{ fontWeight: 600, color: "#1A1A1A" }}>{displayName}</span>
                        {customer.tag && customer.tag !== "normal" && (
                          <span style={{ display: "block", fontSize: 10, color: "#667085", marginTop: 2 }}>{customer.tag}</span>
                        )}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={customer.mobile || customer.phone || ""}>
                        {customer.mobile || customer.phone || "—"}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={customer.email || ""}>
                        {customer.email || "—"}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }}>
                        {customer.behaviour ? (
                          <span
                            style={{
                              ...styles.badge,
                              ...behaviourBadgeStyleFor(customer.behaviour),
                            }}
                          >
                            {formatBehaviourDisplay(customer.behaviour)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={vInfo.title || undefined}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                          {(customer.vehicles || []).length > 0 && (
                            <span style={styles.badgeCount}>{(customer.vehicles || []).length}</span>
                          )}
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {vInfo.text}
                          </span>
                        </span>
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", whiteSpace: "nowrap", overflow: "visible" }}>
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
        <div style={styles.modalOverlay} onClick={handleCloseModal}>
          <div style={{ ...styles.modalContent, maxWidth: editingCustomer ? "1040px" : "600px" }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUser />
                <h2>{editingCustomer ? 'Edit Customer' : 'Add New Customer'}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={handleCloseModal} aria-label="Close">
                <FiX />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div style={styles.modalBody}>
                {editingCustomer ? (
                  <div className="tier1-edit-customer-grid">
                    <div style={{ display: "grid", gap: "12px" }}>
                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: "#344054"
                        }}>
                          Customer Name *
                        </label>
                        <input
                          type="text"
                          style={styles.input}
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          required
                          maxLength={100}
                          placeholder="Enter customer full name"
                        />
                      </div>
                      <PhoneInput
                        label="Phone Number"
                        value={formData.phone}
                        onChange={(fullPhone) => setFormData({ ...formData, phone: fullPhone })}
                        defaultCountry={defaultPhoneCountry}
                        inputStyle={styles.input}
                      />
                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: "#344054"
                        }}>
                          Email Address
                        </label>
                        <input
                          type="email"
                          style={styles.input}
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          placeholder="Enter email address"
                          maxLength={254}
                        />
                      </div>
                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: "#344054"
                        }}>
                          Behaviour
                        </label>
                        <select
                          style={styles.select}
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
                              left: formData.tag === "high" ? "32px" : "2px",
                              transition: "left 0.3s ease",
                              boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                            }} />
                          </button>
                          <span style={{ fontSize: "0.875rem", color: formData.tag === "high" ? "#ef4444" : "#94a3b8", fontWeight: formData.tag === "high" ? "600" : "400" }}>
                            High Priority
                          </span>
                        </div>
                      </div>
                    </div>
                    <div style={{ borderLeft: "1px solid #E8E8E8", paddingLeft: 24, minWidth: 0 }}>
                      <h4 style={{
                        margin: "0 0 12px 0",
                        fontSize: 13,
                        fontWeight: 600,
                        color: "#344054",
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}>
                        <FaCar style={{ fontSize: 14, color: "#667085" }} /> Current vehicles
                      </h4>
                      <p style={{ margin: "0 0 10px 0", fontSize: 11, color: "#667085" }}>
                        Double-click a vehicle to edit details.
                      </p>
                      {(editingCustomer.vehicles || []).length === 0 ? (
                        <p style={{ margin: "0 0 16px 0", fontSize: 12, color: "#667085" }}>No vehicles on file yet.</p>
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
                                    <span style={{ fontSize: 12, fontWeight: 600, color: "#1A1A1A" }}>Edit vehicle</span>
                                    <div style={{ display: "flex", gap: 8 }}>
                                      <button
                                        type="button"
                                        style={{ ...styles.ghostButton, padding: "4px 10px", fontSize: 12 }}
                                        disabled={savingVehicleEdit}
                                        onClick={() => setVehicleInlineEdit(null)}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        style={{ ...styles.primaryButton, padding: "4px 12px", fontSize: 12 }}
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
                                  />
                                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                    <input
                                      style={styles.input}
                                      placeholder="Model *"
                                      value={d.model}
                                      maxLength={VEHICLE_FIELD_MAX.MODEL}
                                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                      onChange={(e) => updateVehicleInlineDraft("model", e.target.value)}
                                    />
                                    <input
                                      style={styles.input}
                                      placeholder="Year"
                                      value={d.year}
                                      maxLength={VEHICLE_FIELD_MAX.YEAR_DIGITS}
                                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                      onChange={(e) => updateVehicleInlineDraft("year", e.target.value)}
                                    />
                                    <input
                                      style={{ ...styles.input, gridColumn: "1 / -1" }}
                                      placeholder="Plate *"
                                      value={d.plate}
                                      maxLength={VEHICLE_FIELD_MAX.PLATE}
                                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                      onChange={(e) => updateVehicleInlineDraft("plate", e.target.value)}
                                    />
                                    <input
                                      style={styles.input}
                                      placeholder="VIN"
                                      value={d.vin}
                                      maxLength={VEHICLE_FIELD_MAX.VIN}
                                      autoCapitalize="characters"
                                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                      onChange={(e) => updateVehicleInlineDraft("vin", e.target.value)}
                                    />
                                    <input
                                      style={styles.input}
                                      placeholder="Color"
                                      value={d.color}
                                      maxLength={VEHICLE_FIELD_MAX.COLOR}
                                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                      onChange={(e) => updateVehicleInlineDraft("color", e.target.value)}
                                    />
                                    <input
                                      style={{ ...styles.input, gridColumn: "1 / -1" }}
                                      placeholder="Odometer"
                                      value={d.odometer}
                                      maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS}
                                      inputMode="numeric"
                                      onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                                      onChange={(e) => updateVehicleInlineDraft("odometer", e.target.value)}
                                    />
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
                                  border: "1px solid #E5E5E5",
                                  borderRadius: 8,
                                  padding: 10,
                                  background: "#FAFAFA",
                                  cursor: vid ? "pointer" : "not-allowed",
                                  opacity: vid ? 1 : 0.85,
                                }}
                              >
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                  <span style={{ fontSize: 12, fontWeight: 600, color: "#1A1A1A" }}>{nv.model || "Vehicle"}</span>
                                  <span style={styles.badgeCount}>{formatVehicleDetailValue(nv.plate, "—")}</span>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11, color: "#667085" }}>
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
                      <div style={{ borderTop: "1px solid #E8E8E8", paddingTop: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                          <label style={{ fontSize: "13px", fontWeight: 600, color: "#344054" }}>Add another vehicle</label>
                          <button
                            type="button"
                            style={{ ...styles.ghostButton, padding: "4px 10px", fontSize: 12 }}
                            onClick={addEditVehicleRow}
                          >
                            <FiPlus style={{ fontSize: 14 }} /> Add another vehicle
                          </button>
                        </div>
                        <p style={{ margin: "0 0 10px 0", fontSize: 12, color: "#667085" }}>
                          Model and plate required per row. Saved when you update the customer.
                        </p>
                        {editNewVehicles.map((v, idx) => (
                          <div
                            key={`edit-v-${idx}`}
                            style={{
                              border: "1px solid #E5E5E5",
                              borderRadius: 8,
                              padding: 10,
                              marginBottom: 10,
                              background: "#FFFFFF",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                              <span style={{ fontSize: 12, fontWeight: 600, color: "#4B4B4B" }}>New vehicle {idx + 1}</span>
                              <button
                                type="button"
                                style={{ background: "none", border: "none", cursor: "pointer", color: "#667085", padding: 4 }}
                                onClick={() => removeEditVehicleRow(idx)}
                                aria-label="Remove vehicle row"
                              >
                                <FiX size={16} />
                              </button>
                            </div>
                            <VehicleTypeSelect
                              required
                              value={v.vehicle_type || ""}
                              onChange={(vehicle_type) => updateEditNewVehicle(idx, "vehicle_type", vehicle_type)}
                              style={{ marginBottom: 8 }}
                            />
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              <input
                                style={styles.input}
                                placeholder="Model *"
                                value={v.model}
                                maxLength={VEHICLE_FIELD_MAX.MODEL}
                                onChange={(e) => updateEditNewVehicle(idx, "model", e.target.value)}
                              />
                              <input
                                style={styles.input}
                                placeholder="Year"
                                value={v.year}
                                maxLength={VEHICLE_FIELD_MAX.YEAR_DIGITS}
                                onChange={(e) => updateEditNewVehicle(idx, "year", e.target.value)}
                              />
                              <input
                                style={{ ...styles.input, gridColumn: "1 / -1" }}
                                placeholder="Plate *"
                                value={v.plate}
                                maxLength={VEHICLE_FIELD_MAX.PLATE}
                                onChange={(e) => updateEditNewVehicle(idx, "plate", e.target.value)}
                              />
                              <input
                                style={styles.input}
                                placeholder="VIN"
                                value={v.vin}
                                maxLength={VEHICLE_FIELD_MAX.VIN}
                                autoCapitalize="characters"
                                onChange={(e) => updateEditNewVehicle(idx, "vin", e.target.value)}
                              />
                              <input
                                style={styles.input}
                                placeholder="Color"
                                value={v.color}
                                maxLength={VEHICLE_FIELD_MAX.COLOR}
                                onChange={(e) => updateEditNewVehicle(idx, "color", e.target.value)}
                              />
                              <input
                                style={{ ...styles.input, gridColumn: "1 / -1" }}
                                placeholder="Odometer"
                                value={v.odometer}
                                maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS}
                                inputMode="numeric"
                                onChange={(e) => updateEditNewVehicle(idx, "odometer", e.target.value)}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: "12px" }}>
                    <div>
                      <label style={{
                        display: "block",
                        fontSize: "13px",
                        fontWeight: "500",
                        marginBottom: "4px",
                        color: "#344054"
                      }}>
                        Customer Name *
                      </label>
                      <input
                        type="text"
                        style={styles.input}
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                        maxLength={100}
                        placeholder="Enter customer full name"
                      />
                    </div>
                    <PhoneInput
                      label="Phone Number"
                      value={formData.phone}
                      onChange={(fullPhone) => setFormData({ ...formData, phone: fullPhone })}
                      defaultCountry={defaultPhoneCountry}
                      inputStyle={styles.input}
                    />
                    <div>
                      <label style={{
                        display: "block",
                        fontSize: "13px",
                        fontWeight: "500",
                        marginBottom: "4px",
                        color: "#344054"
                      }}>
                        Email Address
                      </label>
                      <input
                        type="email"
                        style={styles.input}
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="Enter email address"
                        maxLength={254}
                      />
                    </div>
                    <div>
                      <label style={{
                        display: "block",
                        fontSize: "13px",
                        fontWeight: "500",
                        marginBottom: "4px",
                        color: "#344054"
                      }}>
                        Behaviour
                      </label>
                      <select
                        style={styles.select}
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
                            left: formData.tag === "high" ? "32px" : "2px",
                            transition: "left 0.3s ease",
                            boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                          }} />
                        </button>
                        <span style={{ fontSize: "0.875rem", color: formData.tag === "high" ? "#ef4444" : "#94a3b8", fontWeight: formData.tag === "high" ? "600" : "400" }}>
                          High Priority
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="crm-modal-footer" style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={handleCloseModal}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.primaryButton}
                  disabled={saving}
                >
                  <FiSave style={{ fontSize: '14px' }} />
                  {saving ? 'Saving...' : (editingCustomer ? 'Update Customer' : 'Create Customer')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Details Modal */}
      {showDetailsModal && selectedCustomer && (
        <div style={styles.modalOverlay} onClick={() => setShowDetailsModal(false)}>
          <div style={{ ...styles.modalContent, maxWidth: '800px' }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUser />
                <h2>Customer Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setShowDetailsModal(false)} aria-label="Close">
                <FiX />
              </button>
            </div>

            <div style={styles.modalBody}>
              {/* Customer Info Header */}
              <div style={{
                marginBottom: '20px',
                padding: '16px',
                backgroundColor: '#F9FAFB',
                borderRadius: '6px',
                border: '1px solid #E8E8E8'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', color: '#1A1A1A', fontWeight: '600' }}>
                    {selectedCustomer.name || selectedCustomer.customer_name || "Unknown Customer"}
                  </h3>
                  {selectedCustomer.behaviour && (
                    <span style={{
                      ...styles.badge,
                      ...behaviourBadgeStyleFor(selectedCustomer.behaviour),
                    }}>
                      {formatBehaviourDisplay(selectedCustomer.behaviour)}
                    </span>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '28px',
                      height: '28px',
                      backgroundColor: 'rgba(59, 130, 246, 0.1)',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FiPhone style={{ fontSize: '14px', color: '#3B82F6' }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', textTransform: 'uppercase' }}>Phone</div>
                      <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>
                        {selectedCustomer.mobile || selectedCustomer.phone || "—"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '28px',
                      height: '28px',
                      backgroundColor: 'rgba(34, 197, 94, 0.1)',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FiMail style={{ fontSize: '14px', color: '#22C55E' }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', textTransform: 'uppercase' }}>Email</div>
                      <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>
                        {selectedCustomer.email || "—"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '28px',
                      height: '28px',
                      backgroundColor: 'rgba(168, 85, 247, 0.1)',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      <FaCar style={{ fontSize: '14px', color: '#A855F7' }} />
                    </div>
                    <div>
                      <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', textTransform: 'uppercase' }}>Vehicles</div>
                      <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>
                        {(selectedCustomer.vehicles || []).length} registered
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Vehicles Section */}
              <div style={{ marginBottom: '20px' }}>
                <h3 style={{
                  margin: '0 0 12px 0',
                  fontSize: '14px',
                  color: '#1A1A1A',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <FaCar style={{ fontSize: '14px' }} /> Vehicles
                </h3>
                {(selectedCustomer.vehicles || []).length === 0 ? (
                  <div style={{
                    textAlign: 'center',
                    padding: '30px 16px',
                    color: '#667085',
                    backgroundColor: '#F9FAFB',
                    border: '1px solid #E8E8E8',
                    borderRadius: '6px'
                  }}>
                    <FaCar size={24} style={{ marginBottom: '8px', opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: '13px', fontWeight: '500' }}>No vehicles registered yet.</p>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                    {(selectedCustomer.vehicles || []).map((vehicle, i) => {
                      const nv = normalizeVehicleRecord(vehicle);
                      return (
                      <div key={i} style={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E8E8E8',
                        borderRadius: '6px',
                        padding: '12px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                          <h4 style={{
                            margin: 0,
                            fontSize: '13px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            color: '#1A1A1A',
                            fontWeight: '600'
                          }}>
                            <FaCar style={{ color: '#667085', fontSize: '12px' }} /> {nv.model || "Unknown Model"}
                          </h4>
                          <span style={styles.badgeCount}>
                            {formatVehicleDetailValue(nv.plate, "No Plate")}
                          </span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                          <div>
                            <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', marginBottom: '2px' }}>Year</div>
                            <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>{formatVehicleDetailValue(nv.year)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', marginBottom: '2px' }}>Color</div>
                            <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>{formatVehicleDetailValue(nv.color)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', marginBottom: '2px' }}>VIN</div>
                            <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>{formatVehicleDetailValue(nv.vin)}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '11px', color: '#667085', fontWeight: '500', marginBottom: '2px' }}>Odometer</div>
                            <div style={{ fontSize: '13px', color: '#1A1A1A', fontWeight: '500' }}>{formatVehicleDetailValue(nv.odometer)}</div>
                          </div>
                        </div>
                      </div>
                    );})}
                  </div>
                )}
              </div>

              {/* Offers wallet */}
              <div style={{ marginBottom: "20px" }}>
                <h3 style={{
                  margin: "0 0 12px 0",
                  fontSize: "14px",
                  color: "#1A1A1A",
                  fontWeight: "600",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}>
                  <FiGift style={{ fontSize: "14px" }} />{" "}Offers & discounts (wallet)
                </h3>
                {loadingDetailOffers ? (
                  <CrmSkeleton name="tier1-customer-wallet" loading layout="tier1-card-block">
                    <div style={{ minHeight: 120, width: "100%" }} />
                  </CrmSkeleton>
                ) : detailCustomerOffers.length === 0 ? (
                  <div style={{
                    textAlign: "center",
                    padding: "24px 16px",
                    color: "#667085",
                    backgroundColor: "#F9FAFB",
                    border: "1px solid #E8E8E8",
                    borderRadius: "6px",
                  }}>
                    <FiGift size={22} style={{ marginBottom: "8px", opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: "13px", fontWeight: "500" }}>No offers in this customer&apos;s wallet yet.</p>
                  </div>
                ) : (
                  <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto", border: "1px solid #E8E8E8", borderRadius: 6 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr style={{ backgroundColor: "#F9FAFB" }}>
                          <th style={{ padding: "8px 10px", textAlign: "left", color: "#667085", fontWeight: 600 }}>Offer</th>
                          <th style={{ padding: "8px 10px", textAlign: "left", color: "#667085", fontWeight: 600 }}>Type</th>
                          <th style={{ padding: "8px 10px", textAlign: "right", color: "#667085", fontWeight: 600 }}>Qty</th>
                          <th style={{ padding: "8px 10px", textAlign: "right", color: "#667085", fontWeight: 600 }}>Remaining</th>
                          <th style={{ padding: "8px 10px", textAlign: "left", color: "#667085", fontWeight: 600 }}>Granted</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailCustomerOffers.map((co) => {
                          let typeLabel = co.offer_type || "—";
                          if (co.offer_type === "free_service") typeLabel = "Free service";
                          else if (co.offer_type === "discount_percent" && co.discount_value != null) typeLabel = `${co.discount_value}% off`;
                          else if (co.offer_type === "discount_fixed" && co.discount_value != null) typeLabel = `Fixed ${co.discount_value}`;
                          const earned = co.earned_at ? new Date(co.earned_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";
                          const depleted = co.remaining === 0;
                          return (
                            <tr key={co.id} style={{ borderBottom: "1px solid #F3F4F6" }}>
                              <td style={{ padding: "8px 10px", fontWeight: 600, color: "#1A1A1A" }}>{co.name || "Offer"}</td>
                              <td style={{ padding: "8px 10px", color: "#4B5563" }}>{typeLabel}</td>
                              <td style={{ padding: "8px 10px", textAlign: "right", color: "#4B5563" }}>{co.quantity ?? "—"}</td>
                              <td style={{
                                padding: "8px 10px",
                                textAlign: "right",
                                color: depleted ? "#B91C1C" : "#15803D",
                                fontWeight: 600,
                              }}>
                                {co.remaining != null ? co.remaining : "—"}
                              </td>
                              <td style={{ padding: "8px 10px", color: "#6B7280" }}>{earned}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Service History Section */}
              <div>
                <h3 style={{
                  margin: '0 0 12px 0',
                  fontSize: '14px',
                  color: '#1A1A1A',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <FiUser style={{ fontSize: '14px' }} /> Service History
                </h3>
                {(selectedCustomer.jobs || []).length === 0 ? (
                  <div style={{
                    textAlign: 'center',
                    padding: '30px 16px',
                    color: '#667085',
                    backgroundColor: '#F9FAFB',
                    border: '1px solid #E8E8E8',
                    borderRadius: '6px'
                  }}>
                    <FiUser size={24} style={{ marginBottom: '8px', opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: '13px', fontWeight: '500' }}>No service history available.</p>
                  </div>
                ) : (
                  <div style={{ overflow: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#F9FAFB' }}>
                          <th style={{
                            padding: '10px',
                            textAlign: 'left',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: '#667085',
                            borderBottom: '1px solid #E8E8E8'
                          }}>Date</th>
                          <th style={{
                            padding: '10px',
                            textAlign: 'left',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: '#667085',
                            borderBottom: '1px solid #E8E8E8'
                          }}>Vehicle</th>
                          <th style={{
                            padding: '10px',
                            textAlign: 'left',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: '#667085',
                            borderBottom: '1px solid #E8E8E8'
                          }}>Job ID</th>
                          <th style={{
                            padding: '10px',
                            textAlign: 'left',
                            fontSize: '11px',
                            fontWeight: '600',
                            color: '#667085',
                            borderBottom: '1px solid #E8E8E8'
                          }}>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedCustomer.jobs || []).map((job, i) => (
                          <tr key={i}>
                            <td style={{
                              padding: '10px',
                              fontSize: '13px',
                              color: '#1A1A1A',
                              borderBottom: '1px solid #F9FAFB'
                            }}>
                              {job.created_at ? new Date(job.created_at).toLocaleDateString('en-GB', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric'
                              }) : '—'}
                            </td>
                            <td style={{
                              padding: '10px',
                              fontSize: '13px',
                              color: '#1A1A1A',
                              borderBottom: '1px solid #F9FAFB'
                            }}>
                              {job.vehicle || "— • —"}
                            </td>
                            <td style={{
                              padding: '10px',
                              fontSize: '13px',
                              color: '#1A1A1A',
                              borderBottom: '1px solid #F9FAFB'
                            }}>
                              <span style={{ color: '#FF7A00', fontWeight: 600 }}>
                                #{job.job_id}
                              </span>
                            </td>
                            <td style={{
                              padding: '10px',
                              fontSize: '13px',
                              color: '#1A1A1A',
                              borderBottom: '1px solid #F9FAFB'
                            }}>
                              <span
                                style={{
                                  padding: '3px 8px',
                                  backgroundColor:
                                    job.status === 'completed' || job.status === 'Completed'
                                      ? '#F0FDF4'
                                      : job.status === 'in_progress' || job.status === 'In Progress'
                                        ? '#FFF7ED'
                                        : job.status === 'waiting' || job.status === 'Waiting' || job.status === 'pending' || job.status === 'Pending'
                                          ? '#F9FAFB'
                                          : '#F9FAFB',
                                  border: `1px solid ${job.status === 'completed' || job.status === 'Completed'
                                    ? '#BBF7D0'
                                    : job.status === 'in_progress' || job.status === 'In Progress'
                                      ? '#FDBA74'
                                      : job.status === 'waiting' || job.status === 'Waiting' || job.status === 'pending' || job.status === 'Pending'
                                        ? '#E8E8E8'
                                        : '#E8E8E8'
                                    }`,
                                  borderRadius: '4px',
                                  fontSize: '11px',
                                  color:
                                    job.status === 'completed' || job.status === 'Completed'
                                      ? '#15803D'
                                      : job.status === 'in_progress' || job.status === 'In Progress'
                                        ? '#C2410C'
                                        : job.status === 'waiting' || job.status === 'Waiting' || job.status === 'pending' || job.status === 'Pending'
                                          ? '#667085'
                                          : '#667085',
                                  fontWeight: '500',
                                  textTransform: 'capitalize'
                                }}
                              >
                                {job.status ? (job.status.charAt(0).toUpperCase() + job.status.slice(1).replace('_', ' ')) : 'Unknown'}
                              </span>

                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="crm-modal-footer" style={styles.modalFooter}>
              <button
                style={styles.secondaryButton}
                onClick={() => setShowDetailsModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Onboard Customer Modal */}
      {showOnboardForm && (
        <div style={styles.modalOverlay} onClick={handleCloseOnboardForm}>
          <div style={{ ...styles.modalContent, maxWidth: '900px' }} onClick={(e) => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUser />
                <h2>Onboard New Customer</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={handleCloseOnboardForm} aria-label="Close">
                <FiX />
              </button>
            </div>

            <form onSubmit={handleOnboardSubmit}>
              <div style={styles.modalBody}>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "24px"
                }}>
                  {/* Customer Details - Left Side */}
                  <div>
                    <h3 style={{
                      margin: "0 0 16px 0",
                      fontSize: "14px",
                      fontWeight: "600",
                      color: "#1A1A1A",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px"
                    }}>
                      <FiUser style={{ fontSize: '14px' }} />
                      Customer Details
                    </h3>

                    <div style={{ display: "grid", gap: "12px" }}>
                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: '#344054'
                        }}>
                          Name *
                        </label>
                        <input
                          type="text"
                          name="customerName"
                          value={onboardForm.customerName}
                          onChange={handleOnboardFormChange}
                          placeholder="Enter customer full name"
                          maxLength={100}
                          style={styles.input}
                          required
                        />
                      </div>

                      <PhoneInput
                        label="Phone Number *"
                        value={onboardForm.fullPhone}
                        onChange={handleOnboardPhoneChange}
                        defaultCountry={defaultPhoneCountry}
                        inputStyle={{ ...styles.input, marginBottom: 0 }}
                      />

                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: '#344054'
                        }}>
                          Email Address
                        </label>
                        <input
                          type="email"
                          name="customerEmail"
                          value={onboardForm.customerEmail}
                          onChange={handleOnboardFormChange}
                          placeholder="Enter email address"
                          maxLength={254}
                          style={styles.input}
                        />
                      </div>

                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: '#344054'
                        }}>
                          Behaviour
                        </label>
                        <select
                          name="customerBehaviour"
                          value={onboardForm.customerBehaviour}
                          onChange={handleOnboardFormChange}
                          style={styles.select}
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
                          placeholder="Enter customer address"
                          rows="2"
                          maxLength={200}
                          style={{
                            ...styles.input,
                            resize: "vertical",
                            minHeight: "60px"
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Vehicles - Right Side */}
                  <div>
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: "12px",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}>
                      <h3 style={{
                        margin: 0,
                        fontSize: "14px",
                        fontWeight: "600",
                        color: "#1A1A1A",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}>
                        <FaCar style={{ fontSize: "14px" }} />
                        Vehicles
                      </h3>
                      <button
                        type="button"
                        style={{ ...styles.ghostButton, padding: "4px 10px", fontSize: 12 }}
                        onClick={addOnboardVehicleRow}
                      >
                        <FiPlus style={{ fontSize: 14 }} /> Add vehicle
                      </button>
                    </div>

                    <div style={{ display: "grid", gap: "12px" }}>
                      {(onboardForm.vehicles || []).map((v, idx) => (
                        <div
                          key={`onboard-v-${idx}`}
                          style={{
                            border: "1px solid #E5E5E5",
                            borderRadius: "8px",
                            padding: "12px",
                            background: "#FAFAFA",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                            <span style={{ fontSize: "12px", fontWeight: 600, color: "#4B4B4B" }}>
                              Vehicle {idx + 1}
                            </span>
                            {(onboardForm.vehicles || []).length > 1 && (
                              <button
                                type="button"
                                style={{ background: "none", border: "none", cursor: "pointer", color: "#667085", padding: 4 }}
                                onClick={() => removeOnboardVehicleRow(idx)}
                                aria-label="Remove vehicle"
                              >
                                <FiX size={16} />
                              </button>
                            )}
                          </div>
                          <VehicleTypeSelect
                            required
                            value={v.vehicle_type || ""}
                            onChange={(vehicle_type) => updateOnboardVehicle(idx, "vehicle_type", vehicle_type)}
                            style={{ marginBottom: 10 }}
                          />
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                            <div>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, marginBottom: "4px", color: "#344054" }}>
                                Model *
                              </label>
                              <input
                                type="text"
                                value={v.model}
                                onChange={(e) => updateOnboardVehicle(idx, "model", e.target.value)}
                                placeholder="e.g., Toyota Camry"
                                maxLength={VEHICLE_FIELD_MAX.MODEL}
                                style={styles.input}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, marginBottom: "4px", color: "#344054" }}>
                                Year
                              </label>
                              <input
                                type="number"
                                value={v.year}
                                onChange={(e) => updateOnboardVehicle(idx, "year", e.target.value)}
                                placeholder="2020"
                                min="1900"
                                max={new Date().getFullYear() + 1}
                                style={styles.input}
                              />
                            </div>
                            <div style={{ gridColumn: "1 / -1" }}>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, marginBottom: "4px", color: "#344054" }}>
                                Plate *
                              </label>
                              <input
                                type="text"
                                value={v.plate}
                                onChange={(e) => updateOnboardVehicle(idx, "plate", e.target.value)}
                                placeholder="e.g., ABC-123"
                                maxLength={VEHICLE_FIELD_MAX.PLATE}
                                style={styles.input}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, marginBottom: "4px", color: "#344054" }}>
                                VIN (max {VEHICLE_FIELD_MAX.VIN})
                              </label>
                              <input
                                type="text"
                                value={v.vin}
                                onChange={(e) => updateOnboardVehicle(idx, "vin", e.target.value)}
                                placeholder="Up to 17 letters & digits"
                                maxLength={VEHICLE_FIELD_MAX.VIN}
                                style={styles.input}
                                autoCapitalize="characters"
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, marginBottom: "4px", color: "#344054" }}>
                                Color
                              </label>
                              <input
                                type="text"
                                value={v.color}
                                onChange={(e) => updateOnboardVehicle(idx, "color", e.target.value)}
                                placeholder="Blue"
                                maxLength={VEHICLE_FIELD_MAX.COLOR}
                                style={styles.input}
                              />
                            </div>
                            <div style={{ gridColumn: "1 / -1" }}>
                              <label style={{ display: "block", fontSize: "12px", fontWeight: 500, marginBottom: "4px", color: "#344054" }}>
                                Odometer
                              </label>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={v.odometer}
                                onChange={(e) => updateOnboardVehicle(idx, "odometer", e.target.value)}
                                placeholder="50000"
                                maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS}
                                style={styles.input}
                              />
                            </div>
                          </div>
                        </div>
                      ))}

                      <div>
                        <label style={{
                          display: "block",
                          fontSize: "13px",
                          fontWeight: "500",
                          marginBottom: "4px",
                          color: "#344054",
                        }}>
                          Location (all new vehicles)
                        </label>
                        <select
                          name="locationId"
                          value={onboardForm.locationId}
                          onChange={handleOnboardFormChange}
                          style={styles.select}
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

              <div className="crm-modal-footer" style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={handleCloseOnboardForm}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.primaryButton}
                  disabled={saving}
                >
                  <FiSave style={{ fontSize: '14px' }} />
                  {saving ? 'Onboarding...' : 'Onboard Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>

      )}

      {showGrantOfferModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1100,
            padding: 16,
          }}
          onClick={() => {
            setShowGrantOfferModal(false);
            setGrantOfferCustomer(null);
          }}
        >
          <div
            className="crm-modal-panel"
            style={{ width: "100%", maxWidth: 420 }}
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
              <p style={{ margin: "0 0 12px 0", fontSize: 12, color: "#667085" }}>
                {grantOfferCustomer.name || grantOfferCustomer.customer_name || "Customer"}
              </p>
            )}
            <p style={{ margin: "0 0 12px 0", fontSize: 13, color: "#4B4B4B" }}>
              Adds an offer to this customer&apos;s wallet for a future visit.
            </p>
            {loadingGrantOffers ? (
              <CrmSkeleton name="tier1-grant-offer" loading layout="tier1-modal-form">
                <div style={{ minHeight: 120, width: "100%" }} />
              </CrmSkeleton>
            ) : (
              <>
                <label style={{ display: "block", marginBottom: 6, fontSize: 13, fontWeight: 600, color: "#1A1A1A" }}>
                  Select offer
                </label>
                <select
                  value={selectedGrantOfferId}
                  onChange={(e) => setSelectedGrantOfferId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid #E5E5E5",
                    fontSize: 14,
                    marginBottom: 12,
                    boxSizing: "border-box",
                  }}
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
                <label style={{ display: "block", marginBottom: 6, fontSize: 13, fontWeight: 600, color: "#1A1A1A" }}>
                  Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  value={grantOfferQuantity}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setGrantOfferQuantity(Number.isNaN(val) || val < 1 ? 1 : val);
                  }}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 6,
                    border: "1px solid #E5E5E5",
                    fontSize: 14,
                    marginBottom: 0,
                    boxSizing: "border-box",
                  }}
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
        onClose={() => setConfirmationModal({ ...confirmationModal, isOpen: false })}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={confirmationModal.onConfirm}
        type={confirmationModal.type}
      />
    </div>
  );
}