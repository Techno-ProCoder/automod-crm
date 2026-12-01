import React, { useState, useEffect, useCallback, useMemo } from "react";
import { FiX, FiSave, FiSearch, FiTruck, FiUser, FiPlus, FiTool, FiUsers, FiRepeat, FiDollarSign, FiEye, FiGift } from "react-icons/fi";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { CrmLeadMatchBanner } from "../../utils/leadJobMatchAlert";
import {
  customersAPI,
  staffAPI,
  tier1BaysAPI,
  tier1LocationsAPI,
  tier1ServicesAPI,
  tier3BaysAPI,
  tier3API,
  jobBillingAPI
} from "../../services/api";
import PaymentBillingModal from "./PaymentBillingModal";
import ServiceJobCardModal from "./ServiceJobCardModal";
import { jobOptionalFieldsForApi } from "../../utils/jobOptionalFields";
import { requestedDeliveryForApi } from "../../utils/jobDeliveryFields";
import ModalHeader from "../shared/ModalHeader";
import CustomerOffersApplyTable from "./CustomerOffersApplyTable";
import PhoneInput from "../shared/PhoneInput";
import { getDialCodeMap, resolveCountryCodeFromLocation } from "../../utils/countryConfig";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import VehicleTypeSelect from "./VehicleTypeSelect";
import { isValidVehicleType } from "../../utils/vehicleTypes";
import { BehaviourSelectOptions } from "../../utils/customerBehaviourOptions";
import GroupAssignmentSelect from "../shared/GroupAssignmentSelect";
import StaffAssignmentSelect from "../shared/StaffAssignmentSelect";
import {
  filterStaffForJobAssignment,
  isStaffIdInactive,
} from "../../utils/staffEmploymentStatus";
import {
  isJobStepAssignableStaff,
  isJobStepAssignableGroup,
  isPreJobStepAssignableStaff,
  isPreJobStepAssignableGroup,
  isReimageStepAssignableStaff,
  isReimageStepAssignableGroup,
} from "../../utils/jobStaffAssignmentTiers";
import {
  DEFAULT_DRIVER_TO_WORKSHOP_STEPS,
  DEFAULT_DRIVER_TO_PARKING_STEPS,
} from "../../utils/driverJobSteps";
import { filterServiceLocations } from "../../utils/serviceLocations";
import {
  assignPrePostStepsToCreator,
  fetchLocationAssignedStaffIds,
  filterGroupsByJobLocation,
  filterStaffListByJobLocation,
  getCurrentUserStaffId,
  propagatePrePostFromFirstPreJobStep,
  propagateServiceStepsFromFirstStep,
} from "../../utils/jobStaffAutoAllocation";
import CrmSkeleton from "../shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const theme = {
  primary: "#FF7A00",
  primaryHover: "#E56B00",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  accent: "#C3F8F2",
  background: "#FFFFFF",
  border: "#E5E5E5",
  error: "#FF5757",
  surface: "#F9F9F9",
  selected: "#FFF3E6"
};

// Default job steps
const DEFAULT_PRE_JOB_STEPS = [
  { name: "RECEIVED", staffId: null, assignmentMode: "staff", expertiseId: null },
  { name: "INSPECTION", staffId: null, assignmentMode: "staff", expertiseId: null }
];

const DEFAULT_RECHECK_STEPS = [
  { name: "READY FOR PICKUP", staffId: null, assignmentMode: "staff", expertiseId: null },
  { name: "PICKUP / PAYMENT", staffId: null, assignmentMode: "staff", expertiseId: null }
];

const DEFAULT_REIMAGE_STEPS = [
  { name: "RE-IMAGE", staffId: null, assignmentMode: "staff", expertiseId: null }
];

/** Classify a job stage for pre/service/recheck buckets; prefer stageType over name. */
const classifyJobStageBucket = (stage) => {
  const st = String(stage?.stageType || stage?.stage_type || "").toLowerCase().replace(/-/g, "_");
  if (st === "pre_job") return "pre_job";
  if (st === "recheck") return "recheck";
  if (st === "reimage") return "reimage";
  if (st === "service" || st === "work") return "service";
  if (st === "driver_to_workshop" || st === "driver_to_parking") return "driver";
  // "Service — Step" is always a service work stage (even if step is named Received/Inspection)
  if (/\s*[—–-]\s*/.test(stage?.name || "")) return "service";
  const name = String(stage?.name || "").toUpperCase();
  if (name.includes("RECEIVED") || name.includes("INSPECTION")) return "pre_job";
  if (name.includes("RE-IMAGE") || name.includes("REIMAGE")) return "reimage";
  if (name.includes("READY") || name.includes("PICKUP") || name.includes("PAYMENT")) return "recheck";
  return "service";
};

export default function DirectJobForm({ onClose, onJobCreated, tier = "tier1", userLocationId = null }) {
  const { defaultPhoneCountry } = useCompanyLocale();
  const countryCodes = getDialCodeMap();
  const companyPhoneCountry = defaultPhoneCountry || "US";
  const companyDialCode = countryCodes[companyPhoneCountry] || "+1";
  const emptyCustomerForm = (overrides = {}) => ({
    name: "",
    email: "",
    phone: "",
    address: "",
    phoneFormat: companyPhoneCountry,
    behaviour: "",
    tag: "normal",
    location_id: "",
    ...overrides,
  });
  const [loading, setLoading] = useState(false);

  // Search states
  const [vehicleSearch, setVehicleSearch] = useState("");
  const [vehicleResults, setVehicleResults] = useState([]);
  const [showVehicleResults, setShowVehicleResults] = useState(false);

  // Selected data
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  // Form states
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [showNewVehicleForm, setShowNewVehicleForm] = useState(false);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [assignPrePostToCreator, setAssignPrePostToCreator] = useState(false);

  // Payment/Billing Modal states
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [servicesWithPrices, setServicesWithPrices] = useState([]);

  // Service Job Card (printable/downloadable, shown after job is created)
  const [showJobCard, setShowJobCard] = useState(false);
  const [jobCardData, setJobCardData] = useState(null);
  const [crmLeadMatch, setCrmLeadMatch] = useState(null);
  const [crmLeadMatchLoading, setCrmLeadMatchLoading] = useState(false);

  // Reimage states
  const [isReimage, setIsReimage] = useState(false);
  const [previousJobs, setPreviousJobs] = useState([]);
  const [selectedPreviousJob, setSelectedPreviousJob] = useState(null);
  const [reimageDescription, setReimageDescription] = useState("");
  const [loadingPreviousJobs, setLoadingPreviousJobs] = useState(false);
  const [showPreviousJobDetails, setShowPreviousJobDetails] = useState(false);

  // Customer pending offers (for "Use on this job")
  const [customerOffers, setCustomerOffers] = useState([]);
  const [loadingCustomerOffers, setLoadingCustomerOffers] = useState(false);
  // Pending offers for billing (API applies after job is created)
  const [appliedOffersInThisJob, setAppliedOffersInThisJob] = useState([]);

  // Helper to resolve staff or group name
  const getStaffOrGroupName = (staffIdStr) => {
    if (!staffIdStr) return "Unassigned";
    const str = String(staffIdStr);
    if (str.startsWith('group_')) {
      const gId = str.replace('group_', '');
      const group = groups.find(g => String(g.id) === String(gId));
      return group ? `Group: ${group.name}` : `Group ${gId}`;
    }
    const staffMember = staffList.find(s => String(s.id) === str);
    return staffMember ? `${staffMember.first_name} ${staffMember.last_name}` : `Staff ${str}`;
  };

  const getGroupMemberNames = (staffIdStr) => {
    if (staffIdStr == null || staffIdStr === "") return [];
    const str = String(staffIdStr);
    if (!str.startsWith("group_")) return [];
    const gId = str.replace("group_", "");
    const group = groups.find((g) => String(g.id) === String(gId));
    if (!group || !Array.isArray(group.memberIds)) return [];
    return group.memberIds
      .map((id) => {
        const staffMember = staffList.find((s) => String(s.id) === String(id));
        if (!staffMember) return null;
        const fn = (staffMember.first_name || "").trim();
        const ln = (staffMember.last_name || "").trim();
        const full = [fn, ln].filter(Boolean).join(" ");
        return full || `Staff ${id}`;
      })
      .filter(Boolean);
  };

  // Customer form — phone country defaults to company country, then location country
  const [customerForm, setCustomerForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    phoneFormat: companyPhoneCountry,
    behaviour: "",
    tag: "normal",
    location_id: ""
  });

  // Keep phone country in sync with company locale (e.g. CA for Tint Express)
  // until the user picks a location or types a number
  useEffect(() => {
    setCustomerForm((prev) => {
      if (prev.phone || prev.location_id) return prev;
      if (prev.phoneFormat === companyPhoneCountry) return prev;
      return { ...prev, phoneFormat: companyPhoneCountry };
    });
  }, [companyPhoneCountry]);

  // Vehicle form
  const [vehicleForm, setVehicleForm] = useState({
    vehicle_type: "",
    model: "",
    year: "",
    plate: "",
    vin: "",
    color: "",
    odometer: ""
  });

  // Job form
  const [jobForm, setJobForm] = useState({
    bay: "",
    location_id: "",
    selectedServices: [],
    preInspectionNotes: "",
    tint_percent: "",
    quality_of_tint: "",
    additional_notes: "",
    requested_delivery_local: "",
    requested_delivery_at: null,
    preJobSteps: JSON.parse(JSON.stringify(DEFAULT_PRE_JOB_STEPS)),
    driverToWorkshopSteps: JSON.parse(JSON.stringify(DEFAULT_DRIVER_TO_WORKSHOP_STEPS)),
    recheckSteps: JSON.parse(JSON.stringify(DEFAULT_RECHECK_STEPS)),
    driverToParkingSteps: JSON.parse(JSON.stringify(DEFAULT_DRIVER_TO_PARKING_STEPS)),
    reimageSteps: JSON.parse(JSON.stringify(DEFAULT_REIMAGE_STEPS))
  });

  // Data lists
  const [bays, setBays] = useState([]);
  const [services, setServices] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [groups, setGroups] = useState([]);
  const [locations, setLocations] = useState([]);
  const [locationAssignedStaffIds, setLocationAssignedStaffIds] = useState(new Set());
  const creatorStaffId = useMemo(() => getCurrentUserStaffId(staffList), [staffList]);

  // Responsive state
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  const [servicesSearchTerm, setServicesSearchTerm] = useState("");
  const filteredServicesList = useMemo(() => {
    const q = servicesSearchTerm.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => {
      const name = (s.name || "").toLowerCase();
      const cat = (s.category || "").toLowerCase();
      return name.includes(q) || cat.includes(q);
    });
  }, [services, servicesSearchTerm]);

  // Staff on in_progress / waiting jobs (from GET /staff) + same-session draft assignments in AddJobForm only
  const busyStaffIds = useMemo(() => {
    const s = new Set();
    staffList.forEach((st) => {
      if (st?.busy_on_active_job === true) s.add(st.id);
    });
    return s;
  }, [staffList]);

  const freeStaff = staffList.filter((s) => !busyStaffIds.has(s.id));
  const busyStaff = staffList.filter((s) => busyStaffIds.has(s.id));

  // Auto-assign group based on expertise
  const autoAssignGroupForExpertise = useCallback((expertiseId) => {
    if (!expertiseId) return null; // No expertise required, no auto-assignment

    // Find groups with matching expertise
    const matchingGroups = groups.filter(group => {
      const groupExpertiseId = group.expertiseId || group.expertise_id;
      if (!groupExpertiseId) return false;

      const groupExpertiseStr = String(groupExpertiseId).trim();
      const requiredExpertiseStr = String(expertiseId).trim();
      return groupExpertiseStr === requiredExpertiseStr;
    });

    // Return the first matching group ID with "group_" prefix, or null if none found
    return matchingGroups.length > 0 ? `group_${matchingGroups[0].id}` : null;
  }, [groups]);

  useEffect(() => {
    fetchInitialData();

    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!jobForm.location_id) {
      setLocationAssignedStaffIds(new Set());
      return;
    }
    let cancelled = false;
    fetchLocationAssignedStaffIds(jobForm.location_id).then((ids) => {
      if (!cancelled) setLocationAssignedStaffIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [jobForm.location_id]);

  // Fetch customer's pending offers when customer is selected (tier 1, 1A, 2, 3, 4 can reward/use offers)
  useEffect(() => {
    const canUseOffers = ["tier1", "tier1a", "tier2", "tier3", "tier4"].includes(tier);
    if (!selectedCustomer?.id || !canUseOffers) {
      setCustomerOffers([]);
      return;
    }
    let cancelled = false;
    setLoadingCustomerOffers(true);
    axios
      .get(getApiUrl(`offers/customer/${selectedCustomer.id}`), {
        headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
      })
      .then((res) => {
        if (!cancelled && res.data?.success) {
          setCustomerOffers(res.data.customer_offers || []);
        }
      })
      .catch(() => {
        if (!cancelled) setCustomerOffers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCustomerOffers(false);
      });
    return () => { cancelled = true; };
  }, [selectedCustomer?.id, tier]);

  // Match customer phone to active CRM lead — drives banner below Reimage
  useEffect(() => {
    const phoneRaw = selectedCustomer?.phone || selectedCustomer?.mobile || "";
    const token = localStorage.getItem("accessToken");
    if (!phoneRaw.trim() || !token) {
      setCrmLeadMatch(null);
      setCrmLeadMatchLoading(false);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setCrmLeadMatchLoading(true);
      try {
        const res = await axios.get(getApiUrl("leads-allotted/leads/match-phone"), {
          params: { phone: phoneRaw },
          headers: { Authorization: `Bearer ${token}` },
        });
        if (cancelled) return;
        if (res.data?.success && res.data.match && res.data.lead) {
          setCrmLeadMatch(res.data.lead);
        } else {
          setCrmLeadMatch(null);
        }
      } catch {
        if (!cancelled) setCrmLeadMatch(null);
      } finally {
        if (!cancelled) setCrmLeadMatchLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [selectedCustomer?.phone, selectedCustomer?.mobile, selectedCustomer?.id]);

  const fetchInitialData = async () => {
    try {
      // Fetch locations first
      let locationsResponse;
      if (tier === "tier3") {
        locationsResponse = await tier3API.getAllLocations();
      } else {
        locationsResponse = await tier1LocationsAPI.getAll({ exclude_warehouse: true });
      }
      const locs = filterServiceLocations(
        locationsResponse.locations || locationsResponse.data || []
      );
      setLocations(locs);

      // Pre-select user's location for tier3
      if (tier === "tier3" && userLocationId && locs.length > 0) {
        const userLoc = locs.find(loc => loc.id === userLocationId || String(loc.id) === String(userLocationId));
        if (userLoc) {
          setJobForm(prev => ({ ...prev, location_id: userLoc.id }));
          await fetchBaysForLocation(userLoc.id);
        }
      }

      // Fetch services
      let servicesResponse;
      if (tier === "tier3") {
        // tier3 services API now returns all company services (fixed controller)
        servicesResponse = await tier3API.getAllServices();
      } else {
        servicesResponse = await tier1ServicesAPI.getAll({ active_only: true });
      }
      const servicesList = servicesResponse.services || servicesResponse.data || [];
      setServices(servicesList);

      // Fetch staff
      const staffResponse = await staffAPI.getAll();
      const staffData = staffResponse.data || staffResponse || [];
      setStaffList(staffData);

      // Fetch groups
      const token = localStorage.getItem('accessToken');
      if (token) {
        try {
          const groupsResponse = await axios.get(getApiUrl('staff-groups'), {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (groupsResponse.data.success) {
            setGroups(groupsResponse.data.groups || []);
          }
        } catch (err) {
          console.error("Error fetching groups:", err);
        }
      }
    } catch (err) {
      console.error("Error fetching initial data:", err);
    }
  };

  // Fetch bays for a specific location
  const fetchBaysForLocation = async (locationId) => {
    if (!locationId) {
      setBays([]);
      return;
    }
    try {
      let baysResponse;
      if (tier === "tier3") {
        baysResponse = await tier3BaysAPI.getByLocation(locationId);
      } else {
        baysResponse = await tier1BaysAPI.getByLocation(locationId);
      }
      setBays(baysResponse.bays || baysResponse.data || []);
    } catch (err) {
      console.error("Error fetching bays:", err);
      setBays([]);
    }
  };

  // Normalize steps from service
  const normalizeSteps = useCallback((steps) => {
    if (!steps) return [];
    if (typeof steps === 'string') return [{ name: steps, expertise_id: null }];

    let stepsArray = Array.isArray(steps) ? steps : Object.values(steps);

    const isPreJobStep = (name) => {
      const n = name.toUpperCase();
      return n.startsWith('RECEIVED') || n.startsWith('INSPECTION');
    };

    const isRecheckStep = (name) => {
      const n = name.toUpperCase();
      return n.startsWith('READY FOR PICKUP') || n.startsWith('PICKUP') || n.includes('PAYMENT');
    };

    const isReimageStep = (name) => {
      const n = name.toUpperCase();
      return n.startsWith('RE-IMAGE') || n.startsWith('REIMAGE');
    };

    return stepsArray
      .map(step => {
        if (typeof step === 'string') {
          return { name: step, expertise_id: null, step_type: 'work' };
        }
        if (typeof step === 'object') {
          return {
            ...step,
            name: step.name || step.step_name || 'Unnamed Step',
            expertise_id: step.expertise_id || null,
            step_type: step.step_type || step.stepType || 'work',
          };
        }
        return { name: step, expertise_id: null, step_type: 'work' };
      })
      .filter(step => {
        // Prefer step_type from service admin over name heuristics.
        // Work steps named "Received"/"Inspection" must stay in staff allocation.
        const stepType = String(step.step_type || 'work').toLowerCase().replace(/_/g, '-');
        if (stepType === 'work') return true;
        if (stepType === 'pre-job' || stepType === 'recheck' || stepType === 'reimage') return false;
        const stepName = step.name || '';
        return !isPreJobStep(stepName) && !isRecheckStep(stepName) && !isReimageStep(stepName);
      });
  }, []);

  // Search vehicles (and linked customers) via GET /vehicles/search?q=
  const searchVehicles = async (query) => {
    if (!query || query.length < 2) {
      setVehicleResults([]);
      setShowVehicleResults(false);
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(`${API_URL}/vehicles/search`, {
        params: { q: query },
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.success) {
        setVehicleResults(response.data.vehicles || []);
        setShowVehicleResults(true);
      }
    } catch (err) {
      console.error('Error searching vehicles:', err);
      setVehicleResults([]);
    }
  };

  const handleVehicleSearch = (e) => {
    const value = e.target.value;
    setVehicleSearch(value);
    searchVehicles(value);
  };

  const selectVehicle = async (vehicle) => {
    setSelectedVehicle(vehicle);
    setVehicleSearch(vehicle.plate);
    setShowVehicleResults(false);
    // Close new customer form when selecting an existing vehicle
    setShowNewCustomerForm(false);
    setShowNewVehicleForm(false);

    // Fetch customer details if available
    if (vehicle.customer_id) {
      try {
        const customerResponse = await customersAPI.getById(vehicle.customer_id);
        const customer = customerResponse.customer || customerResponse.data || customerResponse;
        setSelectedCustomer(customer);

        // Auto-select branch location when customer is tied to a service location
        if (customer.location_id) {
          const customerLoc = locations.find(
            (l) => l.id === customer.location_id || String(l.id) === String(customer.location_id)
          );
          if (customerLoc) {
            setJobForm(prev => ({ ...prev, location_id: customerLoc.id }));
            await fetchBaysForLocation(customerLoc.id);
          }
        } else if (locations.length > 0) {
          // Fallback to first location if customer has no location
          setJobForm(prev => ({ ...prev, location_id: locations[0].id }));
          await fetchBaysForLocation(locations[0].id);
        }
      } catch (err) {
        console.error('Error fetching customer:', err);
      }
    }
  };

  const buildServiceEntry = useCallback((serviceData) => {
    const normalizedSteps = normalizeSteps(serviceData.default_steps || serviceData.steps);
    const stepsAssigned = normalizedSteps.map((step) => {
      const expertiseId = step.expertise_id || null;
      const assignedGroupId = autoAssignGroupForExpertise(expertiseId);
      if (expertiseId && assignedGroupId) {
        return {
          name: step.name,
          staffId: assignedGroupId,
          assignmentMode: "group",
          expertiseId
        };
      }
      return {
        name: step.name,
        staffId: null,
        assignmentMode: "staff",
        expertiseId
      };
    });
    return {
      id: serviceData.id,
      name: serviceData.name,
      stepsAssigned
    };
  }, [normalizeSteps, autoAssignGroupForExpertise]);

  const handleServiceToggle = (serviceId) => {
    setJobForm(prev => {
      const selected = [...prev.selectedServices];
      const index = selected.findIndex(s => s.id === serviceId);

      if (index > -1) {
        selected.splice(index, 1);
      } else {
        const service = services.find(s => s.id === serviceId);
        if (service) {
          const normalizedSteps = normalizeSteps(service.default_steps || service.steps);

          const stepsAssigned = normalizedSteps.map(step => {
            const expertiseId = step.expertise_id || null;
            const assignedGroupId = autoAssignGroupForExpertise(expertiseId);

            // If expertise is required and a group is found, assign group; otherwise use staff mode with null
            if (expertiseId && assignedGroupId) {
              return {
                name: step.name,
                staffId: assignedGroupId,
                assignmentMode: "group",
                expertiseId: expertiseId
              };
            } else {
              return {
                name: step.name,
                staffId: null,
                assignmentMode: "staff",
                expertiseId: expertiseId
              };
            }
          });

          selected.push({
            id: service.id,
            name: service.name,
            stepsAssigned: stepsAssigned
          });
        }
      }

      return { ...prev, selectedServices: selected };
    });
  };

  const createCustomerAndVehicle = async () => {
    if (!customerForm.name || !customerForm.phone) {
      showError("Validation Error", "Please fill in customer name and phone");
      return;
    }
    if (!vehicleForm.model || !vehicleForm.plate) {
      showError("Validation Error", "Please fill in vehicle model and plate");
      return;
    }
    if (!isValidVehicleType(vehicleForm.vehicle_type)) {
      showError("Validation Error", "Please select vehicle type");
      return;
    }
    if (!customerForm.location_id) {
      showError("Validation Error", "Please select a location");
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');

      const formattedCustomerData = {
        ...customerForm,
        phone: `${countryCodes[customerForm.phoneFormat] || companyDialCode}${customerForm.phone}`,
        location_id: customerForm.location_id
      };

      // Create customer
      const customerResponse = await customersAPI.create(formattedCustomerData);
      // Handle different response formats: customerResponse.customer, customerResponse.data, or customerResponse itself
      const newCustomer = customerResponse?.customer || customerResponse?.data || customerResponse;

      if (!newCustomer || !newCustomer.id) {
        console.error('Invalid customer response:', customerResponse);
        showError("Creation Failed", 'Failed to create customer: Invalid response from server');
        return;
      }

      // Create vehicle
      const vehicleResponse = await axios.post(`${API_URL}/vehicles`, {
        ...vehicleForm,
        customer_id: newCustomer.id,
        location_id: customerForm.location_id
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (vehicleResponse.data.success) {
        const newVehicle = vehicleResponse.data.vehicle;
        setSelectedVehicle(newVehicle);
        setSelectedCustomer(newCustomer);
        setVehicleSearch(newVehicle.plate);
        setShowNewCustomerForm(false);
        setShowNewVehicleForm(false);

        // Set job location to match customer location (or user location for tier3)
        const locationToUse = tier === "tier3" && userLocationId ? userLocationId : customerForm.location_id;
        setJobForm(prev => ({ ...prev, location_id: locationToUse }));
        await fetchBaysForLocation(locationToUse);

        // Reset forms
        setCustomerForm(emptyCustomerForm());
        setVehicleForm({ vehicle_type: "", model: "", year: "", plate: "", vin: "", color: "", odometer: "" });

        showSuccess("Success", "Customer and vehicle created successfully!");
      }
    } catch (err) {
      console.error('Error creating customer/vehicle:', err);
      showError("Error", err.response?.data?.message || 'Failed to create customer/vehicle');
    }
  };

  // Proceed to billing modal before creating job
  const proceedToBilling = async () => {
    if (!selectedVehicle || !selectedCustomer) {
      showError("Selection Required", "Please select a vehicle and customer");
      return;
    }
    if (!jobForm.location_id) {
      showError("Validation Error", "Please select a location");
      return;
    }
    if (jobForm.selectedServices.length === 0) {
      showError("Validation Error", "Please select at least one service");
      return;
    }

    // Fetch services with prices for billing
    try {
      const serviceIds = jobForm.selectedServices.map(s => s.id);
      // Use the services we already have (which include base_price)
      const servicesData = services.filter(s => serviceIds.includes(s.id));
      setServicesWithPrices(servicesData);
      setShowBillingModal(true);
    } catch (err) {
      console.error('Error fetching services for billing:', err);
      // Continue without fetching - use available data
      setServicesWithPrices(services);
      setShowBillingModal(true);
    }
  };

  // Create job with billing data
  const createJobWithBilling = async (billingData) => {
    try {
      setLoading(true);

      const stages = [];
      const assignedStaffIds = new Set();

      // Helper function to add staff IDs from either individual staff or group members
      const addStaffIdsFromAssignment = (staffIdRaw) => {
        if (!staffIdRaw) return;
        const str = String(staffIdRaw);

        if (str.startsWith('group_')) {
          const groupId = str.replace('group_', '');
          const group = groups.find(g => String(g.id) === groupId);
          if (group && group.memberIds && Array.isArray(group.memberIds)) {
            group.memberIds.forEach(memberId => {
              const numericId = typeof memberId === 'string' ? parseInt(memberId) : memberId;
              if (Number.isFinite(numericId) && !isStaffIdInactive(staffList, numericId)) {
                assignedStaffIds.add(numericId);
              }
            });
          }
        } else {
          const num = Number(str);
          if (Number.isFinite(num) && !isStaffIdInactive(staffList, num)) {
            assignedStaffIds.add(num);
          }
        }
      };

      // Add pre-job steps
      jobForm.preJobSteps.forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({ name: step.name, status: "Waiting", staffId: staffIdRaw, stageType: "pre_job" });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      // Driver: parking → workshop (between pre-job and work)
      (jobForm.driverToWorkshopSteps || []).forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({
          name: step.name,
          status: "Waiting",
          staffId: staffIdRaw,
          stageType: step.stageType || "driver_to_workshop",
        });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      // Add service work steps
      jobForm.selectedServices.forEach((svc) =>
        svc.stepsAssigned.forEach((step, stepIdx) => {
          const staffIdRaw = step.staffId || null;
          stages.push({
            name: `${svc.name} — ${step.name}`,
            status: "Waiting",
            staffId: staffIdRaw,
            stageType: "service",
            serviceId: svc.id,
            stepIndex: stepIdx,
            expertiseId: step.expertiseId || step.expertise_id || null,
          });
          addStaffIdsFromAssignment(staffIdRaw);
        })
      );

      // Driver: workshop → parking (between work and post-job)
      (jobForm.driverToParkingSteps || []).forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({
          name: step.name,
          status: "Waiting",
          staffId: staffIdRaw,
          stageType: step.stageType || "driver_to_parking",
        });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      // Add recheck steps
      jobForm.recheckSteps.forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({ name: step.name, status: "Waiting", staffId: staffIdRaw, stageType: "recheck" });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      // Add reimage steps
      jobForm.reimageSteps.forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({ name: step.name, status: "Waiting", staffId: staffIdRaw, stageType: "reimage" });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      if (!stages.length) stages.push({ name: "Check-in", status: "Waiting", staffId: null });

      const formattedMobile = selectedCustomer.phone ?
        `${countryCodes[selectedCustomer.phoneFormat || companyPhoneCountry] || companyDialCode}${selectedCustomer.phone}` :
        selectedCustomer.phone;

      const vehicleModel = selectedVehicle.model || '';
      const vehiclePlate = selectedVehicle.plate || '';
      const vehicleYear = selectedVehicle.year || 'N/A';
      const formattedVehicle = `${vehicleModel} (${vehiclePlate} - ${vehicleYear})`.trim();

      const serviceIds = jobForm.selectedServices.map((s) => {
        const id = s.id;
        if (typeof id === 'string' && id.startsWith('"') && id.endsWith('"')) {
          return id.slice(1, -1);
        }
        return String(id);
      });

      const payload = {
        customer_name: selectedCustomer.name,
        customer_mobile: formattedMobile,
        vehicle: formattedVehicle,
        bay_id: jobForm.bay || null,
        pre_inspection: jobForm.preInspectionNotes || "",
        services: serviceIds,
        stages,
        assigned_staff_ids: Array.from(assignedStaffIds),
        vehicle_id: selectedVehicle.id,
        customer_id: selectedCustomer.id,
        location_id: jobForm.location_id || null,
        is_reimage: isReimage || false,
        parent_job_id: isReimage && selectedPreviousJob ? selectedPreviousJob.id : null,
        reimage_description: isReimage && reimageDescription ? reimageDescription : null,
        priority: customerForm.tag === "high" ? "high" : "normal",
        ...jobOptionalFieldsForApi(jobForm),
        ...requestedDeliveryForApi(jobForm)
      };

      const createResp = await jobBillingAPI.createWithJob({
        job_data: payload,
        location_id: jobForm.location_id,
        customer_id: selectedCustomer.id,
        billing_data: billingData,
      });

      // Build data for the printable Service Job Card (no pricing).
      // Expand groups into their member names, dedupe, and drop unassigned.
      const cardTechnicians = (() => {
        const names = new Set();
        const addName = (n) => {
          const clean = (n || "").trim();
          if (clean && clean !== "Unassigned") names.add(clean);
        };
        const collect = (steps) =>
          (steps || []).forEach((st) => {
            const str = String(st.staffId || "");
            if (str.startsWith("group_")) {
              getGroupMemberNames(st.staffId).forEach(addName);
            } else {
              addName(getStaffOrGroupName(st.staffId));
            }
          });
        collect(jobForm.preJobSteps);
        jobForm.selectedServices.forEach((svc) => collect(svc.stepsAssigned));
        collect(jobForm.recheckSteps);
        return Array.from(names);
      })();

      // Avoid double dial-code if phone already includes a +prefix
      const cardPhone = (() => {
        const raw = String(selectedCustomer.phone || "").trim();
        if (!raw) return "";
        if (raw.startsWith("+")) return raw;
        const dial = countryCodes[selectedCustomer.phoneFormat || companyPhoneCountry] || companyDialCode;
        if (raw.startsWith(dial.replace("+", ""))) return `+${raw}`;
        return `${dial}${raw}`;
      })();

      // Use the job's own location (as saved on the created job / selected in the
      // job details), not the logged-in user's location.
      const jobLocationId =
        createResp?.job?.location_id ?? jobForm.location_id ?? null;
      const jobLocation =
        locations.find((l) => String(l.id) === String(jobLocationId)) || null;

      setJobCardData({
        jobId: createResp?.job?.id || null,
        customerEmail: selectedCustomer.email || null,
        customer: {
          name: selectedCustomer.name || "",
          phone: cardPhone,
        },
        vehicle: {
          make: selectedVehicle.vehicle_type || "",
          model: selectedVehicle.model || "",
          year: selectedVehicle.year || "",
          plate: selectedVehicle.plate || "",
        },
        technician: cardTechnicians,
        jobDate: new Date().toLocaleDateString(),
        locationName: jobLocation?.name || jobLocation?.branch_code || "",
        jobNumber:
          createResp?.job?.job_id ||
          createResp?.job?.job_code ||
          createResp?.job?.human_code ||
          "",
        status: createResp?.job?.status || "not_started",
        services: jobForm.selectedServices.map((s) => s.name),
        skus: Array.isArray(billingData?.sku_items)
          ? billingData.sku_items.map((it) => ({
              code: it.sku_code || "",
              name: it.sku_name || "",
              qty: it.qty != null ? it.qty : null,
            }))
          : [],
        additionalNotes: jobForm.additional_notes || "",
      });

      setShowBillingModal(false);
      setAppliedOffersInThisJob([]);
      showSuccess("Success", "Job created with billing successfully!");
      setShowJobCard(true);
    } catch (err) {
      console.error('Error creating job:', err);
      console.error('Error response:', err.response);
      console.error('Error data:', err.response?.data);
      console.error('Error message:', err.message);
      showError(
        "Creation Failed",
        err.response?.data?.message || err.response?.data?.error || err.message || 'Failed to create job with billing'
      );
    } finally {
      setLoading(false);
    }
  };

  // Close the job card, refresh the jobs list and dismiss the form
  const handleJobCardClose = () => {
    setShowJobCard(false);
    setJobCardData(null);
    onJobCreated && onJobCreated();
    onClose && onClose();
  };

  // Staff assignment handlers
  const setServiceStepStaff = (serviceIdx, stepIdx, staffId) => {
    setJobForm(prev => {
      const service = prev.selectedServices[serviceIdx];
      if (!service) return prev;
      const sourceStep = service.stepsAssigned[stepIdx];
      const assignmentMode = sourceStep?.assignmentMode || "staff";
      const updatedServices = prev.selectedServices.map((s, idx) => {
        if (idx !== serviceIdx) return s;
        return {
          ...s,
          stepsAssigned: propagateServiceStepsFromFirstStep(
            s.stepsAssigned,
            stepIdx,
            staffId,
            assignmentMode
          ),
        };
      });
      return { ...prev, selectedServices: updatedServices };
    });
  };

  const setPreJobStepStaff = (stepIdx, staffId) => {
    setJobForm(prev => {
      const sourceStep = prev.preJobSteps[stepIdx];
      const assignmentMode = sourceStep?.assignmentMode || "staff";

      if (stepIdx === 0 && !assignPrePostToCreator && staffId) {
        const propagated = propagatePrePostFromFirstPreJobStep(
          prev.preJobSteps,
          prev.recheckSteps,
          0,
          staffId,
          assignmentMode
        );
        return {
          ...prev,
          preJobSteps: propagated.preJobSteps,
          recheckSteps: propagated.recheckSteps,
        };
      }

      const updated = [...prev.preJobSteps];
      updated[stepIdx] = { ...updated[stepIdx], staffId, assignmentMode };
      return { ...prev, preJobSteps: updated };
    });
  };

  const handleAssignPrePostToCreatorChange = (checked) => {
    setAssignPrePostToCreator(checked);
    if (!checked) return;
    setJobForm(prev => {
      const next = assignPrePostStepsToCreator(
        prev.preJobSteps,
        prev.recheckSteps,
        creatorStaffId
      );
      return { ...prev, preJobSteps: next.preJobSteps, recheckSteps: next.recheckSteps };
    });
  };

  const setRecheckStepStaff = (stepIdx, staffId) => {
    setJobForm(prev => {
      const updated = [...prev.recheckSteps];
      updated[stepIdx].staffId = staffId;
      return { ...prev, recheckSteps: updated };
    });
  };

  const setReimageStepStaff = (stepIdx, staffId) => {
    setJobForm(prev => {
      const updated = [...prev.reimageSteps];
      updated[stepIdx].staffId = staffId;
      return { ...prev, reimageSteps: updated };
    });
  };

  const toggleServiceStepAssignmentMode = (serviceIdx, stepIdx, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setJobForm(prev => {
      const service = prev.selectedServices[serviceIdx];
      if (!service || !service.stepsAssigned[stepIdx]) return prev;

      const currentMode = service.stepsAssigned[stepIdx].assignmentMode || "staff";
      const newMode = currentMode === "staff" ? "group" : "staff";

      const updatedServices = prev.selectedServices.map((s, idx) => {
        if (idx !== serviceIdx) return s;

        return {
          ...s,
          stepsAssigned: s.stepsAssigned.map((st, i) => {
            if (i !== stepIdx) return st;
            return {
              ...st,
              assignmentMode: newMode,
              staffId: null  // Clear selection when switching modes
            };
          })
        };
      });

      return {
        ...prev,
        selectedServices: updatedServices
      };
    });
  };

  const togglePreJobStepAssignmentMode = (stepIdx, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setJobForm(prev => {
      const currentMode = prev.preJobSteps[stepIdx].assignmentMode;
      const newMode = currentMode === "staff" ? "group" : "staff";

      return {
        ...prev,
        preJobSteps: prev.preJobSteps.map((st, i) =>
          i === stepIdx
            ? { ...st, assignmentMode: newMode, staffId: null }
            : st
        )
      };
    });
  };

  const toggleRecheckStepAssignmentMode = (stepIdx, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setJobForm(prev => {
      const currentMode = prev.recheckSteps[stepIdx].assignmentMode;
      const newMode = currentMode === "staff" ? "group" : "staff";

      return {
        ...prev,
        recheckSteps: prev.recheckSteps.map((st, i) =>
          i === stepIdx
            ? { ...st, assignmentMode: newMode, staffId: null }
            : st
        )
      };
    });
  };

  const toggleReimageStepAssignmentMode = (stepIdx, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setJobForm(prev => {
      const currentMode = prev.reimageSteps[stepIdx].assignmentMode;
      const newMode = currentMode === "staff" ? "group" : "staff";

      return {
        ...prev,
        reimageSteps: prev.reimageSteps.map((st, i) =>
          i === stepIdx
            ? { ...st, assignmentMode: newMode, staffId: null }
            : st
        )
      };
    });
  };

  function getAvailableStaffForStep(expertiseId, filterByTier = false, stepKind = "work") {
    const locationScopedStaff = filterStaffListByJobLocation(
      staffList,
      jobForm.location_id,
      locationAssignedStaffIds
    );
    const locationFreeStaff = locationScopedStaff.filter((s) => !busyStaffIds.has(s.id));
    const locationBusyStaff = locationScopedStaff.filter((s) => busyStaffIds.has(s.id));

    const tierAssignable =
      filterByTier && stepKind === "reimage"
        ? isReimageStepAssignableStaff
        : filterByTier
          ? isPreJobStepAssignableStaff
          : isJobStepAssignableStaff;

    let filteredFreeStaff = filterStaffForJobAssignment(
      locationFreeStaff.filter((s) => tierAssignable(s))
    );
    let filteredBusyStaff = filterStaffForJobAssignment(
      locationBusyStaff.filter((s) => tierAssignable(s))
    );

    // If no expertise required, return tier-filtered staff
    if (!expertiseId) {
      return { freeStaff: filteredFreeStaff, busyStaff: filteredBusyStaff };
    }

    // Filter staff by expertise - handle both string and number comparison
    const freeStaffWithExpertise = filteredFreeStaff.filter((staff) => {
      if (!staff.expertise_tags || !Array.isArray(staff.expertise_tags)) return false;
      // Check if expertise_tags contains the expertiseId (handle both string and number)
      return staff.expertise_tags.some(tag => {
        const tagStr = String(tag).trim();
        const expertiseStr = String(expertiseId).trim();
        return tagStr === expertiseStr;
      });
    });

    const busyStaffWithExpertise = filteredBusyStaff.filter((staff) => {
      if (!staff.expertise_tags || !Array.isArray(staff.expertise_tags)) return false;
      // Check if expertise_tags contains the expertiseId (handle both string and number)
      return staff.expertise_tags.some(tag => {
        const tagStr = String(tag).trim();
        const expertiseStr = String(expertiseId).trim();
        return tagStr === expertiseStr;
      });
    });

    return {
      freeStaff: freeStaffWithExpertise,
      busyStaff: busyStaffWithExpertise
    };
  }

  function getGroupsForStep(expertiseId, filterByTier = false, stepKind = "work") {
    const locationGroups = filterGroupsByJobLocation(
      groups,
      staffList,
      jobForm.location_id,
      locationAssignedStaffIds
    );
    let filteredGroups =
      filterByTier && stepKind === "reimage"
        ? locationGroups.filter((g) => isReimageStepAssignableGroup(g, staffList))
        : filterByTier
          ? locationGroups.filter((g) => isPreJobStepAssignableGroup(g, staffList))
          : locationGroups.filter((g) => isJobStepAssignableGroup(g));

    // If no expertise required, return tier-filtered groups
    if (!expertiseId) {
      return filteredGroups;
    }

    // Filter groups by expertise - handle both camelCase and snake_case, string and number comparison
    return filteredGroups.filter(group => {
      // Check both expertiseId (camelCase) and expertise_id (snake_case) from backend
      const groupExpertiseId = group.expertiseId || group.expertise_id;
      if (!groupExpertiseId) return false;

      const groupExpertiseStr = String(groupExpertiseId).trim();
      const requiredExpertiseStr = String(expertiseId).trim();
      return groupExpertiseStr === requiredExpertiseStr;
    });
  }

  return (
    <div style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0, 0, 0, 0.5)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 1000,
      padding: "12px"
    }}>
      <div style={{
        background: theme.background,
        borderRadius: "8px",
        width: "100%",
        maxWidth: "960px",
        maxHeight: "90vh",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column"
      }}>
        <ModalHeader
          variant="gradient"
          gradient={theme.primary}
          onBack={onClose}
          icon={<FiTool size={16} />}
          title="Add New Job"
          containerStyle={{ borderBottom: `1px solid ${theme.border}`, padding: "12px 16px" }}
        />

        {/* Main Content */}
        <div style={{
          flex: 1,
          overflow: "auto",
          padding: "16px",
          ...(isMobile ? {} : {
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "16px"
          })
        }}>
          {/* LEFT COLUMN - Vehicle & Customer */}
          <div>
            <h3 style={{
              margin: "0 0 12px 0",
              fontSize: "14px",
              fontWeight: "700",
              color: theme.textPrimary,
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }}>
              <FiTruck size={14} /> Vehicle & Customer
            </h3>

            {/* Vehicle Search */}
            <div style={{ marginBottom: "12px" }}>
              <label style={{
                display: "block",
                fontSize: "12px",
                fontWeight: "600",
                color: theme.textSecondary,
                marginBottom: "4px"
              }}>
                Search customer or vehicle
              </label>
              <div style={{ position: "relative" }}>
                <FiSearch style={{
                  position: "absolute",
                  left: "10px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: theme.textSecondary,
                  fontSize: "14px"
                }} />
                <input
                  type="text"
                  value={vehicleSearch}
                  onChange={handleVehicleSearch}
                  placeholder="Name, email, phone, plate, or model..."
                  style={{
                    width: "100%",
                    height: "36px",
                    padding: "6px 10px 6px 32px",
                    border: `1px solid ${theme.border}`,
                    borderRadius: "6px",
                    fontSize: "12px",
                    boxSizing: "border-box",
                    background: theme.surface,
                    outline: "none"
                  }}
                  onFocus={(e) => e.target.style.borderColor = theme.primary}
                  onBlur={(e) => e.target.style.borderColor = theme.border}
                />

                {/* Search Results Dropdown */}
                {showVehicleResults && vehicleResults.length > 0 && (
                  <div style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    background: theme.background,
                    border: `1px solid ${theme.border}`,
                    borderRadius: "6px",
                    marginTop: "4px",
                    maxHeight: "160px",
                    overflowY: "auto",
                    zIndex: 10
                  }}>
                    {vehicleResults.map((vehicle) => (
                      <div
                        key={vehicle.id}
                        onClick={() => selectVehicle(vehicle)}
                        style={{
                          padding: "10px",
                          cursor: "pointer",
                          borderBottom: `1px solid ${theme.border}`,
                          fontSize: "12px"
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.background = theme.surface}
                        onMouseLeave={(e) => e.currentTarget.style.background = theme.background}
                      >
                        <div style={{ fontWeight: "600" }}>
                          {vehicle.customers?.name
                            ? `${vehicle.customers.name} · ${vehicle.plate}`
                            : vehicle.plate}
                        </div>
                        <div style={{ color: theme.textSecondary }}>
                          {vehicle.model} ({vehicle.year || "N/A"})
                          {vehicle.customers?.phone || vehicle.customers?.email
                            ? ` · ${[vehicle.customers.phone, vehicle.customers.email].filter(Boolean).join(" · ")}`
                            : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* New Customer Button / Cancel Button */}
            {!selectedVehicle && (
              <button
                type="button"
                onClick={() => {
                  if (showNewCustomerForm || showNewVehicleForm) {
                    // Close the form
                    setShowNewCustomerForm(false);
                    setShowNewVehicleForm(false);
                    // Reset form fields
                    setCustomerForm(emptyCustomerForm());
                    setVehicleForm({ vehicle_type: "", model: "", year: "", plate: "", vin: "", color: "", odometer: "" });
                  } else {
                    // Open the form
                    setShowNewCustomerForm(true);
                    setShowNewVehicleForm(true);
                  }
                }}
                style={{
                  width: "100%",
                  height: "36px",
                  padding: "0 12px",
                  background: (showNewCustomerForm || showNewVehicleForm) ? theme.error : theme.primary,
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: "600",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  marginBottom: "12px"
                }}
                onMouseEnter={(e) => {
                  if (showNewCustomerForm || showNewVehicleForm) {
                    e.target.style.background = "#E53E3E";
                  } else {
                    e.target.style.background = theme.primaryHover;
                  }
                }}
                onMouseLeave={(e) => {
                  if (showNewCustomerForm || showNewVehicleForm) {
                    e.target.style.background = theme.error;
                  } else {
                    e.target.style.background = theme.primary;
                  }
                }}
              >
                {(showNewCustomerForm || showNewVehicleForm) ? (
                  <>
                    <FiX size={14} /> Cancel
                  </>
                ) : (
                  <>
                    <FiPlus size={14} /> New Customer & Vehicle
                  </>
                )}
              </button>
            )}

            {/* New Customer & Vehicle Form */}
            {(showNewCustomerForm || showNewVehicleForm) && (
              <div style={{
                background: theme.surface,
                padding: "12px",
                borderRadius: "6px",
                marginBottom: "12px",
                border: `1px solid ${theme.border}`
              }}>
                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: theme.textPrimary
                }}>
                  New Customer Information
                </h4>
                <div style={{ display: "grid", gap: "6px", marginBottom: "12px" }}>
                  <select
                    value={customerForm.location_id}
                    onChange={(e) => {
                      const locationId = e.target.value;
                      const selectedLoc = locations.find(
                        (l) => String(l.id) === String(locationId)
                      );
                      const phoneFormat = locationId
                        ? resolveCountryCodeFromLocation(
                            selectedLoc?.country,
                            companyPhoneCountry
                          )
                        : companyPhoneCountry;
                      setCustomerForm((prev) => ({
                        ...prev,
                        location_id: locationId,
                        ...(prev.phone ? {} : { phoneFormat }),
                      }));
                    }}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                    required
                  >
                    <option value="">Select Location *</option>
                    {locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Customer Name *"
                    value={customerForm.name}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^a-zA-Z\s'-]/g, '').slice(0, 50);
                      setCustomerForm(prev => ({ ...prev, name: value }));
                    }}
                    maxLength={50}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                    required
                  />
                  <PhoneInput
                    key={`new-customer-phone-${customerForm.phoneFormat}`}
                    value={
                      customerForm.phone
                        ? `${countryCodes[customerForm.phoneFormat] || ""}${customerForm.phone}`
                        : ""
                    }
                    onChange={(fullPhone, { countryCode, localNumber }) => {
                      setCustomerForm(prev => ({ ...prev, phone: localNumber, phoneFormat: countryCode }));
                    }}
                    defaultCountry={customerForm.phoneFormat || companyPhoneCountry}
                  />
                  <input
                    type="email"
                    placeholder="Email"
                    value={customerForm.email}
                    onChange={(e) => setCustomerForm(prev => ({ ...prev, email: e.target.value }))}
                    maxLength={100}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                  />
                  <textarea
                    placeholder="Address"
                    value={customerForm.address}
                    onChange={(e) => setCustomerForm(prev => ({ ...prev, address: e.target.value }))}
                    rows={2}
                    maxLength={200}
                    style={{
                      minHeight: "60px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none",
                      resize: "vertical",
                      fontFamily: "inherit"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                  />
                  <select
                    value={customerForm.behaviour}
                    onChange={(e) => setCustomerForm(prev => ({ ...prev, behaviour: e.target.value }))}
                    style={{
                      padding: "0.5rem",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "0.75rem",
                      backgroundColor: "white"
                    }}
                  >
                    <BehaviourSelectOptions placeholder="Select Behavior" />
                  </select>
                  <div>
                    <label style={{ display: "block", fontSize: "0.7rem", fontWeight: "600", marginBottom: "0.5rem", color: "#374151" }}>
                      Priority
                    </label>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontSize: "0.7rem", color: customerForm.tag === "normal" ? "#10b981" : "#94a3b8", fontWeight: customerForm.tag === "normal" ? "600" : "400" }}>
                        Normal
                      </span>
                      <button
                        type="button"
                        onClick={() => setCustomerForm(prev => ({ ...prev, tag: prev.tag === "normal" ? "high" : "normal" }))}
                        style={{
                          width: "50px",
                          height: "26px",
                          borderRadius: "13px",
                          border: "none",
                          background: customerForm.tag === "high" ? "#ef4444" : "#d1d5db",
                          position: "relative",
                          cursor: "pointer",
                          transition: "background-color 0.3s ease",
                          padding: 0
                        }}
                      >
                        <div style={{
                          width: "22px",
                          height: "22px",
                          borderRadius: "50%",
                          background: "white",
                          position: "absolute",
                          top: "2px",
                          left: customerForm.tag === "high" ? "26px" : "2px",
                          transition: "left 0.3s ease",
                          boxShadow: "0 2px 4px rgba(0,0,0,0.2)"
                        }} />
                      </button>
                      <span style={{ fontSize: "0.7rem", color: customerForm.tag === "high" ? "#ef4444" : "#94a3b8", fontWeight: customerForm.tag === "high" ? "600" : "400" }}>
                        High
                      </span>
                    </div>
                  </div>
                </div>

                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: theme.textPrimary
                }}>
                  Vehicle Information
                </h4>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr",
                  gap: "6px"
                }}>
                  <div style={{ gridColumn: isMobile ? "1" : "1 / -1" }}>
                    <VehicleTypeSelect
                      required
                      value={vehicleForm.vehicle_type}
                      onChange={(vehicle_type) => setVehicleForm((prev) => ({ ...prev, vehicle_type }))}
                      labelStyle={{ fontSize: "12px", fontWeight: "600", color: theme.textPrimary, marginBottom: "4px" }}
                      selectStyle={{
                        height: "36px",
                        padding: "6px 10px",
                        border: `1px solid ${theme.border}`,
                        borderRadius: "6px",
                        fontSize: "12px",
                        background: theme.background,
                      }}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Model *"
                    value={vehicleForm.model}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 50);
                      setVehicleForm(prev => ({ ...prev, model: value }));
                    }}
                    maxLength={50}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Plate *"
                    value={vehicleForm.plate}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^a-zA-Z0-9\s-]/g, '').toUpperCase().slice(0, 20);
                      setVehicleForm(prev => ({ ...prev, plate: value }));
                    }}
                    maxLength={20}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                    required
                  />
                  <input
                    type="number"
                    placeholder="Year"
                    value={vehicleForm.year}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, '').slice(0, 4);
                      // Allow partial input while typing (1-3 digits) or valid 4-digit year
                      if (value === '' || value.length < 4 || (parseInt(value) >= 1900 && parseInt(value) <= new Date().getFullYear() + 1)) {
                        setVehicleForm(prev => ({ ...prev, year: value }));
                      }
                    }}
                    onBlur={(e) => {
                      const value = e.target.value;
                      const numValue = parseInt(value);
                      const currentYear = new Date().getFullYear();
                      // Validate on blur - if invalid, clear or set to valid range
                      if (value && (numValue < 1900 || numValue > currentYear + 1)) {
                        if (numValue < 1900) {
                          setVehicleForm(prev => ({ ...prev, year: '1900' }));
                        } else if (numValue > currentYear + 1) {
                          setVehicleForm(prev => ({ ...prev, year: String(currentYear + 1) }));
                        }
                      }
                      e.target.style.borderColor = theme.border;
                    }}
                    min="1900"
                    max={new Date().getFullYear() + 1}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                  />
                  <input
                    type="text"
                    placeholder="Color"
                    value={vehicleForm.color}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^a-zA-Z\s]/g, '').slice(0, 20);
                      setVehicleForm(prev => ({ ...prev, color: value }));
                    }}
                    maxLength={20}
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                  />
                  <input
                    type="text"
                    placeholder="VIN (17 characters)"
                    value={vehicleForm.vin}
                    onChange={(e) => {
                      const value = e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 17);
                      setVehicleForm(prev => ({ ...prev, vin: value }));
                    }}
                    maxLength={17}
                    pattern="[A-Z0-9]{17}"
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                  />
                  <input
                    type="number"
                    placeholder="Odometer (km)"
                    value={vehicleForm.odometer}
                    onChange={(e) => {
                      const value = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setVehicleForm(prev => ({ ...prev, odometer: value }));
                    }}
                    min="0"
                    max="9999999999"
                    style={{
                      height: "36px",
                      padding: "6px 10px",
                      border: `1px solid ${theme.border}`,
                      borderRadius: "6px",
                      fontSize: "12px",
                      background: theme.background,
                      outline: "none"
                    }}
                    onFocus={(e) => e.target.style.borderColor = theme.primary}
                    onBlur={(e) => e.target.style.borderColor = theme.border}
                  />
                </div>

                <button
                  type="button"
                  onClick={createCustomerAndVehicle}
                  style={{
                    width: "100%",
                    height: "36px",
                    padding: "0 12px",
                    background: theme.primary,
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: "600",
                    cursor: "pointer",
                    marginTop: "12px"
                  }}
                  onMouseEnter={(e) => e.target.style.background = theme.primaryHover}
                  onMouseLeave={(e) => e.target.style.background = theme.primary}
                >
                  Create Customer & Vehicle
                </button>
              </div>
            )}

            {/* Selected Vehicle Details */}
            {selectedVehicle && selectedCustomer && (
              <div style={{
                background: theme.selected,
                border: `2px solid ${theme.primary}`,
                borderRadius: "6px",
                padding: "12px"
              }}>
                <h4 style={{
                  margin: "0 0 8px 0",
                  fontSize: "12px",
                  fontWeight: "700",
                  color: theme.textPrimary,
                  display: "flex",
                  alignItems: "center",
                  gap: "6px"
                }}>
                  <FiUser size={12} /> Selected Vehicle & Customer
                </h4>
                <div style={{ fontSize: "11px", lineHeight: "1.5" }}>
                  <div style={{ fontWeight: "700", marginBottom: "6px", fontSize: "11px" }}>Customer</div>
                  <div><strong>Name:</strong> {selectedCustomer.name}</div>
                  <div><strong>Phone:</strong> {selectedCustomer.phone || selectedCustomer.mobile}</div>
                  {selectedCustomer.email && <div><strong>Email:</strong> {selectedCustomer.email}</div>}
                  {selectedCustomer.address && <div><strong>Address:</strong> {selectedCustomer.address}</div>}

                  <div style={{
                    marginTop: "8px",
                    paddingTop: "8px",
                    borderTop: `1px solid ${theme.primary}30`,
                    fontWeight: "700",
                    fontSize: "11px"
                  }}>
                    Vehicle
                  </div>
                  <div><strong>Model:</strong> {selectedVehicle.model}</div>
                  <div><strong>Plate:</strong> {selectedVehicle.plate}</div>
                  <div><strong>Year:</strong> {selectedVehicle.year || 'N/A'}</div>
                  {selectedVehicle.color && <div><strong>Color:</strong> {selectedVehicle.color}</div>}
                  {selectedVehicle.vin && <div><strong>VIN:</strong> {selectedVehicle.vin}</div>}
                  {selectedVehicle.odometer && <div><strong>Odometer:</strong> {selectedVehicle.odometer} km</div>}
                </div>
              </div>
            )}

            {selectedCustomer &&
              selectedVehicle &&
              (selectedCustomer.phone || selectedCustomer.mobile) &&
              !selectedVehicle?.id && (
                <div style={{ marginTop: 12 }}>
                  <CrmLeadMatchBanner
                    lead={crmLeadMatch}
                    loading={crmLeadMatchLoading}
                    theme={{
                      border: "#F59E0B",
                      background: "#FFFBEB",
                      text: "#92400E",
                      textSecondary: theme.textSecondary,
                    }}
                  />
                </div>
              )}

            {/* Reimage Section */}
            {selectedVehicle && selectedVehicle.id && (
              <div style={{
                background: theme.surface,
                borderRadius: "6px",
                padding: "12px",
                border: `1px solid ${theme.border}`,
                marginTop: "12px"
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
                  <input
                    type="checkbox"
                    id="reimageCheckbox"
                    checked={isReimage}
                    onChange={async (e) => {
                      const checked = e.target.checked;
                      setIsReimage(checked);
                      if (checked && selectedVehicle.id) {
                        setLoadingPreviousJobs(true);
                        try {
                          const response = await axios.get(
                            `${API_URL}/jobs/vehicle/${selectedVehicle.id}/previous`,
                            { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } }
                          );
                          setPreviousJobs(response.data.jobs || []);
                        } catch (err) {
                          console.error('Error fetching previous jobs:', err);
                          setPreviousJobs([]);
                        } finally {
                          setLoadingPreviousJobs(false);
                        }
                      } else {
                        setPreviousJobs([]);
                        setSelectedPreviousJob(null);
                        setReimageDescription("");
                      }
                    }}
                    style={{ cursor: "pointer" }}
                  />
                  <label htmlFor="reimageCheckbox" style={{ fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                    🔄 Reimage
                  </label>
                </div>

                <CrmLeadMatchBanner
                  lead={crmLeadMatch}
                  loading={crmLeadMatchLoading}
                  theme={{
                    border: "#F59E0B",
                    background: "#FFFBEB",
                    text: "#92400E",
                    textSecondary: theme.textSecondary,
                  }}
                />

                {isReimage && (
                  <div style={{
                    marginTop: 14,
                    paddingTop: 14,
                    borderTop: `1px solid ${theme.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 12
                  }}>
                    {loadingPreviousJobs ? (
                      <CrmSkeleton name="direct-job-form-prev-jobs-inline" loading layout="direct-job-form-prev-jobs-inline">
                        <div style={{ minHeight: 72, width: "100%" }} />
                      </CrmSkeleton>
                    ) : previousJobs.length > 0 ? (
                      <>
                        <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 4, color: theme.textPrimary }}>
                          Select previous job
                        </label>
                        <select
                          value={selectedPreviousJob?.id || ""}
                          onChange={(e) => {
                            const jobId = e.target.value;
                            const job = previousJobs.find(j => j.id === parseInt(jobId));
                            if (job) {
                              setSelectedPreviousJob(job);
                              // Auto-fill form with previous job data
                              // Map job services to full service objects with steps from service definitions
                              const jobStages = job.stages || [];

                              const mappedServices = (job.services || []).map(svc => {
                                // svc might be just an ID string, or an object with id property
                                const svcId = typeof svc === 'object' ? svc.id : svc;
                                const serviceObj = services.find(s =>
                                  String(s.id) === String(svcId) || s.name === svc.name
                                );

                                if (serviceObj) {
                                  // Use steps from the service definition
                                  const serviceSteps = normalizeSteps(serviceObj.default_steps || serviceObj.steps);
                                  const stepsAssigned = serviceSteps.map(step => {
                                    const expertiseId = step.expertise_id || null;

                                    // Try to find the original staff assignment from job stages
                                    // Stage names format: "ServiceName — StepName"
                                    const matchingStage = jobStages.find(stage => {
                                      const stageName = stage.name || '';
                                      // Check if stage name contains the service name and step name
                                      return stageName.includes(serviceObj.name) && stageName.includes(step.name);
                                    });

                                    if (matchingStage && matchingStage.staffId) {
                                      // Use the original staff assignment
                                      const staffIdStr = String(matchingStage.staffId);
                                      const isGroup = staffIdStr.startsWith('group_');
                                      return {
                                        name: step.name,
                                        staffId: matchingStage.staffId,
                                        assignmentMode: isGroup ? "group" : "staff",
                                        expertiseId: expertiseId
                                      };
                                    } else {
                                      // No original assignment, use default
                                      return {
                                        name: step.name,
                                        staffId: null,
                                        assignmentMode: "staff",
                                        expertiseId: expertiseId
                                      };
                                    }
                                  });

                                  return {
                                    id: serviceObj.id,
                                    name: serviceObj.name,
                                    stepsAssigned: stepsAssigned
                                  };
                                }
                                return null;
                              }).filter(Boolean);

                              setJobForm(prev => ({
                                ...prev,
                                bay: job.bay_id || "",
                                location_id: job.location_id || "",
                                preInspectionNotes: job.pre_inspection || "",
                                selectedServices: mappedServices,
                                preJobSteps: job.stages?.filter(s => classifyJobStageBucket(s) === 'pre_job').map(s => ({
                                  name: s.name,
                                  staffId: s.staffId || null,
                                  assignmentMode: s.staffId && String(s.staffId).startsWith('group_') ? "group" : "staff",
                                  expertiseId: null
                                })) || JSON.parse(JSON.stringify(DEFAULT_PRE_JOB_STEPS)),
                                recheckSteps: job.stages?.filter(s => classifyJobStageBucket(s) === 'recheck').map(s => ({
                                  name: s.name,
                                  staffId: s.staffId || null,
                                  assignmentMode: s.staffId && String(s.staffId).startsWith('group_') ? "group" : "staff",
                                  expertiseId: null
                                })) || JSON.parse(JSON.stringify(DEFAULT_RECHECK_STEPS)),
                                reimageSteps: job.stages?.filter(s => classifyJobStageBucket(s) === 'reimage').map(s => ({
                                  name: s.name,
                                  staffId: s.staffId || null,
                                  assignmentMode: s.staffId && String(s.staffId).startsWith('group_') ? "group" : "staff",
                                  expertiseId: null
                                })) || JSON.parse(JSON.stringify(DEFAULT_REIMAGE_STEPS))
                              }));
                              // Fetch bays for the location
                              if (job.location_id) {
                                fetchBaysForLocation(job.location_id);
                              }
                            }
                          }}
                          style={{
                            width: "100%",
                            padding: "10px 12px",
                            border: `1px solid ${theme.border}`,
                            borderRadius: 6,
                            fontSize: 12,
                            background: theme.background,
                            boxSizing: "border-box"
                          }}
                        >
                          <option value="">-- Select a previous job --</option>
                          {previousJobs.map(job => (
                            <option key={job.id} value={job.id}>
                              {job.job_code} - {new Date(job.created_at).toLocaleDateString()} ({job.status})
                            </option>
                          ))}
                        </select>

                        <div>
                          <label style={{ fontSize: 11, fontWeight: 600, display: "block", marginBottom: 6, color: theme.textSecondary }}>
                            Staff on previous job
                          </label>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!selectedPreviousJob) return;
                              setLoadingPreviousJobs(true);
                              try {
                                const response = await axios.get(`${API_URL}/jobs/${selectedPreviousJob.id}`);
                                if (response.data && response.data.success) {
                                  setSelectedPreviousJob(response.data.job);
                                  setShowPreviousJobDetails(true);
                                }
                              } catch (error) {
                                console.error("Error fetching full job details:", error);
                                setShowPreviousJobDetails(true);
                              } finally {
                                setLoadingPreviousJobs(false);
                              }
                            }}
                            disabled={!selectedPreviousJob || loadingPreviousJobs}
                            style={{
                              width: "100%",
                              padding: "10px 14px",
                              background: selectedPreviousJob ? `${theme.primary}10` : theme.surface,
                              color: selectedPreviousJob ? theme.primary : theme.textSecondary,
                              border: `1px solid ${selectedPreviousJob ? theme.primary : theme.border}`,
                              borderRadius: 6,
                              cursor: selectedPreviousJob ? "pointer" : "not-allowed",
                              fontSize: 12,
                              fontWeight: 600,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 8,
                              transition: "background 0.2s, border-color 0.2s"
                            }}
                          >
                            {loadingPreviousJobs ? (
                              <CrmSkeleton name="direct-job-form-prev-jobs" loading layout="direct-job-form-prev-jobs">
                                <div style={{ minHeight: 20, width: "100%" }} />
                              </CrmSkeleton>
                            ) : (
                              <>
                                <FiEye size={14} /> View previous job staff allocations
                              </>
                            )}
                          </button>
                        </div>

                        <div>
                          <label style={{ fontSize: 12, fontWeight: 600, display: "block", marginBottom: 6, color: theme.textPrimary }}>
                            Reimage description (optional)
                          </label>
                          <textarea
                            placeholder="Describe what went wrong with the previous job..."
                            value={reimageDescription}
                            onChange={(e) => setReimageDescription(e.target.value)}
                            style={{
                              width: "100%",
                              padding: "10px 12px",
                              border: `1px solid ${theme.border}`,
                              borderRadius: 6,
                              fontSize: 12,
                              minHeight: 72,
                              resize: "vertical",
                              fontFamily: "inherit",
                              boxSizing: "border-box",
                              background: theme.background
                            }}
                          />
                        </div>
                      </>
                    ) : (
                      <div style={{ padding: 12, textAlign: "center", color: theme.textSecondary, fontSize: 12 }}>
                        No previous jobs found for this vehicle.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Customer offers — below Reimage (left column); Use/Cancel only in billing modal */}
            {["tier1", "tier1a", "tier2", "tier3", "tier4"].includes(tier) &&
              selectedCustomer?.id &&
              jobForm.selectedServices.length > 0 && (
                <div
                  style={{
                    background: theme.surface,
                    borderRadius: "8px",
                    padding: "14px",
                    border: `1px solid ${theme.border}`,
                    marginTop: "12px",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "10px",
                      marginBottom: "12px",
                    }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: "8px",
                        background: `${theme.primary}14`,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <FiGift size={18} color={theme.primary} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "13px",
                          fontWeight: 700,
                          color: theme.textPrimary,
                          marginBottom: "2px",
                        }}
                      >
                        Customer offers
                      </div>
                      <div style={{ fontSize: "11px", color: theme.textSecondary, lineHeight: 1.4 }}>
                        Use / Cancel in the <strong>billing</strong> window after <strong>Proceed to Billing</strong>.
                        The wallet updates only when the job is created.
                      </div>
                    </div>
                  </div>

                  <CustomerOffersApplyTable
                    offers={customerOffers}
                    appliedPending={appliedOffersInThisJob}
                    onAppliedPendingChange={setAppliedOffersInThisJob}
                    loading={loadingCustomerOffers}
                    actionsDisabled
                    hideActionColumn
                    tableTheme={{
                      border: theme.border,
                      headerBg: "#F3F4F6",
                      textPrimary: theme.textPrimary,
                      textSecondary: theme.textSecondary,
                      primary: theme.primary,
                      surface: theme.background,
                    }}
                  />
                </div>
              )}

          </div>

          {/* RIGHT COLUMN - Job Details */}
          <div>
            <h3 style={{
              margin: isMobile ? "16px 0 12px 0" : "0 0 12px 0",
              fontSize: "14px",
              fontWeight: "700",
              color: theme.textPrimary,
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }}>
              <FiTool size={14} /> Job Details
            </h3>

            {/* Location and Bay Selection */}
            <div style={{ marginBottom: "12px", display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: "8px" }}>
              <div>
                <label style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: theme.textSecondary,
                  marginBottom: "4px"
                }}>
                  Location *
                </label>
                <select
                  value={jobForm.location_id}
                  onChange={async (e) => {
                    const locationId = e.target.value;
                    setJobForm(prev => ({ ...prev, location_id: locationId, bay: "" })); // Clear bay when location changes
                    await fetchBaysForLocation(locationId);
                  }}
                  disabled={tier === "tier3" && userLocationId && locations.length === 1}
                  style={{
                    width: "100%",
                    height: "36px",
                    padding: "6px 10px",
                    border: `1px solid ${theme.border}`,
                    borderRadius: "6px",
                    fontSize: "12px",
                    boxSizing: "border-box",
                    background: tier === "tier3" && userLocationId && locations.length === 1 ? theme.border : theme.surface,
                    outline: "none",
                    cursor: tier === "tier3" && userLocationId && locations.length === 1 ? "not-allowed" : "pointer",
                    opacity: tier === "tier3" && userLocationId && locations.length === 1 ? 0.6 : 1
                  }}
                  onFocus={(e) => {
                    if (!(tier === "tier3" && userLocationId && locations.length === 1)) {
                      e.target.style.borderColor = theme.primary;
                    }
                  }}
                  onBlur={(e) => e.target.style.borderColor = theme.border}
                >
                  <option value="">Select a location</option>
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: "600",
                  color: theme.textSecondary,
                  marginBottom: "4px"
                }}>
                  Bay
                </label>
                <select
                  value={jobForm.bay}
                  onChange={(e) => setJobForm(prev => ({ ...prev, bay: e.target.value }))}
                  disabled={!jobForm.location_id}
                  style={{
                    width: "100%",
                    height: "36px",
                    padding: "6px 10px",
                    border: `1px solid ${theme.border}`,
                    borderRadius: "6px",
                    fontSize: "12px",
                    boxSizing: "border-box",
                    background: jobForm.location_id ? theme.surface : theme.border,
                    outline: "none",
                    cursor: jobForm.location_id ? "pointer" : "not-allowed",
                    opacity: jobForm.location_id ? 1 : 0.6
                  }}
                  onFocus={(e) => {
                    if (jobForm.location_id) {
                      e.target.style.borderColor = theme.primary;
                    }
                  }}
                  onBlur={(e) => e.target.style.borderColor = theme.border}
                >
                  <option value="">Select a bay (optional)</option>
                  {bays.map((bay) => (
                    <option key={bay.id} value={bay.id}>
                      {bay.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Services Selection */}
            <div style={{ marginBottom: "12px" }}>
              <label style={{
                display: "block",
                fontSize: "12px",
                fontWeight: "600",
                color: theme.textSecondary,
                marginBottom: "6px"
              }}>
                Services * (Select at least one)
              </label>
              <div style={{
                border: `1px solid ${theme.border}`,
                borderRadius: "6px",
                background: theme.surface,
                overflow: "hidden"
              }}>
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 10px",
                  borderBottom: `1px solid ${theme.border}`,
                  background: theme.background
                }}>
                  <FiSearch size={14} color={theme.textSecondary} style={{ flexShrink: 0 }} />
                  <input
                    type="text"
                    value={servicesSearchTerm}
                    onChange={(e) => setServicesSearchTerm(e.target.value)}
                    placeholder="Search services..."
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      fontSize: "12px",
                      background: "transparent",
                      color: theme.textPrimary
                    }}
                  />
                </div>
                <div style={{
                  maxHeight: "220px",
                  overflowY: "auto",
                  padding: "4px"
                }}>
                  {filteredServicesList.length === 0 ? (
                    <div style={{ padding: "12px 10px", fontSize: "11px", color: theme.textSecondary, textAlign: "center" }}>
                      {servicesSearchTerm.trim() ? "No services match your search" : "No services available"}
                    </div>
                  ) : (
                    filteredServicesList.map((service) => {
                      const isSelected = jobForm.selectedServices.some(s => s.id === service.id);
                      return (
                        <label
                          key={service.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            padding: "8px 10px",
                            background: isSelected ? theme.selected : "transparent",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "12px",
                            border: isSelected ? `1px solid ${theme.primary}` : `1px solid transparent`,
                            marginBottom: "2px"
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleServiceToggle(service.id)}
                            style={{
                              marginRight: "8px",
                              accentColor: theme.primary,
                              flexShrink: 0
                            }}
                          />
                          <span style={{ fontWeight: "500", flex: 1 }}>{service.name}</span>
                          {service.category && (
                            <span style={{ color: theme.textSecondary, marginLeft: "8px", fontSize: "10px", flexShrink: 0 }}>
                              {service.category}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Staff Allocation — full width */}
            {jobForm.selectedServices.length > 0 && (
              <div style={{ marginBottom: "12px" }}>
                <button
                  type="button"
                  onClick={() => setShowStaffModal(true)}
                  style={{
                    width: "100%",
                    minHeight: "44px",
                    padding: "10px 14px",
                    background: theme.primary,
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "8px",
                    boxSizing: "border-box",
                  }}
                  onMouseEnter={(e) => (e.target.style.background = theme.primaryHover)}
                  onMouseLeave={(e) => (e.target.style.background = theme.primary)}
                >
                  <FiUsers size={16} /> Staff Allocation ({jobForm.selectedServices.length} service
                  {jobForm.selectedServices.length > 1 ? "s" : ""})
                </button>
              </div>
            )}

            {/* Pre-Inspection Notes */}
            <div style={{ marginBottom: "12px" }}>
              <label style={{
                display: "block",
                fontSize: "12px",
                fontWeight: "600",
                color: theme.textSecondary,
                marginBottom: "4px"
              }}>
                Pre-Inspection Notes
              </label>
              <textarea
                value={jobForm.preInspectionNotes}
                onChange={(e) => setJobForm(prev => ({ ...prev, preInspectionNotes: e.target.value }))}
                placeholder="Add any initial notes about the vehicle condition..."
                rows={3}
                style={{
                  width: "100%",
                  minHeight: "70px",
                  padding: "8px",
                  border: `1px solid ${theme.border}`,
                  borderRadius: "6px",
                  fontSize: "12px",
                  boxSizing: "border-box",
                  fontFamily: "inherit",
                  resize: "vertical",
                  background: theme.surface,
                  outline: "none"
                }}
                onFocus={(e) => e.target.style.borderColor = theme.primary}
                onBlur={(e) => e.target.style.borderColor = theme.border}
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="crm-modal-footer" style={{ padding: "12px 16px", gap: "8px", background: theme.surface }}>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              height: "36px",
              padding: "0 16px",
              border: `1px solid ${theme.border}`,
              borderRadius: "6px",
              background: theme.background,
              color: theme.textSecondary,
              fontSize: "12px",
              fontWeight: "600",
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.5 : 1
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={proceedToBilling}
            disabled={loading || !selectedVehicle || !selectedCustomer || !jobForm.location_id || jobForm.selectedServices.length === 0}
            style={{
              height: "36px",
              padding: "0 16px",
              border: "none",
              borderRadius: "6px",
              background: theme.primary,
              color: "#FFFFFF",
              fontSize: "12px",
              fontWeight: "600",
              cursor: loading || !selectedVehicle ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              opacity: (!selectedVehicle || !selectedCustomer || !jobForm.location_id || jobForm.selectedServices.length === 0) ? 0.5 : 1
            }}
            onMouseEnter={(e) => {
              if (!loading && selectedVehicle && selectedCustomer && jobForm.location_id && jobForm.selectedServices.length > 0) {
                e.target.style.background = theme.primaryHover;
              }
            }}
            onMouseLeave={(e) => {
              if (!loading && selectedVehicle && selectedCustomer && jobForm.location_id && jobForm.selectedServices.length > 0) {
                e.target.style.background = theme.primary;
              }
            }}
          >
            <FiDollarSign size={14} /> {loading ? "Processing..." : "Proceed to Billing"}
          </button>
        </div>
      </div>

      {/* Staff Allocation Modal */}
      {showStaffModal && (
        <StaffAllocationModal
          jobForm={jobForm}
          staffList={filterStaffListByJobLocation(
            staffList,
            jobForm.location_id,
            locationAssignedStaffIds
          )}
          onClose={() => setShowStaffModal(false)}
          setServiceStepStaff={setServiceStepStaff}
          setPreJobStepStaff={setPreJobStepStaff}
          setRecheckStepStaff={setRecheckStepStaff}
          setReimageStepStaff={setReimageStepStaff}
          toggleServiceStepAssignmentMode={toggleServiceStepAssignmentMode}
          togglePreJobStepAssignmentMode={togglePreJobStepAssignmentMode}
          toggleRecheckStepAssignmentMode={toggleRecheckStepAssignmentMode}
          toggleReimageStepAssignmentMode={toggleReimageStepAssignmentMode}
          getAvailableStaffForStep={getAvailableStaffForStep}
          getGroupsForStep={getGroupsForStep}
          assignPrePostToCreator={assignPrePostToCreator}
          onAssignPrePostToCreatorChange={handleAssignPrePostToCreatorChange}
          creatorStaffId={creatorStaffId}
        />
      )}

      {/* Payment/Billing Modal */}
      <PaymentBillingModal
        isOpen={showBillingModal}
        onClose={() => setShowBillingModal(false)}
        onConfirm={createJobWithBilling}
        customer={selectedCustomer}
        vehicle={selectedVehicle}
        services={jobForm.selectedServices}
        servicesWithPrices={servicesWithPrices.length > 0 ? servicesWithPrices : services}
        mode="create"
        tier={tier}
        appliedOffers={appliedOffersInThisJob}
        onAppliedOffersChange={setAppliedOffersInThisJob}
        customerOffersForApply={customerOffers}
        loadingCustomerOffersForApply={loadingCustomerOffers}
        locationId={jobForm.location_id}
        allServices={services}
        onSelectedServicesChange={(updated) =>
          setJobForm((prev) => ({ ...prev, selectedServices: updated }))
        }
        onBuildServiceEntry={buildServiceEntry}
        onOpenStaffAllocation={() => setShowStaffModal(true)}
        jobOptionalFields={{
          tint_percent: jobForm.tint_percent,
          quality_of_tint: jobForm.quality_of_tint,
          additional_notes: jobForm.additional_notes,
        }}
        onJobOptionalFieldsChange={(patch) =>
          setJobForm((prev) => ({ ...prev, ...patch }))
        }
        jobDeliveryFields={{
          requested_delivery_local: jobForm.requested_delivery_local,
          requested_delivery_at: jobForm.requested_delivery_at,
        }}
        onJobDeliveryFieldsChange={(patch) =>
          setJobForm((prev) => ({ ...prev, ...patch }))
        }
      />

      {/* Service Job Card (printable / downloadable + digital signature) */}
      {showJobCard && jobCardData && (
        <ServiceJobCardModal jobCard={jobCardData} onClose={handleJobCardClose} />
      )}

      {/* Previous Job Details Modal */}
      {showPreviousJobDetails && selectedPreviousJob && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.6)",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          zIndex: 2000,
          padding: 16
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: 8,
            padding: 24,
            width: "min(96vw, 1100px)",
            maxWidth: 1100,
            maxHeight: "85vh",
            overflowY: "auto",
            boxShadow: "0 10px 40px rgba(0,0,0,0.25)",
            position: "relative"
          }}>
            <ModalHeader
              variant="bordered"
              onBack={() => setShowPreviousJobDetails(false)}
              icon={<FiEye size={22} color={theme.primary} aria-hidden />}
              title="Previous job staff allocations"
              containerStyle={{
                marginBottom: 20,
                paddingBottom: 16,
                borderBottom: `2px solid ${theme.primary}`,
                paddingLeft: 0,
                paddingRight: 0,
                paddingTop: 0,
              }}
            />

            {/* Job Basic Info */}
            <div style={{
              background: "linear-gradient(135deg, #FFF3E6, #FFE4CC)",
              borderRadius: 8,
              padding: 16,
              marginBottom: 20,
              border: `1px solid ${theme.primary}`
            }}>
              <div style={{
                fontSize: 16,
                fontWeight: 600,
                color: theme.primary,
                marginBottom: 8
              }}>
                {selectedPreviousJob.job_code || selectedPreviousJob.job_id}
              </div>
              <div style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 12,
                fontSize: 13
              }}>
                <div>
                  <span style={{ color: theme.textSecondary, fontWeight: 500 }}>Status:</span>
                  <span style={{ marginLeft: 8, color: theme.textPrimary, fontWeight: 600 }}>
                    {selectedPreviousJob.status}
                  </span>
                </div>
                <div>
                  <span style={{ color: theme.textSecondary, fontWeight: 500 }}>Bay:</span>
                  <span style={{ marginLeft: 8, color: theme.textPrimary, fontWeight: 600 }}>
                    {selectedPreviousJob.bay || 'Not assigned'}
                  </span>
                </div>
              </div>
            </div>

            {/* Staff Allocations */}
            <div>
              <h3 style={{
                margin: "0 0 14px 0",
                fontSize: 13,
                fontWeight: 700,
                color: theme.textPrimary,
                letterSpacing: "0.04em",
                textTransform: "uppercase"
              }}>
                Staff assignments
              </h3>

              {/* Pre-Job Steps */}
              {selectedPreviousJob.stages && selectedPreviousJob.stages.filter(s => classifyJobStageBucket(s) === 'pre_job').length > 0 && (
                  <div style={{
                    background: "#F3F3F4",
                    borderRadius: 8,
                    padding: 14,
                    marginBottom: 12,
                    border: `1px solid ${theme.border}`,
                    borderLeft: `3px solid ${theme.primary}`
                  }}>
                    <h4 style={{
                      margin: "0 0 12px 0",
                      fontSize: 12,
                      fontWeight: 700,
                      color: theme.textPrimary,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase"
                    }}>
                      Pre-job steps
                    </h4>
                    <div style={{ display: "grid", gap: 8 }}>
                      {selectedPreviousJob.stages.filter(s => classifyJobStageBucket(s) === 'pre_job').map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: "10px 12px",
                          background: theme.background,
                          borderRadius: 6,
                          border: `1px solid ${theme.border}`
                        }}>
                          <span style={{
                            fontSize: 12,
                            color: theme.textPrimary,
                            fontWeight: 500,
                            flex: "1 1 auto",
                            minWidth: 0,
                            lineHeight: 1.45
                          }}>
                            {stage.name}
                          </span>
                          <PreviousJobAssignmentCell
                            staffId={stage.staffId}
                            getStaffOrGroupName={getStaffOrGroupName}
                            getGroupMemberNames={getGroupMemberNames}
                            theme={theme}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Service Steps */}
              {selectedPreviousJob.stages && selectedPreviousJob.stages.filter(s => classifyJobStageBucket(s) === 'service').length > 0 && (
                  <div style={{
                    background: "#E0E7FF",
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 12,
                    border: "1px solid #818CF8"
                  }}>
                    <h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#3730A3"
                    }}>
                      🔧 Service Steps
                    </h4>
                    <div style={{ display: "grid", gap: 6 }}>
                      {selectedPreviousJob.stages.filter(s => classifyJobStageBucket(s) === 'service').map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: "10px 12px",
                          background: "#FFFFFF",
                          borderRadius: 6,
                          border: "1px solid #E5E5E5"
                        }}>
                          <span style={{
                            fontSize: 12,
                            color: theme.textPrimary,
                            fontWeight: 500,
                            flex: "1 1 auto",
                            minWidth: 0,
                            lineHeight: 1.45
                          }}>
                            {stage.name}
                          </span>
                          <PreviousJobAssignmentCell
                            staffId={stage.staffId}
                            getStaffOrGroupName={getStaffOrGroupName}
                            getGroupMemberNames={getGroupMemberNames}
                            theme={theme}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Recheck Steps */}
              {selectedPreviousJob.stages && selectedPreviousJob.stages.filter(s => {
                const name = (s.name || '').toUpperCase();
                return name.includes('READY') || name.includes('PICKUP');
              }).length > 0 && (
                  <div style={{
                    background: "#F3F3F4",
                    borderRadius: 8,
                    padding: 14,
                    marginBottom: 12,
                    border: `1px solid ${theme.border}`,
                    borderLeft: `3px solid ${theme.primary}`
                  }}>
                    <h4 style={{
                      margin: "0 0 12px 0",
                      fontSize: 12,
                      fontWeight: 700,
                      color: theme.textPrimary,
                      letterSpacing: "0.04em",
                      textTransform: "uppercase"
                    }}>
                      Recheck steps
                    </h4>
                    <div style={{ display: "grid", gap: 8 }}>
                      {selectedPreviousJob.stages.filter(s => {
                        const name = (s.name || '').toUpperCase();
                        return name.includes('READY') || name.includes('PICKUP');
                      }).map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: "10px 12px",
                          background: theme.background,
                          borderRadius: 6,
                          border: `1px solid ${theme.border}`
                        }}>
                          <span style={{
                            fontSize: 12,
                            color: theme.textPrimary,
                            fontWeight: 500,
                            flex: "1 1 auto",
                            minWidth: 0,
                            lineHeight: 1.45
                          }}>
                            {stage.name}
                          </span>
                          <PreviousJobAssignmentCell
                            staffId={stage.staffId}
                            getStaffOrGroupName={getStaffOrGroupName}
                            getGroupMemberNames={getGroupMemberNames}
                            theme={theme}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Reimage Steps */}
              {selectedPreviousJob.stages && selectedPreviousJob.stages.filter(s => {
                const name = (s.name || '').toUpperCase();
                return name.includes('RE-IMAGE') || name.includes('REIMAGE');
              }).length > 0 && (
                  <div style={{
                    background: "#FCE7F3",
                    borderRadius: 6,
                    padding: 12,
                    marginBottom: 12,
                    border: "1px solid #F9A8D4"
                  }}>
                    <h4 style={{
                      margin: "0 0 10px 0",
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#9F1239"
                    }}>
                      🔄 Re-Image Steps
                    </h4>
                    <div style={{ display: "grid", gap: 6 }}>
                      {selectedPreviousJob.stages.filter(s => {
                        const name = (s.name || '').toUpperCase();
                        return name.includes('RE-IMAGE') || name.includes('REIMAGE');
                      }).map((stage, idx) => (
                        <div key={idx} style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          gap: 12,
                          padding: "10px 12px",
                          background: "#FFFFFF",
                          borderRadius: 6,
                          border: "1px solid #E5E5E5"
                        }}>
                          <span style={{
                            fontSize: 12,
                            color: theme.textPrimary,
                            fontWeight: 500,
                            flex: "1 1 auto",
                            minWidth: 0,
                            lineHeight: 1.45
                          }}>
                            {stage.name}
                          </span>
                          <PreviousJobAssignmentCell
                            staffId={stage.staffId}
                            getStaffOrGroupName={getStaffOrGroupName}
                            getGroupMemberNames={getGroupMemberNames}
                            theme={theme}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Close Button */}
            <div style={{
              marginTop: 20,
              display: "flex",
              justifyContent: "flex-end"
            }}>
              <button
                onClick={() => setShowPreviousJobDetails(false)}
                style={{
                  padding: "10px 24px",
                  background: theme.primary,
                  color: "white",
                  border: "none",
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer"
                }}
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

function PreviousJobAssignmentCell({ staffId, getStaffOrGroupName, getGroupMemberNames, theme }) {
  const hasId = staffId != null && staffId !== "";
  const label = hasId ? getStaffOrGroupName(staffId) : null;
  const displayLabel = label || "Unassigned";
  const isGroup = hasId && String(staffId).startsWith("group_");
  const members = isGroup ? getGroupMemberNames(staffId) : [];

  return (
    <div style={{
      flex: "0 1 420px",
      maxWidth: "50%",
      minWidth: 140,
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-end",
      gap: 6
    }}>
      <div style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 11,
        color: theme.textSecondary,
        padding: "6px 10px",
        background: theme.surface,
        borderRadius: 6,
        border: `1px solid ${theme.border}`,
        maxWidth: "100%",
        boxSizing: "border-box"
      }}>
        {isGroup ? <FiUsers size={12} style={{ flexShrink: 0 }} /> : <FiUser size={12} style={{ flexShrink: 0 }} />}
        <span style={{ fontWeight: 600, textAlign: "right", wordBreak: "break-word", lineHeight: 1.35 }}>
          {displayLabel}
        </span>
      </div>
      {isGroup && members.length > 0 && (
        <div style={{
          fontSize: 10,
          lineHeight: 1.5,
          color: theme.textSecondary,
          textAlign: "right",
          maxWidth: "100%",
          wordBreak: "break-word"
        }}>
          {members.join(" · ")}
        </div>
      )}
    </div>
  );
}

// Staff Allocation Modal Component
function StaffAllocationModal({
  jobForm,
  staffList,
  onClose,
  setServiceStepStaff,
  setPreJobStepStaff,
  setRecheckStepStaff,
  setReimageStepStaff,
  toggleServiceStepAssignmentMode,
  togglePreJobStepAssignmentMode,
  toggleRecheckStepAssignmentMode,
  toggleReimageStepAssignmentMode,
  getAvailableStaffForStep,
  getGroupsForStep,
  assignPrePostToCreator = false,
  onAssignPrePostToCreatorChange = null,
  creatorStaffId = null,
}) {
  return (
    <div style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0, 0, 0, 0.5)",
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      zIndex: 2100,
      padding: "12px"
    }}>
      <div style={{
        background: theme.background,
        borderRadius: "8px",
        width: "100%",
        maxWidth: "800px",
        maxHeight: "90vh",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column"
      }}>
        {/* Modal Header */}
        <div style={{
          padding: "12px 16px",
          borderBottom: `1px solid ${theme.border}`,
          background: theme.primary,
          color: "#FFFFFF",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center"
        }}>
          <h3 style={{ margin: 0, fontSize: "14px", fontWeight: "700" }}>
            Staff Allocation
          </h3>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.2)",
              border: "none",
              color: "#FFFFFF",
              cursor: "pointer",
              padding: "4px",
              borderRadius: "4px",
              width: "28px",
              height: "28px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <FiX size={14} />
          </button>
        </div>

        {/* Modal Content */}
        <div style={{
          flex: 1,
          overflowY: "auto",
          padding: "16px",
          background: theme.surface
        }}>
          {/* Pre-Job Steps */}
          <div style={{
            background: theme.background,
            border: `1px solid ${theme.border}`,
            borderRadius: "6px",
            padding: "12px",
            marginBottom: "12px"
          }}>
            <h4 style={{
              margin: "0 0 12px 0",
              fontSize: "12px",
              fontWeight: "700",
              color: theme.textPrimary
            }}>
              📋 Pre-Job Steps (Once per Job)
            </h4>
            {onAssignPrePostToCreatorChange && (
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 12,
                  fontSize: 11,
                  color: theme.textSecondary,
                  cursor: creatorStaffId ? "pointer" : "not-allowed",
                  opacity: creatorStaffId ? 1 : 0.6,
                }}
              >
                <input
                  type="checkbox"
                  checked={assignPrePostToCreator}
                  disabled={!creatorStaffId}
                  onChange={(e) => onAssignPrePostToCreatorChange(e.target.checked)}
                />
                Auto-assign pre &amp; post job steps to me
              </label>
            )}
            <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", fontSize: "11px", borderCollapse: "collapse", minWidth: "400px" }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${theme.primary}` }}>
                    <th style={{ padding: "8px", textAlign: "left", width: "30px" }}>#</th>
                    <th style={{ padding: "8px", textAlign: "left" }}>Step</th>
                    <th style={{ padding: "8px", textAlign: "left" }}>Assign Staff / Group</th>
                  </tr>
                </thead>
                <tbody>
                  {jobForm.preJobSteps.map((st, idx) => {
                    const { freeStaff: filteredFreeStaff, busyStaff: filteredBusyStaff } = getAvailableStaffForStep(st.expertiseId, true);
                    const filteredGroups = getGroupsForStep(st.expertiseId, true);

                    return (
                      <tr key={`pre-${idx}`} style={{ borderBottom: `1px solid ${theme.border}` }}>
                        <td style={{ padding: "8px" }}>{idx + 1}</td>
                        <td style={{ padding: "8px", fontWeight: "500" }}>
                          {st.name}
                          {st.expertiseId && (
                            <span style={{ fontSize: '10px', color: theme.primary, marginLeft: 4 }}>
                              (Requires Expertise)
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "8px" }}>
                          <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={(e) => togglePreJobStepAssignmentMode(idx, e)}
                              style={{
                                padding: "4px",
                                borderRadius: "4px",
                                border: `1px solid ${theme.border}`,
                                background: theme.background,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                color: theme.primary
                              }}
                              title={`Switch to ${st.assignmentMode === "staff" ? "Group" : "Staff"}`}
                            >
                              {st.assignmentMode === "staff" ? <FiUser size={12} /> : <FiUsers size={12} />}
                            </button>
                            {st.assignmentMode === "staff" ? (
                              <StaffAssignmentSelect
                                value={st.staffId || ""}
                                onChange={(e) => setPreJobStepStaff(idx, e.target.value || null)}
                                freeStaff={filteredFreeStaff}
                                busyStaff={filteredBusyStaff}
                                emptyExpertiseMessage={
                                  filteredFreeStaff.length === 0 &&
                                  filteredBusyStaff.length === 0 &&
                                  st.expertiseId
                                    ? "No staff with required expertise"
                                    : null
                                }
                              />
                            ) : (
                              <GroupAssignmentSelect
                                value={st.staffId || ""}
                                onChange={(e) => setPreJobStepStaff(idx, e.target.value || null)}
                                groups={filteredGroups}
                                staffList={staffList}
                                emptyExpertiseMessage={
                                  filteredGroups.length === 0 && st.expertiseId
                                    ? "No groups with required expertise"
                                    : null
                                }
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Service Steps */}
          {jobForm.selectedServices.map((service, serviceIdx) => (
            <div key={`service-${serviceIdx}`} style={{
              background: theme.background,
              border: `1px solid ${theme.border}`,
              borderRadius: "6px",
              padding: "12px",
              marginBottom: "12px"
            }}>
              <h4 style={{
                margin: "0 0 12px 0",
                fontSize: "12px",
                fontWeight: "700",
                color: theme.textPrimary
              }}>
                🔧 {service.name}
              </h4>
              <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", fontSize: "11px", borderCollapse: "collapse", minWidth: "400px" }}>
                  <thead>
                    <tr style={{ borderBottom: `2px solid ${theme.primary}` }}>
                      <th style={{ padding: "8px", textAlign: "left", width: "30px" }}>#</th>
                      <th style={{ padding: "8px", textAlign: "left" }}>Step</th>
                      <th style={{ padding: "8px", textAlign: "left" }}>Assign Staff / Group</th>
                    </tr>
                  </thead>
                  <tbody>
                    {service.stepsAssigned.map((st, stepIdx) => {
                      const { freeStaff: filteredFreeStaff, busyStaff: filteredBusyStaff } = getAvailableStaffForStep(st.expertiseId);
                      const filteredGroups = getGroupsForStep(st.expertiseId);
                      const currentMode = st.assignmentMode || "staff";

                      return (
                        <tr key={`step-${stepIdx}`} style={{ borderBottom: `1px solid ${theme.border}` }}>
                          <td style={{ padding: "8px" }}>{stepIdx + 1}</td>
                          <td style={{ padding: "8px", fontWeight: "500" }}>
                            {st.name}
                            {st.expertiseId && (
                              <span style={{ fontSize: '10px', color: theme.primary, marginLeft: 4 }}>
                                (Requires Expertise)
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "8px" }}>
                            <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                              <button
                                type="button"
                                onClick={(e) => toggleServiceStepAssignmentMode(serviceIdx, stepIdx, e)}
                                style={{
                                  padding: "4px",
                                  borderRadius: "4px",
                                  border: `1px solid ${theme.border}`,
                                  background: theme.background,
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  color: theme.primary
                                }}
                                title={`Switch to ${currentMode === "staff" ? "Group" : "Staff"}`}
                              >
                                {currentMode === "staff" ? <FiUser size={12} /> : <FiUsers size={12} />}
                              </button>
                              {currentMode === "staff" ? (
                                <StaffAssignmentSelect
                                  value={st.staffId || ""}
                                  onChange={(e) => setServiceStepStaff(serviceIdx, stepIdx, e.target.value || null)}
                                  freeStaff={filteredFreeStaff}
                                  busyStaff={filteredBusyStaff}
                                  emptyExpertiseMessage={
                                    filteredFreeStaff.length === 0 &&
                                    filteredBusyStaff.length === 0
                                      ? (st.expertiseId
                                        ? "No staff with required expertise"
                                        : "No tier 4/5 staff at this job location")
                                      : null
                                  }
                                />
                              ) : (
                                <GroupAssignmentSelect
                                  value={st.staffId || ""}
                                  onChange={(e) => setServiceStepStaff(serviceIdx, stepIdx, e.target.value || null)}
                                  groups={filteredGroups}
                                  staffList={staffList}
                                  emptyExpertiseMessage={
                                    filteredGroups.length === 0
                                      ? (st.expertiseId
                                        ? "No groups with required expertise"
                                        : "No groups at this job location")
                                      : null
                                  }
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {/* Recheck Steps */}
          <div style={{
            background: theme.background,
            border: `1px solid ${theme.border}`,
            borderRadius: "6px",
            padding: "12px",
            marginBottom: "12px"
          }}>
            <h4 style={{
              margin: "0 0 12px 0",
              fontSize: "12px",
              fontWeight: "700",
              color: theme.textPrimary
            }}>
              ✅ Recheck Steps (Once per Job)
            </h4>
            <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", fontSize: "11px", borderCollapse: "collapse", minWidth: "400px" }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${theme.primary}` }}>
                    <th style={{ padding: "8px", textAlign: "left", width: "30px" }}>#</th>
                    <th style={{ padding: "8px", textAlign: "left" }}>Step</th>
                    <th style={{ padding: "8px", textAlign: "left" }}>Assign Staff / Group</th>
                  </tr>
                </thead>
                <tbody>
                  {jobForm.recheckSteps.map((st, idx) => {
                    const { freeStaff: filteredFreeStaff, busyStaff: filteredBusyStaff } = getAvailableStaffForStep(st.expertiseId, true);
                    const filteredGroups = getGroupsForStep(st.expertiseId, true);

                    return (
                      <tr key={`recheck-${idx}`} style={{ borderBottom: `1px solid ${theme.border}` }}>
                        <td style={{ padding: "8px" }}>{idx + 1}</td>
                        <td style={{ padding: "8px", fontWeight: "500" }}>
                          {st.name}
                          {st.expertiseId && (
                            <span style={{ fontSize: '10px', color: theme.primary, marginLeft: 4 }}>
                              (Requires Expertise)
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "8px" }}>
                          <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={(e) => toggleRecheckStepAssignmentMode(idx, e)}
                              style={{
                                padding: "4px",
                                borderRadius: "4px",
                                border: `1px solid ${theme.border}`,
                                background: theme.background,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                color: theme.primary
                              }}
                              title={`Switch to ${st.assignmentMode === "staff" ? "Group" : "Staff"}`}
                            >
                              {st.assignmentMode === "staff" ? <FiUser size={12} /> : <FiUsers size={12} />}
                            </button>
                            {st.assignmentMode === "staff" ? (
                              <StaffAssignmentSelect
                                value={st.staffId || ""}
                                onChange={(e) => setRecheckStepStaff(idx, e.target.value || null)}
                                freeStaff={filteredFreeStaff}
                                busyStaff={filteredBusyStaff}
                                emptyExpertiseMessage={
                                  filteredFreeStaff.length === 0 &&
                                  filteredBusyStaff.length === 0 &&
                                  st.expertiseId
                                    ? "No staff with required expertise"
                                    : null
                                }
                              />
                            ) : (
                              <GroupAssignmentSelect
                                value={st.staffId || ""}
                                onChange={(e) => setRecheckStepStaff(idx, e.target.value || null)}
                                groups={filteredGroups}
                                staffList={staffList}
                                emptyExpertiseMessage={
                                  filteredGroups.length === 0 && st.expertiseId
                                    ? "No groups with required expertise"
                                    : null
                                }
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Reimage Steps */}
          <div style={{
            background: theme.background,
            border: `1px solid ${theme.border}`,
            borderRadius: "6px",
            padding: "12px"
          }}>
            <h4 style={{
              margin: "0 0 12px 0",
              fontSize: "12px",
              fontWeight: "700",
              color: theme.textPrimary
            }}>
              <FiRepeat style={{ display: "inline", marginRight: "6px", fontSize: "12px" }} />
              Re-Image Steps (Once per Job)
            </h4>
            <div className={TIER1_TABLE_SCROLL} style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", fontSize: "11px", borderCollapse: "collapse", minWidth: "400px" }}>
                <thead>
                  <tr style={{ borderBottom: `2px solid ${theme.primary}` }}>
                    <th style={{ padding: "8px", textAlign: "left", width: "30px" }}>#</th>
                    <th style={{ padding: "8px", textAlign: "left" }}>Step</th>
                    <th style={{ padding: "8px", textAlign: "left" }}>Assign Staff / Group</th>
                  </tr>
                </thead>
                <tbody>
                  {jobForm.reimageSteps.map((st, idx) => {
                    const { freeStaff: filteredFreeStaff, busyStaff: filteredBusyStaff } = getAvailableStaffForStep(st.expertiseId, true, "reimage");
                    const filteredGroups = getGroupsForStep(st.expertiseId, true, "reimage");

                    return (
                      <tr key={`reimage-${idx}`} style={{ borderBottom: `1px solid ${theme.border}` }}>
                        <td style={{ padding: "8px" }}>{idx + 1}</td>
                        <td style={{ padding: "8px", fontWeight: "500" }}>
                          {st.name}
                          {st.expertiseId && (
                            <span style={{ fontSize: '10px', color: theme.primary, marginLeft: 4 }}>
                              (Requires Expertise)
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "8px" }}>
                          <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                            <button
                              type="button"
                              onClick={(e) => toggleReimageStepAssignmentMode(idx, e)}
                              style={{
                                padding: "4px",
                                borderRadius: "4px",
                                border: `1px solid ${theme.border}`,
                                background: theme.background,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                color: theme.primary
                              }}
                              title={`Switch to ${st.assignmentMode === "staff" ? "Group" : "Staff"}`}
                            >
                              {st.assignmentMode === "staff" ? <FiUser size={12} /> : <FiUsers size={12} />}
                            </button>
                            {st.assignmentMode === "staff" ? (
                              <StaffAssignmentSelect
                                value={st.staffId || ""}
                                onChange={(e) => setReimageStepStaff(idx, e.target.value || null)}
                                freeStaff={filteredFreeStaff}
                                busyStaff={filteredBusyStaff}
                                emptyExpertiseMessage={
                                  filteredFreeStaff.length === 0 &&
                                  filteredBusyStaff.length === 0 &&
                                  st.expertiseId
                                    ? "No staff with required expertise"
                                    : null
                                }
                              />
                            ) : (
                              <GroupAssignmentSelect
                                value={st.staffId || ""}
                                onChange={(e) => setReimageStepStaff(idx, e.target.value || null)}
                                groups={filteredGroups}
                                staffList={staffList}
                                emptyExpertiseMessage={
                                  filteredGroups.length === 0 && st.expertiseId
                                    ? "No groups with required expertise"
                                    : null
                                }
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="crm-modal-footer" style={{ padding: "12px 16px", background: theme.background }}>
          <button
            onClick={onClose}
            style={{
              height: "36px",
              padding: "0 16px",
              background: theme.primary,
              color: "#FFFFFF",
              border: "none",
              borderRadius: "6px",
              fontSize: "12px",
              fontWeight: "600",
              cursor: "pointer"
            }}
            onMouseEnter={(e) => e.target.style.background = theme.primaryHover}
            onMouseLeave={(e) => e.target.style.background = theme.primary}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}