import React, { useState, useEffect } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiMapPin,
  FiPlus,
  FiEdit,
  FiX,
  FiSave,
  FiSearch,
  FiToggleLeft,
  FiToggleRight,
  FiTool,
  FiPackage,
  FiUsers,
  FiUser,
  FiUserPlus,
  FiTrash2,
  FiFilter
} from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { useAuth } from "../../contexts/AuthContext";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function Locations() {
  const { user } = useAuth();
  const isFranchise = user?.isFranchiseStaff || false;
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const [locationsPage, setLocationsPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editingLocation, setEditingLocation] = useState(null);
  const [formData, setFormData] = useState({
    name: "",
    branch_code: "",
    address_json: {
      street: "",
      city: "",
      state: "",
      zip_code: "",
      country: "USA"
    },
    is_active: true,
    is_warehouse: false,
    store_owner_id: "",
    store_owner_email: "",
    is_franchise: false,
    franchise_owner_id: "",
    franchise_name: ""
  });

  // Store owner staff state
  const [availableStoreOwners, setAvailableStoreOwners] = useState([]);

  // Staff assignment modal state
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [selectedLocationForStaff, setSelectedLocationForStaff] = useState(null);
  const [locationStaff, setLocationStaff] = useState([]);
  const [availableStaff, setAvailableStaff] = useState([]);

  // Bay management state
  const [showBaysModal, setShowBaysModal] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [bays, setBays] = useState([]);
  const [showBayForm, setShowBayForm] = useState(false);
  const [editingBay, setEditingBay] = useState(null);
  const [bayFormData, setBayFormData] = useState({
    name: "",
    bay_number: "",
    bay_capacity: 1,
    is_active: true
  });

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
    type: "danger"
  });

  useEffect(() => {
    fetchLocations();
    fetchAvailableStoreOwners();
  }, []);

  const fetchAvailableStoreOwners = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      // Explicitly request Tier 6 (Store Owner / Warehouse Manager) staff
      const response = await axios.get(getApiUrl('locations/available-staff?tier_level=6'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setAvailableStoreOwners(response.data.staff || []);
      }
    } catch (err) {
      console.error('Error fetching available store owners:', err);
    }
  };

  const fetchLocations = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('locations'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setLocations(response.data.locations || []);
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
      showError("Error", "Failed to fetch locations");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = (location = null) => {
    if (location) {
      setEditingLocation(location);
      setFormData({
        name: location.name || "",
        branch_code: location.branch_code || "",
        address_json: location.address_json || {
          street: "",
          city: "",
          state: "",
          zip_code: "",
          country: "USA"
        },
        is_active: location.is_active !== undefined ? location.is_active : true,
        is_warehouse: location.is_warehouse || false,
        store_owner_id: location.store_owner_id || "",
        store_owner_email: location.store_owner_email || "",
        is_franchise: location.is_franchise || false,
        franchise_owner_id: location.franchise_owner_id || "",
        franchise_name: location.franchise_name || ""
      });
    } else {
      setEditingLocation(null);
      setFormData({
        name: "",
        branch_code: "",
        address_json: {
          street: "",
          city: "",
          state: "",
          zip_code: "",
          country: "USA"
        },
        is_active: true,
        is_warehouse: false,
        store_owner_id: "",
        store_owner_email: "",
        is_franchise: false,
        franchise_owner_id: "",
        franchise_name: ""
      });
    }
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingLocation(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const token = localStorage.getItem('accessToken');
      const endpoint = editingLocation
        ? getApiUrl(`locations/${editingLocation.id}`)
        : getApiUrl('locations');

      const method = editingLocation ? 'put' : 'post';

      const response = await axios[method](endpoint, formData, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const savedMessage = response.data.message;
        handleCloseModal();
        showSuccess("Success", savedMessage);
        fetchLocations();
      }
    } catch (err) {
      console.error('Error saving location:', err);
      showError("Error", err.response?.data?.message || 'Failed to save location');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleStatus = async (locationId) => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.patch(
        getApiUrl(`locations/${locationId}/toggle`),
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        showSuccess("Success", response.data.message);
        fetchLocations();
      }
    } catch (err) {
      console.error('Error toggling location status:', err);
      showError("Error", err.response?.data?.message || 'Failed to toggle status');
    } finally {
      setLoading(false);
    }
  };

  // Bay Management Functions
  const handleManageBays = async (location) => {
    setCurrentLocation(location);
    setShowBaysModal(true);
    await fetchBays(location.id);
  };

  const fetchBays = async (locationId) => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(
        getApiUrl(`bays/location/${locationId}`),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setBays(response.data.bays || []);
      }
    } catch (err) {
      console.error('Error fetching bays:', err);
      showError("Error", "Failed to fetch bays");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenBayForm = (bay = null) => {
    if (bay) {
      setEditingBay(bay);
      setBayFormData({
        name: bay.name || "",
        bay_number: bay.bay_number || "",
        bay_capacity: bay.bay_capacity || 1,
        is_active: bay.is_active !== undefined ? bay.is_active : true
      });
    } else {
      setEditingBay(null);
      setBayFormData({
        name: "",
        bay_number: "",
        bay_capacity: 1,
        is_active: true
      });
    }
    setShowBayForm(true);
  };

  const handleCloseBayForm = () => {
    setShowBayForm(false);
    setEditingBay(null);
    setBayFormData({
      name: "",
      bay_number: "",
      bay_capacity: 1,
      is_active: true
    });
  };

  const handleSubmitBay = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      const token = localStorage.getItem('accessToken');
      let response;

      if (editingBay) {
        response = await axios.put(
          getApiUrl(`bays/${editingBay.id}`),
          bayFormData,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      } else {
        response = await axios.post(
          getApiUrl(`bays/location/${currentLocation.id}`),
          bayFormData,
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }

      if (response.data.success) {
        showSuccess("Success", response.data.message);
        await fetchBays(currentLocation.id);
        await fetchLocations(); // Refresh locations to update bay count
        handleCloseBayForm();
      }
    } catch (err) {
      console.error('Error saving bay:', err);
      showError("Error", err.response?.data?.message || 'Failed to save bay');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleBayStatus = async (bayId) => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.patch(
        getApiUrl(`bays/${bayId}/toggle`),
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        showSuccess("Success", response.data.message);
        await fetchBays(currentLocation.id);
      }
    } catch (err) {
      console.error('Error toggling bay status:', err);
      showError("Error", err.response?.data?.message || 'Failed to toggle bay status');
    } finally {
      setLoading(false);
    }
  };

  // Staff Assignment Functions
  const handleManageStaff = async (location) => {
    setSelectedLocationForStaff(location);
    setShowStaffModal(true);
    await fetchLocationStaff(location.id);
    await fetchAvailableStaffForLocation(location.id);
  };

  const fetchLocationStaff = async (locationId) => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(
        getApiUrl(`locations/${locationId}/staff`),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setLocationStaff(response.data.staff || []);
      }
    } catch (err) {
      console.error('Error fetching location staff:', err);
    }
  };

  const fetchAvailableStaffForLocation = async (locationId) => {
    try {
      const token = localStorage.getItem('accessToken');
      const q = new URLSearchParams();
      q.set('exclude_location_id', String(locationId));
      const response = await axios.get(getApiUrl(`locations/available-staff?${q.toString()}`), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setAvailableStaff(response.data.staff || []);
      }
    } catch (err) {
      console.error('Error fetching available staff:', err);
    }
  };

  const handleAssignStaff = async (staffId, role = 'staff') => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(
        getApiUrl(`locations/${selectedLocationForStaff.id}/staff`),
        { staff_id: staffId, role },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        showSuccess("Success", "Staff assigned successfully");
        await fetchLocationStaff(selectedLocationForStaff.id);
        await fetchAvailableStaffForLocation(selectedLocationForStaff.id);
        await fetchLocations();
      }
    } catch (err) {
      console.error('Error assigning staff:', err);
      showError("Error", err.response?.data?.message || 'Failed to assign staff');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveStaff = async (staffId) => {
    setConfirmationModal({
      isOpen: true,
      title: "Remove Staff",
      message: "Are you sure you want to remove this staff from this location?",
      type: "danger",
      onConfirm: async () => {
        try {
          setLoading(true);
          const token = localStorage.getItem('accessToken');
          const response = await axios.delete(
            getApiUrl(`locations/${selectedLocationForStaff.id}/staff/${staffId}`),
            { headers: { Authorization: `Bearer ${token}` } }
          );

          if (response.data.success) {
            showSuccess("Success", "Staff removed successfully");
            await fetchLocationStaff(selectedLocationForStaff.id);
            await fetchAvailableStaffForLocation(selectedLocationForStaff.id);
            await fetchLocations();
            setConfirmationModal(prev => ({ ...prev, isOpen: false }));
          }
        } catch (err) {
          console.error('Error removing staff:', err);
          showError("Error", err.response?.data?.message || 'Failed to remove staff');
        } finally {
          setLoading(false);
        }
      }
    });
  };

  // Handle store owner selection and auto-fill email
  const handleStoreOwnerChange = (staffId) => {
    const staff = availableStoreOwners.find(s => s.id === parseInt(staffId));
    setFormData({
      ...formData,
      store_owner_id: staffId,
      store_owner_email: staff?.email || ""
    });
  };

  const filteredLocations = locations
    .filter((location) => {
      const searchTerm = search.toLowerCase();
      const matchesSearch =
        location.name?.toLowerCase().includes(searchTerm) ||
        location.branch_code?.toLowerCase().includes(searchTerm) ||
        location.address_json?.city?.toLowerCase().includes(searchTerm) ||
        location.address_json?.state?.toLowerCase().includes(searchTerm) ||
        (location.store_owner?.first_name + ' ' + location.store_owner?.last_name)?.toLowerCase().includes(searchTerm);

      const matchesStatus =
        filterStatus === "all" ||
        (filterStatus === "active" && location.is_active) ||
        (filterStatus === "inactive" && !location.is_active);

      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => {
      if (sortBy === "name") {
        return (a.name || "").localeCompare(b.name || "");
      }
      // Most recent first
      return new Date(b.created_at || b.updated_at || 0) - new Date(a.created_at || a.updated_at || 0);
    });

  const { slice: pagedLocations, total: locationsFilteredTotal } = usePagedSlice(
    filteredLocations,
    locationsPage,
    STAFF_TABLE_PAGE_SIZE
  );

  useEffect(() => {
    setLocationsPage(1);
  }, [search, filterStatus, sortBy]);

  useLiveRefresh(fetchLocations);

  return (
    <div className="locations-page">
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        onClose={() => setConfirmationModal({ ...confirmationModal, isOpen: false })}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={confirmationModal.onConfirm}
        type={confirmationModal.type}
      />
      {/* Title Section */}
      <div className="title-container">
        <div className="title-content">
          <h1 className="page-title">Locations</h1>
          <p className="page-subtitle">Manage your company locations and service bays</p>
        </div>
        {!isFranchise && (
        <button className="btn btn-primary" onClick={() => handleOpenModal()}>
          <FiPlus /> Add Location
        </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="search-container">
        <div className="filters-row">
          <div className="search-box">
            <FiSearch className="search-icon" />
            <input
              type="text"
              placeholder="Search locations by name, location code, city..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button className="clear-btn" onClick={() => setSearch("")}>
                <FiX />
              </button>
            )}
          </div>
          <div className="filter-controls">
            <div className="filter-group">
              <FiFilter className="filter-icon" />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="filter-select"
              >
                <option value="all">All Status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="filter-group">
              <span className="filter-label">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="filter-select"
              >
                <option value="recent">Most Recent</option>
                <option value="name">Name</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="table-container">
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                <th>Manager</th>
                <th>Type</th>
                <th>Address</th>
                <th>Staff</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && !locations.length ? (
                <tr>
                  <td colSpan="8" className="text-center" style={{ padding: 0 }}>
                    <CrmSkeleton name="tier1-locations-table" loading layout="tier1-table-page">
                      <div style={{ minHeight: 220, width: "100%" }} />
                    </CrmSkeleton>
                  </td>
                </tr>
              ) : filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan="8" className="text-center">
                    {search || filterStatus !== "all" ? "No locations found matching your filters" : "No locations yet. Add your first location!"}
                  </td>
                </tr>
              ) : (
                pagedLocations.map((location) => (
                  <tr key={location.id}>
                    <td data-label="Name">
                      <div className="location-name">
                        {location.is_warehouse ? (
                          <FiPackage className="location-icon warehouse-icon" />
                        ) : (
                          <FiMapPin className="location-icon" />
                        )}
                        <strong>{location.name}</strong>
                        {location.is_franchise && (
                          <span style={{
                            marginLeft: '0.5rem',
                            fontSize: '0.65rem',
                            fontWeight: '600',
                            color: '#8b5cf6',
                            background: 'rgba(139, 92, 246, 0.1)',
                            border: '1px solid rgba(139, 92, 246, 0.3)',
                            padding: '2px 8px',
                            borderRadius: '12px',
                            textTransform: 'uppercase',
                            letterSpacing: '0.5px'
                          }}>
                            Franchise
                          </span>
                        )}
                      </div>
                    </td>
                    <td data-label="Code">
                      {location.branch_code || '-'}
                    </td>
                    <td data-label="Manager">
                      {location.is_warehouse ? (
                        location.store_owner ? (
                          <span className="manager-badge">
                            <FiUser style={{ marginRight: '4px' }} />
                            {location.store_owner.first_name} {location.store_owner.last_name}
                          </span>
                        ) : (
                          <span style={{ color: '#9ca3af' }}>No manager assigned</span>
                        )
                      ) : location.is_franchise && location.franchise_owner ? (
                        <span className="manager-badge">
                          <FiUser style={{ marginRight: '4px' }} />
                          {location.franchise_owner.first_name} {location.franchise_owner.last_name}
                        </span>
                      ) : (
                        <span style={{ color: '#9ca3af' }}>-</span>
                      )}
                    </td>
                    <td data-label="Type">
                      <span className={`type-badge ${location.is_warehouse ? 'type-warehouse' : location.is_franchise ? 'type-franchise' : 'type-location'}`}>
                        {location.is_warehouse ? 'Warehouse' : location.is_franchise ? 'Franchise' : 'Location'}
                      </span>
                    </td>
                    <td data-label="Address">
                      {location.address_json ? (
                        <div className="location-address">
                          {location.address_json.city && `${location.address_json.city}, `}
                          {location.address_json.state}
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td data-label="Bays/Staff">
                      <div className="bays-staff-actions">
                        {!location.is_warehouse && (
                          <button
                            className="btn-manage-bays"
                            onClick={() => handleManageBays(location)}
                            title="Manage bays"
                          >
                            <FiTool />
                            <span className="bays-chip">
                              {location.bays?.length || 0} / {location.bays_count}
                            </span>
                          </button>
                        )}
                        <button
                          className="btn-manage-staff"
                          onClick={() => handleManageStaff(location)}
                          title="Manage staff"
                        >
                          <FiUsers />
                          <span>Staff</span>
                        </button>
                      </div>
                    </td>
                    <td data-label="Status">
                      <button
                        className={`status-badge ${location.is_active ? 'status-active' : 'status-inactive'}`}
                        onClick={() => handleToggleStatus(location.id)}
                        title="Click to toggle status"
                      >
                        {location.is_active ? (
                          <>
                            <FiToggleRight /> Active
                          </>
                        ) : (
                          <>
                            <FiToggleLeft /> Inactive
                          </>
                        )}
                      </button>
                    </td>
                    {!isFranchise && (
                    <td data-label="Actions">
                      <div className="action-buttons">
                        <button
                          type="button"
                          className="btn-icon btn-edit"
                          onClick={() => handleOpenModal(location)}
                          title="Edit Location"
                          aria-label="Edit location"
                        >
                          <FiEdit /> Edit
                        </button>
                      </div>
                    </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {locationsFilteredTotal > 0 && (
          <TablePagination
            page={locationsPage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={locationsFilteredTotal}
            onPageChange={setLocationsPage}
            itemLabel="locations"
          />
        )}
      </div>

      {/* Add/Edit Location Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={handleCloseModal}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="crm-modal-header-center">
                <h2>
                {editingLocation ? 'Edit Location' : 'Add New Location'}
              </h2>
              </div>
              <button type="button" className="crm-modal-close modal-close" onClick={handleCloseModal} aria-label="Close">
                <FiX />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  {/* Location Name */}
                  <div className="form-group">
                    <label className="form-label required">Location Name</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      placeholder="e.g., Downtown Branch"
                    />
                  </div>

                  {/* Location Code — used in job IDs */}
                  <div className="form-group">
                    <label className={`form-label${!formData.is_warehouse ? ' required' : ''}`}>
                      Location Code
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.branch_code}
                      onChange={(e) => setFormData({
                        ...formData,
                        branch_code: e.target.value.toUpperCase().replace(/\s/g, '')
                      })}
                      required={!formData.is_warehouse}
                      maxLength={10}
                      placeholder="e.g., DT01"
                    />
                    <p className="form-helper">
                      Short code used in job IDs (e.g. CO-DT01-202606-001). Required for service locations.
                    </p>
                  </div>

                  {/* Street Address */}
                  <div className="form-group full-width">
                    <label className="form-label">Street Address</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.address_json.street}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, street: e.target.value }
                      })}
                      placeholder="123 Main Street"
                    />
                  </div>

                  {/* City */}
                  <div className="form-group">
                    <label className="form-label">City</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.address_json.city}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, city: e.target.value }
                      })}
                      placeholder="New York"
                    />
                  </div>

                  {/* State */}
                  <div className="form-group">
                    <label className="form-label">State/Province</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.address_json.state}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, state: e.target.value }
                      })}
                      placeholder="NY"
                    />
                  </div>

                  {/* Zip Code */}
                  <div className="form-group">
                    <label className="form-label">Zip/Postal Code</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.address_json.zip_code}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, zip_code: e.target.value }
                      })}
                      placeholder="10001"
                    />
                  </div>

                  {/* Country */}
                  <div className="form-group">
                    <label className="form-label">Country</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.address_json.country}
                      onChange={(e) => setFormData({
                        ...formData,
                        address_json: { ...formData.address_json, country: e.target.value }
                      })}
                      placeholder="USA"
                    />
                  </div>

                  {/* Warehouse Checkbox */}
                  <div className="form-group full-width warehouse-section">
                    <label className="form-label">Location Type</label>
                    <div className="form-checkbox">
                      <input
                        type="checkbox"
                        id="is_warehouse"
                        checked={formData.is_warehouse}
                        onChange={(e) => setFormData({ 
                          ...formData, 
                          is_warehouse: e.target.checked,
                          // Clear store_owner for non-warehouses
                          store_owner_id: e.target.checked ? formData.store_owner_id : "",
                          store_owner_email: e.target.checked ? formData.store_owner_email : "",
                          // A location cannot be both warehouse and franchise
                          is_franchise: e.target.checked ? false : formData.is_franchise,
                          franchise_owner_id: e.target.checked ? "" : formData.franchise_owner_id,
                          franchise_name: e.target.checked ? "" : formData.franchise_name
                        })}
                      />
                      <label htmlFor="is_warehouse">
                        <FiPackage className="checkbox-icon" />
                        This is a Warehouse (Inventory Storage Location)
                      </label>
                    </div>
                    {formData.is_warehouse && (
                      <p className="form-helper">
                        Warehouses are used for inventory storage and supply to other locations.
                      </p>
                    )}
                  </div>

                  {/* Warehouse Manager Selection - Only shown for warehouses */}
                  {formData.is_warehouse && (
                    <>
                      <div className="form-group full-width">
                        <label className="form-label">Warehouse Manager (Tier 6)</label>
                        <select
                          className="form-input"
                          value={formData.store_owner_id}
                          onChange={(e) => handleStoreOwnerChange(e.target.value)}
                        >
                          <option value="">Select Warehouse Manager</option>
                          {availableStoreOwners.map(staff => (
                            <option key={staff.id} value={staff.id}>
                              {staff.first_name} {staff.last_name} - {staff.role || 'Warehouse Manager'} ({staff.email})
                            </option>
                          ))}
                        </select>
                        {availableStoreOwners.length === 0 && (
                          <p className="form-helper" style={{ color: '#f59e0b', marginTop: '0.5rem' }}>
                            No Tier 6 (Store Owner) staff found. Please create a Tier 6 staff member first.
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {/* Franchise Checkbox */}
                  <div className="form-group full-width warehouse-section">
                    <label className="form-label">Franchise</label>
                    <div className="form-checkbox">
                      <input
                        type="checkbox"
                        id="is_franchise"
                        checked={formData.is_franchise}
                        onChange={(e) => setFormData({ 
                          ...formData, 
                          is_franchise: e.target.checked,
                          franchise_owner_id: e.target.checked ? formData.franchise_owner_id : "",
                          franchise_name: e.target.checked ? formData.franchise_name : "",
                          // A location cannot be both a warehouse and franchise
                          is_warehouse: e.target.checked ? false : formData.is_warehouse,
                          store_owner_id: e.target.checked ? "" : formData.store_owner_id,
                          store_owner_email: e.target.checked ? "" : formData.store_owner_email
                        })}
                      />
                      <label htmlFor="is_franchise" style={{ color: '#8b5cf6' }}>
                        <FiMapPin className="checkbox-icon" />
                        This is a Franchise Location
                      </label>
                    </div>
                    {formData.is_franchise && (
                      <p className="form-helper">
                        Franchise locations operate independently with their own staff hierarchy (T1-T5), but under your company brand. Franchise staff can only access data from their franchise location.
                      </p>
                    )}
                  </div>

                  {/* Franchise Fields - Only shown for franchises */}
                  {formData.is_franchise && (
                    <>
                      <div className="form-group full-width">
                        <label className="form-label">Franchise Name</label>
                        <input
                          type="text"
                          className="form-input"
                          value={formData.franchise_name}
                          onChange={(e) => setFormData({ ...formData, franchise_name: e.target.value })}
                          placeholder="e.g. ABC Auto Detailing - Downtown Franchise"
                        />
                        <p className="form-helper" style={{ marginTop: '0.25rem' }}>
                          Optional display name for the franchise. If blank, the location name will be used.
                        </p>
                      </div>
                      <div className="form-group full-width">
                        <label className="form-label">Franchise Owner</label>
                        <select
                          className="form-input"
                          value={formData.franchise_owner_id}
                          onChange={(e) => setFormData({ ...formData, franchise_owner_id: e.target.value })}
                        >
                          <option value="">Select Franchise Owner (Optional)</option>
                          {availableStoreOwners.map(staff => (
                            <option key={staff.id} value={staff.id}>
                              {staff.first_name} {staff.last_name} - {staff.role} ({staff.email})
                            </option>
                          ))}
                        </select>
                        <p className="form-helper" style={{ marginTop: '0.25rem' }}>
                          The franchise owner manages the franchise location. You can assign franchise staff after creating the location.
                        </p>
                      </div>
                    </>
                  )}

                  {/* Active Status */}
                  <div className="form-group">
                    <label className="form-label">Status</label>
                    <div className="form-checkbox">
                      <input
                        type="checkbox"
                        id="is_active"
                        checked={formData.is_active}
                        onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                      />
                      <label htmlFor="is_active">Active Location</label>
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCloseModal}
                  disabled={loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={loading}
                >
                  <FiSave />
                  {loading ? 'Saving...' : (editingLocation ? 'Update Location' : 'Create Location')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Bays Modal */}
      {showBaysModal && currentLocation && (
        <div className="modal-overlay" onClick={() => setShowBaysModal(false)}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="crm-modal-header-center">
                <h2>
                <FiTool /> Manage Bays - {currentLocation.name}
              </h2>
              </div>
              <button type="button" className="crm-modal-close modal-close" onClick={() => setShowBaysModal(false)} aria-label="Close">
                <FiX />
              </button>
            </div>

            <div className="modal-body">
              <div className="bays-header">
                <p className="text-muted">
                  Service bays available at this location ({bays.length} / {currentLocation.bays_count})
                </p>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => handleOpenBayForm()}
                >
                  <FiPlus /> Add Bay
                </button>
              </div>

              {showBayForm && (
                <div className="bay-form-card">
                  <h3>{editingBay ? 'Edit Bay' : 'Add New Bay'}</h3>
                  <form onSubmit={handleSubmitBay}>
                    <div className="form-grid">
                      <div className="form-group">
                        <label className="form-label required">Bay Name</label>
                        <input
                          type="text"
                          className="form-input"
                          value={bayFormData.name}
                          onChange={(e) => setBayFormData({ ...bayFormData, name: e.target.value })}
                          required
                          placeholder="e.g., Bay A"
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Bay Number</label>
                        <input
                          type="number"
                          className="form-input"
                          value={bayFormData.bay_number}
                          onChange={(e) => setBayFormData({ ...bayFormData, bay_number: e.target.value })}
                          placeholder="1"
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Capacity</label>
                        <input
                          type="number"
                          className="form-input"
                          value={bayFormData.bay_capacity}
                          onChange={(e) => setBayFormData({ ...bayFormData, bay_capacity: parseInt(e.target.value) || 1 })}
                          min="1"
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label">Status</label>
                        <div className="form-checkbox">
                          <input
                            type="checkbox"
                            id="bay_is_active"
                            checked={bayFormData.is_active}
                            onChange={(e) => setBayFormData({ ...bayFormData, is_active: e.target.checked })}
                          />
                          <label htmlFor="bay_is_active">Active Bay</label>
                        </div>
                      </div>
                    </div>

                    <div className="form-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={handleCloseBayForm}
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={loading}
                      >
                        <FiSave />
                        {editingBay ? 'Update Bay' : 'Add Bay'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              <div className="bays-list">
                {bays.length === 0 ? (
                  <div className="empty-state">
                    <FiTool size={48} />
                    <p>No bays yet. Add your first bay to get started!</p>
                  </div>
                ) : (
                  <div className="bays-grid">
                    {bays.map((bay) => (
                      <div key={bay.id} className={`bay-card ${!bay.is_active ? 'inactive' : ''}`}>
                        <div className="bay-header">
                          <h4>{bay.name}</h4>
                          <button
                            className={`status-badge-sm ${bay.is_active ? 'status-active' : 'status-inactive'}`}
                            onClick={() => handleToggleBayStatus(bay.id)}
                          >
                            {bay.is_active ? <FiToggleRight /> : <FiToggleLeft />}
                          </button>
                        </div>
                        <div className="bay-details">
                          <p><strong>Bay Number:</strong> {bay.bay_number || 'N/A'}</p>
                          <p><strong>Capacity:</strong> {bay.bay_capacity}</p>
                        </div>
                        <div className="bay-actions">
                          <button
                            className="btn-icon btn-edit"
                            onClick={() => handleOpenBayForm(bay)}
                          >
                            <FiEdit /> Edit
                          </button>

                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                onClick={() => setShowBaysModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Assignment Modal */}
      {showStaffModal && selectedLocationForStaff && (
        <div className="modal-overlay" onClick={() => setShowStaffModal(false)}>
          <div className="modal-content large" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="crm-modal-header-center">
                <h2>
                <FiUsers /> Manage Staff - {selectedLocationForStaff.name}
                {selectedLocationForStaff.is_warehouse && (
                  <span className="type-badge type-warehouse" style={{ marginLeft: '0.5rem', fontSize: '0.75rem' }}>
                    Warehouse
                  </span>
                )}
                {selectedLocationForStaff.is_franchise && (
                  <span className="type-badge type-franchise" style={{ marginLeft: '0.5rem', fontSize: '0.75rem' }}>
                    Franchise
                  </span>
                )}
              </h2>
              </div>
              <button type="button" className="crm-modal-close modal-close" onClick={() => setShowStaffModal(false)} aria-label="Close">
                <FiX />
              </button>
            </div>

            <div className="modal-body">
              {/* Current Assigned Staff */}
              <div className="staff-section">
                <h3>Assigned Staff ({locationStaff.length})</h3>
                {locationStaff.length === 0 ? (
                  <div className="empty-state">
                    <FiUsers size={48} />
                    <p>No staff assigned to this location yet.</p>
                  </div>
                ) : (
                  <div className="staff-grid">
                    {locationStaff.map((assignment) => (
                      <div key={assignment.id} className="staff-card">
                        <div className="staff-info">
                          <div className="staff-avatar">
                            <FiUser />
                          </div>
                          <div className="staff-details">
                            <h4>{assignment.staff?.first_name} {assignment.staff?.last_name}</h4>
                            <p>{assignment.staff?.email}</p>
                            <span className={`role-badge role-${assignment.role}`}>
                              {assignment.role}
                            </span>
                          </div>
                        </div>
                        <button
                          className="btn-icon btn-delete"
                          onClick={() => handleRemoveStaff(assignment.staff_id)}
                          title="Remove from location"
                        >
                          <FiTrash2 />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Available Staff to Assign */}
              <div className="staff-section">
                <h3>Available Staff</h3>
                {availableStaff.length === 0 ? (
                  <p className="text-muted">No available staff to assign.</p>
                ) : (
                  <div className="staff-grid">
                    {availableStaff.map((staff) => (
                      <div key={staff.id} className="staff-card available">
                        <div className="staff-info">
                          <div className="staff-avatar">
                            <FiUser />
                          </div>
                          <div className="staff-details">
                            <h4>{staff.first_name} {staff.last_name}</h4>
                            <p>{staff.email}</p>
                            <span className="tier-badge">
                              Tier {staff.tier_level}
                            </span>
                          </div>
                        </div>
                        <div className="assign-actions">
                          <select
                            className="role-select"
                            defaultValue="staff"
                            id={`role-${staff.id}`}
                          >
                            <option value="staff">Staff</option>
                            <option value="supervisor">Supervisor</option>
                            <option value="manager">Manager</option>
                            {selectedLocationForStaff.is_warehouse && (
                              <option value="owner">Owner</option>
                            )}
                          </select>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              const role = document.getElementById(`role-${staff.id}`).value;
                              handleAssignStaff(staff.id, role);
                            }}
                          >
                            <FiUserPlus /> Assign
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button
                className="btn btn-secondary"
                onClick={() => setShowStaffModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .locations-page {
          padding: 1rem;
          width: 100%;
          max-width: none;
          margin: 0;
          box-sizing: border-box;
          background: #FFFFFF !important;
        }

        /* Title Section */
        .title-container {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          padding: 12px 16px;
          margin-bottom: 14px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 1rem;
        }

        .title-content {
          flex: 1;
          min-width: 250px;
        }

        .page-title {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 18px;
          font-weight: 700;
          color: #1A1A1A;
          margin: 0;
        }

        .page-icon {
          font-size: 18px;
          color: #FF7A00;
        }

        .page-subtitle {
          color: #4B4B4B;
          margin: 2px 0 0 0;
          font-size: 11px;
          font-weight: 500;
        }

        /* Search Section */
        .search-container {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          padding: 10px 12px;
          margin-bottom: 14px;
        }

        .filters-row {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .search-box {
          position: relative;
          display: flex;
          align-items: center;
          flex: 1;
          min-width: 220px;
        }

        .filter-controls {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-shrink: 0;
          flex-wrap: wrap;
        }

        .filter-group {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .filter-icon {
          font-size: 16px;
          color: #667085;
        }

        .filter-label {
          font-size: 13px;
          color: #667085;
          font-weight: 500;
          white-space: nowrap;
        }

        .filter-select {
          height: 38px;
          padding: 0 10px;
          border: 1px solid #E0E0E0;
          border-radius: 6px;
          font-size: 0.875rem;
          background: #F9F9F9;
          color: #1A1A1A;
          min-width: 120px;
          cursor: pointer;
        }

        .search-box input {
          width: 100%;
          height: 38px;
          padding: 0 2.5rem;
          border: 1px solid #E0E0E0;
          border-radius: 6px;
          font-size: 0.875rem;
          background: #F9F9F9;
        }

        .search-box input::placeholder {
          color: #707070;
        }

        .search-icon {
          position: absolute;
          left: 0.75rem;
          color: #2E2E2E;
          font-size: 1rem;
        }

        .clear-btn {
          position: absolute;
          right: 0.75rem;
          background: none;
          border: none;
          cursor: pointer;
          color: #2E2E2E;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        /* Main Table Container */
        .table-container {
          background: #FFFFFF;
          border: 1px solid #E5E5E5;
          border-radius: 10px;
          overflow: hidden;
        }

        .table-wrapper {
          overflow-x: auto;
          overflow-y: auto;
          max-height: min(60vh, 560px);
        }

        .data-table {
          width: 100%;
          border-collapse: collapse;
        }

        .data-table thead {
          background: #F9F9F9;
        }

        .data-table th {
          padding: 0.75rem 1rem;
          text-align: left;
          font-weight: 600;
          color: #4B4B4B;
          border-bottom: 1px solid #E5E5E5;
          height: 44px;
          font-size: 0.875rem;
        }

        .data-table td {
          padding: 0.75rem 1rem;
          border-bottom: 1px solid #F0F0F0;
          height: 52px;
          font-size: 0.875rem;
        }

        .data-table tbody tr:hover {
          background: #F9F9F9;
        }

        /* Row Styling */
        .location-name {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        .location-icon {
          color: #2E2E2E;
          font-size: 1rem;
        }

        .location-address {
          color: #4B4B4B;
        }

        /* Bays Chip */
        .btn-manage-bays {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          padding: 0.25rem 0.5rem;
          background: #FFF3E6;
          border: 1px solid #FF7A00;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;
          font-size: 0.75rem;
          color: #E56B00;
        }

        .btn-manage-bays:hover {
          background: #FFE1C1;
        }

        .bays-chip {
          font-weight: 600;
          color: #E56B00;
        }

        /* Status Badge */
        .status-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          padding: 0.25rem 0.75rem;
          border-radius: 9999px;
          font-size: 0.75rem;
          font-weight: 500;
          border: none;
          cursor: pointer;
          transition: all 0.2s;
        }

        .status-badge-sm {
          display: inline-flex;
          align-items: center;
          padding: 0.125rem 0.375rem;
          border-radius: 9999px;
          font-size: 0.625rem;
          font-weight: 500;
          border: none;
          cursor: pointer;
          transition: all 0.2s;
        }

        .status-active {
          background: #D5F5DD;
          color: #1F8A46;
        }

        .status-active:hover {
          background: #C1F0CD;
        }

        .status-inactive {
          background: #F0F0F0;
          color: #4B4B4B;
        }

        .status-inactive:hover {
          background: #E0E0E0;
        }

        /* Action Buttons */
        .action-buttons {
          display: flex;
          gap: 0.375rem;
        }

        .btn-icon {
          padding: 0.375rem;
          border: 1px solid #FF7A00;
          border-radius: 6px;
          cursor: pointer;
          transition: all 0.2s;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #FFF3E6;
          color: #FF7A00;
          font-size: 0.75rem;
        }

        .btn-edit:hover {
          background: #FFE1C1;
        }

        .btn-delete {
          color: #E56B00;
        }

        .btn-delete:hover {
          background: #FFE1C1;
        }

        /* Buttons */
        .btn {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          padding: 0.5rem 1rem;
          border: none;
          border-radius: 6px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.2s;
          font-size: 0.875rem;
          white-space: nowrap;
        }

        .btn-sm {
          padding: 0.375rem 0.75rem;
          font-size: 0.75rem;
        }

        .btn-primary {
          background: #FF7A00;
          color: white;
        }

        .btn-primary:hover {
          background: #E56B00;
        }

        .btn-secondary {
          background: #F9F9F9;
          color: #4B4B4B;
          border: 1px solid #E5E5E5;
        }

        .btn-secondary:hover {
          background: #F0F0F0;
        }

        .btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        /* Alerts */
        .alert {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.75rem 1rem;
          border-radius: 6px;
          margin-bottom: 1rem;
          font-weight: 500;
          font-size: 0.875rem;
        }

        .alert button {
          margin-left: auto;
          background: none;
          border: none;
          cursor: pointer;
          color: inherit;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .alert-error {
          background: #FEF2F2;
          color: #DC2626;
          border: 1px solid #FECACA;
        }

        .alert-success {
          background: #F0FDF4;
          color: #16A34A;
          border: 1px solid #BBF7D0;
        }

        /* Modal Styles */
        .modal-overlay {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.5);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 1rem;
        }

        .modal-content {
          background: white;
          border-radius: 10px;
          max-width: 600px;
          width: 100%;
          max-height: 90vh;
          overflow-y: auto;
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.1);
        }

        .modal-content.large {
          max-width: 800px;
        }

        /* modal-header / modal-footer styled globally in crmModal.css */

        .modal-body {
          padding: 1.25rem;
        }

        .modal-footer {
          display: flex;
          justify-content: center;
          gap: 0.75rem;
          padding: 1.25rem;
          border-top: 1px solid #E5E5E5;
        }

        /* Form Styles */
        .form-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 1rem;
        }

        .form-group {
          display: flex;
          flex-direction: column;
          gap: 0.375rem;
        }

        .form-group.full-width {
          grid-column: 1 / -1;
        }

        .form-label {
          font-weight: 500;
          color: #4B4B4B;
          font-size: 0.875rem;
        }

        .form-label.required::after {
          content: '*';
          color: #DC2626;
          margin-left: 0.25rem;
        }

        .form-input {
          padding: 0.5rem 0.75rem;
          border: 1px solid #E5E5E5;
          border-radius: 6px;
          font-size: 0.875rem;
          background: #FFFFFF;
        }

        .form-input:focus {
          outline: none;
          border-color: #FF7A00;
          box-shadow: 0 0 0 2px rgba(255, 122, 0, 0.1);
        }

        .form-checkbox {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        .form-checkbox input {
          width: 1rem;
          height: 1rem;
          cursor: pointer;
        }

        .form-checkbox label {
          cursor: pointer;
          color: #4B4B4B;
          font-size: 0.875rem;
        }

        /* Bay Management Styles */
        .bays-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 1rem;
          flex-wrap: wrap;
          gap: 1rem;
        }

        .text-muted {
          color: #4B4B4B;
          margin: 0;
          font-size: 0.875rem;
        }

        .bay-form-card {
          background: #F9F9F9;
          padding: 1rem;
          border-radius: 6px;
          margin-bottom: 1rem;
          border: 1px solid #E5E5E5;
        }

        .bay-form-card h3 {
          margin: 0 0 0.75rem 0;
          font-size: 1rem;
          color: #1A1A1A;
        }

        .form-actions {
          display: flex;
          justify-content: center;
          gap: 0.5rem;
          margin-top: 0.75rem;
        }

        .bays-list {
          margin-top: 1rem;
        }

        .empty-state {
          text-align: center;
          padding: 2rem 1rem;
          color: #4B4B4B;
        }

        .empty-state svg {
          margin-bottom: 0.75rem;
          color: #E5E5E5;
        }

        .bays-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
          gap: 0.75rem;
        }

        .bay-card {
          background: white;
          border: 1px solid #E5E5E5;
          border-radius: 6px;
          padding: 0.75rem;
          transition: all 0.2s;
        }

        .bay-card:hover {
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
        }

        .bay-card.inactive {
          opacity: 0.6;
        }

        .bay-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 0.5rem;
        }

        .bay-header h4 {
          margin: 0;
          font-size: 0.875rem;
          color: #1A1A1A;
        }

        .bay-details {
          margin-bottom: 0.75rem;
        }

        .bay-details p {
          margin: 0.25rem 0;
          font-size: 0.75rem;
          color: #4B4B4B;
        }

        .bay-actions {
          display: flex;
          gap: 0.375rem;
          flex-wrap: wrap;
        }

        .text-center {
          text-align: center;
          padding: 1.5rem;
          color: #4B4B4B;
          font-size: 0.875rem;
        }

        /* Warehouse and Type Badges */
        .type-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.25rem;
          padding: 0.25rem 0.5rem;
          border-radius: 4px;
          font-size: 0.7rem;
          font-weight: 600;
          text-transform: uppercase;
        }

        .type-warehouse {
          background: #EEF2FF;
          color: #4F46E5;
          border: 1px solid #C7D2FE;
        }

        .type-location {
          background: #F0FDF4;
          color: #16A34A;
          border: 1px solid #BBF7D0;
        }

        .type-franchise {
          background: #F5F3FF;
          color: #7C3AED;
          border: 1px solid #DDD6FE;
        }

        .manager-badge {
          display: inline-flex;
          align-items: center;
          padding: 0.25rem 0.5rem;
          border-radius: 4px;
          font-size: 0.75rem;
          font-weight: 500;
          background: #F0F9FF;
          color: #0369A1;
          border: 1px solid #BAE6FD;
        }

        .warehouse-icon {
          color: #4F46E5 !important;
        }

        .bays-staff-actions {
          display: flex;
          gap: 0.5rem;
          flex-wrap: wrap;
        }

        .btn-manage-staff {
          display: inline-flex;
          align-items: center;
          gap: 0.375rem;
          padding: 0.25rem 0.5rem;
          background: #F0F4FF;
          border: 1px solid #4F46E5;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;
          font-size: 0.75rem;
          color: #4F46E5;
        }

        .btn-manage-staff:hover {
          background: #E0E7FF;
        }

        /* Warehouse Section in Form */
        .warehouse-section {
          background: #F9FAFB;
          padding: 1rem;
          border-radius: 8px;
          border: 1px solid #E5E7EB;
          margin-bottom: 0.5rem;
        }

        .checkbox-icon {
          margin-right: 0.25rem;
        }

        .form-helper {
          font-size: 0.75rem;
          color: #6B7280;
          margin-top: 0.5rem;
          margin-bottom: 0;
        }

        /* Staff Assignment Modal Styles */
        .staff-section {
          margin-bottom: 1.5rem;
        }

        .staff-section h3 {
          font-size: 1rem;
          color: #1A1A1A;
          margin: 0 0 1rem 0;
          padding-bottom: 0.5rem;
          border-bottom: 1px solid #E5E5E5;
        }

        .staff-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 0.75rem;
        }

        .staff-card {
          background: white;
          border: 1px solid #E5E5E5;
          border-radius: 8px;
          padding: 1rem;
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 0.75rem;
        }

        .staff-card.available {
          border-color: #D1D5DB;
          flex-direction: column;
        }

        .staff-info {
          display: flex;
          gap: 0.75rem;
          align-items: flex-start;
        }

        .staff-avatar {
          width: 40px;
          height: 40px;
          background: #F3F4F6;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #6B7280;
          flex-shrink: 0;
        }

        .staff-details h4 {
          margin: 0;
          font-size: 0.875rem;
          color: #1A1A1A;
        }

        .staff-details p {
          margin: 0.25rem 0;
          font-size: 0.75rem;
          color: #6B7280;
        }

        .role-badge {
          display: inline-block;
          padding: 0.125rem 0.5rem;
          border-radius: 9999px;
          font-size: 0.65rem;
          font-weight: 600;
          text-transform: capitalize;
        }

        .role-owner {
          background: #EEF2FF;
          color: #4F46E5;
        }

        .role-manager {
          background: #FEF3C7;
          color: #92400E;
        }

        .role-supervisor {
          background: #E0E7FF;
          color: #3730A3;
        }

        .role-staff {
          background: #F3F4F6;
          color: #4B5563;
        }

        .tier-badge {
          display: inline-block;
          padding: 0.125rem 0.5rem;
          border-radius: 9999px;
          font-size: 0.65rem;
          font-weight: 600;
          background: #FFF3E6;
          color: #E56B00;
        }

        .assign-actions {
          display: flex;
          gap: 0.5rem;
          align-items: center;
          width: 100%;
          justify-content: center;
        }

        .role-select {
          padding: 0.375rem 0.5rem;
          border: 1px solid #E5E5E5;
          border-radius: 4px;
          font-size: 0.75rem;
          background: white;
        }

        /* Visible Scrollbar */
        .table-wrapper {
          scrollbar-width: thin;
          scrollbar-color: #C4C4C4 #F5F5F5;
        }

        .table-wrapper::-webkit-scrollbar {
          width: 8px;
          height: 8px;
        }
        
        .table-wrapper::-webkit-scrollbar-track {
          background: #F5F5F5;
        }
        
        .table-wrapper::-webkit-scrollbar-thumb {
          background: #C4C4C4;
          border-radius: 4px;
        }

        .table-wrapper::-webkit-scrollbar-thumb:hover {
          background: #A0A0A0;
        }

        /* Mobile Responsiveness */
        @media (max-width: 1024px) {
          .locations-page {
            padding: 0.75rem;
          }
          
          .form-grid {
            grid-template-columns: 1fr;
          }
          
          .bays-grid {
            grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          }
        }

        @media (max-width: 768px) {
          .locations-page {
            padding: 0.5rem;
          }

          .title-container {
            flex-direction: column;
            gap: 0.75rem;
            align-items: stretch;
          }

          .title-content {
            min-width: auto;
          }

          .search-container {
            padding: 0.75rem;
          }

          .modal-content {
            margin: 0;
            max-height: 100vh;
            border-radius: 0;
            width: 100%;
          }

          .modal-content.large {
            max-width: 100%;
          }

          .bays-grid {
            grid-template-columns: 1fr;
          }

          .bays-header {
            flex-direction: column;
            gap: 0.75rem;
            align-items: stretch;
          }

          .bays-header .btn {
            align-self: flex-start;
          }

          /* Mobile Table Styles */
          .data-table {
            display: block;
          }

          .data-table thead {
            display: none;
          }

          .data-table tbody {
            display: block;
          }

          .data-table tbody tr {
            display: block;
            margin-bottom: 1rem;
            border: 1px solid #E5E5E5;
            border-radius: 8px;
            padding: 1rem;
            background: white;
          }

          .data-table td {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 0.75rem 0;
            border: none;
            height: auto;
            border-bottom: 1px solid #F5F5F5;
          }

          .data-table td:last-child {
            border-bottom: none;
          }

          .data-table td::before {
            content: attr(data-label);
            font-weight: 600;
            color: #4B4B4B;
            font-size: 0.8rem;
            margin-right: 1rem;
            min-width: 80px;
          }

          .action-buttons {
            justify-content: center;
            flex-wrap: wrap;
          }

          .location-name {
            justify-content: space-between;
            width: 100%;
          }

          .btn-manage-bays {
            width: 100%;
            justify-content: center;
          }

          .status-badge {
            width: 100%;
            justify-content: center;
          }
        }

        @media (max-width: 480px) {
          .btn {
            padding: 0.5rem 0.75rem;
            font-size: 0.8rem;
            width: 100%;
            justify-content: center;
          }

          .modal-body {
            padding: 1rem;
          }

          .modal-header,
          .modal-footer {
            padding: 1rem;
          }

          .modal-footer {
            flex-direction: column;
          }

          .modal-footer .btn {
            width: 100%;
          }

          .form-actions {
            flex-direction: column;
          }

          .form-actions .btn {
            width: 100%;
          }

          .bay-actions {
            flex-direction: column;
          }

          .bay-actions .btn-icon {
            width: 100%;
            justify-content: center;
          }

          .action-buttons {
            flex-direction: column;
            gap: 0.5rem;
          }

          .action-buttons .btn-icon {
            width: 100%;
            justify-content: center;
          }
        }

        @media (max-width: 360px) {
          .locations-page {
            padding: 0.25rem;
          }
          
          .title-container,
          .search-container,
          .table-container {
            border-radius: 8px;
          }
          
          .page-subtitle {
            font-size: 11px;
          }
        }
      `}</style>
    </div>
  );
}