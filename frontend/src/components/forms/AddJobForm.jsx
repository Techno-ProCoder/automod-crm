import React, { useEffect, useState, useCallback, useMemo } from "react";
import { FiX, FiUser, FiUsers, FiTruck, FiTool, FiDollarSign, FiChevronDown, FiChevronUp, FiPlus, FiSearch } from "react-icons/fi";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import { CrmLeadMatchBanner } from "../../utils/leadJobMatchAlert";
import ModalHeader from "../shared/ModalHeader";
import { staffAPI, customersAPI, tier1BaysAPI, tier2BaysAPI, tier3BaysAPI, tier1LocationsAPI, tier2API, tier3API, tier1ServicesAPI, jobBillingAPI, jobsAPI } from "../../services/api";
import PaymentBillingModal from "./PaymentBillingModal";
import { jobOptionalFieldsForApi } from "../../utils/jobOptionalFields";
import { requestedDeliveryForApi } from "../../utils/jobDeliveryFields";
import PhoneInput from "../shared/PhoneInput";
import { getDialCodeMap } from "../../utils/countryConfig";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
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
import CrmSkeleton from "../shared/CrmSkeleton";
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
import { useIsMobile } from "../../hooks/useWindowWidth";
import VehicleTypeSelect from "./VehicleTypeSelect";
import { isValidVehicleType } from "../../utils/vehicleTypes";
import { showError } from "../shared/NotificationContainer";

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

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
  selected: "#FFF3E6",
  success: "#10B981",
  warning: "#F59E0B"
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

const emptyDraft = {
  customerName: "",
  mobile: "",
  phoneFormat: "IN",
  vehicle: "",
  vehicleType: "",
  existingVehicleList: [],
  bay: "",
  selectedServices: [],
  preInspectionNotes: "",
  tint_percent: "",
  quality_of_tint: "",
  additional_notes: "",
  requested_delivery_local: "",
  requested_delivery_at: null,
  bookingInfo: null,
  preJobSteps: JSON.parse(JSON.stringify(DEFAULT_PRE_JOB_STEPS)),
  recheckSteps: JSON.parse(JSON.stringify(DEFAULT_RECHECK_STEPS)),
  reimageSteps: JSON.parse(JSON.stringify(DEFAULT_REIMAGE_STEPS)),
};

export default function AddJobForm({ onClose, onSave, existingJobs = [], bookingData = null, tier = "tier1" }) {
  const isMobile = useIsMobile();
  const { defaultPhoneCountry } = useCompanyLocale();
  const countryCodes = getDialCodeMap();
  const [newJobDraft, setNewJobDraft] = useState(emptyDraft);
  const [customers, setCustomers] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [groups, setGroups] = useState([]);
  const [bays, setBays] = useState([]);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(false);

  // Billing states
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [servicesWithPrices, setServicesWithPrices] = useState([]);
  const [crmLeadMatch, setCrmLeadMatch] = useState(null);
  const [crmLeadMatchLoading, setCrmLeadMatchLoading] = useState(false);

  // Reimage states
  const [isReimage, setIsReimage] = useState(false);
  const [previousJobs, setPreviousJobs] = useState([]);
  const [selectedPreviousJob, setSelectedPreviousJob] = useState(null);
  const [reimageDescription, setReimageDescription] = useState("");
  const [loadingPreviousJobs, setLoadingPreviousJobs] = useState(false);

  const [assignPrePostToCreator, setAssignPrePostToCreator] = useState(false);
  const [locationAssignedStaffIds, setLocationAssignedStaffIds] = useState(new Set());
  const creatorStaffId = useMemo(() => getCurrentUserStaffId(staffList), [staffList]);
  const jobLocationId = newJobDraft.bookingInfo?.location_id || null;

  const [addServiceSearch, setAddServiceSearch] = useState("");
  const filteredServicesToAdd = useMemo(() => {
    const q = addServiceSearch.trim().toLowerCase();
    if (!q) return services;
    return services.filter((s) => {
      const name = (s.name || "").toLowerCase();
      const cat = (s.category || "").toLowerCase();
      return name.includes(q) || cat.includes(q);
    });
  }, [services, addServiceSearch]);

  // Section collapse states
  const [expandedSections, setExpandedSections] = useState({
    preJob: false,
    recheck: false,
    reimage: false
  });

  // Normalize steps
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

    const mapped = stepsArray.map(step => {
      if (typeof step === 'string') return { name: step, expertise_id: null, step_type: 'work' };
      if (typeof step === 'object') {
        return {
          ...step,
          name: step.name || step.step_name || 'Unnamed Step',
          expertise_id: step.expertise_id || null,
          step_type: step.step_type || step.stepType || 'work',
        };
      }
      return { name: step, expertise_id: null, step_type: 'work' };
    });

    return mapped.filter(step => {
      // Prefer step_type from service admin over name heuristics.
      // Work steps named "Received"/"Inspection" must stay in staff allocation.
      const stepType = String(step.step_type || 'work').toLowerCase().replace(/_/g, '-');
      if (stepType === 'work') return true;
      if (stepType === 'pre-job' || stepType === 'recheck' || stepType === 'reimage') return false;
      const stepName = step.name || '';
      return !isPreJobStep(stepName) && !isRecheckStep(stepName) && !isReimageStep(stepName);
    });
  }, []);

  // Fetch data
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [staffRes, customersRes] = await Promise.all([
          staffAPI.getAll(),
          customersAPI.getAll()
        ]);
        setStaffList(staffRes.data || staffRes || []);
        setCustomers(customersRes.data || customersRes || []);
      } catch (err) {
        console.error("Failed to fetch data:", err);
      }
    };
    fetchData();
  }, []);

  useEffect(() => {
    async function fetchGroups() {
      try {
        const token = localStorage.getItem('accessToken');
        if (!token) return;
        const response = await axios.get(`${API_BASE}/${tier}/staff-groups`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (response.data.success) setGroups(response.data.groups || []);
      } catch (err) {
        console.error(`Failed to fetch groups:`, err);
      }
    }
    fetchGroups();
  }, [tier]);

  useEffect(() => {
    if (!jobLocationId) {
      setLocationAssignedStaffIds(new Set());
      return;
    }
    let cancelled = false;
    fetchLocationAssignedStaffIds(jobLocationId).then((ids) => {
      if (!cancelled) setLocationAssignedStaffIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, [jobLocationId]);

  useEffect(() => {
    async function fetchServices() {
      try {
        let response;
        if (tier === "tier1" || tier === "tier1a") {
          response = await tier1ServicesAPI.getAll({ active_only: true });
        } else if (tier === "tier2") {
          response = await tier2API.getAllServices();
        } else if (tier === "tier3") {
          response = await tier3API.getAllServices();
        }

        const servicesData = response.services || response.data || response || [];
        const normalizedServices = servicesData.map(service => ({
          ...service,
          steps: (service.steps || []).map(step => ({
            ...step,
            name: step.name || step.step_name || 'Unnamed Step',
            step_name: step.step_name || step.name || 'Unnamed Step'
          }))
        }));
        setServices(normalizedServices);
      } catch (err) {
        console.error("Failed to fetch services:", err);
      }
    }
    fetchServices();
  }, [tier]);

  useEffect(() => {
    async function fetchBays() {
      try {
        let locationsAPI, baysAPI, locationsResponse;

        if (tier === "tier1" || tier === "tier1a") {
          locationsAPI = tier1LocationsAPI;
          baysAPI = tier1BaysAPI;
          locationsResponse = await locationsAPI.getAll({ exclude_warehouse: true });
        } else if (tier === "tier2") {
          locationsAPI = tier2API;
          baysAPI = tier2BaysAPI;
          locationsResponse = await locationsAPI.getAllLocations({ exclude_warehouse: true });
        } else {
          locationsAPI = tier3API;
          baysAPI = tier3BaysAPI;
          locationsResponse = await locationsAPI.getAllLocations();
        }

        const locations = filterServiceLocations(
          locationsResponse.locations || locationsResponse.data || locationsResponse || []
        );

        if (locations.length > 0) {
          const baysResponse = await baysAPI.getByLocation(locations[0].id);
          let baysData = baysResponse.bays || (Array.isArray(baysResponse) ? baysResponse : baysResponse.data || []);
          setBays(baysData);
        }
      } catch (err) {
        console.error("Failed to fetch bays:", err);
      }
    }
    fetchBays();
  }, [tier]);

  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    const formatted = newJobDraft.mobile?.trim()
      ? `${countryCodes[newJobDraft.phoneFormat] || "+91"}${newJobDraft.mobile}`
      : "";
    if (!formatted || !token) {
      setCrmLeadMatch(null);
      setCrmLeadMatchLoading(false);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      setCrmLeadMatchLoading(true);
      try {
        const res = await axios.get(getApiUrl("leads-allotted/leads/match-phone"), {
          params: { phone: formatted },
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
  }, [newJobDraft.mobile, newJobDraft.phoneFormat]);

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

  // Populate from booking
  useEffect(() => {
    if (!bookingData) return;

    const matchedServices = [];

    if (bookingData.service_objects?.length > 0) {
      bookingData.service_objects.forEach((serviceObj) => {
        const serviceSteps = serviceObj.default_steps || serviceObj.steps;
        const normalizedSteps = normalizeSteps(serviceSteps);
        const stepsAssigned = normalizedSteps.map((step) => {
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
        matchedServices.push({ id: serviceObj.id, name: serviceObj.name, stepsAssigned });
      });
    } else if (bookingData.service_names?.length > 0 && services.length > 0) {
      bookingData.service_names.forEach((serviceName) => {
        const serviceObj = services.find(s => s.name.toLowerCase() === serviceName.toLowerCase());
        if (serviceObj) {
          const serviceSteps = serviceObj.default_steps || serviceObj.steps;
          const normalizedSteps = normalizeSteps(serviceSteps);
          const stepsAssigned = normalizedSteps.map((step) => {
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
          matchedServices.push({ id: serviceObj.id, name: serviceObj.name, stepsAssigned });
        }
      });
    }

    setNewJobDraft(prev => ({
      ...prev,
      customerName: bookingData.customers?.name || "",
      mobile: bookingData.customers?.phone || "",
      vehicle: `${bookingData.vehicles?.model || ""} - ${bookingData.vehicles?.plate || ""}`,
      vehicleType: bookingData.vehicles?.vehicle_type || bookingData.vehicles?.vehicleType || "",
      bay: bookingData.bay_id || "",
      preInspectionNotes: bookingData.notes || "",
      bookingInfo: {
        location_id: bookingData.location_id,
        contact_id: bookingData.contact_id,
        vehicle_id: bookingData.vehicle_id,
        booking_id: bookingData.id
      },
      selectedServices: matchedServices
    }));
  }, [bookingData, services, normalizeSteps, autoAssignGroupForExpertise]);

  const busyStaffIds = React.useMemo(() => {
    const s = new Set();
    (existingJobs || []).forEach((j) => {
      if (j.staffAssigned) s.add(j.staffAssigned);
      (j.stages || []).forEach((st) => {
        if (st.staffId) s.add(st.staffId);
      });
    });
    staffList.forEach((st) => {
      if (st?.busy_on_active_job === true) s.add(st.id);
    });
    return s;
  }, [existingJobs, staffList]);

  const freeStaff = staffList.filter((s) => !busyStaffIds.has(s.id));
  const busyStaff = staffList.filter((s) => busyStaffIds.has(s.id));

  function findCustomerByMobile(mobile) {
    if (!mobile) return null;
    return customers.find((c) => (c.phone && c.phone === mobile) || (c.mobile && c.mobile === mobile)) || null;
  }

  function onMobileBlurPopulate(mobile) {
    const c = findCustomerByMobile(mobile);
    if (c) {
      setNewJobDraft((p) => ({
        ...p,
        customerName: c.name || "",
        existingVehicleList: c.vehicles || [],
        vehicle: c.vehicles?.[0] ? `${c.vehicles[0].model} (${c.vehicles[0].plate} - ${c.vehicles[0].year})` : "",
        vehicleType: c.vehicles?.[0]?.vehicle_type || c.vehicles?.[0]?.vehicleType || "",
        mobile,
      }));
    }
  }

  function buildServiceEntry(serviceObj) {
    const serviceSteps = serviceObj.default_steps || serviceObj.steps;
    const normalizedSteps = normalizeSteps(serviceSteps);
    const stepsAssigned = normalizedSteps.map((st) => {
      const expertiseId = st.expertise_id || null;
      const assignedGroupId = autoAssignGroupForExpertise(expertiseId);
      if (expertiseId && assignedGroupId) {
        return {
          name: st.name,
          staffId: assignedGroupId,
          assignmentMode: "group",
          expertiseId
        };
      }
      return {
        name: st.name,
        staffId: null,
        assignmentMode: "staff",
        expertiseId
      };
    });
    return { id: serviceObj.id, name: serviceObj.name, stepsAssigned };
  }

  function addServiceToDraft(serviceObj) {
    if (!serviceObj) return;

    setNewJobDraft((p) => {
      const isDuplicate = p.selectedServices.some((s) => String(s.id) === String(serviceObj.id));
      if (isDuplicate) return p;

      const serviceSteps = serviceObj.default_steps || serviceObj.steps;
      const normalizedSteps = normalizeSteps(serviceSteps);
      const stepsAssigned = normalizedSteps.map((st) => {
        const expertiseId = st.expertise_id || null;
        const assignedGroupId = autoAssignGroupForExpertise(expertiseId);

        // If expertise is required and a group is found, assign group; otherwise use staff mode with null
        if (expertiseId && assignedGroupId) {
          return {
            name: st.name,
            staffId: assignedGroupId,
            assignmentMode: "group",
            expertiseId: expertiseId
          };
        } else {
          return {
            name: st.name,
            staffId: null,
            assignmentMode: "staff",
            expertiseId: expertiseId
          };
        }
      });

      return {
        ...p,
        selectedServices: [...p.selectedServices, { id: serviceObj.id, name: serviceObj.name, stepsAssigned }],
      };
    });
  }

  function removeServiceFromDraft(serviceId) {
    setNewJobDraft((p) => ({
      ...p,
      selectedServices: p.selectedServices.filter((s) => String(s.id) !== String(serviceId))
    }));
  }

  function setServiceStepStaff(serviceId, stepIndex, staffId) {
    setNewJobDraft((p) => {
      const updatedServices = p.selectedServices.map((s) => {
        if (String(s.id) !== String(serviceId)) return s;
        const sourceStep = s.stepsAssigned[stepIndex];
        const assignmentMode = sourceStep?.assignmentMode || "staff";
        return {
          ...s,
          stepsAssigned: propagateServiceStepsFromFirstStep(
            s.stepsAssigned,
            stepIndex,
            staffId,
            assignmentMode
          ),
        };
      });
      return { ...p, selectedServices: updatedServices };
    });
  }

  function setPreJobStepStaff(stepIndex, staffId) {
    setNewJobDraft((p) => {
      const sourceStep = p.preJobSteps[stepIndex];
      const assignmentMode = sourceStep?.assignmentMode || "staff";

      if (stepIndex === 0 && !assignPrePostToCreator && staffId) {
        const propagated = propagatePrePostFromFirstPreJobStep(
          p.preJobSteps,
          p.recheckSteps,
          0,
          staffId,
          assignmentMode
        );
        return {
          ...p,
          preJobSteps: propagated.preJobSteps,
          recheckSteps: propagated.recheckSteps,
        };
      }

      return {
        ...p,
        preJobSteps: p.preJobSteps.map((st, i) =>
          i === stepIndex ? { ...st, staffId, assignmentMode } : st
        ),
      };
    });
  }

  function handleAssignPrePostToCreatorChange(checked) {
    setAssignPrePostToCreator(checked);
    if (!checked) return;
    setNewJobDraft((p) => {
      const next = assignPrePostStepsToCreator(
        p.preJobSteps,
        p.recheckSteps,
        creatorStaffId
      );
      return { ...p, preJobSteps: next.preJobSteps, recheckSteps: next.recheckSteps };
    });
  }

  function setRecheckStepStaff(stepIndex, staffId) {
    setNewJobDraft((p) => ({
      ...p,
      recheckSteps: p.recheckSteps.map((st, i) => (i === stepIndex ? { ...st, staffId } : st))
    }));
  }

  function setReimageStepStaff(stepIndex, staffId) {
    setNewJobDraft((p) => ({
      ...p,
      reimageSteps: p.reimageSteps.map((st, i) => (i === stepIndex ? { ...st, staffId } : st))
    }));
  }

  function toggleStepMode(type, stepIndex, serviceId = null) {
    setNewJobDraft((p) => {
      if (type === 'service' && serviceId) {
        const updatedServices = p.selectedServices.map((s) => {
          if (String(s.id) !== String(serviceId)) return s;
          return {
            ...s,
            stepsAssigned: s.stepsAssigned.map((st, i) =>
              i !== stepIndex ? st : { ...st, assignmentMode: st.assignmentMode === "staff" ? "group" : "staff", staffId: null }
            )
          };
        });
        return { ...p, selectedServices: updatedServices };
      } else if (type === 'preJob') {
        return {
          ...p,
          preJobSteps: p.preJobSteps.map((st, i) =>
            i !== stepIndex ? st : { ...st, assignmentMode: st.assignmentMode === "staff" ? "group" : "staff", staffId: null }
          )
        };
      } else if (type === 'recheck') {
        return {
          ...p,
          recheckSteps: p.recheckSteps.map((st, i) =>
            i !== stepIndex ? st : { ...st, assignmentMode: st.assignmentMode === "staff" ? "group" : "staff", staffId: null }
          )
        };
      } else if (type === 'reimage') {
        return {
          ...p,
          reimageSteps: p.reimageSteps.map((st, i) =>
            i !== stepIndex ? st : { ...st, assignmentMode: st.assignmentMode === "staff" ? "group" : "staff", staffId: null }
          )
        };
      }
      return p;
    });
  }

  function getAvailableStaffForStep(expertiseId, filterByTier = false, stepKind = "work") {
    const locationScopedStaff = filterStaffListByJobLocation(
      staffList,
      jobLocationId,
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
    if (!expertiseId) return { freeStaff: filteredFreeStaff, busyStaff: filteredBusyStaff };

    // Filter by expertise
    const filterByExpertise = (staff) => {
      if (!staff.expertise_tags || !Array.isArray(staff.expertise_tags)) return false;
      return staff.expertise_tags.some(tag => String(tag).trim() === String(expertiseId).trim());
    };

    return {
      freeStaff: filteredFreeStaff.filter(filterByExpertise),
      busyStaff: filteredBusyStaff.filter(filterByExpertise)
    };
  }

  function getGroupsForStep(expertiseId, filterByTier = false, stepKind = "work") {
    const locationGroups = filterGroupsByJobLocation(
      groups,
      staffList,
      jobLocationId,
      locationAssignedStaffIds
    );
    let filteredGroups =
      filterByTier && stepKind === "reimage"
        ? locationGroups.filter((g) => isReimageStepAssignableGroup(g, staffList))
        : filterByTier
          ? locationGroups.filter((g) => isPreJobStepAssignableGroup(g, staffList))
          : locationGroups.filter((g) => isJobStepAssignableGroup(g));

    // If no expertise required, return tier-filtered groups
    if (!expertiseId) return filteredGroups;

    // Filter by expertise
    return filteredGroups.filter(group => {
      const groupExpertiseId = group.expertiseId || group.expertise_id;
      return groupExpertiseId && String(groupExpertiseId).trim() === String(expertiseId).trim();
    });
  }

  // Proceed to billing
  const proceedToBilling = async () => {
    if (!newJobDraft.mobile && !newJobDraft.customerName) {
      showError("Validation Error", "Please provide either mobile number or customer name");
      return;
    }
    if (!newJobDraft.vehicle) {
      showError("Validation Error", "Please provide vehicle information");
      return;
    }
    if (!isValidVehicleType(newJobDraft.vehicleType)) {
      showError("Validation Error", "Please select vehicle type");
      return;
    }
    if (newJobDraft.selectedServices.length === 0) {
      showError("Validation Error", "Please select at least one service");
      return;
    }

    const serviceIds = newJobDraft.selectedServices.map(s => s.id);
    const servicesData = services.filter(s => serviceIds.includes(s.id));
    setServicesWithPrices(servicesData);
    setShowBillingModal(true);
  };

  // Create job with billing
  async function createJobWithBilling(billingData) {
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
      newJobDraft.preJobSteps.forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({ name: step.name, status: "Waiting", staffId: staffIdRaw, stageType: "pre_job" });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      // Driver: parking → workshop
      stages.push({
        name: "MOVE TO WORKSHOP",
        status: "Waiting",
        staffId: null,
        stageType: "driver_to_workshop",
      });

      // Add service steps
      newJobDraft.selectedServices.forEach((svc) =>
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

      // Driver: workshop → parking
      stages.push({
        name: "RETURN TO PARKING",
        status: "Waiting",
        staffId: null,
        stageType: "driver_to_parking",
      });

      // Add recheck steps
      newJobDraft.recheckSteps.forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({ name: step.name, status: "Waiting", staffId: staffIdRaw, stageType: "recheck" });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      // Add reimage steps
      newJobDraft.reimageSteps.forEach((step) => {
        const staffIdRaw = step.staffId || null;
        stages.push({ name: step.name, status: "Waiting", staffId: staffIdRaw, stageType: "reimage" });
        addStaffIdsFromAssignment(staffIdRaw);
      });

      if (!stages.length) stages.push({ name: "Check-in", status: "Waiting", staffId: null });

      const resolvedCustomer = findCustomerByMobile(newJobDraft.mobile);

      const formattedMobile = newJobDraft.mobile ?
        `${countryCodes[newJobDraft.phoneFormat] || '+91'}${newJobDraft.mobile}` :
        (resolvedCustomer ? resolvedCustomer.mobile : "");

      const serviceIds = newJobDraft.selectedServices.map((s) => {
        const id = s.id;
        if (typeof id === 'string' && id.startsWith('"') && id.endsWith('"')) return id.slice(1, -1);
        return String(id);
      });

      const payload = {
        customer_name: newJobDraft.customerName || (resolvedCustomer ? resolvedCustomer.name : ""),
        customer_mobile: formattedMobile,
        vehicle: newJobDraft.vehicleType
          ? `${newJobDraft.vehicleType} | ${newJobDraft.vehicle}`
          : (newJobDraft.vehicle || ""),
        bay_id: newJobDraft.bay || null,
        pre_inspection: newJobDraft.preInspectionNotes || "",
        services: serviceIds,
        stages,
        assigned_staff_ids: Array.from(assignedStaffIds),
        is_reimage: isReimage,
        parent_job_id: isReimage && selectedPreviousJob ? selectedPreviousJob.id : null,
        reimage_description: isReimage && reimageDescription ? reimageDescription : null,
        ...jobOptionalFieldsForApi(newJobDraft),
        ...requestedDeliveryForApi(newJobDraft)
      };

      if (newJobDraft.bookingInfo) {
        payload.location_id = newJobDraft.bookingInfo.location_id || null;
        payload.contact_id = newJobDraft.bookingInfo.contact_id || null;
        payload.vehicle_id = newJobDraft.bookingInfo.vehicle_id || null;
        payload.booking_id = newJobDraft.bookingInfo.booking_id || null;
      }

      if (resolvedCustomer?.id) payload.customer_id = resolvedCustomer.id;

      await jobBillingAPI.createWithJob({
        job_data: payload,
        location_id: newJobDraft.bookingInfo?.location_id || null,
        customer_id: resolvedCustomer?.id || null,
        billing_data: billingData,
      });

      setShowBillingModal(false);
      setNewJobDraft(emptyDraft);
      onClose && onClose();
    } catch (err) {
      console.error("Error creating job:", err);
      showError(
        "Creation Failed",
        err.response?.data?.message || err.response?.data?.error || err.message || "Failed to create job with billing"
      );
    } finally {
      setLoading(false);
    }
  }

  // Render staff select
  const renderStaffSelect = (step, onStaffChange, onModeToggle, type, stepIndex, serviceId = null) => {
    // Pre-job / recheck: tiers 1–3; re-image: tiers 4–5; service steps: tiers 1–5
    const shouldFilterByTier = type === 'preJob' || type === 'recheck' || type === 'reimage';
    const stepKind = type === 'reimage' ? 'reimage' : 'work';
    const { freeStaff: filteredFree, busyStaff: filteredBusy } = getAvailableStaffForStep(
      step.expertiseId,
      shouldFilterByTier,
      stepKind
    );
    const filteredGroups = getGroupsForStep(step.expertiseId, shouldFilterByTier, stepKind);
    const isGroupMode = step.assignmentMode === "group";

    return (
      <div style={{ display: "flex", gap: 6, alignItems: "flex-start", flex: 1, minWidth: 0 }}>
        <button
          type="button"
          onClick={() => onModeToggle(type, stepIndex, serviceId)}
          style={{
            padding: "6px 8px",
            background: isGroupMode ? theme.primary : theme.surface,
            color: isGroupMode ? "#fff" : theme.textSecondary,
            border: `1px solid ${theme.border}`,
            borderRadius: 4,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            fontSize: 11,
            flexShrink: 0,
          }}
          title={isGroupMode ? "Switch to Staff" : "Switch to Group"}
        >
          {isGroupMode ? <FiUsers size={12} /> : <FiUser size={12} />}
        </button>
        {isGroupMode ? (
          <GroupAssignmentSelect
            value={step.staffId || ""}
            onChange={(e) => onStaffChange(e.target.value || null)}
            groups={filteredGroups}
            staffList={filterStaffListByJobLocation(
              staffList,
              jobLocationId,
              locationAssignedStaffIds
            )}
            selectStyle={{ height: "auto", minHeight: 32, fontSize: 12, padding: "6px 8px" }}
            emptyExpertiseMessage={
              filteredGroups.length === 0
                ? (step.expertiseId
                  ? "No groups with required expertise"
                  : "No groups at this job location")
                : null
            }
          />
        ) : (
          <StaffAssignmentSelect
            value={step.staffId || ""}
            onChange={(e) => onStaffChange(e.target.value || null)}
            freeStaff={filteredFree}
            busyStaff={filteredBusy}
            variant="checkmark"
            selectStyle={{ height: "auto", minHeight: 32, fontSize: 12, padding: "6px 8px" }}
            emptyExpertiseMessage={
              filteredFree.length === 0 && filteredBusy.length === 0
                ? (step.expertiseId
                  ? "No staff with required expertise"
                  : "No tier 4/5 staff at this job location")
                : null
            }
          />
        )}
      </div>
    );
  };

  return (
    <div
      className="crm-modal-overlay-center"
      style={{
      position: "fixed",
      inset: 0,
      background: "rgba(0,0,0,0.5)",
      display: "flex",
      justifyContent: "center",
      alignItems: isMobile ? "flex-start" : "center",
      zIndex: 1000,
      padding: isMobile ? 8 : 16,
      overflowY: "auto",
    }}>
      <div
        className="crm-modal-form-shell"
        style={{
        background: theme.background,
        borderRadius: 8,
        width: "100%",
        maxWidth: 900,
        maxHeight: isMobile ? "min(96vh, 100dvh)" : "95vh",
        display: "flex",
        flexDirection: "column",
        boxShadow: "0 20px 60px rgba(0,0,0,0.15)",
        margin: isMobile ? "auto 0" : undefined,
      }}>
        <ModalHeader
          variant="gradient"
          gradient={`linear-gradient(135deg, ${theme.primary}, ${theme.primaryHover})`}
          onBack={onClose}
          title={bookingData ? `📅 Create Job from Booking` : `➕ Add New Job`}
          containerStyle={{ borderRadius: "8px 8px 0 0" }}
        />

        {/* Content */}
        <div style={{ flex: 1, overflow: "auto", padding: 16 }}>
          {/* Customer & Vehicle Row */}
          <div className="crm-form-two-col" style={{ marginBottom: 16 }}>
            {/* Customer Section */}
            <div style={{
              background: theme.surface,
              borderRadius: 6,
              padding: 12,
              border: `1px solid ${theme.border}`
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                <FiUser color={theme.primary} size={14} />
                <span style={{ fontWeight: 600, fontSize: 13 }}>Customer</span>
              </div>
              <div style={{ marginBottom: 8 }}>
                <PhoneInput
                  value={`${countryCodes[newJobDraft.phoneFormat] || ""}${newJobDraft.mobile}`}
                  onChange={(fullPhone, { countryCode, localNumber }) => {
                    setNewJobDraft(d => ({ ...d, mobile: localNumber, phoneFormat: countryCode }));
                    if (localNumber && localNumber.length >= 10) onMobileBlurPopulate(localNumber);
                  }}
                  defaultCountry={defaultPhoneCountry}
                />
              </div>
              <input
                placeholder="Customer Name"
                value={newJobDraft.customerName}
                onChange={e => setNewJobDraft(p => ({ ...p, customerName: e.target.value }))}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: `1px solid ${theme.border}`,
                  borderRadius: 4,
                  fontSize: 12,
                  boxSizing: "border-box"
                }}
              />
            </div>

            {/* Vehicle Section */}
            <div style={{
              background: theme.surface,
              borderRadius: 6,
              padding: 12,
              border: `1px solid ${theme.border}`
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10 }}>
                <FiTruck color={theme.primary} size={14} />
                <span style={{ fontWeight: 600, fontSize: 13 }}>Vehicle & Bay</span>
              </div>
              <div style={{ marginBottom: 8 }}>
                <VehicleTypeSelect
                  required
                  value={newJobDraft.vehicleType}
                  onChange={(vehicleType) => setNewJobDraft((p) => ({ ...p, vehicleType }))}
                  labelStyle={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: theme.textPrimary }}
                  selectStyle={{
                    padding: "8px 10px",
                    border: `1px solid ${theme.border}`,
                    borderRadius: 4,
                    fontSize: 12,
                    background: theme.background,
                  }}
                />
              </div>
              <input
                placeholder="Vehicle (e.g. KA01AB1234 - Baleno)"
                value={newJobDraft.vehicle}
                onChange={e => setNewJobDraft(p => ({ ...p, vehicle: e.target.value }))}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: `1px solid ${theme.border}`,
                  borderRadius: 4,
                  fontSize: 12,
                  marginBottom: 8,
                  boxSizing: "border-box"
                }}
              />
              <select
                value={newJobDraft.bay}
                onChange={e => setNewJobDraft(p => ({ ...p, bay: e.target.value }))}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: `1px solid ${theme.border}`,
                  borderRadius: 4,
                  fontSize: 12,
                  boxSizing: "border-box"
                }}
              >
                <option value="">Select Bay</option>
                {bays.map(bay => (
                  <option key={bay.id} value={bay.id}>
                    {bay.name} {bay.bay_number ? `(#${bay.bay_number})` : ''} - {bay.is_active ? 'Available' : 'Occupied'}
                  </option>
                ))}
              </select>
              {newJobDraft.existingVehicleList.length > 0 && (
                <div style={{ marginTop: 8, fontSize: 11, color: theme.textSecondary }}>
                  Known vehicles:
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                    {newJobDraft.existingVehicleList.map((v, idx) => (
                      <button
                        key={idx}
                        onClick={() => setNewJobDraft(p => ({
                          ...p,
                          vehicle: `${v.model} (${v.plate} - ${v.year})`,
                          vehicleType: v.vehicle_type || v.vehicleType || "",
                        }))}
                        style={{
                          padding: "4px 8px",
                          background: theme.selected,
                          border: `1px solid ${theme.primary}`,
                          borderRadius: 4,
                          fontSize: 10,
                          cursor: "pointer",
                          color: theme.primary
                        }}
                      >
                        {v.model} ({v.plate})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* CRM lead match — any booking with mobile (not tied to Reimage / vehicle_id) */}
          {newJobDraft.bookingInfo && newJobDraft.mobile?.trim() && (
            <div style={{ marginBottom: 16 }}>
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
          {newJobDraft.bookingInfo?.vehicle_id && (
            <div style={{
              background: theme.surface,
              borderRadius: 6,
              padding: 12,
              border: `1px solid ${theme.border}`,
              marginBottom: 16
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <input
                  type="checkbox"
                  id="reimageCheckbox"
                  checked={isReimage}
                  onChange={async (e) => {
                    const checked = e.target.checked;
                    setIsReimage(checked);
                    if (checked && newJobDraft.bookingInfo?.vehicle_id) {
                      setLoadingPreviousJobs(true);
                      try {
                        const response = await axios.get(
                          `${API_BASE}/jobs/vehicle/${newJobDraft.bookingInfo.vehicle_id}/previous`,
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

              {isReimage && (
                <div style={{ marginTop: 12 }}>
                  {loadingPreviousJobs ? (
                    <CrmSkeleton name="add-job-form-prev-jobs" loading layout="add-job-form-prev-jobs">
                      <div style={{ minHeight: 72, width: "100%" }} />
                    </CrmSkeleton>
                  ) : previousJobs.length > 0 ? (
                    <>
                      <label style={{ fontSize: 12, fontWeight: 500, display: "block", marginBottom: 6 }}>
                        Select Previous Job:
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

                            setNewJobDraft(prev => ({
                              ...prev,
                              bay: job.bay_id || "",
                              preInspectionNotes: job.pre_inspection || "",
                              selectedServices: mappedServices,
                              preJobSteps: job.stages?.filter(s => {
                                const st = String(s.stageType || s.stage_type || '').toLowerCase().replace(/-/g, '_');
                                if (st === 'service' || st === 'work') return false;
                                if (st === 'pre_job') return true;
                                if (/\s*[—–-]\s*/.test(s.name || '')) return false;
                                const name = (s.name || '').toUpperCase();
                                return name.includes('RECEIVED') || name.includes('INSPECTION');
                              }).map(s => ({
                                name: s.name,
                                staffId: s.staffId || null,
                                assignmentMode: s.staffId && String(s.staffId).startsWith('group_') ? "group" : "staff",
                                expertiseId: null
                              })) || JSON.parse(JSON.stringify(DEFAULT_PRE_JOB_STEPS)),
                              recheckSteps: job.stages?.filter(s => {
                                const st = String(s.stageType || s.stage_type || '').toLowerCase().replace(/-/g, '_');
                                if (st === 'service' || st === 'work' || st === 'pre_job') return false;
                                if (st === 'recheck') return true;
                                if (/\s*[—–-]\s*/.test(s.name || '')) return false;
                                const name = (s.name || '').toUpperCase();
                                return name.includes('READY') || name.includes('PICKUP');
                              }).map(s => ({
                                name: s.name,
                                staffId: s.staffId || null,
                                assignmentMode: s.staffId && String(s.staffId).startsWith('group_') ? "group" : "staff",
                                expertiseId: null
                              })) || JSON.parse(JSON.stringify(DEFAULT_RECHECK_STEPS)),
                              reimageSteps: job.stages?.filter(s => {
                                const st = String(s.stageType || s.stage_type || '').toLowerCase().replace(/-/g, '_');
                                if (st === 'service' || st === 'work' || st === 'pre_job' || st === 'recheck') return false;
                                if (st === 'reimage') return true;
                                if (/\s*[—–-]\s*/.test(s.name || '')) return false;
                                const name = (s.name || '').toUpperCase();
                                return name.includes('RE-IMAGE') || name.includes('REIMAGE');
                              }).map(s => ({
                                name: s.name,
                                staffId: s.staffId || null,
                                assignmentMode: s.staffId && String(s.staffId).startsWith('group_') ? "group" : "staff",
                                expertiseId: null
                              })) || JSON.parse(JSON.stringify(DEFAULT_REIMAGE_STEPS))
                            }));
                          }
                        }}
                        style={{
                          width: "100%",
                          padding: "8px 10px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: 4,
                          fontSize: 12,
                          marginBottom: 12
                        }}
                      >
                        <option value="">-- Select a previous job --</option>
                        {previousJobs.map(job => (
                          <option key={job.id} value={job.id}>
                            {job.job_code} - {new Date(job.created_at).toLocaleDateString()} ({job.status})
                          </option>
                        ))}
                      </select>

                      <label style={{ fontSize: 12, fontWeight: 500, display: "block", marginBottom: 6 }}>
                        Reimage Description (Optional):
                      </label>
                      <textarea
                        placeholder="Describe what went wrong with the previous job..."
                        value={reimageDescription}
                        onChange={(e) => setReimageDescription(e.target.value)}
                        style={{
                          width: "100%",
                          padding: "8px 10px",
                          border: `1px solid ${theme.border}`,
                          borderRadius: 4,
                          fontSize: 12,
                          minHeight: 60,
                          resize: "vertical",
                          boxSizing: "border-box",
                          fontFamily: "inherit"
                        }}
                      />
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

          {/* Services Section */}
          <div style={{
            background: theme.surface,
            borderRadius: 6,
            padding: 12,
            border: `1px solid ${theme.border}`,
            marginBottom: 16
          }}>
            <div style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <FiTool color={theme.primary} size={14} />
                  <span style={{ fontWeight: 600, fontSize: 13 }}>Services & Staff Assignment</span>
                </div>
                <span style={{ fontSize: 11, color: theme.textSecondary }}>
                  Staff: {freeStaff.length} free • {busyStaff.length} busy
                </span>
              </div>
              <div style={{ fontSize: 11, fontWeight: 600, color: theme.textSecondary, marginBottom: 6 }}>
                Add services
              </div>
              <div style={{
                border: `1px solid ${theme.border}`,
                borderRadius: 6,
                background: theme.background,
                overflow: "hidden"
              }}>
                <div style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 10px",
                  borderBottom: `1px solid ${theme.border}`,
                  background: theme.surface
                }}>
                  <FiSearch size={14} color={theme.textSecondary} style={{ flexShrink: 0 }} />
                  <input
                    type="text"
                    value={addServiceSearch}
                    onChange={(e) => setAddServiceSearch(e.target.value)}
                    placeholder="Search services..."
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      fontSize: 12,
                      background: "transparent",
                      color: theme.textPrimary
                    }}
                  />
                </div>
                <div style={{ maxHeight: 200, overflowY: "auto", padding: 4 }}>
                  {filteredServicesToAdd.length === 0 ? (
                    <div style={{ padding: "12px 10px", fontSize: 12, color: theme.textSecondary, textAlign: "center" }}>
                      {addServiceSearch.trim() ? "No services match your search" : "No services available"}
                    </div>
                  ) : (
                    filteredServicesToAdd.map((s) => {
                      const already = newJobDraft.selectedServices.some((x) => String(x.id) === String(s.id));
                      return (
                        <button
                          key={s.id}
                          type="button"
                          disabled={already}
                          onClick={() => addServiceToDraft(s)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            width: "100%",
                            textAlign: "left",
                            padding: "8px 10px",
                            marginBottom: 2,
                            border: `1px solid ${already ? theme.border : "transparent"}`,
                            borderRadius: 4,
                            fontSize: 12,
                            background: already ? theme.surface : theme.background,
                            color: already ? theme.textSecondary : theme.textPrimary,
                            cursor: already ? "default" : "pointer",
                            fontWeight: 500
                          }}
                        >
                          <span style={{ flex: 1 }}>{s.name}</span>
                          {s.category && (
                            <span style={{ fontSize: 10, color: theme.textSecondary, marginLeft: 8 }}>{s.category}</span>
                          )}
                          {already && (
                            <span style={{ fontSize: 10, color: theme.success, marginLeft: 8, fontWeight: 600 }}>Added</span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Pre-Job Steps (Collapsible) */}
            <div style={{ marginBottom: 8 }}>
              <button
                onClick={() => setExpandedSections(p => ({ ...p, preJob: !p.preJob }))}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 10px",
                  background: "#DBEAFE",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#1E40AF"
                }}
              >
                <span>📋 Pre-Job Steps ({newJobDraft.preJobSteps.length})</span>
                {expandedSections.preJob ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
              </button>
              {expandedSections.preJob && (
                <div style={{ padding: 8, background: "#F0F9FF", borderRadius: "0 0 4px 4px" }}>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 8,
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
                      onChange={(e) => handleAssignPrePostToCreatorChange(e.target.checked)}
                    />
                    Auto-assign pre &amp; post job steps to me
                  </label>
                  {newJobDraft.preJobSteps.map((step, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 11, color: theme.textSecondary, width: 100 }}>{step.name}</span>
                      {renderStaffSelect(step, (val) => setPreJobStepStaff(idx, val), toggleStepMode, 'preJob', idx)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Selected Services */}
            {newJobDraft.selectedServices.length === 0 ? (
              <div style={{ textAlign: "center", padding: 20, color: theme.textSecondary, fontSize: 13 }}>
                No services selected. Add services above to assign staff.
              </div>
            ) : (
              newJobDraft.selectedServices.map((svc) => (
                <div key={svc.id} style={{
                  background: "#DCFCE7",
                  borderRadius: 4,
                  padding: 10,
                  marginBottom: 8
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                    <span style={{ fontWeight: 600, fontSize: 12, color: "#166534" }}>🔧 {svc.name}</span>
                    <button
                      onClick={() => removeServiceFromDraft(svc.id)}
                      style={{
                        padding: "4px 8px",
                        background: "#FEE2E2",
                        border: "none",
                        borderRadius: 4,
                        color: "#B91C1C",
                        fontSize: 10,
                        cursor: "pointer"
                      }}
                    >
                      <FiX size={10} /> Remove
                    </button>
                  </div>
                  {svc.stepsAssigned.length === 0 ? (
                    <div style={{ fontSize: 11, color: theme.textSecondary }}>No work steps</div>
                  ) : (
                    svc.stepsAssigned.map((step, idx) => (
                      <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <span style={{ fontSize: 11, color: theme.textSecondary, width: 140, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {step.name}
                          {step.expertiseId && <span style={{ color: theme.warning, marginLeft: 4 }}>⚡</span>}
                        </span>
                        {renderStaffSelect(step, (val) => setServiceStepStaff(svc.id, idx, val), toggleStepMode, 'service', idx, svc.id)}
                      </div>
                    ))
                  )}
                </div>
              ))
            )}

            {/* Recheck Steps (Collapsible) */}
            <div style={{ marginBottom: 8 }}>
              <button
                onClick={() => setExpandedSections(p => ({ ...p, recheck: !p.recheck }))}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 10px",
                  background: "#FEF3C7",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#92400E"
                }}
              >
                <span>✅ Recheck / Payment ({newJobDraft.recheckSteps.length})</span>
                {expandedSections.recheck ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
              </button>
              {expandedSections.recheck && (
                <div style={{ padding: 8, background: "#FFFBEB", borderRadius: "0 0 4px 4px" }}>
                  {newJobDraft.recheckSteps.map((step, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 11, color: theme.textSecondary, width: 120 }}>{step.name}</span>
                      {renderStaffSelect(step, (val) => setRecheckStepStaff(idx, val), toggleStepMode, 'recheck', idx)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Reimage Steps (Collapsible) */}
            <div>
              <button
                onClick={() => setExpandedSections(p => ({ ...p, reimage: !p.reimage }))}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 10px",
                  background: "#FCE7F3",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#9F1239"
                }}
              >
                <span>🔄 Re-Image ({newJobDraft.reimageSteps.length})</span>
                {expandedSections.reimage ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
              </button>
              {expandedSections.reimage && (
                <div style={{ padding: 8, background: "#FDF2F8", borderRadius: "0 0 4px 4px" }}>
                  {newJobDraft.reimageSteps.map((step, idx) => (
                    <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: 11, color: theme.textSecondary, width: 100 }}>{step.name}</span>
                      {renderStaffSelect(step, (val) => setReimageStepStaff(idx, val), toggleStepMode, 'reimage', idx)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Pre-Inspection Notes */}
          <div style={{
            background: theme.surface,
            borderRadius: 6,
            padding: 12,
            border: `1px solid ${theme.border}`
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>📝 Pre-inspection Notes</span>
            </div>
            <textarea
              placeholder="Add any pre-inspection notes..."
              value={newJobDraft.preInspectionNotes}
              onChange={e => setNewJobDraft(p => ({ ...p, preInspectionNotes: e.target.value }))}
              style={{
                width: "100%",
                padding: "8px 10px",
                border: `1px solid ${theme.border}`,
                borderRadius: 4,
                fontSize: 12,
                minHeight: 60,
                resize: "vertical",
                boxSizing: "border-box",
                fontFamily: "inherit"
              }}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="crm-modal-footer" style={{ padding: "12px 18px", gap: 10 }}>
          <button
            onClick={onClose}
            style={{
              padding: "10px 20px",
              background: theme.background,
              border: `1px solid ${theme.border}`,
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
              color: theme.textSecondary
            }}
          >
            Cancel
          </button>
          <button
            onClick={proceedToBilling}
            disabled={loading}
            style={{
              padding: "10px 24px",
              background: `linear-gradient(135deg, ${theme.success}, #059669)`,
              border: "none",
              borderRadius: 6,
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              gap: 6,
              opacity: loading ? 0.7 : 1
            }}
          >
            <FiDollarSign size={14} />
            {loading ? "Creating..." : "Proceed to Billing"}
          </button>
        </div>
      </div>

      {/* Billing Modal */}
      {showBillingModal && (
        <PaymentBillingModal
          isOpen={showBillingModal}
          onClose={() => setShowBillingModal(false)}
          onConfirm={createJobWithBilling}
          customer={{
            name: newJobDraft.customerName,
            phone: newJobDraft.mobile
          }}
          vehicle={{
            model: newJobDraft.vehicle
          }}
          services={newJobDraft.selectedServices}
          servicesWithPrices={servicesWithPrices}
          tier={tier}
          locationId={newJobDraft.bookingInfo?.location_id}
          allServices={services}
          onSelectedServicesChange={(updated) =>
            setNewJobDraft((prev) => ({ ...prev, selectedServices: updated }))
          }
          onBuildServiceEntry={buildServiceEntry}
          jobOptionalFields={{
            tint_percent: newJobDraft.tint_percent,
            quality_of_tint: newJobDraft.quality_of_tint,
            additional_notes: newJobDraft.additional_notes,
          }}
          onJobOptionalFieldsChange={(patch) =>
            setNewJobDraft((prev) => ({ ...prev, ...patch }))
          }
          jobDeliveryFields={{
            requested_delivery_local: newJobDraft.requested_delivery_local,
            requested_delivery_at: newJobDraft.requested_delivery_at,
          }}
          onJobDeliveryFieldsChange={(patch) =>
            setNewJobDraft((prev) => ({ ...prev, ...patch }))
          }
        />
      )}
    </div>
  );
}
