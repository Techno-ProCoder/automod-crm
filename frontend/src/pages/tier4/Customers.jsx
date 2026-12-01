import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { useSearchParams } from "react-router-dom";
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
  FiUserPlus,
  FiCalendar,
} from "react-icons/fi";
import { FaCar } from "react-icons/fa";
import { customersAPI } from "../../services/api";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import PhoneInput from "../../components/shared/PhoneInput";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { normalizeVehicleRecord, formatVehicleDetailValue } from "../../utils/vehicleDisplay";
import { BehaviourSelectOptions } from "../../utils/customerBehaviourOptions";
import {
  emptyVehicleDraft,
  validateVehicleDraftsForSave,
  normalizeVehicleDraftField,
} from "../../utils/customerVehicleDraft";
import { VEHICLE_FIELD_MAX } from "../../utils/vehicleInputLimits";
import VehicleTypeSelect from "../../components/forms/VehicleTypeSelect";
import { postNewVehiclesForCustomer } from "../../utils/customerVehicleApi";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
} from "../../components/shared/staffTableUi";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import {
  TIER1_PAGE_INNER,
  TIER1_PAGE_HEADER,
  TIER1_PAGE_ACTIONS,
  TIER1_TABLE_SCROLL,
  TIER1_SEARCH_FIELD,
  TIER1_STATS_GRID,
  TIER1_TWO_COL_GRID,
} from "../../utils/tier1Responsive";
import {
  timestampInDateRange,
  customerAddedTimestamp,
  CRM_FILTER_TOOLBAR_ROW,
  CRM_FILTER_TOOLBAR_SEARCH_WRAP,
  CRM_FILTER_DATE_ROW,
  crmFilterDateInputStyle,
} from "../../utils/tableDateRangeFilter";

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

export default function Tier4Customers() {
  const { defaultPhoneCountry } = useCompanyLocale();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [customerDateFrom, setCustomerDateFrom] = useState("");
  const [customerDateTo, setCustomerDateTo] = useState("");
  const [customersPage, setCustomersPage] = useState(1);
  const [editNewVehicles, setEditNewVehicles] = useState([]);

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    phone: "",
    email: "",
    behaviour: "",
    tag: "normal",
  });

  // Same fetch pattern as tier 1 Customers: use customersAPI.getAll() -> GET /api/customers
  const fetchCustomers = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      setError(null);
      const data = await customersAPI.getAll();
      setCustomers(Array.isArray(data) ? data : (data?.customers || []));
    } catch (err) {
      console.error("Error fetching customers:", err);
      setError("Failed to fetch customers");
      showError("Error", "Failed to fetch customers");
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  useEffect(() => {
    setCustomersPage(1);
  }, [search, filterStatus, sortBy, customerDateFrom, customerDateTo]);

  // Open add customer modal when navigating from dashboard with ?add=1
  useEffect(() => {
    const add = searchParams.get("add");
    if (add === "1") {
      handleOpenModal();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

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
      if (filterStatus === "vip") return matchesSearch && c.behaviour === 'VIP';
      return matchesSearch;
    })
    .filter((c) => timestampInDateRange(customerAddedTimestamp(c), customerDateFrom, customerDateTo))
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
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        name: customer.name || customer.customer_name || "",
        mobile: customer.mobile || "",
        phone: customer.phone || "",
        email: customer.email || "",
        behaviour: customer.behaviour || "",
        tag: customer.tag || "normal",
      });
    } else {
      setEditingCustomer(null);
      setFormData({
        name: "",
        mobile: "",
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

      handleCloseModal();
      fetchCustomers();
    } catch (err) {
      console.error("Error saving customer:", err);
      showError("Error", err?.message || "Failed to save customer");
    } finally {
      setLoading(false);
    }
  };

  const handleViewDetails = (customer) => {
    setSelectedCustomer(customer);
    setShowDetailsModal(true);
  };

  // Compact styling constants (same as first component)
  const styles = {
    // Layout
    container: {
      backgroundColor: '#FFFFFF',
      padding: '16px',
      minHeight: '100vh',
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
      zIndex: 1000,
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
    badgeCount: {
      backgroundColor: '#FF7A00',
      color: '#FFFFFF',
      padding: '2px 6px',
      borderRadius: '3px',
      fontSize: '10px',
      fontWeight: '600'
    },

    // Access Notice
    accessNotice: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '12px',
      backgroundColor: '#FEFCE8',
      border: '1px solid #FEF08A',
      borderRadius: '6px',
      marginBottom: '16px',
      color: '#854D0E',
      fontSize: '13px'
    }
  };

  useLiveRefresh(fetchCustomers);

  return (
    <div className={TIER1_PAGE_INNER} style={styles.container}>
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
            <h1 style={styles.title}>My Customers</h1>
            <p style={styles.subtitle}>Customers you have created and manage</p>
          </div>
          <div className={TIER1_PAGE_ACTIONS} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              style={styles.ghostButton}
              onClick={fetchCustomers}
              disabled={loading}
            >
              <FiRefreshCw style={{ fontSize: '14px' }} />
              Refresh
            </button>
            <button
              style={styles.primaryButton}
              onClick={() => handleOpenModal()}
            >
              <FiUserPlus style={{ fontSize: '14px' }} />
              Add Customer
            </button>
          </div>
        </div>
      </div>

      {/* Access Notice */}
      <div style={styles.accessNotice}>
        <FiAlertCircle style={{ color: '#CA8A04', fontSize: '16px', flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '13px', fontWeight: '600', color: '#854D0E' }}>
            Access Notice
          </div>
          <div style={{ fontSize: '13px', color: '#854D0E' }}>
            You can create and update customer information. Contact admin for deletions.
          </div>
        </div>
      </div>

      {error && (
        <div style={{
          marginBottom: '16px',
          padding: '12px 16px',
          background: '#FEF2F2',
          border: '1px solid #FECACA',
          borderRadius: '8px',
          color: '#B91C1C',
          display: 'flex',
          alignItems: 'center',
          gap: '8px'
        }}>
          <FiAlertCircle size={18} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#B91C1C', cursor: 'pointer', fontSize: '18px' }}
            aria-label="Dismiss"
          >
            <FiX />
          </button>
        </div>
      )}

      {/* Filters and Search */}
      <div style={{ ...styles.card, marginBottom: '16px' }}>
        <div style={CRM_FILTER_TOOLBAR_ROW}>
          {/* Search */}
          <div className={TIER1_SEARCH_FIELD} style={{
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
                width: 'auto',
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
                width: 'auto',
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
      <div style={{ ...staffTableSurface, overflow: "hidden" }}>
        <div className={TIER1_TABLE_SCROLL} style={{ ...staffTableScrollWrap, maxHeight: "min(65vh, 640px)" }}>
          <table style={{ ...staffTableLayout, minWidth: 760 }}>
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
                  <td colSpan={7} style={{ padding: "40px 16px", verticalAlign: "top" }}>
                    <CrmSkeleton name="tier4-customers-table" loading layout="tier4-customers-table">
                      <div style={{ minHeight: 200, width: "100%" }} />
                    </CrmSkeleton>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: "40px 16px", textAlign: "center", color: "#667085" }}>
                    <FiUser style={{ fontSize: 36, marginBottom: 8, opacity: 0.5 }} />
                    <h3 style={{ margin: "0 0 6px 0", fontSize: 16, color: "#1A1A1A", fontWeight: 600 }}>
                      {search ? "No customers found" : "No customers yet"}
                    </h3>
                    <p style={{ margin: "0 0 16px 0", fontSize: 13 }}>
                      {search ? "Try adjusting your search criteria" : "Add your first customer to get started"}
                    </p>
                    {!search && (
                      <button type="button" style={styles.primaryButton} onClick={() => handleOpenModal()}>
                        <FiUserPlus style={{ fontSize: 14 }} />
                        Add First Customer
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                pagedCustomers.map((customer, idx) => {
                  const vInfo = vehiclesSummary(customer.vehicles);
                  const displayName = customer.name || customer.customer_name || "Unknown Customer";
                  const rowNum = customersStartIndex + idx + 1;
                  return (
                    <tr key={customerRowKey(customer, idx)} style={{ borderBottom: "1px solid #E5E5E5" }}>
                      <td style={{ ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>
                        {rowNum}
                      </td>
                      <td style={staffTdFixed()} title={displayName}>
                        <span style={{ fontWeight: 600, color: "#1A1A1A" }}>{displayName}</span>
                        {customer.tag && customer.tag !== "normal" && (
                          <span style={{ display: "block", fontSize: 10, color: "#667085", marginTop: 2 }}>{customer.tag}</span>
                        )}
                      </td>
                      <td style={staffTdFixed()} title={customer.mobile || customer.phone || ""}>
                        {customer.mobile || customer.phone || "—"}
                      </td>
                      <td style={staffTdFixed()} title={customer.email || ""}>
                        {customer.email || "—"}
                      </td>
                      <td style={staffTdFixed()}>
                        {customer.behaviour ? (
                          <span
                            style={{
                              ...styles.badge,
                              ...(customer.behaviour === "VIP" ? styles.badgeVIP : styles.badgeRegular),
                            }}
                          >
                            {customer.behaviour}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={staffTdFixed()} title={vInfo.title || undefined}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                          {(customer.vehicles || []).length > 0 && (
                            <span style={styles.badgeCount}>{(customer.vehicles || []).length}</span>
                          )}
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {vInfo.text}
                          </span>
                        </span>
                      </td>
                      <td style={{ ...staffTdFixed(), textAlign: "center", whiteSpace: "nowrap" }}>
                        <button
                          type="button"
                          title="View details"
                          aria-label="View details"
                          style={{
                            padding: "6px 8px",
                            marginRight: 6,
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #D0D5DD",
                            borderRadius: 6,
                            color: "#344054",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 12,
                            fontWeight: 500,
                          }}
                          onClick={() => handleViewDetails(customer)}
                        >
                          <FiEye size={14} />
                          View
                        </button>
                        <button
                          type="button"
                          title="Edit customer"
                          aria-label="Edit customer"
                          style={{
                            padding: "6px 8px",
                            backgroundColor: "#FFFFFF",
                            border: "1px solid #FF7A00",
                            borderRadius: 6,
                            color: "#FF7A00",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 12,
                            fontWeight: 500,
                          }}
                          onClick={() => handleOpenModal(customer)}
                        >
                          <FiEdit size={14} />
                          Edit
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
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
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
                <div style={{ display: 'grid', gap: '12px' }}>
                  <div>
                    <label style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: '500',
                      marginBottom: '4px',
                      color: '#344054'
                    }}>
                      Customer Name *
                    </label>
                    <input
                      type="text"
                      style={styles.input}
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      placeholder="Enter customer full name"
                    />
                  </div>

                  <div>
                    <PhoneInput
                      label="Mobile Number"
                      value={formData.mobile}
                      onChange={(fullPhone) => setFormData(prev => ({ ...prev, mobile: fullPhone }))}
                      defaultCountry={defaultPhoneCountry}
                    />
                  </div>

                  <div>
                    <PhoneInput
                      label="Phone Number"
                      value={formData.phone}
                      onChange={(fullPhone) => setFormData(prev => ({ ...prev, phone: fullPhone }))}
                      defaultCountry={defaultPhoneCountry}
                    />
                  </div>

                  <div>
                    <label style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: '500',
                      marginBottom: '4px',
                      color: '#344054'
                    }}>
                      Email Address
                    </label>
                    <input
                      type="email"
                      style={styles.input}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="Enter email address"
                    />
                  </div>

                  <div>
                    <label style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: '500',
                      marginBottom: '4px',
                      color: '#344054'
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

                  {editingCustomer && (
                    <div style={{ borderTop: "1px solid #E8E8E8", paddingTop: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                        <label style={{ fontSize: "13px", fontWeight: 600, color: "#344054" }}>Add vehicles</label>
                        <button
                          type="button"
                          style={{ ...styles.ghostButton, padding: "4px 10px", fontSize: 12 }}
                          onClick={addEditVehicleRow}
                        >
                          <FiPlus style={{ fontSize: 14 }} /> Add vehicle
                        </button>
                      </div>
                      <p style={{ margin: "0 0 10px 0", fontSize: 12, color: "#667085" }}>
                        Optional: additional vehicles (model and plate required per row).
                      </p>
                      {editNewVehicles.map((v, idx) => (
                        <div
                          key={`t4-ev-${idx}`}
                          style={{
                            border: "1px solid #E5E5E5",
                            borderRadius: 8,
                            padding: 10,
                            marginBottom: 10,
                            background: "#FAFAFA",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: "#4B4B4B" }}>Vehicle {idx + 1}</span>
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
                            selectStyle={styles.input}
                          />
                          <div className={TIER1_TWO_COL_GRID} style={{ gap: 8 }}>
                            <input style={styles.input} placeholder="Model *" value={v.model} maxLength={VEHICLE_FIELD_MAX.MODEL} onChange={(e) => updateEditNewVehicle(idx, "model", e.target.value)} />
                            <input style={styles.input} placeholder="Year" value={v.year} maxLength={VEHICLE_FIELD_MAX.YEAR_DIGITS} onChange={(e) => updateEditNewVehicle(idx, "year", e.target.value)} />
                            <input style={{ ...styles.input, gridColumn: "1 / -1" }} placeholder="Plate *" value={v.plate} maxLength={VEHICLE_FIELD_MAX.PLATE} onChange={(e) => updateEditNewVehicle(idx, "plate", e.target.value)} />
                            <input style={styles.input} placeholder="VIN" value={v.vin} maxLength={VEHICLE_FIELD_MAX.VIN} autoCapitalize="characters" onChange={(e) => updateEditNewVehicle(idx, "vin", e.target.value)} />
                            <input style={styles.input} placeholder="Color" value={v.color} maxLength={VEHICLE_FIELD_MAX.COLOR} onChange={(e) => updateEditNewVehicle(idx, "color", e.target.value)} />
                            <input style={{ ...styles.input, gridColumn: "1 / -1" }} placeholder="Odometer" value={v.odometer} maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS} inputMode="numeric" onChange={(e) => updateEditNewVehicle(idx, "odometer", e.target.value)} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Priority */}
                  <div>
                    <label style={{
                      display: 'block',
                      fontSize: '13px',
                      fontWeight: '500',
                      marginBottom: '4px',
                      color: '#344054'
                    }}>
                      Priority
                    </label>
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
              </div>

              <div className="crm-modal-footer" style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={handleCloseModal}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.primaryButton}
                  disabled={loading}
                >
                  <FiSave style={{ fontSize: '14px' }} />
                  {loading ? 'Saving...' : (editingCustomer ? 'Update Customer' : 'Create Customer')}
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
                      ...(selectedCustomer.behaviour === 'VIP' ? styles.badgeVIP :
                        selectedCustomer.behaviour === 'Premium' ? { backgroundColor: '#F0FDF4', color: '#15803D', border: '1px solid #BBF7D0' } :
                          styles.badgeRegular)
                    }}>
                      {selectedCustomer.behaviour}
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
    </div>
  );
}