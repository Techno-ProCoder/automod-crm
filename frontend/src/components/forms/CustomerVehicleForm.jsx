import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  FiX,
  FiSave,
  FiPlus,
  FiSearch,
  FiTruck,
  FiUser,
  FiCheck
} from "react-icons/fi";
import { getApiUrl } from "../../utils/apiPrefix";
import { customersAPI } from "../../services/api";
import { showSuccess, showError, showWarning } from "../../components/shared/NotificationContainer";
import PhoneInput from "../shared/PhoneInput";
import { getDialCodeMap } from "../../utils/countryConfig";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { filterServiceLocations } from "../../utils/serviceLocations";
import { applyVehicleDraftField, VEHICLE_FIELD_MAX } from "../../utils/vehicleInputLimits";
import VehicleTypeSelect from "./VehicleTypeSelect";
import { isValidVehicleType } from "../../utils/vehicleTypes";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function CustomerVehicleForm({ onClose, onSuccess, mode = "both" }) {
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

  useEffect(() => {
    fetchLocations();
  }, []);

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(getApiUrl('locations?exclude_warehouse=true'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setLocations(filterServiceLocations(response.data.locations || []));
      }
    } catch (err) {
      console.error('Error fetching locations:', err);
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
    setVehicleSearch({ plate: vehicle.plate });
    setShowSearchResults(false);
  };

  const selectCustomer = (customer) => {
    setSelectedCustomer(customer);
    setCustomerSearch({ query: `${customer.name} (${customer.phone})` });
    setShowCustomerSearchResults(false);
  };

  const createCustomer = async () => {
    if (!customerForm.name || !customerForm.phone) {
      showWarning("Warning", "Please fill in customer name and phone number");
      return;
    }

    try {
      setLoading(true);

      const formattedCustomerData = {
        ...customerForm,
        phone: `${countryCodes[customerForm.phoneFormat] || '+91'}${customerForm.phone}`
      };

      const customerResponse = await customersAPI.create(formattedCustomerData);

      if (customerResponse) {
        setSelectedCustomer(customerResponse);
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
        showSuccess("Success", "Customer created successfully!");

        if (onSuccess) {
          onSuccess({ type: 'customer', data: customerResponse });
        }
      }
    } catch (err) {
      console.error('Error creating customer:', err);
      showError("Error", err.response?.data?.error || 'Failed to create customer');
    } finally {
      setLoading(false);
    }
  };

  const createVehicle = async () => {
    let customerId = null;

    // If we're in new customer form mode, create the customer first
    if (showNewCustomerForm) {
      if (!customerForm.name || !customerForm.phone) {
        showWarning("Warning", "Please fill in customer name and phone number");
        return;
      }

      try {
        setLoading(true);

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
      } finally {
        setLoading(false);
      }
    } else {
      // Using existing selected customer
      if (!selectedCustomer) {
        showWarning("Warning", "Please select a customer first");
        return;
      }
      customerId = selectedCustomer.id;
    }

    // Validate vehicle form
    if (!vehicleForm.model || !vehicleForm.plate) {
      showWarning("Warning", "Please fill in vehicle model and plate number");
      return;
    }
    if (!isValidVehicleType(vehicleForm.vehicle_type)) {
      showWarning("Warning", "Please select vehicle type");
      return;
    }

    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');
      const response = await axios.post(`${API_URL}/vehicles`, {
        ...vehicleForm,
        customer_id: customerId,
        location_id: vehicleForm.location_id && vehicleForm.location_id.trim() !== '' ? vehicleForm.location_id : null
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        const newVehicle = response.data.vehicle;
        setSelectedVehicle(newVehicle);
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

        if (onSuccess) {
          onSuccess({ type: 'vehicle', data: newVehicle });
        }
      }
    } catch (err) {
      console.error('Error creating vehicle:', err);
      showError("Error", err.response?.data?.message || 'Failed to create vehicle');
    } finally {
      setLoading(false);
    }
  };

  const handleVehicleFormChange = (e) => {
    const { name, value } = e.target;
    const next = applyVehicleDraftField(name, value);
    setVehicleForm(prev => ({ ...prev, [name]: next }));
  };

  const handleCustomerFormChange = (e) => {
    const { name, value } = e.target;
    setCustomerForm(prev => ({ ...prev, [name]: value }));
  };

  return (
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
        maxWidth: "900px",
        maxHeight: "90vh",
        overflowY: "auto",
        boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)"
      }}>
        {/* Header */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "2rem"
        }}>
          <h2 style={{
            margin: 0,
            fontSize: "1.5rem",
            fontWeight: "700",
            color: "#1e293b"
          }}>
            {mode === "customer" ? "Add New Customer" :
              mode === "vehicle" ? "Add New Vehicle" :
                "Add Customer & Vehicle"}
          </h2>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              fontSize: "1.5rem",
              cursor: "pointer",
              color: "#64748b",
              padding: "0.25rem",
              borderRadius: "6px",
              transition: "background-color 0.2s"
            }}
            onMouseEnter={(e) => e.target.style.background = "#f1f5f9"}
            onMouseLeave={(e) => e.target.style.background = "none"}
          >
            <FiX />
          </button>
        </div>

        {/* Customer Section */}
        {mode === "customer" || mode === "both" ? (
          <div style={{ marginBottom: "2rem" }}>
            <h3 style={{
              margin: "0 0 1rem 0",
              fontSize: "1.125rem",
              fontWeight: "600",
              color: "#374151",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem"
            }}>
              <FiUser />
              Customer Details
            </h3>

            {!showNewCustomerForm ? (
              /* Customer Search */
              <div style={{ position: "relative", marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "600",
                  color: "#374151",
                  marginBottom: "0.5rem"
                }}>
                  Search Customer
                </label>
                <div style={{ position: "relative" }}>
                  <input
                    type="text"
                    value={customerSearch.query}
                    onChange={handleCustomerSearch}
                    placeholder="Search by name, email, or phone..."
                    maxLength={50}
                    style={{
                      width: "100%",
                      padding: "0.5rem 2.5rem 0.5rem 0.5rem",
                      border: "1px solid #d1d5db",
                      borderRadius: "6px",
                      fontSize: "0.875rem",
                      boxSizing: "border-box"
                    }}
                  />
                  <FiSearch style={{
                    position: "absolute",
                    right: "0.5rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "#9ca3af"
                  }} />
                </div>

                {/* Customer Search Results Dropdown */}
                {showCustomerSearchResults && customerSearch.query.length >= 2 && (
                  <div style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    background: "white",
                    border: "1px solid #d1d5db",
                    borderRadius: "6px",
                    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
                    zIndex: 10,
                    maxHeight: "150px",
                    overflowY: "auto"
                  }}>
                    {customerSearchResults.length > 0 ? (
                      customerSearchResults.map((customer) => (
                        <div
                          key={customer.id}
                          onClick={() => selectCustomer(customer)}
                          style={{
                            padding: "0.5rem",
                            cursor: "pointer",
                            borderBottom: "1px solid #f1f5f9",
                            transition: "background-color 0.2s"
                          }}
                          onMouseEnter={(e) => e.target.style.background = "#f8fafc"}
                          onMouseLeave={(e) => e.target.style.background = "white"}
                        >
                          <div style={{ fontWeight: "600", color: "#1e293b", fontSize: "0.875rem" }}>
                            {customer.name}
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>
                            {customer.phone} {customer.email && `• ${customer.email}`}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div style={{
                        padding: "1rem",
                        textAlign: "center",
                        color: "#6b7280",
                        fontSize: "0.875rem",
                        fontStyle: "italic"
                      }}>
                        No customers found
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* New Customer Form */
              <div style={{ marginBottom: "1rem" }}>
                <label style={{
                  display: "block",
                  fontSize: "0.875rem",
                  fontWeight: "600",
                  color: "#374151",
                  marginBottom: "0.75rem"
                }}>
                  New Customer Details
                </label>

                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div>
                    <input
                      type="text"
                      name="name"
                      value={customerForm.name}
                      onChange={handleCustomerFormChange}
                      placeholder="Name *"
                      maxLength={50}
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
                    <textarea
                      name="address"
                      value={customerForm.address}
                      onChange={handleCustomerFormChange}
                      placeholder="Address"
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
              <div style={{
                background: "#f0f9ff",
                border: "1px solid #0ea5e9",
                borderRadius: "6px",
                padding: "0.75rem",
                marginBottom: "1rem"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.5rem" }}>
                  <FiCheck size={14} color="#0ea5e9" />
                  <span style={{ fontWeight: "600", color: "#0c4a6e", fontSize: "0.875rem" }}>Selected Customer</span>
                </div>
                <div style={{ color: "#0c4a6e", fontSize: "0.75rem" }}>
                  <div><strong>Name:</strong> {selectedCustomer.name}</div>
                  <div><strong>Phone:</strong> {selectedCustomer.phone}</div>
                  {selectedCustomer.email && (
                    <div><strong>Email:</strong> {selectedCustomer.email}</div>
                  )}
                </div>
              </div>
            )}

            {/* Toggle Buttons */}
            <div style={{ display: "flex", gap: "0.5rem" }}>
              {!showNewCustomerForm ? (
                <button
                  type="button"
                  onClick={() => setShowNewCustomerForm(true)}
                  style={{
                    background: "#3b82f6",
                    color: "white",
                    border: "none",
                    borderRadius: "6px",
                    padding: "0.5rem 0.75rem",
                    fontSize: "0.75rem",
                    fontWeight: "600",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    transition: "background-color 0.2s",
                    flex: 1,
                    justifyContent: "center"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#2563eb"}
                  onMouseLeave={(e) => e.target.style.background = "#3b82f6"}
                >
                  <FiPlus size={14} />
                  New Customer
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNewCustomerForm(false)}
                  style={{
                    background: "#6b7280",
                    color: "white",
                    border: "none",
                    borderRadius: "6px",
                    padding: "0.5rem 0.75rem",
                    fontSize: "0.75rem",
                    fontWeight: "600",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    transition: "background-color 0.2s",
                    flex: 1,
                    justifyContent: "center"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#4b5563"}
                  onMouseLeave={(e) => e.target.style.background = "#6b7280"}
                >
                  <FiSearch size={14} />
                  Search Customer
                </button>
              )}
            </div>

            {/* Create Customer Button */}
            {mode === "customer" && showNewCustomerForm && (
              <div style={{ marginTop: "1rem" }}>
                <button
                  type="button"
                  onClick={createCustomer}
                  disabled={loading}
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    border: "none",
                    borderRadius: "8px",
                    background: loading ? "#94a3b8" : "#10b981",
                    color: "white",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    cursor: loading ? "not-allowed" : "pointer",
                    transition: "background-color 0.2s",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem"
                  }}
                >
                  <FiSave size={16} />
                  {loading ? "Creating..." : "Create Customer"}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {/* Vehicle Section */}
        {mode === "vehicle" || mode === "both" ? (
          <div style={{ marginBottom: "2rem" }}>
            <h3 style={{
              margin: "0 0 1rem 0",
              fontSize: "1.125rem",
              fontWeight: "600",
              color: "#374151",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem"
            }}>
              <FiTruck />
              Vehicle Details
            </h3>

            <div style={{ display: "grid", gap: "0.75rem" }}>
              <VehicleTypeSelect
                required
                value={vehicleForm.vehicle_type}
                onChange={(vehicle_type) => setVehicleForm((prev) => ({ ...prev, vehicle_type }))}
                labelStyle={{ fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}
                selectStyle={{ padding: "0.5rem", fontSize: "0.875rem", borderRadius: "6px" }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                    Model *
                  </label>
                  <input
                    type="text"
                    name="model"
                    value={vehicleForm.model}
                    onChange={handleVehicleFormChange}
                    placeholder="e.g., Toyota Camry"
                    maxLength={VEHICLE_FIELD_MAX.MODEL}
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
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                    Year
                  </label>
                  <input
                    type="number"
                    name="year"
                    value={vehicleForm.year}
                    onChange={handleVehicleFormChange}
                    placeholder="2020"
                    min="1900"
                    max={new Date().getFullYear() + 1}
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
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                  Plate Number *
                </label>
                <input
                  type="text"
                  name="plate"
                  value={vehicleForm.plate}
                  onChange={handleVehicleFormChange}
                  placeholder="ABC-123"
                  maxLength={VEHICLE_FIELD_MAX.PLATE}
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

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                    VIN (max {VEHICLE_FIELD_MAX.VIN})
                  </label>
                  <input
                    type="text"
                    name="vin"
                    value={vehicleForm.vin}
                    onChange={handleVehicleFormChange}
                    placeholder="Up to 17 letters & digits"
                    maxLength={VEHICLE_FIELD_MAX.VIN}
                    autoCapitalize="characters"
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
                    Color
                  </label>
                  <input
                    type="text"
                    name="color"
                    value={vehicleForm.color}
                    onChange={handleVehicleFormChange}
                    placeholder="Blue"
                    maxLength={VEHICLE_FIELD_MAX.COLOR}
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
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: "600", marginBottom: "0.25rem" }}>
                  Odometer
                </label>
                <input
                  type="text"
                  name="odometer"
                  inputMode="numeric"
                  value={vehicleForm.odometer}
                  onChange={handleVehicleFormChange}
                  placeholder="50000"
                  maxLength={VEHICLE_FIELD_MAX.ODOMETER_DIGITS}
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
                  Location
                </label>
                <select
                  name="location_id"
                  value={vehicleForm.location_id}
                  onChange={handleVehicleFormChange}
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
                  <option value="">Select Location (Optional)</option>
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Create Vehicle Button */}
            {mode === "vehicle" && (
              <div style={{ marginTop: "1rem" }}>
                <button
                  type="button"
                  onClick={createVehicle}
                  disabled={loading}
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    border: "none",
                    borderRadius: "8px",
                    background: loading ? "#94a3b8" : "#10b981",
                    color: "white",
                    fontSize: "0.875rem",
                    fontWeight: "600",
                    cursor: loading ? "not-allowed" : "pointer",
                    transition: "background-color 0.2s",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem"
                  }}
                >
                  <FiSave size={16} />
                  {loading ? "Creating..." : "Create Vehicle"}
                </button>
              </div>
            )}
          </div>
        ) : null}

        <div className="crm-modal-footer" style={{ gap: "1rem" }}>
          <button
            type="button"
            onClick={onClose}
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
          {mode === "both" && (
            <button
              type="button"
              onClick={createVehicle}
              disabled={loading}
              style={{
                padding: "0.75rem 1.5rem",
                border: "none",
                borderRadius: "8px",
                background: loading ? "#94a3b8" : "#10b981",
                color: "white",
                fontSize: "0.875rem",
                fontWeight: "600",
                cursor: loading ? "not-allowed" : "pointer",
                transition: "all 0.2s",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem"
              }}
            >
              <FiSave size={16} />
              {loading ? "Creating..." : "Create Vehicle"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}








