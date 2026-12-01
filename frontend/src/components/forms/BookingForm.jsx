import React, { useState, useEffect, useMemo } from "react";
import axios from "axios";
import {
  FiX,
  FiSave,
  FiPlus,
  FiSearch,
  FiTruck,
  FiUser,
  FiCalendar,
  FiClock,
  FiMapPin,
  FiAlertTriangle,
  FiCheck
} from "react-icons/fi";
import { getApiUrl, getApiPrefix } from "../../utils/apiPrefix";
import { customersAPI } from "../../services/api";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import PhoneInput from "../shared/PhoneInput";
import { getDialCodeMap } from "../../utils/countryConfig";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { filterServiceLocations } from "../../utils/serviceLocations";
import VehicleTypeSelect from "./VehicleTypeSelect";
import { isValidVehicleType } from "../../utils/vehicleTypes";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function BookingForm({ onClose, onBookingCreated }) {
  const { defaultPhoneCountry } = useCompanyLocale();
  const countryCodes = getDialCodeMap();
  const [loading, setLoading] = useState(false);
  const [locations, setLocations] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [customerSearchResults, setCustomerSearchResults] = useState([]);
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [showCustomerSearchResults, setShowCustomerSearchResults] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  // Booking form state
  const [bookingForm, setBookingForm] = useState({
    location_id: "",
    bay_id: "",
    contact_id: "",
    vehicle_id: "",
    date: "",
    time_slot: "",
    services: [],
    notes: ""
  });

  // Vehicle search state
  const [vehicleSearch, setVehicleSearch] = useState({
    plate: ""
  });

  // Customer search state
  const [customerSearch, setCustomerSearch] = useState({
    query: ""
  });

  // New vehicle form state
  const [vehicleForm, setVehicleForm] = useState({
    location_id: "",
    vehicle_type: "",
    model: "",
    year: "",
    plate: "",
    vin: "",
    color: "",
    odometer: ""
  });

  // New customer form state
  const [customerForm, setCustomerForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    phoneFormat: "IN",
    behaviour: "",
    tag: "normal"
  });

  const [services, setServices] = useState([]);
  const [userTier, setUserTier] = useState(null);
  /** Assigned branch id (from JWT / userData); used to tag "your location" in tier3 picker */
  const [homeLocationId, setHomeLocationId] = useState(null);
  const [serviceSearchQuery, setServiceSearchQuery] = useState("");

  useEffect(() => {
    fetchLocations();
    fetchServices();
    getUserTier();
  }, []);

  useEffect(() => {
    if (locations.length === 0 || getApiPrefix() !== "tier3") return;
    try {
      const raw = localStorage.getItem("userData");
      if (!raw) return;
      const user = JSON.parse(raw);
      const home = user.location_id ?? user.locationId;
      if (home == null || home === "") return;
      const homeStr = String(home);
      setBookingForm((prev) => {
        if (prev.location_id) return prev;
        return { ...prev, location_id: homeStr };
      });
    } catch (_) {
      /* ignore */
    }
  }, [locations]);

  const getUserTier = () => {
    const userData = localStorage.getItem('userData');
    if (userData) {
      try {
        const user = JSON.parse(userData);
        setUserTier(user.tier_level || user.tierLevel);
        setHomeLocationId(user.location_id ?? user.locationId ?? null);
      } catch (err) {
        console.error('Error parsing user data:', err);
      }
    }
  };

  const locationsForSelect = useMemo(() => {
    const list = filterServiceLocations(locations);
    const h =
      homeLocationId != null && String(homeLocationId).trim() !== ''
        ? String(homeLocationId)
        : '';
    list.sort((a, b) => {
      const aMine = h && String(a.id) === h;
      const bMine = h && String(b.id) === h;
      if (aMine !== bMine) return aMine ? -1 : 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    return list;
  }, [locations, homeLocationId]);

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const locEndpoint =
        getApiPrefix() === "tier3"
          ? "locations?for_company_booking=true"
          : "locations?exclude_warehouse=true";
      const response = await axios.get(getApiUrl(locEndpoint), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setLocations(filterServiceLocations(response.data.locations || []));
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
    }
  };

  const fetchServices = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('services?active_only=true'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setServices(response.data.services || []);
      }
    } catch (err) {
      console.error('Error fetching services:', err);
    }
  };

  const searchVehicles = async (plate) => {
    if (!plate || plate.length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/vehicles/search`, {
        params: { plate },
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setSearchResults(response.data.vehicles || []);
        setShowSearchResults(true);
      }
    } catch (err) {
      console.error('Error searching vehicles:', err);
      setSearchResults([]);
      setShowSearchResults(false);
    }
  };

  const searchCustomers = async (query) => {
    if (!query || query.length < 2) {
      setCustomerSearchResults([]);
      setShowCustomerSearchResults(false);
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/customers/search`, {
        params: { q: query },
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setCustomerSearchResults(response.data.customers || []);
        setShowCustomerSearchResults(true);
      }
    } catch (err) {
      console.error('Error searching customers:', err);
      setCustomerSearchResults([]);
      setShowCustomerSearchResults(false);
    }
  };

  const handleVehicleSearch = (e) => {
    const plate = e.target.value;
    setVehicleSearch({ plate });
    searchVehicles(plate);
  };

  const handleCustomerSearch = (e) => {
    const query = e.target.value;
    setCustomerSearch({ query });
    searchCustomers(query);
  };

  const selectVehicle = (vehicle) => {
    setSelectedVehicle(vehicle);
    setBookingForm(prev => ({
      ...prev,
      vehicle_id: vehicle.id,
      contact_id: vehicle.customer_id || "",
      location_id: vehicle.location_id || ""
    }));
    setVehicleSearch({ plate: vehicle.plate });
    setShowSearchResults(false);
  };

  const selectCustomer = (customer) => {
    setSelectedCustomer(customer);
    setBookingForm(prev => ({
      ...prev,
      contact_id: customer.id || ""
    }));
    setCustomerSearch({ query: `${customer.name} (${customer.phone})` });
    setShowCustomerSearchResults(false);
  };

  const createVehicle = async () => {
    let customerId = null;

    if (showNewCustomerForm) {
      if (!customerForm.name || !customerForm.phone) {
        showWarning("Warning", "Please fill in customer name and phone number");
        return;
      }

      try {
        const token = localStorage.getItem('accessToken');

        const formattedCustomerData = {
          ...customerForm,
          phone: `${countryCodes[customerForm.phoneFormat] || '+91'}${customerForm.phone}`
        };

        const customerResponse = await customersAPI.create(formattedCustomerData);

        if (customerResponse) {
          customerId = customerResponse.id;
          setSelectedCustomer(customerResponse);
        }
      } catch (err) {
        console.error('Error creating customer:', err);
        showError("Error", err.response?.data?.error || 'Failed to create customer');
        return;
      }
    } else {
      if (!selectedCustomer) {
        showWarning("Warning", "Please select a customer first");
        return;
      }
      customerId = selectedCustomer.id;
    }

    if (!vehicleForm.model || !vehicleForm.plate) {
      showWarning("Warning", "Please fill in vehicle model and plate number");
      return;
    }
    if (!isValidVehicleType(vehicleForm.vehicle_type)) {
      showWarning("Warning", "Please select vehicle type");
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/vehicles`, {
        ...vehicleForm,
        customer_id: customerId,
        location_id: bookingForm.location_id && bookingForm.location_id.trim() !== '' ? bookingForm.location_id : null
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const newVehicle = response.data.vehicle;
        setSelectedVehicle(newVehicle);
        setBookingForm(prev => ({
          ...prev,
          vehicle_id: newVehicle.id || "",
          contact_id: newVehicle.customer_id || ""
        }));
        setShowVehicleForm(false);
        setVehicleForm({
          location_id: "",
          vehicle_type: "",
          model: "",
          year: "",
          plate: "",
          vin: "",
          color: "",
          odometer: ""
        });
        setCustomerForm({
          name: "",
          email: "",
          phone: "",
          address: "",
          phoneFormat: "IN",
          behaviour: "",
          tag: "normal"
        });
        setShowNewCustomerForm(false);
        setShowNewCustomerForm(false);
        showSuccess("Success", "Vehicle created successfully!");
      }
    } catch (err) {
      console.error('Error creating vehicle:', err);
      showError("Error", err.response?.data?.message || 'Failed to create vehicle');
    }
  };

  const createBooking = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');

      const response = await axios.post(getApiUrl('schedule/bookings'), bookingForm, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        if (response.data.is_waitlist) {
          showWarning("Waitlist", "Time slot is full. Added to waitlist.");
        } else {
          showSuccess("Success", "Booking created successfully!");
        }

        onBookingCreated && onBookingCreated();
        onClose();
      }
    } catch (err) {
      console.error('Error creating booking:', err);
      showError("Error", err.response?.data?.message || 'Failed to create booking');
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (type === 'checkbox') {
      const selectedServices = [...bookingForm.services];
      if (checked) {
        selectedServices.push(value);
      } else {
        const index = selectedServices.indexOf(value);
        if (index > -1) {
          selectedServices.splice(index, 1);
        }
      }
      setBookingForm(prev => ({ ...prev, services: selectedServices }));
    } else {
      setBookingForm(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleVehicleFormChange = (e) => {
    const { name, value } = e.target;
    setVehicleForm(prev => ({ ...prev, [name]: value }));
  };

  const handleCustomerFormChange = (e) => {
    const { name, value } = e.target;
    setCustomerForm(prev => ({ ...prev, [name]: value }));
  };

  const handleServiceSearch = (e) => {
    setServiceSearchQuery(e.target.value);
  };

  const filteredServices = services.filter(service =>
    service.name.toLowerCase().includes(serviceSearchQuery.toLowerCase()) ||
    service.category.toLowerCase().includes(serviceSearchQuery.toLowerCase()) ||
    (service.description && service.description.toLowerCase().includes(serviceSearchQuery.toLowerCase()))
  );

  return (
    <div style={styles.overlay}>
      <div className="crm-modal-panel" style={{ ...styles.modal, padding: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        <div className="crm-modal-header">
          <div className="crm-modal-header-center">
            <h2>Create New Booking</h2>
          </div>
          <button type="button" className="crm-modal-close" onClick={onClose} aria-label="Close">
            <FiX size={18} />
          </button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "20px" }}>
        <form onSubmit={(e) => { e.preventDefault(); createBooking(); }}>
          {/* Vehicle Search Section */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>
              <div style={styles.iconContainer}>
                <FiTruck />
              </div>
              Vehicle Selection
            </h3>

            {/* Vehicle Search */}
            <div style={styles.searchContainer}>
              <label style={styles.label}>
                Search Vehicle by Plate
              </label>
              <div style={styles.searchInputContainer}>
                <input
                  type="text"
                  value={vehicleSearch.plate}
                  onChange={handleVehicleSearch}
                  placeholder="Enter vehicle plate number..."
                  maxLength={20}
                  style={styles.input}
                />
                <FiSearch style={styles.searchIcon} />
              </div>

              {/* Search Results Dropdown */}
              {showSearchResults && vehicleSearch.plate.length >= 2 && (
                <div style={styles.dropdown}>
                  {searchResults.length > 0 ? (
                    searchResults.map((vehicle) => (
                      <div
                        key={vehicle.id}
                        onClick={() => selectVehicle(vehicle)}
                        style={styles.dropdownItem}
                      >
                        <div style={styles.dropdownTitle}>
                          {vehicle.plate}
                        </div>
                        <div style={styles.dropdownSubtitle}>
                          {vehicle.model} {vehicle.year && `(${vehicle.year})`}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={styles.emptyDropdown}>
                      No vehicles found
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Selected Vehicle Display */}
            {selectedVehicle && (
              <div style={styles.selectedItem}>
                <div style={styles.selectedHeader}>
                  <FiCheck size={16} />
                  <span style={styles.selectedLabel}>Selected Vehicle</span>
                </div>
                <div style={styles.selectedDetails}>
                  <strong>Plate:</strong> {selectedVehicle.plate} |
                  <strong> Model:</strong> {selectedVehicle.model} {selectedVehicle.year && `(${selectedVehicle.year})`}
                  {selectedVehicle.color && (
                    <>
                      | <strong> Color:</strong> {selectedVehicle.color}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Add New Vehicle Button */}
            <button
              type="button"
              onClick={() => setShowVehicleForm(true)}
              style={styles.addButton}
            >
              <FiPlus size={16} />
              Add New Vehicle
            </button>
          </div>

          {/* New Vehicle Form Modal */}
          {showVehicleForm && (
            <div style={styles.overlay}>
              <div style={styles.nestedModal}>
                <h4 style={styles.nestedTitle}>
                  Add New Vehicle
                </h4>

                {/* Customer and Vehicle Form Grid */}
                <div style={styles.formGrid}>
                  {/* Customer Selection - Left Side */}
                  <div>
                    <h5 style={styles.subsectionTitle}>
                      <div style={styles.smallIconContainer}>
                        <FiUser />
                      </div>
                      Customer Details
                    </h5>

                    {!showNewCustomerForm ? (
                      /* Customer Search */
                      <div style={styles.searchContainer}>
                        <label style={styles.label}>
                          Search Customer
                        </label>
                        <div style={styles.searchInputContainer}>
                          <input
                            type="text"
                            value={customerSearch.query}
                            onChange={handleCustomerSearch}
                            placeholder="Search by name, email, or phone..."
                            maxLength={50}
                            style={styles.smallInput}
                          />
                          <FiSearch style={styles.searchIcon} />
                        </div>

                        {/* Customer Search Results Dropdown */}
                        {showCustomerSearchResults && customerSearch.query.length >= 2 && (
                          <div style={styles.smallDropdown}>
                            {customerSearchResults.length > 0 ? (
                              customerSearchResults.map((customer) => (
                                <div
                                  key={customer.id}
                                  onClick={() => selectCustomer(customer)}
                                  style={styles.dropdownItem}
                                >
                                  <div style={styles.dropdownTitle}>
                                    {customer.name}
                                  </div>
                                  <div style={styles.dropdownSubtitle}>
                                    {customer.phone} {customer.email && `• ${customer.email}`}
                                  </div>
                                </div>
                              ))
                            ) : (
                              <div style={styles.emptyDropdown}>
                                No customers found
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      /* New Customer Form */
                      <div style={styles.formSection}>
                        <label style={styles.label}>
                          New Customer Details
                        </label>

                        <div style={styles.formGridSmall}>
                          <div>
                            <input
                              type="text"
                              name="name"
                              value={customerForm.name}
                              onChange={handleCustomerFormChange}
                              placeholder="Name *"
                              maxLength={50}
                              style={styles.smallInput}
                              required
                            />
                          </div>

                          <div>
                            <PhoneInput
                              value={`${countryCodes[customerForm.phoneFormat] || ""}${customerForm.phone}`}
                              onChange={(fullPhone, { countryCode, localNumber }) => {
                                setCustomerForm(prev => ({ ...prev, phone: localNumber, phoneFormat: countryCode }));
                              }}
                              defaultCountry={defaultPhoneCountry}
                            />
                          </div>

                          <div>
                            <input
                              type="email"
                              name="email"
                              value={customerForm.email}
                              onChange={handleCustomerFormChange}
                              placeholder="Email"
                              maxLength={100}
                              style={styles.smallInput}
                            />
                          </div>

                          <div>
                            <textarea
                              name="address"
                              value={customerForm.address}
                              onChange={handleCustomerFormChange}
                              placeholder="Address"
                              rows="2"
                              maxLength={200}
                              style={styles.textareaSmall}
                            />
                          </div>

                          <div>
                            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                              Behavior Tag
                            </label>
                            <select
                              name="behaviour"
                              value={customerForm.behaviour}
                              onChange={handleCustomerFormChange}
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
                              <option value="">Select Behavior</option>
                              <option value="regular">Regular</option>
                              <option value="vip">VIP</option>
                              <option value="problematic">Problematic</option>
                              <option value="new">New Customer</option>
                            </select>
                          </div>

                          <div>
                            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.5rem" }}>
                              Priority
                            </label>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                              <span style={{ fontSize: "0.875rem", color: customerForm.tag === "normal" ? "#10b981" : "#94a3b8", fontWeight: customerForm.tag === "normal" ? "600" : "400" }}>
                                Normal
                              </span>
                              <button
                                type="button"
                                onClick={() => setCustomerForm(prev => ({ ...prev, tag: prev.tag === "normal" ? "high" : "normal" }))}
                                style={{
                                  width: "60px",
                                  height: "30px",
                                  borderRadius: "15px",
                                  border: "none",
                                  background: customerForm.tag === "high" ? "#ef4444" : "#d1d5db",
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
                                  left: customerForm.tag === "high" ? "32px" : "2px",
                                  transition: "left 0.3s ease",
                                  boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                                }} />
                              </button>
                              <span style={{ fontSize: "0.875rem", color: customerForm.tag === "high" ? "#ef4444" : "#94a3b8", fontWeight: customerForm.tag === "high" ? "600" : "400" }}>
                                High Priority
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Selected Customer Display */}
                    {selectedCustomer && (
                      <div style={styles.selectedItemSmall}>
                        <div style={styles.selectedHeader}>
                          <FiCheck size={14} />
                          <span style={styles.selectedLabel}>Selected Customer</span>
                        </div>
                        <div style={styles.selectedDetailsSmall}>
                          <div><strong>Name:</strong> {selectedCustomer.name}</div>
                          <div><strong>Phone:</strong> {selectedCustomer.phone}</div>
                          {selectedCustomer.email && (
                            <div><strong>Email:</strong> {selectedCustomer.email}</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Toggle Buttons */}
                    <div style={styles.toggleButtons}>
                      {!showNewCustomerForm ? (
                        <button
                          type="button"
                          onClick={() => setShowNewCustomerForm(true)}
                          style={styles.toggleButton}
                        >
                          <FiPlus size={14} />
                          New Customer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowNewCustomerForm(false)}
                          style={styles.toggleButtonSecondary}
                        >
                          <FiSearch size={14} />
                          Search Customer
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Vehicle Details - Right Side */}
                  <div>
                    <h5 style={styles.subsectionTitle}>
                      <div style={styles.smallIconContainer}>
                        <FiTruck />
                      </div>
                      Vehicle Details
                    </h5>

                    <div style={styles.formGridSmall}>
                      <VehicleTypeSelect
                        required
                        value={vehicleForm.vehicle_type}
                        onChange={(vehicle_type) => setVehicleForm((prev) => ({ ...prev, vehicle_type }))}
                        labelStyle={styles.smallLabel}
                        selectStyle={styles.smallInput}
                      />
                      <div style={styles.gridTwoCol}>
                        <div>
                          <label style={styles.smallLabel}>Model</label>
                          <input
                            type="text"
                            name="model"
                            value={vehicleForm.model}
                            onChange={handleVehicleFormChange}
                            placeholder="e.g., Toyota Camry"
                            maxLength={50}
                            style={styles.smallInput}
                            required
                          />
                        </div>
                        <div>
                          <label style={styles.smallLabel}>Year</label>
                          <input
                            type="number"
                            name="year"
                            value={vehicleForm.year}
                            onChange={handleVehicleFormChange}
                            placeholder="2020"
                            min="1900"
                            max={new Date().getFullYear() + 1}
                            style={styles.smallInput}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={styles.smallLabel}>Plate Number</label>
                        <input
                          type="text"
                          name="plate"
                          value={vehicleForm.plate}
                          onChange={handleVehicleFormChange}
                          placeholder="ABC-123"
                          maxLength={20}
                          style={styles.smallInput}
                          required
                        />
                      </div>

                      <div style={styles.gridTwoCol}>
                        <div>
                          <label style={styles.smallLabel}>VIN</label>
                          <input
                            type="text"
                            name="vin"
                            value={vehicleForm.vin}
                            onChange={handleVehicleFormChange}
                            placeholder="Optional"
                            maxLength={17}
                            style={styles.smallInput}
                          />
                        </div>
                        <div>
                          <label style={styles.smallLabel}>Color</label>
                          <input
                            type="text"
                            name="color"
                            value={vehicleForm.color}
                            onChange={handleVehicleFormChange}
                            placeholder="Blue"
                            maxLength={20}
                            style={styles.smallInput}
                          />
                        </div>
                      </div>

                      <div>
                        <label style={styles.smallLabel}>Odometer</label>
                        <input
                          type="number"
                          name="odometer"
                          value={vehicleForm.odometer}
                          onChange={handleVehicleFormChange}
                          placeholder="50000"
                          min="0"
                          style={styles.smallInput}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="crm-modal-footer" style={styles.modalActions}>
                  <button
                    type="button"
                    onClick={() => setShowVehicleForm(false)}
                    style={styles.cancelButton}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={createVehicle}
                    style={styles.confirmButton}
                  >
                    Create Vehicle
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Booking Details Section */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>
              <div style={styles.iconContainer}>
                <FiCalendar />
              </div>
              Booking Details
            </h3>

            <div style={styles.grid}>
              <div>
                <label style={styles.label}>
                  Location
                </label>
                <select
                  name="location_id"
                  value={bookingForm.location_id}
                  onChange={handleInputChange}
                  style={{
                    ...styles.select,
                    ...(getApiPrefix() === 'tier3' &&
                    bookingForm.location_id &&
                    homeLocationId != null &&
                    String(bookingForm.location_id) === String(homeLocationId)
                      ? { backgroundColor: '#FFF7ED', borderColor: '#FF7A00', fontWeight: 600 }
                      : {}),
                  }}
                  required
                >
                  <option value="">Select Location</option>
                  {locationsForSelect.map((location) => {
                    const mine =
                      homeLocationId != null &&
                      String(location.id) === String(homeLocationId);
                    return (
                      <option key={location.id} value={location.id}>
                        {`${mine ? '\u2605 ' : ''}${location.name}${mine ? ' (your location)' : ''}`}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label style={styles.label}>
                  Bay ID (Optional)
                </label>
                <input
                  type="text"
                  name="bay_id"
                  value={bookingForm.bay_id}
                  onChange={handleInputChange}
                  placeholder="Bay 1"
                  style={styles.input}
                />
              </div>

              <div>
                <label style={styles.label}>
                  Date
                </label>
                <input
                  type="date"
                  name="date"
                  value={bookingForm.date}
                  onChange={handleInputChange}
                  style={styles.input}
                  required
                />
              </div>

              <div>
                <label style={styles.label}>
                  Time Slot
                </label>
                <input
                  type="time"
                  name="time_slot"
                  value={bookingForm.time_slot}
                  onChange={handleInputChange}
                  style={styles.input}
                  required
                />
              </div>
            </div>
          </div>

          {/* Services Section */}
          <div style={styles.section}>
            <h3 style={styles.sectionTitle}>
              Services
            </h3>

            {/* Service Search */}
            {services.length > 0 && (
              <div style={styles.searchContainer}>
                <div style={styles.searchInputContainer}>
                  <input
                    type="text"
                    value={serviceSearchQuery}
                    onChange={handleServiceSearch}
                    placeholder="Search services by name, category, or description..."
                    style={styles.input}
                  />
                  <FiSearch style={styles.searchIcon} />
                </div>
              </div>
            )}

            <div style={styles.servicesScrollContainer}>
              {services.length === 0 ? (
                <div style={styles.emptyState}>
                  <p style={styles.emptyText}>
                    No active services available.
                  </p>
                  {(userTier === 1 || userTier === 2) ? (
                    <button
                      type="button"
                      onClick={() => {
                        window.location.href = `/tier${userTier}/services`;
                      }}
                      style={styles.actionButton}
                    >
                      <FiPlus size={16} />
                      Add Services
                    </button>
                  ) : (
                    <p style={styles.emptyText}>
                      Please contact your administrator to add services.
                    </p>
                  )}
                </div>
              ) : filteredServices.length === 0 && serviceSearchQuery ? (
                <div style={styles.emptyState}>
                  <p style={styles.emptyText}>
                    No services found matching "{serviceSearchQuery}"
                  </p>
                  <button
                    type="button"
                    onClick={() => setServiceSearchQuery("")}
                    style={styles.clearButton}
                  >
                    Clear Search
                  </button>
                </div>
              ) : (
                <div style={styles.servicesGrid}>
                  {filteredServices.map((service) => (
                    <label key={service.id} style={{
                      ...styles.serviceCard,
                      background: bookingForm.services.includes(service.id) ? "#FFF3E6" : "white",
                      borderColor: bookingForm.services.includes(service.id) ? "#FF7A00" : "#E5E5E5"
                    }}>
                      <input
                        type="checkbox"
                        value={service.id}
                        checked={bookingForm.services.includes(service.id)}
                        onChange={handleInputChange}
                        style={styles.checkbox}
                      />
                      <div style={styles.serviceContent}>
                        <div style={styles.serviceName}>
                          {service.name}
                        </div>
                        <div style={styles.serviceCategory}>
                          {service.category}
                        </div>
                        <div style={styles.servicePrice}>
                          ${parseFloat(service.base_price).toFixed(2)} • {service.duration_minutes}m
                        </div>
                        {service.description && (
                          <div style={styles.serviceDescription}>
                            {service.description.length > 60
                              ? `${service.description.substring(0, 60)}...`
                              : service.description
                            }
                          </div>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Notes Section */}
          <div style={styles.section}>
            <label style={styles.label}>
              Notes
            </label>
            <textarea
              name="notes"
              value={bookingForm.notes}
              onChange={handleInputChange}
              placeholder="Additional notes (optional)"
              rows="3"
              style={styles.textarea}
            />
          </div>

          <div className="crm-modal-footer">
            <button type="button" onClick={onClose} className="crm-modal-btn crm-modal-btn-cancel">
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !selectedVehicle}
              className="crm-modal-btn crm-modal-btn-primary"
              style={{
                background: loading || !selectedVehicle ? "#9B9B9B" : "#FF7A00",
                cursor: loading || !selectedVehicle ? "not-allowed" : "pointer",
              }}
            >
              <FiSave size={16} />
              {loading ? "Creating..." : "Create Booking"}
            </button>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.5)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 1000,
    padding: "12px"
  },
  modal: {
    background: "white",
    borderRadius: "12px",
    padding: "20px",
    width: "100%",
    maxWidth: "800px",
    maxHeight: "90vh",
    overflowY: "auto",
    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)"
  },
  nestedModal: {
    background: "white",
    borderRadius: "10px",
    padding: "16px",
    width: "100%",
    maxWidth: "900px",
    maxHeight: "80vh",
    overflowY: "auto"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "20px",
    paddingBottom: "12px",
    borderBottom: "1px solid #E5E5E5"
  },
  title: {
    margin: 0,
    fontSize: "18px",
    fontWeight: "700",
    color: "#1A1A1A"
  },
  nestedTitle: {
    margin: "0 0 12px 0",
    fontSize: "16px",
    fontWeight: "600",
    color: "#1A1A1A"
  },
  closeButton: {
    background: "none",
    border: "none",
    fontSize: "18px",
    cursor: "pointer",
    color: "#4B4B4B",
    padding: "4px",
    borderRadius: "6px",
    transition: "background-color 0.2s"
  },
  section: {
    marginBottom: "20px"
  },
  sectionTitle: {
    margin: "0 0 12px 0",
    fontSize: "15px",
    fontWeight: "600",
    color: "#2E2E2E",
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },
  subsectionTitle: {
    margin: "0 0 10px 0",
    fontSize: "14px",
    fontWeight: "600",
    color: "#2E2E2E",
    display: "flex",
    alignItems: "center",
    gap: "6px"
  },
  iconContainer: {
    width: "28px",
    height: "28px",
    borderRadius: "6px",
    background: "#FFF3E6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FF7A00"
  },
  smallIconContainer: {
    width: "24px",
    height: "24px",
    borderRadius: "5px",
    background: "#FFF3E6",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FF7A00",
    fontSize: "12px"
  },
  label: {
    display: "block",
    fontSize: "13px",
    fontWeight: "600",
    color: "#2E2E2E",
    marginBottom: "6px"
  },
  smallLabel: {
    display: "block",
    fontSize: "11px",
    fontWeight: "600",
    color: "#2E2E2E",
    marginBottom: "4px"
  },
  input: {
    width: "100%",
    padding: "10px 12px",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    fontSize: "13px",
    boxSizing: "border-box",
    transition: "border-color 0.2s"
  },
  smallInput: {
    width: "100%",
    padding: "8px",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    fontSize: "12px",
    boxSizing: "border-box",
    transition: "border-color 0.2s"
  },
  select: {
    width: "100%",
    padding: "10px 12px",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    fontSize: "13px",
    background: "white",
    boxSizing: "border-box"
  },
  textarea: {
    width: "100%",
    padding: "10px 12px",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    fontSize: "13px",
    resize: "vertical",
    boxSizing: "border-box",
    minHeight: "80px"
  },
  textareaSmall: {
    width: "100%",
    padding: "8px",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    fontSize: "12px",
    resize: "vertical",
    boxSizing: "border-box",
    minHeight: "60px"
  },
  searchContainer: {
    position: "relative",
    marginBottom: "12px"
  },
  searchInputContainer: {
    position: "relative"
  },
  searchIcon: {
    position: "absolute",
    right: "10px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "#9B9B9B"
  },
  dropdown: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    background: "white",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
    zIndex: 10,
    maxHeight: "180px",
    overflowY: "auto"
  },
  smallDropdown: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    background: "white",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
    zIndex: 10,
    maxHeight: "140px",
    overflowY: "auto"
  },
  dropdownItem: {
    padding: "10px",
    cursor: "pointer",
    borderBottom: "1px solid #F9F9F9",
    transition: "background-color 0.2s"
  },
  dropdownTitle: {
    fontWeight: "600",
    color: "#1A1A1A",
    fontSize: "13px"
  },
  dropdownSubtitle: {
    fontSize: "12px",
    color: "#4B4B4B",
    marginTop: "2px"
  },
  emptyDropdown: {
    padding: "12px",
    textAlign: "center",
    color: "#9B9B9B",
    fontSize: "12px",
    fontStyle: "italic"
  },
  selectedItem: {
    background: "#FFF3E6",
    border: "1px solid #FF7A00",
    borderRadius: "8px",
    padding: "12px",
    marginBottom: "12px"
  },
  selectedItemSmall: {
    background: "#FFF3E6",
    border: "1px solid #FF7A00",
    borderRadius: "6px",
    padding: "10px",
    marginBottom: "10px"
  },
  selectedHeader: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    marginBottom: "6px"
  },
  selectedLabel: {
    fontWeight: "600",
    color: "#1A1A1A",
    fontSize: "13px"
  },
  selectedDetails: {
    color: "#2E2E2E",
    fontSize: "12px"
  },
  selectedDetailsSmall: {
    color: "#2E2E2E",
    fontSize: "11px"
  },
  addButton: {
    background: "#FF7A00",
    color: "white",
    border: "none",
    borderRadius: "8px",
    padding: "10px 14px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    transition: "all 0.2s ease"
  },
  formGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "16px"
  },
  formGridSmall: {
    display: "grid",
    gap: "10px"
  },
  gridTwoCol: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "10px"
  },
  formSection: {
    marginBottom: "12px"
  },
  phoneContainer: {
    display: "flex",
    gap: "6px",
    alignItems: "center"
  },
  phoneInput: {
    flex: 1,
    padding: "8px",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    fontSize: "12px",
    boxSizing: "border-box"
  },
  phoneSelect: {
    padding: "8px",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    fontSize: "12px",
    backgroundColor: "white",
    minWidth: "70px"
  },
  toggleButtons: {
    display: "flex",
    gap: "6px"
  },
  toggleButton: {
    background: "#FF7A00",
    color: "white",
    border: "none",
    borderRadius: "6px",
    padding: "8px 10px",
    fontSize: "11px",
    fontWeight: "600",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "4px",
    transition: "background-color 0.2s",
    flex: 1,
    justifyContent: "center"
  },
  toggleButtonSecondary: {
    background: "#4B4B4B",
    color: "white",
    border: "none",
    borderRadius: "6px",
    padding: "8px 10px",
    fontSize: "11px",
    fontWeight: "600",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "4px",
    transition: "background-color 0.2s",
    flex: 1,
    justifyContent: "center"
  },
  modalActions: {
    display: "flex",
    gap: "8px",
    justifyContent: "center",
    marginTop: "16px"
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: "12px"
  },
  emptyState: {
    padding: "20px",
    textAlign: "center",
    color: "#9B9B9B",
    background: "#F9F9F9",
    borderRadius: "8px",
    border: "1px solid #E5E5E5"
  },
  emptyText: {
    margin: "0 0 12px 0",
    fontSize: "13px"
  },
  actionButton: {
    background: "#FF7A00",
    color: "white",
    border: "none",
    borderRadius: "8px",
    padding: "10px 16px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "background-color 0.2s",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    margin: "0 auto"
  },
  clearButton: {
    background: "#FF7A00",
    color: "white",
    border: "none",
    borderRadius: "6px",
    padding: "8px 12px",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "background-color 0.2s"
  },
  servicesScrollContainer: {
    maxHeight: "320px",
    overflowY: "auto",
    overflowX: "hidden",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    padding: "8px",
    background: "#FAFAFA"
  },
  servicesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: "10px"
  },
  serviceCard: {
    display: "flex",
    alignItems: "flex-start",
    gap: "10px",
    padding: "12px",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    cursor: "pointer",
    transition: "all 0.2s"
  },
  checkbox: {
    margin: 0,
    marginTop: "2px"
  },
  serviceContent: {
    flex: 1
  },
  serviceName: {
    fontSize: "13px",
    fontWeight: "600",
    color: "#1A1A1A",
    marginBottom: "4px"
  },
  serviceCategory: {
    fontSize: "11px",
    color: "#4B4B4B",
    marginBottom: "4px"
  },
  servicePrice: {
    fontSize: "11px",
    color: "#1F8A46",
    fontWeight: "600"
  },
  serviceDescription: {
    fontSize: "11px",
    color: "#4B4B4B",
    marginTop: "4px",
    lineHeight: "1.4"
  },
  actions: {
    display: "flex",
    gap: "12px",
    justifyContent: "center",
    paddingTop: "12px",
    borderTop: "1px solid #E5E5E5"
  },
  cancelButton: {
    padding: "10px 16px",
    border: "1px solid #E5E5E5",
    borderRadius: "8px",
    background: "white",
    color: "#2E2E2E",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "all 0.2s"
  },
  submitButton: {
    padding: "10px 16px",
    border: "none",
    borderRadius: "8px",
    color: "white",
    fontSize: "13px",
    fontWeight: "600",
    display: "flex",
    alignItems: "center",
    gap: "6px",
    transition: "all 0.2s"
  },
  confirmButton: {
    padding: "8px 12px",
    border: "none",
    borderRadius: "6px",
    background: "#FF7A00",
    color: "white",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer"
  }
};

// Add hover effects
const style = document.createElement("style");
style.textContent = `
  button:hover {
    opacity: 0.9;
  }
  
  input:focus, select:focus, textarea:focus {
    outline: none;
    border-color: #FF7A00 !important;
  }
  
  .service-card:hover {
    border-color: #FF7A00 !important;
    background: #FFF3E6 !important;
  }
  
  .dropdown-item:hover {
    background: #FFF3E6 !important;
  }
  
  .cancel-button:hover {
    background: #F9F9F9 !important;
    border-color: #FF7A00 !important;
  }
  
  .close-button:hover {
    background: #F9F9F9 !important;
  }
`;
document.head.appendChild(style);