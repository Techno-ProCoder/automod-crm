import React, { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import {
  FiSearch,
  FiPhone,
  FiMail,
  FiEdit,
  FiX,
  FiUser,
  FiRefreshCw,
  FiUsers,
  FiMapPin,
  FiAlertCircle,
  FiEye,
  FiPlus,
  FiCalendar,
} from "react-icons/fi";
import axios from "axios";
import { FaCar } from "react-icons/fa";
import { getApiUrl } from "../../utils/apiPrefix";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import PhoneInput from "../../components/shared/PhoneInput";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { normalizeVehicleRecord, formatVehicleDetailValue } from "../../utils/vehicleDisplay";
import {
  BehaviourSelectOptions,
  normalizeBehaviourForForm,
  formatBehaviourDisplay,
} from "../../utils/customerBehaviourOptions";
import {
  emptyVehicleDraft,
  validateVehicleDraftsForSave,
  normalizeVehicleDraftField,
} from "../../utils/customerVehicleDraft";
import { VEHICLE_FIELD_MAX } from "../../utils/vehicleInputLimits";
import VehicleTypeSelect from "../../components/forms/VehicleTypeSelect";
import { postNewVehiclesForCustomer } from "../../utils/customerVehicleApi";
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
  TIER1_SEARCH_FIELD,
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

export default function Tier3Customers() {
  const { defaultPhoneCountry } = useCompanyLocale();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(
    () => searchParams.get("search") || searchParams.get("q") || ""
  );
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const tableScrollRef = useRef(null);
  const tableScrollTopRef = useRef(0);

  // Filter state (matching Tier 1 UI options)
  const [filterStatus, setFilterStatus] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [customerDateFrom, setCustomerDateFrom] = useState("");
  const [customerDateTo, setCustomerDateTo] = useState("");

  // Confirmation Modal state (Fixed Pattern)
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

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    behaviour: "",
    tag: "normal",
  });
  const [customersPage, setCustomersPage] = useState(1);
  const [editNewVehicles, setEditNewVehicles] = useState([]);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    fetchCustomers();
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

  const getAuthHeaders = () => {
    const token = localStorage.getItem("accessToken");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchCustomers = async (opts = {}) => {
    const silent = opts && typeof opts === "object" && opts.silent === true;
    if (tableScrollRef.current) {
      tableScrollTopRef.current = tableScrollRef.current.scrollTop;
    }
    try {
      if (!silent) setLoading(true);
      setError(null);
      const response = await axios.get(getApiUrl("customers"), { headers: getAuthHeaders() });
      const data = response.data;
      setCustomers(Array.isArray(data) ? data : (data?.customers || []));
    } catch (err) {
      console.error("Error fetching customers:", err);
      setError("Failed to fetch customers");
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

  const filteredCustomers = (Array.isArray(customers) ? customers : [])
    .filter((c) => {
      const q = search.toLowerCase();
      const matchesSearch = (
        (c.name || c.customer_name || "").toLowerCase().includes(q) ||
        (c.mobile || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q)
      );

      if (filterStatus === "all") return matchesSearch;
      if (filterStatus === "withVehicles") return matchesSearch && (c.vehicles || []).length > 0;
      if (filterStatus === "vip") return matchesSearch && normalizeBehaviourForForm(c.behaviour) === "VIP";
      return matchesSearch;
    })
    .filter((c) => timestampInDateRange(customerAddedTimestamp(c), customerDateFrom, customerDateTo))
    .sort((a, b) => {
      switch (sortBy) {
        case "name":
          return (a.name || a.customer_name || "").localeCompare(b.name || b.customer_name || "");
        case "recent":
          return new Date(customerAddedTimestamp(b) || 0) - new Date(customerAddedTimestamp(a) || 0);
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
        phone: customer.phone || customer.mobile || "",
        email: customer.email || "",
        behaviour: customer.behaviour || "",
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
    setSaving(true);

    try {
      if (editingCustomer) {
        const id = editingCustomer.customer_id || editingCustomer.id;
        await axios.put(getApiUrl(`customers/${id}`), formData, { headers: getAuthHeaders() });
        const extraCheck = validateVehicleDraftsForSave(editNewVehicles);
        if (!extraCheck.ok) {
          showError("Validation Error", extraCheck.message);
          setSaving(false);
          return;
        }
        if (extraCheck.ready.length > 0) {
          await postNewVehiclesForCustomer(id, editNewVehicles, null);
        }
        handleCloseModal();
        showSuccess("Success", extraCheck.ready.length ? "Customer updated and new vehicles added" : "Customer updated successfully");
      } else {
        await axios.post(getApiUrl("customers"), formData, { headers: getAuthHeaders() });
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

  const handleEdit = (c) => {
    handleOpenModal(c);
  };

  const handleViewDetails = (customer) => {
    setSelectedCustomer(customer);
    setShowDetailsModal(true);
  };

  // Styles (Matched to Tier 1 Grid)
  const styles = {
    container: {
      backgroundColor: '#FFFFFF',
      padding: '16px',
      minHeight: '100vh',
      maxWidth: '100%',
      boxSizing: 'border-box',
      overflowX: 'hidden',
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    },
    card: {
      backgroundColor: '#FFFFFF',
      border: '1px solid #E8E8E8',
      borderRadius: '8px',
      padding: '16px',
      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
    },
    title: {
      fontSize: 18,
      fontWeight: 700,
      color: '#1A1A1A',
      margin: 0,
    },
    subtitle: {
      fontSize: 11,
      color: '#4B4B4B',
      margin: '2px 0 0 0',
      fontWeight: 500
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
    },
    searchInput: {
      width: '100%',
      padding: '8px 12px 8px 36px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '13px',
      color: '#1A1A1A',
      outline: 'none'
    },
    select: {
      padding: '8px 12px',
      backgroundColor: '#FFFFFF',
      border: '1px solid #D0D5DD',
      borderRadius: '6px',
      fontSize: '13px',
      color: '#1A1A1A',
      cursor: 'pointer'
    },
    locationBadge: {
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      padding: "4px 10px",
      background: "#FFF5EB",
      color: "#FF7A00",
      borderRadius: "16px",
      fontSize: "11px",
      fontWeight: 600,
      marginTop: "4px",
      border: "1px solid #FF7A00"
    },
    badge: {
      display: "inline-block",
      padding: "3px 8px",
      borderRadius: "4px",
      fontSize: "11px",
      fontWeight: "500",
    },
    badgeVIP: {
      backgroundColor: "#FFF7ED",
      color: "#C2410C",
      border: "1px solid #FDBA74",
    },
    badgeRegular: {
      backgroundColor: "#EFF6FF",
      color: "#1E40AF",
      border: "1px solid #BFDBFE",
    },
    badgeCount: {
      backgroundColor: "#FF7A00",
      color: "#FFFFFF",
      padding: "2px 6px",
      borderRadius: "3px",
      fontSize: "10px",
      fontWeight: "600",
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
            <h1 style={styles.title}>Store Customers</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <p style={styles.subtitle}>Manage customer information</p>
              {userLocation && (
                <div style={styles.locationBadge}>
                  <FiMapPin size={10} />
                  <span>{userLocation}</span>
                </div>
              )}
            </div>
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
              onMouseEnter={(e) => { if (!loading) e.currentTarget.style.backgroundColor = "#F3F4F6"; }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "#F9FAFB"; }}
            >
              <FiRefreshCw
                style={{
                  fontSize: "14px",
                  animation: loading ? "spin 0.8s linear infinite" : "none",
                }}
              />
              Refresh
            </button>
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
        <div className={CRM_FILTER_TOOLBAR_CLASS} style={CRM_FILTER_TOOLBAR_ROW}>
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
              placeholder="Search customers by name, phone, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onFocus={(e) => e.currentTarget.style.borderColor = "#FF7A00"}
              onBlur={(e) => e.currentTarget.style.borderColor = "#D0D5DD"}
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
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            style={{ ...styles.select, width: "auto", minWidth: 140, flexShrink: 0 }}
          >
            <option value="all">All Customers</option>
            <option value="withVehicles">With Vehicles</option>
            <option value="vip">VIP Customers</option>
          </select>

          {/* Sort */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{ ...styles.select, width: "auto", minWidth: 130, flexShrink: 0 }}
          >
            <option value="name">Sort by Name</option>
            <option value="recent">Most Recent</option>
          </select>

          <div style={CRM_FILTER_DATE_ROW}>
            <FiCalendar style={{ fontSize: 16, color: "#667085", flexShrink: 0 }} />
            <span style={{ fontSize: 13, color: "#667085", fontWeight: 500, whiteSpace: "nowrap", flexShrink: 0 }}>Added</span>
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
                    <CrmSkeleton name="tier3-customers-table" loading layout="tier3-customers-table">
                      <div style={{ minHeight: 260, width: "100%" }} />
                    </CrmSkeleton>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ ...styles.td, padding: "40px 16px", textAlign: "center", color: "#667085" }}>
                    <FiUsers size={32} style={{ marginBottom: 8, opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: "14px" }}>No customers found</p>
                  </td>
                </tr>
              ) : (
                pagedCustomers.map((c, idx) => {
                  const vInfo = vehiclesSummary(c.vehicles);
                  const displayName = c.name || c.customer_name || "Unknown";
                  const rowNum = customersStartIndex + idx + 1;
                  return (
                    <tr
                      key={customerRowKey(c, idx)}
                      style={{ ...styles.tr, background: idx % 2 === 0 ? "#ffffff" : "#f9f9f9" }}
                    >
                      <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>
                        {rowNum}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={displayName}>
                        <span style={{ fontWeight: 600, color: "#1A1A1A" }}>{displayName}</span>
                        {c.tag && c.tag !== "normal" && (
                          <span style={{ display: "block", fontSize: 10, color: "#667085", marginTop: 2 }}>{c.tag}</span>
                        )}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={c.mobile || c.phone || ""}>
                        {c.mobile || c.phone || "—"}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={c.email || ""}>
                        {c.email || "—"}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }}>
                        {c.behaviour ? (
                          <span
                            style={{
                              ...styles.badge,
                              ...(c.behaviour === "VIP" ? styles.badgeVIP : styles.badgeRegular),
                            }}
                          >
                            {c.behaviour}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={vInfo.title || undefined}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                          {(c.vehicles || []).length > 0 && (
                            <span style={styles.badgeCount}>{(c.vehicles || []).length}</span>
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
                          onClick={() => handleViewDetails(c)}
                        >
                          <FiEye size={14} />
                          View
                        </button>
                        <button
                          type="button"
                          title="Edit customer"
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
                          onClick={() => handleEdit(c)}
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

      {/* Customer Details Modal (aligned with Tier 1 layout) */}
      {showDetailsModal && selectedCustomer && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.6)",
            zIndex: 1100,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: 16,
          }}
          onClick={() => setShowDetailsModal(false)}
        >
          <div
            style={{
              background: "white",
              borderRadius: 8,
              width: "100%",
              maxWidth: 800,
              maxHeight: "90vh",
              overflow: "auto",
              boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUser />
                <h2>Customer Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setShowDetailsModal(false)} aria-label="Close">
                <FiX size={18} />
              </button>
            </div>

            <div style={{ padding: 20 }}>
              <div
                style={{
                  marginBottom: 20,
                  padding: 16,
                  backgroundColor: "#F9FAFB",
                  borderRadius: 6,
                  border: "1px solid #E8E8E8",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0, fontSize: 16, color: "#1A1A1A", fontWeight: 600 }}>
                    {selectedCustomer.name || selectedCustomer.customer_name || "Unknown Customer"}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {selectedCustomer.behaviour && (
                      <span
                        style={{
                          ...styles.badge,
                          ...(normalizeBehaviourForForm(selectedCustomer.behaviour) === "VIP"
                            ? styles.badgeVIP
                            : styles.badgeRegular),
                        }}
                      >
                        {formatBehaviourDisplay(selectedCustomer.behaviour)}
                      </span>
                    )}
                    {userLocation && (
                      <span style={styles.locationBadge}>
                        <FiMapPin size={10} />
                        <span>{userLocation}</span>
                      </span>
                    )}
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 28, height: 28, backgroundColor: "rgba(59, 130, 246, 0.1)", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <FiPhone style={{ fontSize: 14, color: "#3B82F6" }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, textTransform: "uppercase" }}>Phone</div>
                      <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                        {selectedCustomer.mobile || selectedCustomer.phone || "—"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 28, height: 28, backgroundColor: "rgba(34, 197, 94, 0.1)", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <FiMail style={{ fontSize: 14, color: "#22C55E" }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, textTransform: "uppercase" }}>Email</div>
                      <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                        {selectedCustomer.email || "—"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ width: 28, height: 28, backgroundColor: "rgba(168, 85, 247, 0.1)", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <FaCar style={{ fontSize: 14, color: "#A855F7" }} />
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, textTransform: "uppercase" }}>Vehicles</div>
                      <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>
                        {(selectedCustomer.vehicles || []).length} registered
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ marginBottom: 20 }}>
                <h3 style={{ margin: "0 0 12px 0", fontSize: 14, color: "#1A1A1A", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                  <FaCar style={{ fontSize: 14 }} /> Vehicles
                </h3>
                {(selectedCustomer.vehicles || []).length === 0 ? (
                  <div style={{ textAlign: "center", padding: "30px 16px", color: "#667085", backgroundColor: "#F9FAFB", border: "1px solid #E8E8E8", borderRadius: 6 }}>
                    <FaCar size={24} style={{ marginBottom: 8, opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>No vehicles registered yet.</p>
                  </div>
                ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 12 }}>
                    {(selectedCustomer.vehicles || []).map((vehicle, i) => {
                      const nv = normalizeVehicleRecord(vehicle);
                      return (
                        <div key={i} style={{ backgroundColor: "#FFFFFF", border: "1px solid #E8E8E8", borderRadius: 6, padding: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8 }}>
                            <h4 style={{ margin: 0, fontSize: 13, display: "flex", alignItems: "center", gap: 4, color: "#1A1A1A", fontWeight: 600 }}>
                              <FaCar style={{ color: "#667085", fontSize: 12 }} /> {nv.model || "Unknown Model"}
                            </h4>
                            <span style={styles.badgeCount}>{formatVehicleDetailValue(nv.plate, "No Plate")}</span>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
                            <div>
                              <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, marginBottom: 2 }}>Year</div>
                              <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>{formatVehicleDetailValue(nv.year)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, marginBottom: 2 }}>Color</div>
                              <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>{formatVehicleDetailValue(nv.color)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, marginBottom: 2 }}>VIN</div>
                              <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>{formatVehicleDetailValue(nv.vin)}</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 11, color: "#667085", fontWeight: 500, marginBottom: 2 }}>Odometer</div>
                              <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 500 }}>{formatVehicleDetailValue(nv.odometer)}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <h3 style={{ margin: "0 0 12px 0", fontSize: 14, color: "#1A1A1A", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                  <FiUser style={{ fontSize: 14 }} /> Service History
                </h3>
                {(selectedCustomer.jobs || []).length === 0 ? (
                  <div style={{ textAlign: "center", padding: "30px 16px", color: "#667085", backgroundColor: "#F9FAFB", border: "1px solid #E8E8E8", borderRadius: 6 }}>
                    <FiUser size={24} style={{ marginBottom: 8, opacity: 0.5 }} />
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>No service history available.</p>
                  </div>
                ) : (
                  <div style={{ overflow: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#F9FAFB" }}>
                          {["Date", "Vehicle", "Job ID", "Status"].map((label) => (
                            <th
                              key={label}
                              style={{
                                padding: 10,
                                textAlign: "center",
                                fontSize: 11,
                                fontWeight: 600,
                                color: "#667085",
                                borderBottom: "1px solid #E8E8E8",
                              }}
                            >
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedCustomer.jobs || []).map((job, i) => (
                          <tr key={i}>
                            <td style={{ padding: 10, fontSize: 13, color: "#1A1A1A", borderBottom: "1px solid #F9FAFB", textAlign: "center" }}>
                              {job.created_at
                                ? new Date(job.created_at).toLocaleDateString("en-GB", {
                                    day: "2-digit",
                                    month: "2-digit",
                                    year: "numeric",
                                  })
                                : "—"}
                            </td>
                            <td style={{ padding: 10, fontSize: 13, color: "#1A1A1A", borderBottom: "1px solid #F9FAFB", textAlign: "center" }}>
                              {job.vehicle || "—"}
                            </td>
                            <td style={{ padding: 10, fontSize: 13, color: "#1A1A1A", borderBottom: "1px solid #F9FAFB", textAlign: "center" }}>
                              <span style={{ color: "#FF7A00", fontWeight: 600 }}>#{job.job_id}</span>
                            </td>
                            <td style={{ padding: 10, fontSize: 13, color: "#1A1A1A", borderBottom: "1px solid #F9FAFB", textAlign: "center" }}>
                              <span
                                style={{
                                  padding: "3px 8px",
                                  backgroundColor:
                                    job.status === "completed" || job.status === "Completed"
                                      ? "#F0FDF4"
                                      : job.status === "in_progress" || job.status === "In Progress"
                                        ? "#FFF7ED"
                                        : "#F9FAFB",
                                  border: "1px solid #E8E8E8",
                                  borderRadius: 4,
                                  fontSize: 11,
                                  fontWeight: 500,
                                  textTransform: "capitalize",
                                }}
                              >
                                {job.status
                                  ? job.status.charAt(0).toUpperCase() + job.status.slice(1).replace("_", " ")
                                  : "Unknown"}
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

            <div className="crm-modal-footer">
              <button type="button" className="crm-modal-btn crm-modal-btn-cancel" onClick={() => setShowDetailsModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Customer Modal */}
      {showModal && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1000,
          display: 'flex', justifyContent: 'center', alignItems: 'center'
        }} onClick={handleCloseModal}>
          <div style={{
            background: 'white', borderRadius: '8px', width: '90%', maxWidth: '500px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.2)', overflow: 'hidden', display: 'flex', flexDirection: 'column'
          }} onClick={e => e.stopPropagation()}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingCustomer ? "Edit Customer" : "Add Customer"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={handleCloseModal} aria-label="Close">
                <FiX size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} style={{ padding: '20px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '500', color: '#374151', marginBottom: '6px' }}>Name *</label>
                  <input
                    type="text"
                    required
                    style={styles.input}
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Customer Name"
                  />
                </div>
                <div>
                  <PhoneInput
                    label="Phone"
                    value={formData.phone}
                    onChange={(fullPhone) => setFormData(prev => ({ ...prev, phone: fullPhone }))}
                    defaultCountry={defaultPhoneCountry}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '500', color: '#374151', marginBottom: '6px' }}>Email</label>
                  <input
                    type="email"
                    style={styles.input}
                    value={formData.email}
                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                    placeholder="Email Address"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: '500', color: '#374151', marginBottom: '6px' }}>Behaviour</label>
                  <select
                    style={styles.select}
                    value={formData.behaviour}
                    onChange={e => setFormData({ ...formData, behaviour: e.target.value })}
                  >
                    <BehaviourSelectOptions />
                  </select>
                </div>

                {editingCustomer && (
                  <div style={{ borderTop: '1px solid #eee', paddingTop: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <label style={{ fontSize: '13px', fontWeight: 600, color: '#374151' }}>Add vehicles</label>
                      <button type="button" style={{ ...styles.ghostButton, padding: '4px 10px', fontSize: 12 }} onClick={addEditVehicleRow}>
                        <FiPlus size={14} /> Add vehicle
                      </button>
                    </div>
                    <p style={{ margin: '0 0 10px 0', fontSize: 12, color: '#6b7280' }}>Optional: model and plate required per row.</p>
                    {editNewVehicles.map((v, idx) => (
                      <div key={`t3-ev-${idx}`} style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 10, marginBottom: 10, background: '#f9fafb' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ fontSize: 12, fontWeight: 600 }}>Vehicle {idx + 1}</span>
                          <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280' }} onClick={() => removeEditVehicleRow(idx)}><FiX size={16} /></button>
                        </div>
                        <VehicleTypeSelect
                          required
                          value={v.vehicle_type || ""}
                          onChange={(vehicle_type) => updateEditNewVehicle(idx, "vehicle_type", vehicle_type)}
                          style={{ marginBottom: 8 }}
                          selectStyle={{ ...styles.searchInput, width: "100%" }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <input style={styles.searchInput} placeholder="Model *" value={v.model} maxLength={VEHICLE_FIELD_MAX.MODEL} onChange={(e) => updateEditNewVehicle(idx, 'model', e.target.value)} />
                          <input style={styles.searchInput} placeholder="Year" value={v.year} maxLength={VEHICLE_FIELD_MAX.YEAR_DIGITS} onChange={(e) => updateEditNewVehicle(idx, 'year', e.target.value)} />
                          <input style={{ ...styles.searchInput, gridColumn: '1 / -1' }} placeholder="Plate *" value={v.plate} maxLength={VEHICLE_FIELD_MAX.PLATE} onChange={(e) => updateEditNewVehicle(idx, 'plate', e.target.value)} />
                          <input style={styles.searchInput} placeholder="VIN" value={v.vin} maxLength={VEHICLE_FIELD_MAX.VIN} autoCapitalize="characters" onChange={(e) => updateEditNewVehicle(idx, 'vin', e.target.value)} />
                          <input style={styles.searchInput} placeholder="Color" value={v.color} maxLength={VEHICLE_FIELD_MAX.COLOR} onChange={(e) => updateEditNewVehicle(idx, 'color', e.target.value)} />
                          <input style={{ ...styles.searchInput, gridColumn: '1 / -1' }} placeholder="Odometer" value={v.odometer} maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS} inputMode="numeric" onChange={(e) => updateEditNewVehicle(idx, 'odometer', e.target.value)} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="crm-modal-footer">
                <button type="button" onClick={handleCloseModal} className="crm-modal-btn crm-modal-btn-cancel">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="crm-modal-btn crm-modal-btn-primary">
                  {saving ? 'Saving...' : 'Save Changes'}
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
        onConfirm={confirmationModal.onConfirm}
        onClose={() => setConfirmationModal(prev => ({ ...prev, isOpen: false }))}
        type={confirmationModal.type}
      />
    </div>
  );
}
