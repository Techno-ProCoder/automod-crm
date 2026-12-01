import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiUserPlus,
  FiEdit,
  FiCircle,
  FiSearch,
  FiX,
  FiUser,
  FiPhone,
  FiMail,
  FiBriefcase,
  FiCreditCard,
  FiDollarSign,
  FiEye,
  FiEyeOff,
  FiAward,
  FiUsers,
  FiPlus,
  FiCheck,
  FiShield,
  FiMapPin,
  FiDownload,
  FiClock,
  FiCalendar,
  FiMessageSquare,
} from "react-icons/fi";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { getApiUrl, getApiPrefix } from "../../utils/apiPrefix";
import { useCompanyLocale } from "../../contexts/CompanyLocaleContext";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import StaffEmployeeFeedbackTab from "../../components/shared/StaffEmployeeFeedbackTab";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
  wageTypeBadgeStyle,
  daysOffPillStyle,
  expertisePillStyle,
} from "../../components/shared/staffTableUi";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { isStaffEmploymentInactive } from "../../utils/staffEmploymentStatus";
import { normalizeEmail } from "../../utils/emailNormalize";

function displayWageTypeLabel(wt) {
  if (!wt) return "Monthly";
  const l = String(wt).toLowerCase();
  if (l === "hourly" || l === "hour") return "Per Day";
  return wt;
}

function isPerDayWage(wt) {
  const l = String(wt || "").toLowerCase();
  return l === "hourly" || l === "hour" || l === "per day" || l === "perday";
}

function isMonthlyWage(wt) {
  return String(wt || "").toLowerCase() === "monthly";
}

function formatStaffTierDisplay(tierLevel) {
  if (tierLevel == null || tierLevel === "") return "—";
  const n = Number(tierLevel);
  if (Number.isNaN(n)) return "—";
  if (n === 11) return "1A";
  return String(n);
}

/** Tier 1 / 1A / same-tier 2 compensation is not visible to Tier 2; lower tiers stay visible. */
function tierLevelHidesCompensationFromTier2Viewer(tierLevel) {
  const n = Number(tierLevel);
  if (Number.isNaN(n)) return false;
  return n === 1 || n === 2 || n === 11;
}

/** Tier 2 Area Managers may assign tiers 2–5 only (create + edit on this page). */
const TIER2_STAFF_ROLE_OPTIONS = [
  { value: "2", label: "Tier 2 - Area Manager" },
  { value: "3", label: "Tier 3 - Store Manager" },
  { value: "4", label: "Tier 4 - Sales Rep" },
  { value: "5", label: "Tier 5 - Operations Staff" },
  { value: "6", label: "Tier 6 - Store Owner / Warehouse Manager" },
];

/** Tier 1 / 2 staff can be company- or region-scoped; location is optional (other tiers require a location). */
function isStaffTierWithOptionalLocation(tierLevelStr) {
  const n = parseInt(String(tierLevelStr), 10);
  return n === 1 || n === 2;
}

export default function Staff() {
  const { formatMoney, getCurrSym } = useCompanyLocale();
  const [staff, setStaff] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    role: "",
    mobile: "",
    email: "",
    sin: "",
    wageType: "Monthly",
    wageRate: "",
    monthlyAllottedDaysOff: "0",
    password: "",
    confirmPassword: "",
    services: [],
    expertiseTags: [],
    tierLevel: "", // Tier level for new staff (3-5 only for tier2)
    locationId: "", // Location ID for new staff
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [expertiseList, setExpertiseList] = useState([]);
  const [expertiseFormSearch, setExpertiseFormSearch] = useState("");
  const [locations, setLocations] = useState([]);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [userCompanyId, setUserCompanyId] = useState(null);

  // Group allocation state
  const [activeTab, setActiveTab] = useState('staff'); // 'staff' | 'groups' | 'employee-feedback'
  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState(null);
  const [groupFormData, setGroupFormData] = useState({
    name: "",
    description: "",
    expertiseId: "",
    memberIds: [],
  });
  
  // Transfer modal state (for moving staff from one group to another)
  const [transferModalData, setTransferModalData] = useState(null);
  // { staffId, staffName, currentGroupId, currentGroupName, busyOnJob, busyJobCode }
  const [transferMemberIds, setTransferMemberIds] = useState([]);
  // Array of { staffId, fromGroupId } for staff being transferred from other groups

  // View group details + membership history modal
  const [viewGroupModal, setViewGroupModal] = useState(null);

  // Staff documents modal state
  const [docsModal, setDocsModal] = useState({ open: false, staffId: null, staffName: "", staffTier: null });
  const [staffDocs, setStaffDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsAccess, setDocsAccess] = useState("full");
  const [docsMessage, setDocsMessage] = useState("");
  const [staffPage, setStaffPage] = useState(1);
  const [groupsPage, setGroupsPage] = useState(1);

  const [confirmationModal, setConfirmationModal] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: null,
  });

  const requestConfirmation = (title, message, onConfirm) => {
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

  useEffect(() => {
    // Get company_id from logged-in user
    const userData = localStorage.getItem('userData');
    if (userData) {
      try {
        const user = JSON.parse(userData);
        const companyId = user.company_id || user.companyId || null;
        setUserCompanyId(companyId);
      } catch (err) {
        console.error('Error parsing user data:', err);
      }
    }

    fetchStaff();
    fetchExpertise();
    fetchGroups();
  }, []);

  useEffect(() => {
    // Fetch locations when company_id is available
    if (userCompanyId) {
      fetchLocations();
    }
  }, [userCompanyId]);

  useEffect(() => {
    if (!showForm) setExpertiseFormSearch("");
  }, [showForm]);

  useEffect(() => {
    if (showForm && editingId) {
      setFormData((prev) => ({ ...prev, password: "", confirmPassword: "" }));
      setShowPassword(false);
      setShowConfirmPassword(false);
    }
  }, [showForm, editingId]);

  const fetchStaff = async (opts = {}) => {
    try {
      if (!opts?.silent) setLoading(true);
      const token = localStorage.getItem('accessToken');

      if (!token) {
        showError("Error", 'No authentication token found. Please login again.');
        return;
      }

      const res = await axios.get(getApiUrl('staff'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      // Handle both response formats: {success: true, staff: []} or direct array
      const staffData = res.data.staff || (Array.isArray(res.data) ? res.data : []);

      const normalized = staffData.map((s) => {
        const { password: _password, ...staffWithoutPassword } = s;
        return {
          ...staffWithoutPassword,
          services: Array.isArray(s.services)
          ? s.services
          : typeof s.services === 'string'
            ? s.services.split(',').map(t => t.trim()).filter(Boolean)
            : [],
        expertise_tags: Array.isArray(s.expertise_tags) ? s.expertise_tags : []
        };
      });
      setStaff(normalized);
    } catch (err) {
      console.error("Fetch staff error:", err);
      showError("Error", "Failed to fetch staff. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const fetchExpertise = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      const res = await axios.get(getApiUrl('expertise?active_only=true'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.success) setExpertiseList(res.data.expertise || []);
    } catch (err) {
      console.error('Fetch expertise error:', err);
    }
  };

  const fetchGroups = async () => {
    try {
      setGroupsLoading(true);
      const token = localStorage.getItem('accessToken');

      if (!token) return;

      // Use tier2 endpoint for location-specific groups
      const res = await axios.get(getApiUrl('tier2/staff-groups'), {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.data.success) {
        // Transform API response to match frontend format
        const transformedGroups = (res.data.groups || []).map(group => ({
          id: group.id,
          name: group.name,
          description: group.description,
          expertise_id: group.expertiseId || group.expertise_id,
          expertiseId: group.expertiseId || group.expertise_id,
          memberIds: group.memberIds || [],
          members: group.members || [],
          createdAt: group.createdAt
        }));
        setGroups(transformedGroups);
      }
    } catch (err) {
      console.error("Fetch groups error:", err);
    } finally {
      setGroupsLoading(false);
    }
  };

  const fetchLocations = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      if (!token) return;
      const res = await axios.get(getApiUrl('locations'), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.success) {
        // Filter locations by user's company_id if available
        let filteredLocations = res.data.locations || [];
        if (userCompanyId) {
          filteredLocations = filteredLocations.filter(loc =>
            String(loc.company_id) === String(userCompanyId)
          );
        }
        setLocations(filteredLocations);
      }
    } catch (err) {
      console.error('Fetch locations error:', err);
    }
  };

  const isStaffBusyOnActiveJob = (employee) => employee?.busy_on_active_job === true;

  const getStatusColor = (employee) => {
    return isStaffBusyOnActiveJob(employee) ? "#ef4444" : "#10b981";
  };

  const getStaffStatusLabel = (employee) =>
    isStaffBusyOnActiveJob(employee) ? "Unavail" : "Avail";
  const getStaffStatusTitle = (employee) =>
    isStaffBusyOnActiveJob(employee) ? "Unavailable" : "Available";

  const filteredStaff = useMemo(
    () =>
      Array.isArray(staff)
        ? staff.filter(
            (employee) =>
              `${employee.first_name} ${employee.last_name}`
                .toLowerCase()
                .includes(searchTerm.toLowerCase()) ||
              (employee.role && employee.role.toLowerCase().includes(searchTerm.toLowerCase())) ||
              (employee.email && employee.email.toLowerCase().includes(searchTerm.toLowerCase()))
          )
        : [],
    [staff, searchTerm]
  );

  const {
    slice: pagedStaffRows,
    total: staffFilteredTotal,
    safePage: staffSafePage,
    startIndex: staffStartIndex,
  } = usePagedSlice(filteredStaff, staffPage, STAFF_TABLE_PAGE_SIZE);

  const {
    slice: pagedGroups,
    total: groupsTotal,
    safePage: groupsSafePage,
    startIndex: groupsStartIndex,
  } = usePagedSlice(groups, groupsPage, STAFF_TABLE_PAGE_SIZE);

  useEffect(() => {
    setStaffPage(1);
  }, [searchTerm]);

  useEffect(() => {
    setGroupsPage(1);
  }, [groups.length]);

  useEffect(() => {
    if (staffPage !== staffSafePage) setStaffPage(staffSafePage);
  }, [staffPage, staffSafePage]);

  useEffect(() => {
    if (groupsPage !== groupsSafePage) setGroupsPage(groupsSafePage);
  }, [groupsPage, groupsSafePage]);

  const allowedMainTierValues = useMemo(() => new Set(["2", "3", "4", "5"]), []);

  const hideCompensationInForm = tierLevelHidesCompensationFromTier2Viewer(formData.tierLevel);
  const [revealSin, setRevealSin] = useState(false);

  const handleFormSubmit = async (e) => {
    e.preventDefault();

    if (!formData.tierLevel) {
      showError("Validation Error", "Please select a tier level");
      return;
    }

    if (!isStaffTierWithOptionalLocation(formData.tierLevel) && !formData.locationId) {
      showError("Validation Error", "Please select a location");
      return;
    }

    // Validate company_id
    if (!userCompanyId) {
      showError("Error", "Company information not found. Please login again.");
      return;
    }

    // Validate mobile number - must be exactly 10 digits
    if (!formData.mobile || formData.mobile.length !== 10) {
      showError("Validation Error", "Phone number must be exactly 10 digits");
      return;
    }

    // Validate passwords only when creating new staff or when password field is filled
    if (!editingId || formData.password) {
      if (formData.password && formData.password.length < 6) {
        showError("Validation Error", "Password must be at least 6 characters long");
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        showError("Validation Error", "Passwords do not match");
        return;
      }
    }

    try {
      setLoading(true);
      const hideCompOnSave = tierLevelHidesCompensationFromTier2Viewer(formData.tierLevel);
      const payload = {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        role: formData.role.trim(),
        mobile: formData.mobile.trim(),
        email: normalizeEmail(formData.email),
        sin: formData.sin.trim() || undefined,
        services: formData.services.map((s) => s.trim()).filter(Boolean),
        expertiseTags: Array.isArray(formData.expertiseTags) ? formData.expertiseTags : [],
        password: formData.password || undefined,
        tierLevel: formData.tierLevel ? parseInt(formData.tierLevel) : undefined,
        locationId: formData.locationId || undefined,
        companyId: userCompanyId,
      };
      if (!hideCompOnSave) {
        payload.wageType = formData.wageType;
        payload.wageRate = formData.wageRate;
        payload.monthlyAllottedDaysOff = isMonthlyWage(formData.wageType)
          ? formData.monthlyAllottedDaysOff
          : 0;
      }

      const token = localStorage.getItem('accessToken');

      if (!token) {
        showError("Error", 'No authentication token found. Please login again.');
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };
      let res;
      if (editingId) {
        res = await axios.put(
          getApiUrl(`staff/${editingId}`),
          payload,
          { headers }
        );
        if (res.data?.requiresApproval) {
          showSuccess("Submitted for approval", "Staff update request submitted for approval. A Tier 1A approver will review your changes.");
        } else if (res.data?.directUpdate) {
          setStaff((prev) =>
            Array.isArray(prev)
              ? prev.map((s) => (s.id === editingId ? res.data : s))
              : [res.data]
          );
          showSuccess("Updated", "Location and expertise changes applied. Tier 1 and Tier 1A have been notified.");
        } else {
          setStaff((prev) =>
            Array.isArray(prev)
              ? prev.map((s) => (s.id === editingId ? res.data : s))
              : [res.data]
          );
          showSuccess("Success", "Employee updated successfully!");
        }
      } else {
        res = await axios.post(getApiUrl('staff'), payload, { headers });
        setStaff((prev) => (Array.isArray(prev) ? [res.data, ...prev] : [res.data]));
        showSuccess("Success", "Employee created successfully!");
      }

      setShowForm(false);
      resetFormData();
      setEditingId(null);
    } catch (err) {
      console.error("Save staff error:", err);

      // Handle different error types
      if (err.response) {
        // Server responded with error status
        const errorMessage = err.response.data?.error ||
          (err.response.status === 400 ? "Email already exists. Please use a different email." :
            "Failed to save staff. Please check your input and try again.");
        showError("Error", errorMessage);
      } else if (err.request) {
        // Network error
        showError("Network Error", "Network error. Please check your connection and try again.");
      } else {
        // Other errors
        showError("Error", "An unexpected error occurred. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const resetFormData = () => {
    setFormData({
      firstName: "",
      lastName: "",
      role: "",
      mobile: "",
      email: "",
      sin: "",
      wageType: "Monthly",
      wageRate: "",
      monthlyAllottedDaysOff: "0",
      password: "",
      confirmPassword: "",
      services: [],
      expertiseTags: [],
      tierLevel: "",
      locationId: "",
    });
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const closeStaffForm = () => {
    setShowForm(false);
    setEditingId(null);
    resetFormData();
  };



  const handleEdit = (s) => {
    setEditingId(s.id);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setFormData({
      firstName: s.first_name || "",
      lastName: s.last_name || "",
      role: s.role || "",
      mobile: s.mobile || "",
      email: s.email || "",
      sin: s.sin_number || "",
      wageType: displayWageTypeLabel(s.wage_type) || "Monthly",
      wageRate: s.wage_rate || "",
      monthlyAllottedDaysOff:
        s.monthly_allotted_days_off != null && s.monthly_allotted_days_off !== ""
          ? String(s.monthly_allotted_days_off)
          : "0",
      password: "",
      confirmPassword: "",
      services: Array.isArray(s.services) ? s.services : (typeof s.services === 'string' ? s.services.split(',').map(t => t.trim()).filter(Boolean) : []),
      expertiseTags: Array.isArray(s.expertise_tags) ? s.expertise_tags : [],
      tierLevel: s.tier_level != null && s.tier_level !== "" ? String(s.tier_level) : "",
      locationId: s.location_id || "",
    });
    setShowForm(true);
  };

  const handleOpenDocs = async (s) => {
    setDocsModal({ open: true, staffId: s.id, staffName: `${s.first_name} ${s.last_name}`.trim(), staffTier: s.tier_level });
    setDocsLoading(true); setStaffDocs([]); setDocsAccess("full"); setDocsMessage("");
    try {
      const token = localStorage.getItem("accessToken");
      const prefix = getApiPrefix();
      const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
      const response = await axios.get(`${API}/${prefix}/staff-documents/staff/${s.id}/documents`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) { setStaffDocs(response.data.documents || []); setDocsAccess(response.data.access || "full"); setDocsMessage(response.data.message || ""); }
    } catch (err) { setDocsMessage(err.response?.data?.message || "Failed to fetch documents"); } finally { setDocsLoading(false); }
  };

  const handleDownloadDocsZip = async (staffId, staffName) => {
    try {
      const token = localStorage.getItem("accessToken");
      const prefix = getApiPrefix();
      const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
      const response = await axios.get(`${API}/${prefix}/staff-documents/staff/${staffId}/documents/download-zip`, { headers: { Authorization: `Bearer ${token}` }, responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a"); link.href = url; link.setAttribute("download", `${staffName.replace(/\s+/g, "_")}_documents.zip`);
      document.body.appendChild(link); link.click(); link.remove(); window.URL.revokeObjectURL(url);
      showSuccess("Success", "Documents downloaded as ZIP");
    } catch (err) { showError("Error", err.response?.data?.message || "Failed to download documents"); }
  };

  const handleRequestAccess = async (staffId) => {
    try {
      const token = localStorage.getItem("accessToken");
      const prefix = getApiPrefix();
      const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
      const response = await axios.post(`${API}/${prefix}/staff-documents/staff/${staffId}/request-access`, {}, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) { showSuccess("Success", "Document access request submitted"); setDocsAccess("pending"); setDocsMessage("Access request pending approval"); }
    } catch (err) { showError("Error", err.response?.data?.message || "Failed to submit request"); }
  };

  const handleAddStaff = () => {
    resetFormData();
    setEditingId(null);
    setShowForm(true);
  };

  // Handle SIN input - only numbers, max 9 digits
  const handleSinChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 9); // Remove non-digits, limit to 9
    setFormData({ ...formData, sin: value });
  };

  // Handle mobile input - only numbers, exactly 10 digits
  const handleMobileChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 10); // Remove non-digits, limit to 10
    setFormData({ ...formData, mobile: value });
  };

  // Group Management Functions
  const handleAddGroup = () => {
    setGroupFormData({ name: "", description: "", expertiseId: "", memberIds: [] });
    setTransferMemberIds([]);
    setEditingGroupId(null);
    setSelectedLocationId("");
    setShowGroupForm(true);
  };

  const formatGroupDate = (dateStr) => {
    if (!dateStr) return "—";
    try {
      return new Date(dateStr).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return "—";
    }
  };

  const formatHistoryReason = (reason) => {
    const labels = {
      created: "Created",
      transfer: "Transfer",
      removed: "Removed",
      added: "Added",
      group_deleted: "Group deleted",
    };
    return labels[reason] || reason || "—";
  };

  const handleViewGroup = async (group) => {
    setViewGroupModal({ group, history: [], loading: true, error: null });
    try {
      const token = localStorage.getItem('accessToken');
      const res = await axios.get(
        getApiUrl(`tier2/staff-groups/${group.id}/membership-history`),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setViewGroupModal({
        group,
        history: res.data.history || [],
        loading: false,
        error: null,
      });
    } catch (err) {
      console.error("Error fetching group history:", err);
      setViewGroupModal({
        group,
        history: [],
        loading: false,
        error: err.response?.data?.message || "Failed to load membership history",
      });
    }
  };

  const handleEditGroup = (group) => {
    setGroupFormData({
      name: group.name,
      description: group.description || "",
      expertiseId: group.expertiseId || group.expertise_id || "",
      memberIds: group.memberIds || (group.members ? group.members.map(m => m.staff_id || m.id) : []),
    });
    setTransferMemberIds([]);
    setEditingGroupId(group.id);
    // Try to infer location from first member
    const inferredLocationId = (() => {
      const firstMemberId = (group.memberIds && group.memberIds[0]) || (group.members && (group.members[0]?.staff_id || group.members[0]?.id));
      if (!firstMemberId) return "";
      const m = staff.find(s => s.id === firstMemberId);
      return m?.location_id ?? "";
    })();
    setSelectedLocationId(inferredLocationId ? String(inferredLocationId) : "");
    setShowGroupForm(true);
  };

  const handleGroupFormSubmit = async (e) => {
    e.preventDefault();

    if (!groupFormData.name.trim()) {
      showError("Validation Error", "Group name is required");
      return;
    }

    if (!groupFormData.expertiseId) {
      showError("Validation Error", "Please select an expertise");
      return;
    }

    // For create, require at least 2 members; for edit, require at least 1
    const totalMembers = groupFormData.memberIds.length;
    if (!editingGroupId && totalMembers < 2) {
      showError("Validation Error", "Please select at least two staff members to create a group");
      return;
    }
    if (editingGroupId && totalMembers === 0) {
      showError("Validation Error", "Please select at least one staff member");
      return;
    }

    try {
      setLoading(true);
      const token = localStorage.getItem('accessToken');

      // Separate transfer members from regular members
      const transferStaffIds = new Set(transferMemberIds.map((t) => String(t.staffId)));
      const regularMemberIds = groupFormData.memberIds.filter(
        (id) => !transferStaffIds.has(String(id))
      );

      const payload = {
        name: groupFormData.name.trim(),
        description: groupFormData.description.trim(),
        expertiseId: groupFormData.expertiseId,
        memberIds: regularMemberIds,
        transferMemberIds: transferMemberIds.length > 0 ? transferMemberIds : undefined,
        locationId: selectedLocationId || null,
      };

      // Use tier2 endpoint (routes to tier1 controller)
      if (editingGroupId) {
        await axios.put(
          getApiUrl(`tier2/staff-groups/${editingGroupId}`),
          payload,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        showSuccess("Success", "Group updated successfully!");
      } else {
        await axios.post(
          getApiUrl('tier2/staff-groups'),
          payload,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        showSuccess("Success", "Group created successfully!");
      }

      // Refresh groups list
      await fetchGroups();

      setShowGroupForm(false);
      setEditingGroupId(null);
      setGroupFormData({ name: "", description: "", expertiseId: "", memberIds: [] });
      setTransferMemberIds([]);
      setSelectedLocationId("");
    } catch (err) {
      console.error("Save group error:", err);
      showError("Error", err.response?.data?.message || err.response?.data?.error || "Failed to save group. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const toggleGroupMember = async (staffId) => {
    const staffMember = staff.find((s) => s.id === staffId);
    const isAlreadySelected = groupFormData.memberIds.includes(staffId);

    if (!isAlreadySelected && staffMember && isStaffEmploymentInactive(staffMember)) {
      return;
    }

    if (isAlreadySelected) {
      // Remove from selection
      setGroupFormData(prev => ({
        ...prev,
        memberIds: prev.memberIds.filter(id => id !== staffId),
      }));
      // Also remove from transferMemberIds if present
      setTransferMemberIds(prev => prev.filter(t => t.staffId !== staffId));
      return;
    }

    // Check if staff is already allocated to another group
    const allocatedGroup = groups.find(
      (group) =>
        group.id !== editingGroupId &&
        group.memberIds &&
        group.memberIds.includes(staffId)
    );

    if (allocatedGroup) {
      // Staff is in another group - check transfer eligibility via API
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(
          getApiUrl(`tier2/staff-groups/check-transfer/${staffId}`),
          { headers: { Authorization: `Bearer ${token}` } }
        );
        const {
          currentGroupId,
          currentGroupName,
          staffOnJob,
          staffJobCode,
          groupOnJob,
          groupJobCode,
        } = res.data;
        
        // Find the staff name
        const staffMember = staff.find(s => s.id === staffId);
        const staffName = staffMember 
          ? `${staffMember.first_name || ''} ${staffMember.last_name || ''}`.trim() || 'Unknown'
          : 'Unknown';
        
        // Open transfer modal
        setTransferModalData({
          staffId,
          staffName,
          currentGroupId: currentGroupId || allocatedGroup.id,
          currentGroupName: currentGroupName || allocatedGroup.name,
          staffOnJob: staffOnJob || false,
          staffJobCode: staffJobCode || null,
          groupOnJob: groupOnJob || false,
          groupJobCode: groupJobCode || null,
        });
      } catch (err) {
        console.error("Error checking transfer eligibility:", err);
        showError("Error", "Failed to check transfer eligibility");
      }
      return;
    }

    // Staff is not in any other group - add directly
    setGroupFormData(prev => ({
      ...prev,
      memberIds: [...prev.memberIds, staffId],
    }));
  };

  useLiveRefresh(fetchStaff);

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Staff Management</h1>
          <p style={{ margin: "4px 0 0", fontSize: "14px", color: "#64748b" }}>
            Manage and organize your workshop staff efficiently
          </p>
        </div>
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            background: "#fff7ed",
            border: "1px solid #fed7aa",
            borderRadius: "10px",
            padding: "8px 16px",
          }}>
            <FiUsers size={18} color="#ea580c" />
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: "18px", fontWeight: 700, color: "#ea580c" }}>
                {staff.length}
              </div>
              <div style={{ fontSize: "11px", color: "#9a3412" }}>Total Staff</div>
            </div>
          </div>
          <button
            style={{
              background: "transparent",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "8px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#64748b",
            }}
            onClick={fetchStaff}
            disabled={loading}
            title="Refresh staff list"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/></svg>
          </button>
          {activeTab === 'staff' && (
            <button
              style={styles.addButton}
              onClick={handleAddStaff}
              disabled={loading}
            >
              <FiUserPlus size={18} style={{ marginRight: "8px" }} />
              Add Staff
            </button>
          )}
          {activeTab === 'groups' && (
            <button
              style={styles.addButton}
              onClick={handleAddGroup}
              disabled={loading}
            >
              <FiPlus size={18} style={{ marginRight: "8px" }} />
              Create Group
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={styles.tabs}>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'staff' ? styles.activeTab : {}),
          }}
          onClick={() => setActiveTab('staff')}
        >
          <FiUser size={18} />
          <span>Staff</span>
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'groups' ? styles.activeTab : {}),
          }}
          onClick={() => setActiveTab('groups')}
        >
          <FiUsers size={18} />
          <span>Group Allocation</span>
        </button>
        <button
          style={{
            ...styles.tab,
            ...(activeTab === 'employee-feedback' ? styles.activeTab : {}),
          }}
          onClick={() => setActiveTab('employee-feedback')}
        >
          <FiMessageSquare size={18} />
          <span>Employee Feedback</span>
        </button>
      </div>

      {activeTab === 'staff' && (
        <>
          <div style={styles.controls}>
            <div style={styles.searchContainer}>
              <FiSearch style={styles.searchIcon} />
              <input
                type="text"
                placeholder="Search staff by name, role, or email..."
                style={styles.searchInput}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                disabled={loading}
              />
            </div>
          </div>

          <div style={{ ...styles.tableContainer, ...staffTableSurface, overflow: "hidden", padding: 0 }}>
            <div className={TIER1_TABLE_SCROLL} style={staffTableScrollWrap}>
            <table style={{ ...styles.table, ...staffTableLayout }}>
              <thead>
                <tr>
                  <th style={staffStickyTh({ width: "3%", textAlign: "center" })}>#</th>
                  <th style={staffStickyTh({ width: "11%" })}>Employee</th>
                  <th style={staffStickyTh({ width: "9%" })}>Role</th>
                  <th style={staffStickyTh({ width: "4%" })}>Tier</th>
                  <th style={staffStickyTh({ width: "26%" })}>Contact</th>
                  <th style={staffStickyTh({ width: "8%" })}>Wage Type</th>
                  <th style={staffStickyTh({ width: "9%" })}>Wage Rate</th>
                  <th style={staffStickyTh({ width: "7%" })}>Days off</th>
                  <th style={staffStickyTh({ width: "5%" })}>Status</th>
                  <th style={staffStickyTh({ width: "6%" })}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={10} style={{ padding: 0 }}>
                      <CrmSkeleton name="tier2-staff-table" loading layout="tier2-table-page">
                        <div style={{ minHeight: 260, width: "100%" }} />
                      </CrmSkeleton>
                    </td>
                  </tr>
                ) : pagedStaffRows.map((s, idx) => {
                  const rowNum = staffStartIndex + idx + 1;
                  const hideRowComp = tierLevelHidesCompensationFromTier2Viewer(s.tier_level);
                  const wageOk = !hideRowComp && s.wage_rate != null && s.wage_rate !== "";
                  const statusColor = getStatusColor(s);
                  return (
                  <tr key={s.id} style={styles.tr}>
                    <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{rowNum}</td>
                    <td style={{ ...styles.td, ...staffTdFixed() }} title={`${s.first_name || ""} ${s.last_name || ""}`.trim()}>
                      <span style={{ fontWeight: 600 }}>{s.first_name} {s.last_name}</span>
                    </td>
                    <td style={{ ...styles.td, ...staffTdFixed() }} title={s.role || ""}>{s.role || "—"}</td>
                    <td style={{ ...styles.td, ...staffTdFixed() }}>{formatStaffTierDisplay(s.tier_level)}</td>
                    <td style={{ ...styles.td, ...staffTdFixed() }} title={[s.mobile, s.email].filter(Boolean).join(" · ")}>
                      {[s.mobile, s.email].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td style={{ ...styles.td, ...staffTdFixed() }}>
                      {hideRowComp ? (
                        <span style={{ color: "#9CA3AF", fontSize: 11, fontWeight: 600, filter: "blur(2px)", userSelect: "none" }}>
                          Confidential
                        </span>
                      ) : (
                        <span style={wageTypeBadgeStyle(isMonthlyWage(s.wage_type))}>
                          {displayWageTypeLabel(s.wage_type) || "—"}
                        </span>
                      )}
                    </td>
                    <td style={{ ...styles.td, ...staffTdFixed() }}>
                      {hideRowComp
                        ? <span style={{ color: "#9CA3AF", letterSpacing: "0.12em", filter: "blur(3px)", userSelect: "none" }}>••••••</span>
                        : wageOk
                          ? (isPerDayWage(s.wage_type)
                              ? `${getCurrSym()}${s.wage_rate}/day`
                              : `${getCurrSym()}${s.wage_rate}/month`)
                          : "—"}
                    </td>
                    <td style={{ ...styles.td, ...staffTdFixed() }}>
                      {hideRowComp
                        ? <span style={{ color: "#9CA3AF", letterSpacing: "0.12em", filter: "blur(3px)", userSelect: "none" }}>••</span>
                        : isMonthlyWage(s.wage_type)
                          ? <span style={daysOffPillStyle()}>{s.monthly_allotted_days_off ?? 0} days</span>
                          : "—"}
                    </td>
                    <td style={{ ...styles.td, ...staffTdFixed() }}>
                      <span
                        title={getStaffStatusTitle(s)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          padding: "3px 6px",
                          borderRadius: "12px",
                          fontWeight: 600,
                          fontSize: "10px",
                          backgroundColor: statusColor === "#ef4444" ? "#FFF5EB" : "#F0FDF4",
                          border: statusColor === "#ef4444" ? "1px solid #FF7A00" : "1px solid #15803D",
                          color: statusColor === "#ef4444" ? "#FF7A00" : "#15803D",
                          maxWidth: "100%",
                          overflow: "hidden",
                        }}
                      >
                        <FiCircle color={statusColor === "#ef4444" ? "#FF7A00" : "#15803D"} size={10} />
                        {getStaffStatusLabel(s)}
                      </span>
                    </td>
                    <td style={{ ...styles.td, ...staffTdFixed(), overflow: "visible" }}>
                      <div style={{ ...styles.actionButtons, flexWrap: "nowrap" }}>
                        <button
                          style={styles.editButton}
                          onClick={() => handleEdit(s)}
                          disabled={loading}
                        >
                          <FiEdit size={16} />
                        </button>
                        <button
                          style={{ ...styles.editButton, background: "#FFF3E6", color: "#FF7A00" }}
                          onClick={() => handleOpenDocs(s)}
                          title="View Documents"
                        >
                          <FiDownload size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
                })}
              </tbody>
            </table>
            </div>
            {staffFilteredTotal > 0 && (
              <TablePagination
                page={staffPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={staffFilteredTotal}
                onPageChange={setStaffPage}
                itemLabel="staff"
              />
            )}
            {filteredStaff.length === 0 && !loading && (
              <div style={styles.noData}>No staff members found</div>
            )}
          </div>
        </>
      )}

      {/* Groups Tab */}
      {activeTab === 'groups' && (
        <div style={styles.groupsContainer}>
          {groupsLoading ? (
            <CrmSkeleton name="tier2-staff-groups" loading layout="tier2-table-page">
              <div style={{ minHeight: 220, width: "100%" }} />
            </CrmSkeleton>
          ) : groups.length === 0 ? (
            <div style={{ ...styles.noData, border: "1px solid #E5E5E5", borderRadius: "8px", background: "#fff" }}>
              No groups created yet. Click &quot;Create Group&quot; to start.
            </div>
          ) : (
            <div style={{ ...staffTableSurface, overflow: "hidden" }}>
              <div className={TIER1_TABLE_SCROLL} style={staffTableScrollWrap}>
                <table style={{ ...styles.table, ...staffTableLayout }}>
                  <thead>
                    <tr>
                      <th style={staffStickyTh({ width: "4%", textAlign: "center" })}>#</th>
                      <th style={staffStickyTh({ width: "14%" })}>Group</th>
                      <th style={staffStickyTh({ width: "18%" })}>Description</th>
                      <th style={staffStickyTh({ width: "12%" })}>Expertise</th>
                      <th style={staffStickyTh({ width: "5%", textAlign: "center" })}>Members</th>
                      <th style={staffStickyTh({ width: "39%" })}>Member names</th>
                      <th style={staffStickyTh({ width: "8%" })}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedGroups.map((group, gIdx) => {
                      const expertiseId = group.expertiseId || group.expertise_id;
                      const expertiseName = expertiseList.find(e => e.id === expertiseId)?.name || "—";
                      const groupMembers = group.members || [];
                      const namesJoined = groupMembers
                        .map((m) => {
                          const firstName = m.first_name || m.firstName || "";
                          const lastName = m.last_name || m.lastName || "";
                          return `${firstName} ${lastName}`.trim();
                        })
                        .filter(Boolean)
                        .join(", ");
                      const rowNum = groupsStartIndex + gIdx + 1;
                      return (
                        <tr key={group.id} style={{ ...styles.tr, background: gIdx % 2 === 0 ? "#fff" : "#f9fafb" }}>
                          <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{rowNum}</td>
                          <td style={{ ...styles.td, ...staffTdFixed(), fontWeight: 600 }} title={group.name}>{group.name}</td>
                          <td style={{ ...styles.td, ...staffTdFixed() }} title={group.description || ""}>
                            {group.description || "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {expertiseName !== "—" ? (
                              <span style={{ ...expertisePillStyle(), maxWidth: "100%", display: "inline-block", overflow: "hidden", textOverflow: "ellipsis" }}>{expertiseName}</span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", fontWeight: 600 }}>{groupMembers.length}</td>
                          <td style={{ ...styles.td, ...staffTdFixed() }} title={namesJoined}>
                            {namesJoined || "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), overflow: "visible" }}>
                            <div style={styles.groupActions}>
                              <button
                                type="button"
                                style={styles.groupViewBtn}
                                onClick={() => handleViewGroup(group)}
                                title="View Group Details"
                              >
                                <FiEye size={16} />
                              </button>
                              <button
                                type="button"
                                style={styles.groupEditBtn}
                                onClick={() => handleEditGroup(group)}
                                title="Edit Group"
                              >
                                <FiEdit size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <TablePagination
                page={groupsPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={groupsTotal}
                onPageChange={setGroupsPage}
                itemLabel="groups"
              />
            </div>
          )}
        </div>
      )}

      {/* Group Form Modal */}
      {showGroupForm && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={styles.modal}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingGroupId ? "Edit Group" : "Create Group"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => {
                  setEditingGroupId(null);
                  setSelectedLocationId("");
                }} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form style={styles.form} onSubmit={handleGroupFormSubmit}>
              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Group Details</h3>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>
                    <FiBriefcase style={styles.inputIcon} /> Location *
                  </label>
                  <select
                    value={selectedLocationId}
                    onChange={(e) => {
                      setSelectedLocationId(e.target.value);
                      // Clear selected members when location changes
                      setGroupFormData(prev => ({ ...prev, memberIds: [] }));
                    }}
                    style={styles.input}
                    required
                  >
                    <option value="">Select location (required)</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name} {loc.branch_code ? `(${loc.branch_code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>
                    <FiUsers style={styles.inputIcon} /> Group Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={groupFormData.name}
                    onChange={(e) =>
                      setGroupFormData({ ...groupFormData, name: e.target.value })
                    }
                    style={styles.input}
                    placeholder="Enter group name"
                  />
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>
                    <FiUsers style={styles.inputIcon} /> Description
                  </label>
                  <textarea
                    value={groupFormData.description}
                    onChange={(e) =>
                      setGroupFormData({ ...groupFormData, description: e.target.value })
                    }
                    style={{ ...styles.input, minHeight: "80px", resize: "vertical" }}
                    placeholder="Enter group description (optional)"
                  />
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>
                    <FiAward style={styles.inputIcon} /> Primary Expertise *
                  </label>
                  <select
                    value={groupFormData.expertiseId}
                    onChange={(e) => {
                      // Clear selected members when expertise changes
                      setGroupFormData({
                        ...groupFormData,
                        expertiseId: e.target.value,
                        memberIds: []
                      });
                    }}
                    style={styles.input}
                    required
                  >
                    <option value="">Select expertise (required)</option>
                    {expertiseList.map((exp) => (
                      <option key={exp.id} value={exp.id}>
                        {exp.name} {exp.category && `(${exp.category})`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={styles.formSection}>
                <h3 style={styles.sectionTitle}>Select Staff Members *</h3>
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
                  gap: "0.75rem",
                  maxHeight: "400px",
                  overflowY: "auto",
                  border: "1px solid #e5e7eb",
                  borderRadius: "8px",
                  padding: "1rem",
                  background: "#f9fafb"
                }}>
                  {(() => {
                    // Filter staff based on selected location and expertise
                    const filteredStaffForGroup = (groupFormData.expertiseId && selectedLocationId)
                      ? staff.filter(s => {
                        const memberExpertise = s.expertise_tags || [];
                        const selectedExpertiseId = parseInt(groupFormData.expertiseId);
                        const hasExpertise = memberExpertise.some(expId => parseInt(expId) === selectedExpertiseId);
                        const inLocation = String(s.location_id) === String(selectedLocationId);
                        return hasExpertise && inLocation;
                      })
                      : [];

                    if (!selectedLocationId || !groupFormData.expertiseId) {
                      return (
                        <div style={{
                          gridColumn: "1 / -1",
                          color: "#9ca3af",
                          fontSize: "0.875rem",
                          textAlign: "center",
                          padding: "2rem"
                        }}>
                          {(!selectedLocationId && !groupFormData.expertiseId) && 'Please select a location and expertise to see available staff.'}
                          {(selectedLocationId && !groupFormData.expertiseId) && 'Please select an expertise to see available staff.'}
                          {(!selectedLocationId && groupFormData.expertiseId) && 'Please select a location to see available staff.'}
                        </div>
                      );
                    }

                    if (filteredStaffForGroup.length === 0) {
                      return (
                        <div style={{
                          gridColumn: "1 / -1",
                          color: "#9ca3af",
                          fontSize: "0.875rem",
                          textAlign: "center",
                          padding: "2rem"
                        }}>
                          No staff available with the selected expertise.
                        </div>
                      );
                    }

                    // Get all staff IDs already allocated to other groups
                    const allAllocatedStaffIds = new Set();
                    groups.forEach((group) => {
                      if (group.id !== editingGroupId && group.memberIds) {
                        group.memberIds.forEach((id) => allAllocatedStaffIds.add(id));
                      }
                    });

                    return filteredStaffForGroup.map((s) => {
                      const isInactiveStaff = isStaffEmploymentInactive(s);
                      const isSelected = groupFormData.memberIds.includes(s.id);
                      const isAlreadyAllocated = allAllocatedStaffIds.has(s.id);
                      const isTransferMember = transferMemberIds.some((t) => t.staffId === s.id);
                      const memberExpertise = s.expertise_tags || [];
                      const matchingExpertise = groupFormData.expertiseId &&
                        memberExpertise.includes(parseInt(groupFormData.expertiseId));
                      // Find which group this staff is in (for allocated staff)
                      const allocatedGroup = isAlreadyAllocated ? groups.find(
                        (group) =>
                          group.id !== editingGroupId &&
                          group.memberIds &&
                          group.memberIds.includes(s.id)
                      ) : null;

                      return (
                        <div
                          key={s.id}
                          onClick={() => {
                            if (isInactiveStaff && !isSelected) return;
                            toggleGroupMember(s.id);
                          }}
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            padding: "0.75rem",
                            borderRadius: "8px",
                            border: `2px ${isAlreadyAllocated && !isSelected ? "dashed" : "solid"} ${isSelected ? "#FF7A00" : (isInactiveStaff ? "#9CA3AF" : (isAlreadyAllocated ? "#f59e0b" : "#e5e7eb"))}`,
                            background: isSelected ? "#FFF5EB" : (isInactiveStaff ? "#F3F4F6" : (isAlreadyAllocated ? "#fffbeb" : "white")),
                            cursor: isInactiveStaff && !isSelected ? "not-allowed" : "pointer",
                            transition: "all 0.2s",
                            position: "relative",
                            minHeight: "120px",
                            justifyContent: "center",
                            opacity: isInactiveStaff && !isSelected ? 0.65 : 1,
                          }}
                        >
                          <div style={{
                            position: "absolute",
                            top: "6px",
                            right: "6px",
                            width: "20px",
                            height: "20px",
                            borderRadius: "4px",
                            border: `2px solid ${isSelected ? "#FF7A00" : (isAlreadyAllocated ? "#f59e0b" : "#cbd5e1")}`,
                            background: isSelected ? "#FF7A00" : "white",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "white",
                            fontSize: "12px",
                            fontWeight: "bold"
                          }}>
                            {isSelected && "✓"}
                          </div>
                          {isAlreadyAllocated && !isSelected && (
                            <div style={{
                              position: "absolute",
                              top: "6px",
                              left: "6px",
                              background: "#f59e0b",
                              color: "white",
                              fontSize: "9px",
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: "4px",
                              textTransform: "uppercase"
                            }}>
                              Transfer
                            </div>
                          )}
                          {isTransferMember && isSelected && (
                            <div style={{
                              position: "absolute",
                              top: "6px",
                              left: "6px",
                              background: "#22c55e",
                              color: "white",
                              fontSize: "9px",
                              fontWeight: 700,
                              padding: "2px 6px",
                              borderRadius: "4px",
                              textTransform: "uppercase"
                            }}>
                              Moving
                            </div>
                          )}
                          <div style={{
                            width: "48px",
                            height: "48px",
                            borderRadius: "50%",
                            background: "#FF7A00",
                            color: "#fff",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            fontSize: "18px",
                            marginBottom: "8px"
                          }}>
                            {(s.first_name || "U").charAt(0).toUpperCase()}
                          </div>
                          <div style={{
                            textAlign: "center",
                            width: "100%"
                          }}>
                            <div style={{
                              fontWeight: 600,
                              color: "#1e293b",
                              fontSize: "13px",
                              marginBottom: "4px",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap"
                            }}>
                              {s.first_name} {s.last_name}
                            </div>
                            <div style={{
                              fontSize: "11px",
                              color: "#64748b",
                              marginBottom: matchingExpertise ? "4px" : "0"
                            }}>
                              {s.role}
                            </div>
                            {isInactiveStaff && (
                              <div style={{
                                fontSize: "10px",
                                color: "#6B7280",
                                fontWeight: 700,
                                marginTop: "4px",
                                textTransform: "uppercase"
                              }}>
                                Inactive
                              </div>
                            )}
                            {matchingExpertise && !isAlreadyAllocated && !isInactiveStaff && (
                              <div style={{
                                fontSize: "10px",
                                color: "#0e7490",
                                fontWeight: 600,
                                marginTop: "4px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px"
                              }}>
                                <span>✓</span> Match
                              </div>
                            )}
                            {isAlreadyAllocated && !isSelected && (
                              <div style={{
                                fontSize: "10px",
                                color: "#f59e0b",
                                fontWeight: 600,
                                marginTop: "4px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px",
                                flexDirection: "column"
                              }}>
                                <span>In: {allocatedGroup?.name || 'Another group'}</span>
                                <span style={{ fontSize: "9px", color: "#9ca3af" }}>Click to transfer</span>
                              </div>
                            )}
                            {isTransferMember && isSelected && (
                              <div style={{
                                fontSize: "10px",
                                color: "#22c55e",
                                fontWeight: 600,
                                marginTop: "4px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px"
                              }}>
                                Moving from {allocatedGroup?.name || 'group'}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
                <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.5rem" }}>
                  Selected: {groupFormData.memberIds.length} staff member(s)
                </div>
              </div>

              <button
                type="submit"
                style={styles.submitBtn}
              >
                {editingGroupId ? "Update Group" : "Create Group"}
              </button>
            </form>
          </div >
        </div >
      )}

      {/* View Group Details Modal */}
      {viewGroupModal && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "720px", width: "95%" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Group Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setViewGroupModal(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "1.5rem", maxHeight: "70vh", overflowY: "auto" }}>
              {(() => {
                const group = viewGroupModal.group;
                const expertiseId = group.expertiseId || group.expertise_id;
                const expertise = expertiseList.find((e) => e.id === expertiseId);
                const memberIds = group.memberIds || (group.members ? group.members.map((m) => m.staff_id || m.id) : []);
                const currentMembers = staff.filter((s) => memberIds.includes(s.id));
                const groupLocation = locations.find(
                  (loc) => String(loc.id) === String(group.location_id || group.locationId)
                );

                return (
                  <>
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: "12px",
                      marginBottom: "20px",
                      padding: "16px",
                      background: "#f9fafb",
                      borderRadius: "8px",
                      border: "1px solid #e5e7eb",
                    }}>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Group Name</div>
                        <div style={{ fontSize: "15px", fontWeight: 700, color: "#1f2937", marginTop: "4px" }}>{group.name}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Expertise</div>
                        <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{expertise?.name || group.expertiseName || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Location</div>
                        <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{groupLocation?.name || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Current Members</div>
                        <div style={{ fontSize: "14px", color: "#374151", marginTop: "4px" }}>{currentMembers.length}</div>
                      </div>
                    </div>

                    {group.description && (
                      <div style={{ marginBottom: "20px" }}>
                        <div style={{ fontSize: "12px", color: "#6b7280", fontWeight: 600, marginBottom: "6px" }}>Description</div>
                        <div style={{ fontSize: "14px", color: "#374151", lineHeight: 1.5 }}>{group.description}</div>
                      </div>
                    )}

                    <div style={{ marginBottom: "20px" }}>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#1f2937", marginBottom: "10px" }}>Current Staff</div>
                      {currentMembers.length > 0 ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                          {currentMembers.map((m) => (
                            <span key={m.id} style={{ padding: "6px 12px", background: "#FFF5EB", border: "1px solid #FF7A00", borderRadius: "20px", fontSize: "13px" }}>
                              {m.first_name} {m.last_name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: "13px", color: "#9ca3af" }}>No current members</div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#1f2937", marginBottom: "10px" }}>Membership History</div>
                      {viewGroupModal.loading ? (
                        <div style={{ padding: "24px", textAlign: "center", color: "#6b7280" }}>Loading history...</div>
                      ) : viewGroupModal.error ? (
                        <div style={{ padding: "12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "6px", color: "#dc2626", fontSize: "13px" }}>
                          {viewGroupModal.error}
                        </div>
                      ) : viewGroupModal.history.length === 0 ? (
                        <div style={{ fontSize: "13px", color: "#9ca3af" }}>No membership history recorded yet.</div>
                      ) : (
                        <div style={{ overflowX: "auto", border: "1px solid #e5e7eb", borderRadius: "8px" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                            <thead>
                              <tr style={{ background: "#f9fafb" }}>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>Staff</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>Joined</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>Left</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>Tenure</th>
                                <th style={{ padding: "10px 12px", textAlign: "left", borderBottom: "1px solid #e5e7eb" }}>Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {viewGroupModal.history.map((row, idx) => (
                                <tr key={`${row.staffId}-${row.joinedAt}-${idx}`} style={{ background: idx % 2 === 0 ? "#fff" : "#fafafa" }}>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>{row.staffName}</td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>{formatGroupDate(row.joinedAt)}</td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>
                                    {row.leftAt ? formatGroupDate(row.leftAt) : <span style={{ color: "#22c55e", fontWeight: 600 }}>Active</span>}
                                  </td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>
                                    {row.tenureDays != null ? `${row.tenureDays} day${row.tenureDays !== 1 ? "s" : ""}` : "—"}
                                  </td>
                                  <td style={{ padding: "10px 12px", borderBottom: "1px solid #f3f4f6" }}>{formatHistoryReason(row.changeReason)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="crm-modal-footer">
              <button
                type="button"
                className="crm-modal-btn crm-modal-btn-cancel"
                onClick={() => setViewGroupModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Confirmation Modal */}
      {transferModalData && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "450px" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Transfer Staff Member</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setTransferModalData(null)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "1.5rem" }}>
              <p style={{ fontSize: "14px", color: "#374151", marginBottom: "1rem" }}>
                <strong>{transferModalData.staffName}</strong> is currently in{" "}
                <strong style={{ color: "#f59e0b" }}>{transferModalData.currentGroupName}</strong>.
              </p>

              <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginBottom: "1rem" }}>
                <div style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  background: transferModalData.staffOnJob ? "#fef2f2" : "#f0fdf4",
                  border: `1px solid ${transferModalData.staffOnJob ? "#fecaca" : "#bbf7d0"}`,
                }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>Staff job status</div>
                  <div style={{ fontSize: "13px", color: transferModalData.staffOnJob ? "#991b1b" : "#166534" }}>
                    {transferModalData.staffOnJob
                      ? <>In active job <strong>{transferModalData.staffJobCode || "N/A"}</strong></>
                      : "Not on any active job"}
                  </div>
                </div>
                <div style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  background: transferModalData.groupOnJob ? "#fef2f2" : "#f0fdf4",
                  border: `1px solid ${transferModalData.groupOnJob ? "#fecaca" : "#bbf7d0"}`,
                }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#374151", marginBottom: "4px" }}>Group job status (step assignment)</div>
                  <div style={{ fontSize: "13px", color: transferModalData.groupOnJob ? "#991b1b" : "#166534" }}>
                    {transferModalData.groupOnJob
                      ? <>Group assigned to active job <strong>{transferModalData.groupJobCode || "N/A"}</strong></>
                      : "Group not on any active job"}
                  </div>
                </div>
              </div>

              {transferModalData.groupOnJob ? (
                <div style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: "8px",
                  padding: "1rem",
                  marginBottom: "1rem"
                }}>
                  <p style={{ fontSize: "14px", color: "#dc2626", fontWeight: 600, margin: 0 }}>
                    Cannot Transfer
                  </p>
                  <p style={{ fontSize: "13px", color: "#7f1d1d", margin: "0.5rem 0 0 0" }}>
                    This staff member's group is assigned to active job{" "}
                    <strong>{transferModalData.groupJobCode || "N/A"}</strong>.
                    They cannot be moved until the job is completed.
                  </p>
                </div>
              ) : (
                <p style={{ fontSize: "14px", color: "#6b7280", marginBottom: "1rem" }}>
                  Are you sure you want to move them to this group?
                </p>
              )}
              
              <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end", marginTop: "1.5rem" }}>
                <button
                  onClick={() => setTransferModalData(null)}
                  style={{
                    padding: "10px 20px",
                    borderRadius: "6px",
                    border: "1px solid #d1d5db",
                    background: "white",
                    color: "#374151",
                    fontWeight: 500,
                    cursor: "pointer"
                  }}
                >
                  Cancel
                </button>
                {!transferModalData.groupOnJob && (
                  <button
                    onClick={() => {
                      // Add to memberIds and transferMemberIds
                      setGroupFormData((prev) => ({
                        ...prev,
                        memberIds: [...prev.memberIds, transferModalData.staffId],
                      }));
                      setTransferMemberIds((prev) => [
                        ...prev,
                        {
                          staffId: transferModalData.staffId,
                          fromGroupId: transferModalData.currentGroupId
                        }
                      ]);
                      setTransferModalData(null);
                    }}
                    style={{
                      padding: "10px 20px",
                      borderRadius: "6px",
                      border: "none",
                      background: "#FF7A00",
                      color: "white",
                      fontWeight: 600,
                      cursor: "pointer"
                    }}
                  >
                    Confirm Transfer
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "employee-feedback" && (
        <div style={{ padding: "0 16px 24px" }}>
          <StaffEmployeeFeedbackTab attendanceApiBase={getApiUrl("attendance")} />
        </div>
      )}

      {/* Staff Form Modal */}
      {
        showForm && (
          <div style={styles.modalOverlay}>
            <div className="crm-modal-panel" style={styles.modal}>
              <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingId ? "Edit Employee" : "Add Employee"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                  }}
                  disabled={loading} aria-label="Close">
                <FiX />
              </button>
            </div>
              <form style={styles.form} onSubmit={handleFormSubmit}>
                {/* Personal Info */}
                <div style={styles.formSection}>
                  <h3 style={styles.sectionTitle}>Personal Information</h3>
                  <div style={styles.row}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiUser style={styles.inputIcon} /> First Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.firstName}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 50);
                          setFormData({ ...formData, firstName: value });
                        }}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter first name"
                        maxLength={50}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiUser style={styles.inputIcon} /> Last Name
                      </label>
                      <input
                        type="text"
                        value={formData.lastName}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 50);
                          setFormData({ ...formData, lastName: value });
                        }}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter last name (optional)"
                        maxLength={50}
                      />
                    </div>
                  </div>
                  <div style={styles.row}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiBriefcase style={styles.inputIcon} /> Role *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.role}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 50);
                          setFormData({ ...formData, role: value });
                        }}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter job role"
                        maxLength={50}
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiCreditCard style={styles.inputIcon} /> SIN Number
                      </label>
                      <div style={{ position: "relative", width: "100%" }}>
                        <input
                          type={revealSin ? "text" : "password"}
                          inputMode="numeric"
                          autoComplete="off"
                          value={formData.sin}
                          onChange={handleSinChange}
                          style={{ ...styles.input, paddingRight: 40 }}
                          disabled={loading}
                          placeholder="Enter SIN number (numbers only, optional)"
                          maxLength={9}
                        />
                        <span
                          role="img"
                          aria-label="Hover to reveal SIN"
                          title="Hover to reveal SIN"
                          onMouseEnter={() => setRevealSin(true)}
                          onMouseLeave={() => setRevealSin(false)}
                          style={{
                            position: "absolute",
                            right: 10,
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: "#64748b",
                            display: "inline-flex",
                            cursor: "default",
                          }}
                        >
                          {revealSin ? <FiEyeOff size={16} /> : <FiEye size={16} />}
                        </span>
                      </div>
                      <p style={{ fontSize: "0.72rem", color: "#64748b", marginTop: "0.35rem", marginBottom: 0 }}>
                        Hover the eye icon to reveal SIN
                      </p>
                    </div>
                  </div>
                </div>

                {/* Staff Assignment (create + edit; Tier 2: location/expertise apply immediately) */}
                <div style={styles.formSection}>
                    <h3 style={styles.sectionTitle}>Staff Assignment</h3>
                    {editingId && (
                      <p style={{ fontSize: "0.72rem", color: "#64748b", marginBottom: "0.5rem", marginTop: 0 }}>
                        Location and expertise updates apply immediately. Tier, wage, and other profile changes are submitted for Tier 1A approval.
                      </p>
                    )}
                    <div style={styles.row}>
                      <div style={styles.inputGroup}>
                        <label style={styles.label}>
                          <FiShield style={styles.inputIcon} /> Tier Level *
                        </label>
                        <select
                          value={formData.tierLevel}
                          onChange={(e) =>
                            setFormData({ ...formData, tierLevel: e.target.value, locationId: "" })
                          }
                          style={styles.input}
                          disabled={loading}
                          required
                        >
                          <option value="">Select Tier</option>
                          {TIER2_STAFF_ROLE_OPTIONS.filter((o) => allowedMainTierValues.has(o.value)).map(
                            (o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            )
                          )}
                          {editingId &&
                            formData.tierLevel &&
                            !allowedMainTierValues.has(String(formData.tierLevel)) && (
                              <option value={String(formData.tierLevel)} disabled>
                                {TIER2_STAFF_ROLE_OPTIONS.find(
                                  (o) => o.value === String(formData.tierLevel)
                                )?.label ||
                                  (String(formData.tierLevel) === "1"
                                    ? "Tier 1 - Company Admin"
                                    : String(formData.tierLevel) === "11"
                                      ? "Tier 1A - Approver"
                                      : `Tier ${formData.tierLevel}`)}
                              </option>
                            )}
                        </select>
                      </div>
                      <div style={styles.inputGroup}>
                        <label style={styles.label}>
                          <FiMapPin style={styles.inputIcon} />{" "}
                          {isStaffTierWithOptionalLocation(formData.tierLevel)
                            ? "Location (optional)"
                            : "Location *"}
                        </label>
                        <select
                          value={formData.locationId}
                          onChange={(e) =>
                            setFormData({ ...formData, locationId: e.target.value })
                          }
                          style={styles.input}
                          disabled={loading || !userCompanyId}
                          required={!isStaffTierWithOptionalLocation(formData.tierLevel)}
                        >
                          <option value="">
                            {isStaffTierWithOptionalLocation(formData.tierLevel)
                              ? "No location (optional)"
                              : "Select Location"}
                          </option>
                          {locations
                            .filter(loc => !userCompanyId || String(loc.company_id) === String(userCompanyId))
                            .map((loc) => (
                              <option key={loc.id} value={loc.id}>
                                {loc.name} {loc.branch_code ? `(${loc.branch_code})` : ""}
                              </option>
                            ))}
                        </select>
                        {!userCompanyId && (
                          <p style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.25rem" }}>
                            Company information not found
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                {/* Contact Info */}
                <div style={styles.formSection}>
                  <h3 style={styles.sectionTitle}>Contact Information</h3>
                  <div style={styles.row}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiPhone style={styles.inputIcon} /> Phone Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={formData.mobile}
                        onChange={handleMobileChange}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter phone number (10 digits)"
                        maxLength={10}
                        pattern="[0-9]{10}"
                      />
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiMail style={styles.inputIcon} /> Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 100);
                          setFormData({ ...formData, email: value });
                        }}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter email address"
                        maxLength={100}
                      />
                    </div>
                  </div>
                </div>

                {/* Account */}
                <div style={styles.formSection}>
                  <h3 style={styles.sectionTitle}>Account Settings</h3>
                  <div style={styles.row}>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiDollarSign style={styles.inputIcon} />
                        {editingId ? "New Password (leave blank to keep current)" : "Password *"}
                      </label>
                      <div style={styles.passwordContainer}>
                        <input
                          key={`staff-password-${editingId ?? "new"}`}
                          type={showPassword ? "text" : "password"}
                          name="staff-new-password"
                          autoComplete="new-password"
                          value={formData.password}
                          onChange={(e) => {
                            const value = e.target.value.slice(0, 128);
                            setFormData({ ...formData, password: value });
                          }}
                          onFocus={(e) => {
                            if (editingId) e.target.readOnly = false;
                          }}
                          readOnly={Boolean(editingId)}
                          style={{ ...styles.input, border: "none", padding: 0 }}
                          disabled={loading}
                          required={!editingId}
                          placeholder={editingId ? "Enter new password" : "Enter password (min 6 characters)"}
                          maxLength={128}
                          minLength={!editingId ? 6 : 0}
                        />
                        <button
                          type="button"
                          style={styles.passwordToggle}
                          onClick={() => setShowPassword(!showPassword)}
                          disabled={loading}
                        >
                          {showPassword ? <FiEyeOff /> : <FiEye />}
                        </button>
                      </div>
                    </div>
                    <div style={styles.inputGroup}>
                      <label style={styles.label}>
                        <FiDollarSign style={styles.inputIcon} />
                        {editingId ? "Confirm New Password" : "Confirm Password *"}
                      </label>
                      <div style={styles.passwordContainer}>
                        <input
                          key={`staff-confirm-password-${editingId ?? "new"}`}
                          type={showConfirmPassword ? "text" : "password"}
                          name="staff-confirm-password"
                          autoComplete="new-password"
                          value={formData.confirmPassword}
                          onChange={(e) => {
                            const value = e.target.value.slice(0, 128);
                            setFormData({ ...formData, confirmPassword: value });
                          }}
                          onFocus={(e) => {
                            if (editingId) e.target.readOnly = false;
                          }}
                          readOnly={Boolean(editingId)}
                          style={{ ...styles.input, border: "none", padding: 0 }}
                          disabled={loading}
                          required={!editingId}
                          placeholder={editingId ? "Confirm new password" : "Confirm password"}
                          maxLength={128}
                          minLength={!editingId ? 6 : 0}
                        />
                        <button
                          type="button"
                          style={styles.passwordToggle}
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                          disabled={loading}
                        >
                          {showConfirmPassword ? <FiEyeOff /> : <FiEye />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Compensation & Services */}
                <div style={styles.formSection}>
                  <h3 style={styles.sectionTitle}>Compensation & Services</h3>
                  {hideCompensationInForm ? (
                    <>
                      <p style={{ fontSize: "0.72rem", color: "#64748b", marginBottom: "0.75rem", marginTop: 0 }}>
                        Confidential — salary for Tier 1 / 1A / same-tier (2) is hidden from Tier 2. Lower tiers remain editable.
                      </p>
                      <div style={styles.row}>
                        <div style={styles.inputGroup}>
                          <label style={styles.label}>
                            <FiDollarSign style={styles.inputIcon} /> Wage Type
                          </label>
                          <select style={{ ...styles.input, background: "#F3F4F6", color: "#9CA3AF", cursor: "not-allowed" }} value="" disabled tabIndex={-1}>
                            <option value="">Confidential</option>
                          </select>
                        </div>
                        <div style={styles.inputGroup}>
                          <label style={styles.label}>
                            <FiDollarSign style={styles.inputIcon} /> Wage Rate
                          </label>
                          <input
                            type="text"
                            value="••••••"
                            disabled
                            readOnly
                            tabIndex={-1}
                            style={{ ...styles.input, background: "#F3F4F6", color: "#9CA3AF", cursor: "not-allowed", filter: "blur(3px)", pointerEvents: "none" }}
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {editingId && (
                        <p style={{ fontSize: "0.72rem", color: "#64748b", marginBottom: "0.5rem", marginTop: 0 }}>
                          Wage type, rate, and monthly days off changes require Tier 1A approval (location and expertise apply immediately).
                        </p>
                      )}
                      <div style={styles.row}>
                        <div style={styles.inputGroup}>
                          <label style={styles.label}>
                            <FiDollarSign style={styles.inputIcon} /> Wage Type
                          </label>
                          <select
                            value={formData.wageType}
                            onChange={(e) =>
                              setFormData({ ...formData, wageType: e.target.value })
                            }
                            style={styles.input}
                            disabled={loading}
                          >
                            <option value="Monthly">Monthly</option>
                            <option value="Per Day">Per Day</option>
                          </select>
                        </div>
                        <div style={styles.inputGroup}>
                          <label style={styles.label}>
                            <FiDollarSign style={styles.inputIcon} /> Wage Rate *
                          </label>
                          <input
                            type="number"
                            required
                            value={formData.wageRate}
                            onChange={(e) => {
                              const value = e.target.value;
                              // Allow only positive numbers, max 999999.99
                              if (value === '' || (parseFloat(value) >= 0 && parseFloat(value) <= 999999.99)) {
                                setFormData({ ...formData, wageRate: value });
                              }
                            }}
                            style={styles.input}
                            disabled={loading}
                            placeholder={
                              isMonthlyWage(formData.wageType)
                                ? "Monthly salary amount"
                                : "Rate per working day"
                            }
                            min="0"
                            max="999999.99"
                            step="0.01"
                          />
                        </div>
                      </div>
                      {isMonthlyWage(formData.wageType) && (
                        <div style={styles.row}>
                          <div style={styles.inputGroup}>
                            <label style={styles.label}>
                              <FiCalendar style={styles.inputIcon} /> Monthly allotted days off
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="31"
                              step="1"
                              value={formData.monthlyAllottedDaysOff}
                              onChange={(e) => {
                                const v = e.target.value;
                                if (v === "" || /^\d+$/.test(v)) {
                                  setFormData({ ...formData, monthlyAllottedDaysOff: v });
                                }
                              }}
                              style={styles.input}
                              disabled={loading}
                              placeholder="e.g. 5 — absences beyond this deduct pay"
                            />
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  <div style={styles.row}>
                    <div style={{ ...styles.inputGroup, flex: "2" }}>
                      <label style={styles.label}>
                        <FiBriefcase style={styles.inputIcon} /> Services
                      </label>
                      <input
                        type="text"
                        value={formData.services.join(", ")}
                        onChange={(e) => {
                          const value = e.target.value.slice(0, 500);
                          setFormData({
                            ...formData,
                            services: value.split(",").map(s => s.trim()).filter(Boolean),
                          });
                        }}
                        style={styles.input}
                        disabled={loading}
                        placeholder="Enter services (comma separated) e.g., Tinting, Oil Change, Repairs"
                        maxLength={500}
                      />
                    </div>
                  </div>
                  <div style={styles.row}>
                    <div style={{ ...styles.inputGroup, flex: "2" }}>
                      <label style={styles.label}>
                        <FiAward style={styles.inputIcon} /> Expertise Tags
                      </label>
                      {expertiseList.length > 0 && (
                        <div style={{ position: "relative", marginBottom: "8px" }}>
                          <FiSearch
                            size={16}
                            style={{
                              position: "absolute",
                              left: "10px",
                              top: "50%",
                              transform: "translateY(-50%)",
                              color: "#94a3b8",
                              pointerEvents: "none",
                            }}
                          />
                          <input
                            type="search"
                            value={expertiseFormSearch}
                            onChange={(e) => setExpertiseFormSearch(e.target.value)}
                            placeholder="Search by name or category..."
                            style={{
                              ...styles.input,
                              paddingLeft: "2.25rem",
                              marginBottom: 0,
                            }}
                            disabled={loading}
                            autoComplete="off"
                          />
                        </div>
                      )}
                      <div
                        style={{
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          background: "#f8fafc",
                          maxHeight: "280px",
                          overflowY: "auto",
                        }}
                      >
                        {expertiseList.length === 0 ? (
                          <div style={{ padding: "12px", color: "#9ca3af", fontSize: "13px" }}>
                            No expertise available
                          </div>
                        ) : (
                          (() => {
                            const q = expertiseFormSearch.trim().toLowerCase();
                            const filtered = q
                              ? expertiseList.filter((exp) => {
                                  const n = (exp.name || "").toLowerCase();
                                  const c = (exp.category || "").toLowerCase();
                                  return n.includes(q) || c.includes(q);
                                })
                              : expertiseList;
                            if (filtered.length === 0) {
                              return (
                                <div style={{ padding: "12px", color: "#9ca3af", fontSize: "13px" }}>
                                  No expertise matches your search.
                                </div>
                              );
                            }
                            return filtered.map((exp, idx) => {
                              const expIdStr = String(exp.id);
                              const isSelected = formData.expertiseTags.some(
                                (id) => String(id) === expIdStr
                              );
                              return (
                                <button
                                  key={exp.id}
                                  type="button"
                                  onClick={() => {
                                    setFormData((prev) => ({
                                      ...prev,
                                      expertiseTags: isSelected
                                        ? prev.expertiseTags.filter(
                                            (id) => String(id) !== expIdStr
                                          )
                                        : [...prev.expertiseTags, exp.id],
                                    }));
                                  }}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "8px",
                                    width: "100%",
                                    textAlign: "left",
                                    padding: "10px 12px",
                                    border: "none",
                                    borderBottom:
                                      idx < filtered.length - 1 ? "1px solid #e2e8f0" : "none",
                                    background: isSelected ? "#eff6ff" : "transparent",
                                    color: isSelected ? "#0369a1" : "#64748b",
                                    cursor: loading ? "default" : "pointer",
                                    fontSize: "13px",
                                    fontWeight: isSelected ? 600 : 400,
                                    transition: "background 0.15s",
                                  }}
                                  disabled={loading}
                                >
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div>{exp.name}</div>
                                    {exp.category && (
                                      <div
                                        style={{
                                          fontSize: "12px",
                                          color: "#94a3b8",
                                          fontWeight: 400,
                                          marginTop: "2px",
                                        }}
                                      >
                                        {exp.category}
                                      </div>
                                    )}
                                  </div>
                                  {isSelected ? (
                                    <FiCheck size={18} color="#FF7A00" style={{ flexShrink: 0 }} />
                                  ) : (
                                    <span style={{ width: 18, flexShrink: 0 }} aria-hidden />
                                  )}
                                </button>
                              );
                            });
                          })()
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  style={{ ...styles.submitBtn, opacity: loading ? 0.6 : 1 }}
                  disabled={loading}
                >
                  {loading ? "Processing..." : (editingId ? "Update Employee" : "Create Employee")}
                </button>
              </form>
            </div>
          </div>
        )
      }
      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={handleConfirmationAction}
        onCancel={closeConfirmation}
      />

      {/* Staff Documents Modal */}
      {docsModal.open && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modal, maxWidth: "600px" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Documents - {docsModal.staffName}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setDocsModal({ open: false, staffId: null, staffName: "", staffTier: null })} aria-label="Close">
                <FiX />
              </button>
            </div>
            <div style={{ padding: "16px", maxHeight: "60vh", overflowY: "auto" }}>
              {docsLoading ? (
                <CrmSkeleton name="tier2-staff-documents" loading layout="tier2-modal-list">
                  <div style={{ minHeight: 160, width: "100%" }} />
                </CrmSkeleton>
              ) : docsAccess === "restricted" ? (
                <div style={{ textAlign: "center", padding: "24px" }}>
                  <FiShield size={40} style={{ color: "#D1D5DB", marginBottom: "12px" }} />
                  <p style={{ color: "#6B7280", fontSize: "13px", marginBottom: "16px" }}>You need permission to view this staff member's documents.</p>
                  <button onClick={() => handleRequestAccess(docsModal.staffId)} style={{ padding: "10px 20px", background: "#FF7A00", color: "white", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>Request Access</button>
                </div>
              ) : docsAccess === "pending" ? (
                <div style={{ textAlign: "center", padding: "24px" }}>
                  <FiClock size={40} style={{ color: "#F59E0B", marginBottom: "12px" }} />
                  <p style={{ color: "#6B7280", fontSize: "13px" }}>{docsMessage || "Your access request is pending approval"}</p>
                </div>
              ) : staffDocs.length === 0 ? (
                <p style={{ textAlign: "center", color: "#6B7280", fontSize: "13px", padding: "24px" }}>No documents uploaded by this staff member</p>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
                    <button onClick={() => handleDownloadDocsZip(docsModal.staffId, docsModal.staffName)} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "8px 16px", background: "#FF7A00", color: "white", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>
                      <FiDownload size={14} /> Download All (ZIP)
                    </button>
                  </div>
                  {staffDocs.map((doc) => (
                    <div key={doc.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "8px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", flex: 1, minWidth: 0 }}>
                        <div style={{ width: "32px", height: "32px", borderRadius: "6px", background: "#FFF3E6", color: "#FF7A00", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <FiDownload size={14} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: "13px", fontWeight: "600", color: "#1A1A1A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.original_file_name}</p>
                          <p style={{ margin: "2px 0 0 0", fontSize: "11px", color: "#6B7280" }}>{doc.document_type} &bull; {(doc.file_size / 1024).toFixed(1)} KB &bull; {new Date(doc.created_at).toLocaleDateString()}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Updated styles with better spacing and consistent colors
const styles = {
  container: {
    fontFamily: "'Inter', sans-serif",
    padding: "24px",
    background: "#ffffff",
    minHeight: "100vh",
    boxSizing: "border-box"
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    marginBottom: "28px"
  },
  title: {
    color: "#FF7A00",
    fontSize: "28px",
    fontWeight: 700,
    margin: 0
  },
  addButton: {
    background: "linear-gradient(135deg, #FF7A00 0%, #FF7A00 100%)",
    color: "#fff",
    border: "none",
    padding: "12px 20px",
    borderRadius: "10px",
    fontWeight: 600,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    boxShadow: "0 4px 12px rgba(37,99,235,0.3)",
    transition: "all 0.2s ease"
  },
  controls: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "24px",
    flexWrap: "wrap",
    gap: "16px"
  },
  searchContainer: {
    position: "relative",
    flex: "1",
    minWidth: "280px",
    maxWidth: "450px"
  },
  searchIcon: {
    position: "absolute",
    left: "14px",
    top: "50%",
    transform: "translateY(-50%)",
    color: "#64748b"
  },
  searchInput: {
    width: "100%",
    padding: "14px 14px 14px 44px",
    borderRadius: "8px",
    border: "1px solid #e2e8f0",
    fontSize: "14px",
    boxSizing: "border-box",
    background: "#f8fafc"
  },
  tableContainer: {
    overflowX: "auto",
    background: "white",
    borderRadius: "10px",
    boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
    position: "relative"
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    minWidth: 0
  },
  tableHeader: {
    background: "#f1f5f9"
  },
  th: {
    textAlign: "left",
    padding: "16px 20px",
    fontSize: "14px",
    color: "#64748b",
    fontWeight: 600
  },
  tr: {
    borderBottom: "1px solid #e2e8f0"
  },
  td: {
    padding: "16px 20px",
    fontSize: "14px",
    color: "#334155",
    verticalAlign: "middle"
  },
  employeeInfo: {
    display: "flex",
    alignItems: "center",
    gap: "14px"
  },
  avatar: {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    background: "#FF7A00",
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "16px"
  },
  name: {
    fontWeight: 600,
    fontSize: "15px"
  },
  id: {
    fontSize: "13px",
    color: "#64748b",
    marginTop: "2px"
  },
  contact: {
    display: "flex",
    flexDirection: "column"
  },
  email: {
    fontSize: "13px",
    color: "#64748b",
    marginTop: "2px"
  },
  statusContainer: {
    display: "flex",
    alignItems: "center",
    gap: "8px"
  },
  status: {
    fontWeight: 600,
    fontSize: "14px"
  },
  actionButtons: {
    display: "flex",
    gap: "10px"
  },
  editButton: {
    background: "#e0f2fe",
    border: "none",
    padding: "8px 12px",
    borderRadius: "8px",
    cursor: "pointer",
    color: "#0284c7"
  },

  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.4)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999
  },
  modal: {
    background: "#fff",
    borderRadius: "8px",
    padding: 0,
    width: "90%",
    maxWidth: "920px",
    maxHeight: "90vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
    scrollbarWidth: "none",
    msOverflowStyle: "none",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "28px"
  },
  closeBtn: {
    border: "none",
    background: "transparent",
    cursor: "pointer",
    color: "#64748b"
  },
  formShell: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    minHeight: 0,
    margin: 0,
  },
  formBody: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
    flex: 1,
    minHeight: 0,
    overflowY: "auto",
    padding: "20px",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: "20px"
  },
  formSection: {
    display: "flex",
    flexDirection: "column",
    gap: "16px",
    paddingBottom: "16px",
    borderBottom: "1px solid #f1f5f9"
  },
  sectionTitle: {
    fontWeight: 600,
    fontSize: "17px",
    color: "#FF7A00",
    marginBottom: "8px"
  },
  row: {
    display: "flex",
    gap: "20px",
    flexWrap: "wrap"
  },
  inputGroup: {
    display: "flex",
    flexDirection: "column",
    flex: 1,
    minWidth: "220px"
  },
  label: {
    fontSize: "14px",
    fontWeight: 500,
    marginBottom: "6px",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    color: "#374151"
  },
  inputIcon: {
    color: "#64748b"
  },
  input: {
    padding: "12px 14px",
    borderRadius: "8px",
    border: "1px solid #cbd5e1",
    fontSize: "14px",
    width: "100%",
    boxSizing: "border-box",
    transition: "border-color 0.2s ease",
  },
  passwordContainer: {
    display: "flex",
    alignItems: "center",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    padding: "2px 10px"
  },
  passwordToggle: {
    background: "transparent",
    border: "none",
    cursor: "pointer",
    color: "#64748b"
  },
  submitBtn: {
    background: "#FF7A00",
    color: "#fff",
    padding: "14px 20px",
    borderRadius: "10px",
    border: "none",
    fontWeight: 600,
    cursor: "pointer",
    marginTop: "20px",
    fontSize: "15px"
  },
  loading: {
    padding: "24px",
    textAlign: "center",
    color: "#64748b",
    fontSize: "16px"
  },
  noData: {
    padding: "48px",
    textAlign: "center",
    color: "#64748b",
    fontSize: "16px"
  },
  // Tab styles
  tabs: {
    display: "flex",
    gap: "8px",
    marginBottom: "24px",
    borderBottom: "2px solid #e5e7eb",
    paddingBottom: "0",
  },
  tab: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "12px 24px",
    border: "none",
    background: "transparent",
    color: "#64748b",
    fontSize: "15px",
    fontWeight: 600,
    cursor: "pointer",
    borderBottom: "3px solid transparent",
    marginBottom: "-2px",
    transition: "all 0.2s ease",
  },
  activeTab: {
    color: "#FF7A00",
    borderBottomColor: "#FF7A00",
  },
  // Group styles
  groupsContainer: {
    padding: "8px 0",
  },
  groupsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
    gap: "20px",
  },
  groupCard: {
    background: "white",
    borderRadius: "12px",
    padding: "20px",
    boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
    border: "1px solid #e5e7eb",
    transition: "all 0.2s ease",
  },
  groupHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: "16px",
  },
  groupName: {
    margin: 0,
    fontSize: "18px",
    fontWeight: 700,
    color: "#1e293b",
    marginBottom: "4px",
  },
  groupDescription: {
    margin: 0,
    fontSize: "13px",
    color: "#64748b",
    marginTop: "6px",
  },
  groupActions: {
    display: "flex",
    gap: "8px",
  },
  groupViewBtn: {
    background: "#eff6ff",
    border: "1px solid #bfdbfe",
    padding: "8px",
    borderRadius: "6px",
    cursor: "pointer",
    color: "#2563eb",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  groupEditBtn: {
    background: "#e0f2fe",
    border: "none",
    padding: "8px",
    borderRadius: "6px",
    cursor: "pointer",
    color: "#0284c7",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },

  groupMeta: {
    display: "flex",
    gap: "16px",
    marginBottom: "16px",
    paddingBottom: "12px",
    borderBottom: "1px solid #f1f5f9",
  },
  groupMetaItem: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    fontSize: "13px",
    color: "#475569",
    fontWeight: 500,
  },
  groupMembers: {
    marginTop: "12px",
  },
  groupMembersLabel: {
    fontSize: "13px",
    fontWeight: 600,
    color: "#64748b",
    marginBottom: "10px",
  },
  membersList: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  },
  memberChip: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "#f1f5f9",
    padding: "6px 12px",
    borderRadius: "20px",
    fontSize: "13px",
    color: "#334155",
  },
  memberAvatar: {
    width: "24px",
    height: "24px",
    borderRadius: "50%",
    background: "#FF7A00",
    color: "white",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "11px",
    fontWeight: 700,
  },
  memberName: {
    fontWeight: 500,
  },
};