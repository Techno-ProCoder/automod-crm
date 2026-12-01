import React, { useState, useEffect, useMemo } from "react";
import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import axios from "axios";
import {
  FiUserPlus,
  FiEdit,
  FiSearch,
  FiX,
  FiMapPin,
  FiAlertCircle,
  FiUser,
  FiUsers,
  FiBriefcase,
  FiMail,
  FiPhone,
  FiPlus,
  FiRefreshCw,
  FiAward,
  FiEye,
  FiEyeOff,
  FiCheck,
  FiDownload,
  FiClock,
  FiShield,
  FiCircle,
  FiLock,
} from "react-icons/fi";
import ConfirmationModal from "../../components/shared/ConfirmationModal";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import {
  staffTableScrollWrap,
  staffTableSurface,
  staffTableLayout,
  staffStickyTh,
  staffTdFixed,
  expertisePillStyle,
} from "../../components/shared/staffTableUi";
import { TIER1_TABLE_SCROLL } from "../../utils/tier1Responsive";
import { isStaffEmploymentInactive } from "../../utils/staffEmploymentStatus";
import { normalizeEmail } from "../../utils/emailNormalize";
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function formatStaffTierDisplay(tierLevel) {
  if (tierLevel == null || tierLevel === "") return "—";
  const n = Number(tierLevel);
  if (Number.isNaN(n)) return "—";
  if (n === 11) return "1A";
  return String(n);
}

/** Tier 3 store users may assign tiers 3–5 (create + edit). */
const TIER3_STAFF_ROLE_OPTIONS = [
  { value: "3", label: "Tier 3 - Store Manager" },
  { value: "4", label: "Tier 4 - Sales Rep" },
  { value: "5", label: "Tier 5 - Operations Staff" },
];

const theme = {
  primary: "#FF7A00",
  secondary: "#2E2E2E",
  background: "#FFFFFF",
  border: "#E5E5E5",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  error: "#FF5757",
  cards: "#F9F9F9",
  success: "#10B981",
  warning: "#f59e0b",
  hover: "#F9FAFB"
};

export default function Tier3Staff() {
  const [staff, setStaff] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [staffListLoading, setStaffListLoading] = useState(true);
  const [formSaving, setFormSaving] = useState(false);
  const [staffError, setStaffError] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [userLocationId, setUserLocationId] = useState(null);
  const [userCompanyId, setUserCompanyId] = useState(null);
  const [expertiseList, setExpertiseList] = useState([]);
  const [expertiseFormSearch, setExpertiseFormSearch] = useState("");
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    role: "",
    mobile: "",
    email: "",
    password: "",
    confirmPassword: "",
    services: [],
    expertiseTags: [],
    tierLevel: "",
  });
  const [showPassword, setShowPassword] = useState(false);

  // Staff documents modal state
  const [docsModal, setDocsModal] = useState({ open: false, staffId: null, staffName: "", staffTier: null });
  const [staffDocs, setStaffDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsAccess, setDocsAccess] = useState("full");
  const [docsMessage, setDocsMessage] = useState("");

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

  // Group allocation state
  const [activeTab, setActiveTab] = useState('staff');
  const [groups, setGroups] = useState([]);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState(null);
  const [groupFormData, setGroupFormData] = useState({
    name: "",
    description: "",
    expertiseId: "",
    memberIds: [],
  });
  const [staffPage, setStaffPage] = useState(1);
  const [groupsPage, setGroupsPage] = useState(1);
  
  // Transfer modal state (for moving staff from one group to another)
  const [transferModalData, setTransferModalData] = useState(null);
  // { staffId, staffName, currentGroupId, currentGroupName, busyOnJob, busyJobCode }
  const [transferMemberIds, setTransferMemberIds] = useState([]);
  // Array of { staffId, fromGroupId } for staff being transferred from other groups

  // View group details + membership history modal
  const [viewGroupModal, setViewGroupModal] = useState(null);

  useEffect(() => {
    const user = JSON.parse(localStorage.getItem('userData') || '{}');
    setUserLocation(user.location_name || 'Location Not Set');
    setUserLocationId(user.location_id || user.locationId || null);
    const companyId = user.company_id || user.companyId || null;
    setUserCompanyId(companyId);
    fetchStaff();
    fetchExpertise();
    fetchGroups();
  }, []);

  useEffect(() => {
    if (!showForm) setExpertiseFormSearch("");
  }, [showForm]);

  useEffect(() => {
    if (showForm && editingId) {
      setFormData((prev) => ({ ...prev, password: "", confirmPassword: "" }));
      setShowPassword(false);
    }
  }, [showForm, editingId]);

  const fetchStaff = async (opts = {}) => {
    try {
      if (!opts?.silent) setStaffListLoading(true);
      setStaffError(null);
      const token = localStorage.getItem('accessToken');
      const res = await axios.get(`${API_URL}/tier3/staff`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const staffArray = res.data?.success && Array.isArray(res.data.staff)
        ? res.data.staff
        : (Array.isArray(res.data) ? res.data : []);
      const normalized = staffArray.map((s) => {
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
      setStaffListLoading(false);
    } catch (err) {
      console.error("Error fetching staff:", err);
      const message = err.response?.data?.message || err.message || "Failed to load staff.";
      setStaffError(message);
      setStaff([]);
      setStaffListLoading(false);
    }
  };

  const fetchExpertise = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const { data } = await axios.get(`${API_URL}/tier3/expertise?active_only=true`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data?.success) setExpertiseList(data.expertise || []);
    } catch (err) {
      console.error('Error fetching expertise:', err);
    }
  };

  const fetchGroups = async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const res = await axios.get(`${API_URL}/tier3/staff-groups`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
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
      console.error("Error fetching groups:", err);
    }
  };

  const filteredStaff = useMemo(
    () =>
      staff.filter((s) =>
        `${s.first_name} ${s.last_name} ${s.role || ""} ${s.email || ""}`
          .toLowerCase()
          .includes(searchTerm.toLowerCase())
      ),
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

  const isStaffBusyOnActiveJob = (employee) => employee?.busy_on_active_job === true;

  const getStatusColor = (employee) =>
    isStaffBusyOnActiveJob(employee) ? "#FF7A00" : "#15803D";
  const getStaffStatusLabel = (employee) =>
    isStaffBusyOnActiveJob(employee) ? "Unavail" : "Avail";
  const getStaffStatusTitle = (employee) =>
    isStaffBusyOnActiveJob(employee) ? "Unavailable" : "Available";

  const allowedTier3MainValues = useMemo(() => new Set(["3", "4", "5"]), []);

  // Handlers
  const handleAddStaff = () => { resetFormData(); setEditingId(null); setShowForm(true); };

  const handleEdit = (s) => {
    setShowPassword(false);
    setFormData({
      firstName: s.first_name || "", lastName: s.last_name || "", role: s.role || "",
      mobile: s.mobile || "", email: s.email || "",
      password: "", confirmPassword: "", services: s.services || [],
      expertiseTags: s.expertise_tags || [],
      tierLevel: s.tier_level != null && s.tier_level !== "" ? String(s.tier_level) : "",
    });
    setEditingId(s.id);
    setShowForm(true);
  };



  const handleOpenDocs = async (s) => {
    setDocsModal({ open: true, staffId: s.id, staffName: `${s.first_name} ${s.last_name}`.trim(), staffTier: s.tier_level });
    setDocsLoading(true); setStaffDocs([]); setDocsAccess("full"); setDocsMessage("");
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${API_URL}/tier3/staff-documents/staff/${s.id}/documents`, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) { setStaffDocs(response.data.documents || []); setDocsAccess(response.data.access || "full"); setDocsMessage(response.data.message || ""); }
    } catch (err) { setDocsMessage(err.response?.data?.message || "Failed to fetch documents"); } finally { setDocsLoading(false); }
  };

  const handleDownloadDocsZip = async (staffId, staffName) => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.get(`${API_URL}/tier3/staff-documents/staff/${staffId}/documents/download-zip`, { headers: { Authorization: `Bearer ${token}` }, responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a"); link.href = url; link.setAttribute("download", `${staffName.replace(/\s+/g, "_")}_documents.zip`);
      document.body.appendChild(link); link.click(); link.remove(); window.URL.revokeObjectURL(url);
      showSuccess("Success", "Documents downloaded as ZIP");
    } catch (err) { showError("Error", err.response?.data?.message || "Failed to download documents"); }
  };

  const handleRequestAccess = async (staffId) => {
    try {
      const token = localStorage.getItem("accessToken");
      const response = await axios.post(`${API_URL}/tier3/staff-documents/staff/${staffId}/request-access`, {}, { headers: { Authorization: `Bearer ${token}` } });
      if (response.data.success) { showSuccess("Success", "Document access request submitted"); setDocsAccess("pending"); setDocsMessage("Access request pending approval"); }
    } catch (err) { showError("Error", err.response?.data?.message || "Failed to submit request"); }
  };

  const resetFormData = () => {
    setFormData({
      firstName: "", lastName: "", role: "", mobile: "", email: "",
      password: "", confirmPassword: "",
      services: [], expertiseTags: [], tierLevel: "",
    });
    setShowPassword(false);
  };

  const closeStaffForm = () => {
    setShowForm(false);
    setEditingId(null);
    resetFormData();
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    try {
      setFormSaving(true);
      const token = localStorage.getItem('accessToken');
      // Tier 3 must never send SIN / wage / salary fields
      const payload = {
        firstName: formData.firstName, lastName: formData.lastName, role: formData.role,
        mobile: formData.mobile, email: normalizeEmail(formData.email),
        services: formData.services, expertiseTags: formData.expertiseTags,
        tierLevel: formData.tierLevel ? parseInt(formData.tierLevel) : undefined,
        password: formData.password || undefined
      };
      if (!String(formData.firstName || "").trim() || !formData.email || !formData.mobile) {
        showError("Error", "Please fill first name, email, and mobile");
        setFormSaving(false);
        return;
      }
      if (!formData.tierLevel) {
        showError("Error", "Please select a tier level");
        setFormSaving(false);
        return;
      }
      const tl = String(formData.tierLevel);
      if (!allowedTier3MainValues.has(tl)) {
        showError("Error", "Tier must be 3, 4, or 5");
        setFormSaving(false);
        return;
      }

      if (editingId) {
        const res = await axios.put(`${API_URL}/tier3/staff/${editingId}`, payload, { headers: { Authorization: `Bearer ${token}` } });
        if (res.data?.requiresApproval) {
          showSuccess("Submitted for approval", "Staff update request submitted for approval. A Tier 1A approver will review your changes.");
        } else {
          showSuccess("Success", "Staff updated successfully");
        }
      } else {
        if (!userCompanyId || !userLocationId) {
          showError("Error", "Context missing");
          setFormSaving(false);
          return;
        }
        await axios.post(`${API_URL}/tier3/staff`, payload, { headers: { Authorization: `Bearer ${token}` } });
        showSuccess("Success", "Staff created successfully");
      }
      setShowForm(false);
      setEditingId(null);
      resetFormData();
      fetchStaff();
    } catch (err) {
      showError("Error", "Failed to save staff");
      console.error(err);
    } finally {
      setFormSaving(false);
    }
  };

  // Group handlers
  const handleAddGroup = () => {
    setGroupFormData({ name: "", description: "", expertiseId: "", memberIds: [] });
    setTransferMemberIds([]);
    setEditingGroupId(null);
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
        `${API_URL}/tier3/staff-groups/${group.id}/membership-history`,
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

  const handleEditGroup = (g) => {
    setGroupFormData({ name: g.name, description: g.description, expertiseId: g.expertiseId, memberIds: g.memberIds || (g.members || []).map(m => m.id) });
    setTransferMemberIds([]);
    setEditingGroupId(g.id);
    setShowGroupForm(true);
  };

  const handleGroupFormSubmit = async (e) => {
    e.preventDefault();
    
    // For create, require at least 2 members; for edit, require at least 1
    const totalMembers = groupFormData.memberIds.length;
    if (!editingGroupId && totalMembers < 2) {
      showError("Error", "Please select at least two staff members to create a group");
      return;
    }
    if (editingGroupId && totalMembers === 0) {
      showError("Error", "Please select at least one staff member");
      return;
    }
    
    try {
      const token = localStorage.getItem('accessToken');
      
      // Separate transfer members from regular members
      const transferStaffIds = new Set(transferMemberIds.map((t) => String(t.staffId)));
      const regularMemberIds = groupFormData.memberIds.filter(
        (id) => !transferStaffIds.has(String(id))
      );
      
      const payload = {
        name: groupFormData.name,
        description: groupFormData.description,
        expertiseId: groupFormData.expertiseId,
        memberIds: regularMemberIds,
        transferMemberIds: transferMemberIds.length > 0 ? transferMemberIds : undefined,
        locationId: userLocationId
      };
      
      if (editingGroupId) {
        await axios.put(`${API_URL}/tier3/staff-groups/${editingGroupId}`, payload, { headers: { Authorization: `Bearer ${token}` } });
      } else {
        await axios.post(`${API_URL}/tier3/staff-groups`, payload, { headers: { Authorization: `Bearer ${token}` } });
      }
      
      fetchGroups();
      setShowGroupForm(false);
      setGroupFormData({ name: "", description: "", expertiseId: "", memberIds: [] });
      setTransferMemberIds([]);
      showSuccess("Success", "Group saved");
    } catch (err) {
      showError("Error", err.response?.data?.message || "Failed to save group");
    }
  };
  
  const toggleGroupMember = async (id) => {
    const staffMember = staff.find((s) => s.id === id);
    const isAlreadySelected = groupFormData.memberIds.includes(id);

    if (!isAlreadySelected && staffMember && isStaffEmploymentInactive(staffMember)) {
      return;
    }

    if (isAlreadySelected) {
      // Remove from selection
      setGroupFormData(p => ({
        ...p,
        memberIds: p.memberIds.filter(x => x !== id),
      }));
      // Also remove from transferMemberIds if present
      setTransferMemberIds(prev => prev.filter(t => t.staffId !== id));
      return;
    }

    // Check if staff is already allocated to another group
    const allocatedGroup = groups.find(
      (group) =>
        group.id !== editingGroupId &&
        group.memberIds &&
        group.memberIds.includes(id)
    );

    if (allocatedGroup) {
      // Staff is in another group - check transfer eligibility via API
      try {
        const token = localStorage.getItem('accessToken');
        const res = await axios.get(
          `${API_URL}/tier3/staff-groups/check-transfer/${id}`,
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
        const staffMember = staff.find(s => s.id === id);
        const staffName = staffMember 
          ? `${staffMember.first_name || ''} ${staffMember.last_name || ''}`.trim() || 'Unknown'
          : 'Unknown';
        
        // Open transfer modal
        setTransferModalData({
          staffId: id,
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
    setGroupFormData(p => ({
      ...p,
      memberIds: [...p.memberIds, id],
    }));
  };

  useLiveRefresh(fetchStaff);

  return (
    <div style={{ background: theme.background, minHeight: "100vh", fontFamily: "'Inter', sans-serif", padding: "12px" }}>
      {/* Header */}
      <div style={{
        background: theme.background, borderRadius: 8, padding: "12px 16px", marginBottom: 12,
        border: `1px solid ${theme.border}`, display: "flex", justifyContent: "space-between", alignItems: "center"
      }}>
        <div>
          <h1 className="crm-page-header__title">Store Staff Management</h1>
          <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "4px 10px", background: "#FFF5EB", color: theme.primary, borderRadius: "16px", fontSize: "11px", fontWeight: 600, marginTop: "4px", border: `1px solid ${theme.primary}` }}>
            <FiMapPin size={12} /><span>{userLocation}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button onClick={() => { fetchStaff(); fetchGroups(); }} style={{ background: "#FFFFFF", color: "#344054", padding: "6px 12px", borderRadius: 6, border: "1px solid #D0D5DD", fontWeight: 500, display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 12 }}>
            <FiRefreshCw size={12} /> Refresh
          </button>
          {activeTab === 'staff' ? (
            <button onClick={handleAddStaff} style={{ background: theme.primary, color: "white", padding: "6px 12px", borderRadius: 6, border: "none", fontWeight: 600, display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 12 }}>
              <FiUserPlus size={14} /> Add Staff
            </button>
          ) : (
            <button onClick={handleAddGroup} style={{ background: theme.primary, color: "white", padding: "6px 12px", borderRadius: 6, border: "none", fontWeight: 600, display: "flex", alignItems: "center", gap: 4, cursor: "pointer", fontSize: 12 }}>
              <FiPlus size={14} /> Create Group
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: "8px", marginBottom: 12, borderBottom: `2px solid ${theme.border}`, background: theme.background, borderRadius: 8, padding: "0 12px", border: `1px solid ${theme.border}` }}>
        <button onClick={() => setActiveTab('staff')} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "12px 24px", border: "none", background: "transparent", color: activeTab === 'staff' ? theme.primary : theme.textSecondary, fontSize: 13, fontWeight: 600, cursor: "pointer", borderBottom: activeTab === 'staff' ? `3px solid ${theme.primary}` : "3px solid transparent", marginBottom: "-2px" }}>
          <FiUser size={16} /><span>Staff</span>
        </button>
        <button onClick={() => setActiveTab('groups')} style={{ display: "flex", alignItems: "center", gap: "8px", padding: "12px 24px", border: "none", background: "transparent", color: activeTab === 'groups' ? theme.primary : theme.textSecondary, fontSize: 13, fontWeight: 600, cursor: "pointer", borderBottom: activeTab === 'groups' ? `3px solid ${theme.primary}` : "3px solid transparent", marginBottom: "-2px" }}>
          <FiUsers size={16} /><span>Group Allocation</span>
        </button>
      </div>

      {activeTab === 'staff' && (
        <>
          {staffError && (
            <div style={{ marginBottom: 12, padding: "12px 16px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, color: theme.error, display: "flex", alignItems: "center", gap: 8 }}>
              <FiAlertCircle size={18} />
              <span>{staffError}</span>
              <button onClick={() => { setStaffError(null); fetchStaff(); }} style={{ marginLeft: "auto", padding: "4px 8px", fontSize: 12, cursor: "pointer" }}>Retry</button>
            </div>
          )}

          <div style={{ background: theme.background, borderRadius: 8, padding: "12px 16px", marginBottom: 12, border: `1px solid ${theme.border}` }}>
            <div style={{ position: "relative" }}>
              <FiSearch style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: theme.textSecondary, fontSize: 14 }} />
              <input type="text" placeholder="Search staff by name, role, or email..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} style={{ width: "100%", padding: "8px 32px", borderRadius: 6, border: `1px solid ${theme.border}`, background: theme.background, fontSize: 12, fontWeight: 500, outline: "none", boxSizing: "border-box" }} />
            </div>
          </div>

          <div style={{ ...staffTableSurface, overflow: "hidden" }}>
            <div className={TIER1_TABLE_SCROLL} style={staffTableScrollWrap}>
            <table style={{ ...staffTableLayout }}>
              <thead>
                <tr>
                  <th style={staffStickyTh({ width: "3%", textAlign: "center" })}>#</th>
                  <th style={staffStickyTh({ width: "11%" })}>Employee</th>
                  <th style={staffStickyTh({ width: "8%" })}>Role</th>
                  <th style={staffStickyTh({ width: "4%" })}>Tier</th>
                  <th style={staffStickyTh({ width: "51%" })}>Contact</th>
                  <th style={staffStickyTh({ width: "8%" })}>Status</th>
                  <th style={staffStickyTh({ width: "9%" })}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {staffListLoading ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 0 }}>
                      <CrmSkeleton name="tier3-staff-table" loading layout="tier3-staff-table">
                        <div style={{ minHeight: 240, width: "100%" }} />
                      </CrmSkeleton>
                    </td>
                  </tr>
                ) : filteredStaff.length === 0 ? (
                  <tr><td colSpan={7} style={{ padding: "40px", textAlign: "center", color: theme.textSecondary }}>No staff found</td></tr>
                ) : (
                  pagedStaffRows.map((s, index) => {
                    const sc = getStatusColor(s);
                    return (
                    <tr key={s.id} style={{ borderBottom: `1px solid ${theme.border}`, background: index % 2 === 0 ? '#FFFFFF' : '#FAFAFA' }}>
                      <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{staffStartIndex + index + 1}</td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={`${s.first_name || ""} ${s.last_name || ""}`.trim()}>
                        <span style={{ fontWeight: 600, color: theme.textPrimary }}>{s.first_name} {s.last_name}</span>
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={s.role || ""}>{s.role || "—"}</td>
                      <td style={{ ...styles.td, ...staffTdFixed() }}>{formatStaffTierDisplay(s.tier_level)}</td>
                      <td style={{ ...styles.td, ...staffTdFixed() }} title={[s.mobile, s.email].filter(Boolean).join(" · ")}>
                        {[s.mobile, s.email].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed() }}>
                        <span
                          title={getStaffStatusTitle(s.services)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                            padding: "3px 6px",
                            borderRadius: "12px",
                            fontSize: "10px",
                            fontWeight: 600,
                            backgroundColor: sc === "#FF7A00" ? "#FFF5EB" : "#F0FDF4",
                            border: sc === "#FF7A00" ? "1px solid #FF7A00" : "1px solid #15803D",
                            color: sc,
                            maxWidth: "100%",
                            overflow: "hidden",
                          }}
                        >
                          <FiCircle color={sc} size={10} />
                          {getStaffStatusLabel(s)}
                        </span>
                      </td>
                      <td style={{ ...styles.td, ...staffTdFixed(), overflow: "visible" }}>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button type="button" onClick={() => handleEdit(s)} style={styles.actionBtn}><FiEdit size={14} /></button>
                          <button type="button" onClick={() => handleOpenDocs(s)} style={{ ...styles.actionBtn, background: "#FFF3E6", color: "#FF7A00" }} title="View Documents"><FiDownload size={14} /></button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
            {staffFilteredTotal > 0 && !staffListLoading && (
              <TablePagination
                page={staffPage}
                pageSize={STAFF_TABLE_PAGE_SIZE}
                total={staffFilteredTotal}
                onPageChange={setStaffPage}
                itemLabel="staff"
              />
            )}
          </div>
        </>
      )}

      {activeTab === 'groups' && (
        <div style={{ padding: "8px 0" }}>
          {groups.length === 0 ? (
            <p style={{ textAlign: "center", padding: 40, color: theme.textSecondary, border: `1px solid ${theme.border}`, borderRadius: 8, background: "#fff" }}>
              No groups created
            </p>
          ) : (
            <div style={{ ...staffTableSurface, overflow: "hidden" }}>
              <div className={TIER1_TABLE_SCROLL} style={staffTableScrollWrap}>
                <table style={{ ...staffTableLayout }}>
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
                    {pagedGroups.map((g, gIdx) => {
                      const expName = expertiseList.find((e) => e.id === (g.expertiseId || g.expertise_id))?.name;
                      const namesJoined = (g.memberIds || [])
                        .map((mid) => {
                          const mem = staff.find((s) => String(s.id) === String(mid));
                          return mem ? `${mem.first_name} ${mem.last_name}`.trim() : "";
                        })
                        .filter(Boolean)
                        .join(", ");
                      return (
                        <tr key={g.id} style={{ borderBottom: `1px solid ${theme.border}`, background: gIdx % 2 === 0 ? "#fff" : "#FAFAFA" }}>
                          <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", color: "#6B7280", fontWeight: 600 }}>{groupsStartIndex + gIdx + 1}</td>
                          <td style={{ ...styles.td, ...staffTdFixed(), fontWeight: 600, color: theme.textPrimary }} title={g.name}>{g.name}</td>
                          <td style={{ ...styles.td, ...staffTdFixed() }} title={g.description || ""}>
                            {g.description || "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed() }}>
                            {expName ? <span style={{ ...expertisePillStyle(), maxWidth: "100%", display: "inline-block", overflow: "hidden", textOverflow: "ellipsis" }}>{expName}</span> : "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), textAlign: "center", fontWeight: 600 }}>{g.memberIds?.length || 0}</td>
                          <td style={{ ...styles.td, ...staffTdFixed() }} title={namesJoined}>
                            {namesJoined || "—"}
                          </td>
                          <td style={{ ...styles.td, ...staffTdFixed(), overflow: "visible" }}>
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button type="button" onClick={() => handleViewGroup(g)} style={styles.viewBtn} title="View Group Details"><FiEye size={12} /></button>
                              <button type="button" onClick={() => handleEditGroup(g)} style={styles.actionBtn} title="Edit Group"><FiEdit size={12} /></button>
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

      {/* Staff Form Modal */}
      {showForm && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={styles.modalContent}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingId ? "Edit Staff" : "Add Staff"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setShowForm(false)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleFormSubmit} style={{ ...styles.formBody, display: "flex", flexDirection: "column", flex: 1, minHeight: 0, margin: 0 }}>
              <div style={styles.formRow}>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>First Name</label>
                  <input style={styles.input} value={formData.firstName} onChange={e => setFormData({ ...formData, firstName: e.target.value })} required />
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Last Name (optional)</label>
                  <input style={styles.input} value={formData.lastName} onChange={e => setFormData({ ...formData, lastName: e.target.value })} placeholder="Optional" />
                </div>
              </div>
              <div style={styles.formRow}>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Role</label>
                  <input style={styles.input} value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value })} />
                </div>
                <div style={styles.inputGroup}>
                  <label style={styles.label}>Mobile (10 digits)</label>
                  <input style={styles.input} value={formData.mobile} onChange={e => setFormData({ ...formData, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })} required />
                </div>
              </div>
              <div style={styles.inputGroup}>
                <label style={styles.label}>Email</label>
                <input style={styles.input} type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} required />
              </div>
              <div style={{ borderTop: `1px solid ${theme.border}`, paddingTop: "16px", marginTop: "8px" }}>
                <h3 style={{ margin: "0 0 8px 0", fontSize: "14px", fontWeight: 700, color: theme.textPrimary }}>
                  Compensation &amp; SIN
                </h3>
                <p style={{ fontSize: "11px", color: theme.textSecondary, margin: "0 0 10px 0", display: "flex", alignItems: "center", gap: 6 }}>
                  <FiLock size={12} />
                  Confidential — these fields are disabled and cannot be viewed or edited by Tier 3
                </p>
                <div style={styles.formRow}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Wage Type</label>
                    <select style={styles.inputDisabled} value="" disabled tabIndex={-1} aria-disabled="true">
                      <option value="">Confidential</option>
                    </select>
                  </div>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Wage Rate</label>
                    <input
                      style={{ ...styles.inputDisabled, filter: "blur(3px)" }}
                      type="text"
                      value="••••••"
                      disabled
                      readOnly
                      tabIndex={-1}
                      aria-disabled="true"
                    />
                  </div>
                </div>
                <div style={styles.formRow}>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>Monthly allotted days off</label>
                    <input
                      style={{ ...styles.inputDisabled, filter: "blur(3px)" }}
                      type="text"
                      value="••"
                      disabled
                      readOnly
                      tabIndex={-1}
                      aria-disabled="true"
                    />
                  </div>
                  <div style={styles.inputGroup}>
                    <label style={styles.label}>SIN Number</label>
                    <input
                      style={{ ...styles.inputDisabled, filter: "blur(3px)" }}
                      type="text"
                      value="••• ••• •••"
                      disabled
                      readOnly
                      tabIndex={-1}
                      aria-disabled="true"
                    />
                  </div>
                </div>
              </div>
              <div style={styles.inputGroup}>
                <label style={styles.label}>
                  <FiAward size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                  Expertise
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
                        color: theme.textSecondary,
                        opacity: 0.7,
                        pointerEvents: "none",
                      }}
                    />
                    <input
                      type="search"
                      value={expertiseFormSearch}
                      onChange={(e) => setExpertiseFormSearch(e.target.value)}
                      placeholder="Search by name or category..."
                      style={{ ...styles.input, paddingLeft: "2.25rem", marginBottom: 0 }}
                      disabled={staffListLoading}
                      autoComplete="off"
                    />
                  </div>
                )}
                <div
                  style={{
                    border: `1px solid ${theme.border}`,
                    borderRadius: "6px",
                    background: theme.cards,
                    maxHeight: "280px",
                    overflowY: "auto",
                  }}
                >
                  {expertiseList.length === 0 ? (
                    <div style={{ padding: "10px 12px", fontSize: "12px", color: theme.textSecondary }}>
                      No expertise available.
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
                          <div style={{ padding: "10px 12px", fontSize: "12px", color: theme.textSecondary }}>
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
                            onClick={() =>
                              setFormData((p) => ({
                                ...p,
                                expertiseTags: isSelected
                                  ? p.expertiseTags.filter((x) => String(x) !== expIdStr)
                                  : [...p.expertiseTags, exp.id],
                              }))
                            }
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "8px",
                              width: "100%",
                              textAlign: "left",
                              padding: "8px 12px",
                              border: "none",
                              borderBottom:
                                idx < filtered.length - 1 ? `1px solid ${theme.border}` : "none",
                              background: isSelected ? "rgba(255, 122, 0, 0.15)" : "transparent",
                              color: theme.textPrimary,
                              fontSize: "12px",
                              fontWeight: isSelected ? 600 : 400,
                              cursor: staffListLoading ? "default" : "pointer",
                            }}
                            disabled={staffListLoading}
                          >
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div>{exp.name}</div>
                              {exp.category && (
                                <div
                                  style={{
                                    fontSize: "11px",
                                    color: theme.textSecondary,
                                    fontWeight: 400,
                                    marginTop: "2px",
                                  }}
                                >
                                  {exp.category}
                                </div>
                              )}
                            </div>
                            {isSelected ? (
                              <FiCheck size={16} color={theme.primary} style={{ flexShrink: 0 }} />
                            ) : (
                              <span style={{ width: 16, flexShrink: 0 }} aria-hidden />
                            )}
                          </button>
                        );
                      });
                    })()
                  )}
                </div>
                <div style={{ fontSize: "11px", color: theme.textSecondary, marginTop: "6px" }}>
                  Selected: {formData.expertiseTags.length}
                </div>
              </div>

              <div style={styles.inputGroup}>
                <label style={styles.label}>
                  <FiShield size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                  Tier Level (3–5) *
                </label>
                {editingId && (
                  <p style={{ fontSize: "11px", color: theme.textSecondary, margin: "0 0 8px 0" }}>
                    Tier changes are submitted for Tier 1A approval.
                  </p>
                )}
                <select
                  style={styles.input}
                  value={formData.tierLevel}
                  onChange={(e) => setFormData({ ...formData, tierLevel: e.target.value })}
                  disabled={formSaving}
                  required
                >
                  <option value="">Select Tier</option>
                  {TIER3_STAFF_ROLE_OPTIONS.filter((o) => allowedTier3MainValues.has(o.value)).map(
                    (o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    )
                  )}
                  {editingId &&
                    formData.tierLevel &&
                    !allowedTier3MainValues.has(String(formData.tierLevel)) && (
                      <option value={String(formData.tierLevel)} disabled>
                        {TIER3_STAFF_ROLE_OPTIONS.find((o) => o.value === String(formData.tierLevel))
                          ?.label || `Tier ${formData.tierLevel}`}
                      </option>
                    )}
                </select>
              </div>

              <div style={styles.inputGroup}>
                <label style={styles.label}>{editingId ? "New Password (Optional)" : "Password"}</label>
                <input
                  key={`staff-password-${editingId ?? "new"}`}
                  style={styles.input}
                  type={showPassword ? "text" : "password"}
                  name="staff-new-password"
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  onFocus={(e) => {
                    if (editingId) e.target.readOnly = false;
                  }}
                  readOnly={Boolean(editingId)}
                  placeholder={editingId ? "Leave blank to keep current password" : "Enter password"}
                />
              </div>

              <div className="crm-modal-footer" style={{ marginTop: "auto", flexShrink: 0 }}>
                <button type="button" onClick={() => setShowForm(false)} className="crm-modal-btn crm-modal-btn-cancel">Cancel</button>
                <button type="submit" className="crm-modal-btn crm-modal-btn-primary">{editingId ? "Update" : "Create"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Group Form Modal */}
      {showGroupForm && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={styles.modalContent}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>{editingGroupId ? "Edit Group" : "Create Group"}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setShowGroupForm(false)} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleGroupFormSubmit} style={{ ...styles.formBody, display: "flex", flexDirection: "column", flex: 1, minHeight: 0, margin: 0 }}>
              <div style={styles.inputGroup}>
                <label style={styles.label}>Group Name</label>
                <input style={styles.input} value={groupFormData.name} onChange={e => setGroupFormData({ ...groupFormData, name: e.target.value })} required />
              </div>
              <div style={styles.inputGroup}>
                <label style={styles.label}>Description</label>
                <textarea style={{ ...styles.input, minHeight: '60px' }} value={groupFormData.description} onChange={e => setGroupFormData({ ...groupFormData, description: e.target.value })} />
              </div>
              <div style={styles.inputGroup}>
                <label style={styles.label}>Primary Expertise</label>
                <select style={styles.input} value={groupFormData.expertiseId} onChange={e => setGroupFormData({ ...groupFormData, expertiseId: e.target.value })} required>
                  <option value="">Select Expertise</option>
                  {expertiseList.map(exp => <option key={exp.id} value={exp.id}>{exp.name}</option>)}
                </select>
              </div>

              <div style={styles.inputGroup}>
                <label style={styles.label}>Select Staff {!editingGroupId && '(minimum 2 required)'}</label>
                <div style={{ maxHeight: '200px', overflowY: 'auto', border: `1px solid ${theme.border}`, borderRadius: '6px', padding: '8px' }}>
                  {staff.map(s => {
                    const isInactiveStaff = isStaffEmploymentInactive(s);
                    const isSelected = groupFormData.memberIds.includes(s.id);
                    const isTransferMember = transferMemberIds.some((t) => t.staffId === s.id);
                    
                    // Check if allocated to another group
                    const allocatedGroup = groups.find(
                      (group) =>
                        group.id !== editingGroupId &&
                        group.memberIds &&
                        group.memberIds.includes(s.id)
                    );
                    const isAlreadyAllocated = !!allocatedGroup;
                    
                    return (
                      <div key={s.id} onClick={() => {
                        if (isInactiveStaff && !isSelected) return;
                        toggleGroupMember(s.id);
                      }}
                        style={{
                          padding: '8px', marginBottom: '4px', borderRadius: '4px',
                          cursor: isInactiveStaff && !isSelected ? 'not-allowed' : 'pointer',
                          background: isSelected ? '#FFF5EB' : (isInactiveStaff ? '#F3F4F6' : (isAlreadyAllocated ? '#fffbeb' : 'white')),
                          border: isSelected ? `2px solid ${theme.primary}` : (isInactiveStaff ? '1px solid #9CA3AF' : (isAlreadyAllocated ? '2px dashed #f59e0b' : '1px solid #eee')),
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          opacity: isInactiveStaff && !isSelected ? 0.65 : 1,
                        }}
                      >
                        <div>
                          <span>{s.first_name} {s.last_name}</span>
                          {isInactiveStaff && (
                            <div style={{ fontSize: '10px', color: '#6B7280', fontWeight: 700, textTransform: 'uppercase' }}>
                              Inactive
                            </div>
                          )}
                          {isAlreadyAllocated && !isSelected && (
                            <div style={{ fontSize: '10px', color: '#f59e0b' }}>
                              In: {allocatedGroup.name} (click to transfer)
                            </div>
                          )}
                          {isTransferMember && isSelected && (
                            <div style={{ fontSize: '10px', color: '#22c55e' }}>
                              Moving from {allocatedGroup?.name || 'group'}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {isAlreadyAllocated && !isSelected && (
                            <span style={{ fontSize: '9px', background: '#f59e0b', color: 'white', padding: '2px 6px', borderRadius: '4px' }}>TRANSFER</span>
                          )}
                          {isTransferMember && isSelected && (
                            <span style={{ fontSize: '9px', background: '#22c55e', color: 'white', padding: '2px 6px', borderRadius: '4px' }}>MOVING</span>
                          )}
                          {isSelected && <FiCheck color={theme.primary} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>
                  Selected: {groupFormData.memberIds.length} staff member(s)
                </div>
              </div>

              <div className="crm-modal-footer" style={{ marginTop: "auto", flexShrink: 0 }}>
                <button type="button" onClick={() => setShowGroupForm(false)} className="crm-modal-btn crm-modal-btn-cancel">Cancel</button>
                <button type="submit" className="crm-modal-btn crm-modal-btn-primary">{editingGroupId ? "Update" : "Create"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Group Details Modal */}
      {viewGroupModal && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modalContent, maxWidth: "720px", width: "95%" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <FiUsers size={18} />
                <h2>Group Details</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setViewGroupModal(null)} aria-label="Close">
                <FiX size={18} />
              </button>
            </div>
            <div style={{ maxHeight: "70vh", overflowY: "auto", padding: "20px 24px", flex: 1, minHeight: 0 }}>
              {(() => {
                const group = viewGroupModal.group;
                const expName = expertiseList.find((e) => e.id === (group.expertiseId || group.expertise_id))?.name;
                const memberIds = group.memberIds || (group.members ? group.members.map((m) => m.staff_id || m.id) : []);
                const currentMembers = staff.filter((s) => memberIds.includes(s.id));

                return (
                  <>
                    <div style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: "12px",
                      marginBottom: "16px",
                      padding: "14px",
                      background: "#f9fafb",
                      borderRadius: "8px",
                      border: `1px solid ${theme.border}`,
                    }}>
                      <div>
                        <div style={{ fontSize: "10px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Group Name</div>
                        <div style={{ fontSize: "14px", fontWeight: 700, marginTop: "4px" }}>{group.name}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "10px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Expertise</div>
                        <div style={{ fontSize: "13px", marginTop: "4px" }}>{expName || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "10px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Location</div>
                        <div style={{ fontSize: "13px", marginTop: "4px" }}>{userLocation || "—"}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: "10px", color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>Members</div>
                        <div style={{ fontSize: "13px", marginTop: "4px" }}>{currentMembers.length}</div>
                      </div>
                    </div>

                    {group.description && (
                      <div style={{ marginBottom: "16px" }}>
                        <div style={{ fontSize: "11px", color: "#6b7280", fontWeight: 600, marginBottom: "4px" }}>Description</div>
                        <div style={{ fontSize: "13px" }}>{group.description}</div>
                      </div>
                    )}

                    <div style={{ marginBottom: "16px" }}>
                      <div style={{ fontSize: "12px", fontWeight: 700, marginBottom: "8px" }}>Current Staff</div>
                      {currentMembers.length > 0 ? (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                          {currentMembers.map((m) => (
                            <span key={m.id} style={{ padding: "4px 10px", background: "#FFF5EB", border: `1px solid ${theme.primary}`, borderRadius: "16px", fontSize: "12px" }}>
                              {m.first_name} {m.last_name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: "12px", color: "#9ca3af" }}>No current members</div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: "12px", fontWeight: 700, marginBottom: "8px" }}>Membership History</div>
                      {viewGroupModal.loading ? (
                        <div style={{ padding: "20px", textAlign: "center", color: "#6b7280" }}>Loading history...</div>
                      ) : viewGroupModal.error ? (
                        <div style={{ padding: "10px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "6px", color: "#dc2626", fontSize: "12px" }}>
                          {viewGroupModal.error}
                        </div>
                      ) : viewGroupModal.history.length === 0 ? (
                        <div style={{ fontSize: "12px", color: "#9ca3af" }}>No membership history recorded yet.</div>
                      ) : (
                        <div style={{ overflowX: "auto", border: `1px solid ${theme.border}`, borderRadius: "6px" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                            <thead>
                              <tr style={{ background: "#f9fafb" }}>
                                <th style={{ padding: "8px 10px", textAlign: "left", borderBottom: `1px solid ${theme.border}` }}>Staff</th>
                                <th style={{ padding: "8px 10px", textAlign: "left", borderBottom: `1px solid ${theme.border}` }}>Joined</th>
                                <th style={{ padding: "8px 10px", textAlign: "left", borderBottom: `1px solid ${theme.border}` }}>Left</th>
                                <th style={{ padding: "8px 10px", textAlign: "left", borderBottom: `1px solid ${theme.border}` }}>Tenure</th>
                                <th style={{ padding: "8px 10px", textAlign: "left", borderBottom: `1px solid ${theme.border}` }}>Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {viewGroupModal.history.map((row, idx) => (
                                <tr key={`${row.staffId}-${row.joinedAt}-${idx}`}>
                                  <td style={{ padding: "8px 10px", borderBottom: `1px solid ${theme.border}` }}>{row.staffName}</td>
                                  <td style={{ padding: "8px 10px", borderBottom: `1px solid ${theme.border}` }}>{formatGroupDate(row.joinedAt)}</td>
                                  <td style={{ padding: "8px 10px", borderBottom: `1px solid ${theme.border}` }}>
                                    {row.leftAt ? formatGroupDate(row.leftAt) : <span style={{ color: "#22c55e", fontWeight: 600 }}>Active</span>}
                                  </td>
                                  <td style={{ padding: "8px 10px", borderBottom: `1px solid ${theme.border}` }}>
                                    {row.tenureDays != null ? `${row.tenureDays} day${row.tenureDays !== 1 ? "s" : ""}` : "—"}
                                  </td>
                                  <td style={{ padding: "8px 10px", borderBottom: `1px solid ${theme.border}` }}>{formatHistoryReason(row.changeReason)}</td>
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
              <button type="button" className="crm-modal-btn crm-modal-btn-cancel" onClick={() => setViewGroupModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Confirmation Modal */}
      {transferModalData && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={{ ...styles.modalContent, maxWidth: "400px" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Transfer Staff Member</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setTransferModalData(null)} aria-label="Close">
                <FiX size={18} />
              </button>
            </div>
            <div className="crm-modal-body-pad">
            <p style={{ fontSize: "14px", color: "#374151", marginBottom: "1rem", marginTop: 0 }}>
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
                </p>
              </div>
            ) : (
              <p style={{ fontSize: "14px", color: "#6b7280", marginBottom: "1rem" }}>
                Are you sure you want to move them to this group?
              </p>
            )}
            </div>
            <div className="crm-modal-footer">
              <button type="button" onClick={() => setTransferModalData(null)} className="crm-modal-btn crm-modal-btn-cancel">
                Cancel
              </button>
              {!transferModalData.groupOnJob && (
                <button
                  type="button"
                  onClick={() => {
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
                  className="crm-modal-btn crm-modal-btn-primary"
                >
                  Confirm Transfer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={confirmationModal.isOpen}
        title={confirmationModal.title}
        message={confirmationModal.message}
        onConfirm={confirmationModal.onConfirm}
        onCancel={closeConfirmation}
      />

      {/* Staff Documents Modal */}
      {docsModal.open && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px" }}>
          <div className="crm-modal-panel" style={{ maxWidth: "600px", width: "100%" }}>
            <div className="crm-modal-header">
              <div className="crm-modal-header-center">
                <h2>Documents — {docsModal.staffName}</h2>
              </div>
              <button type="button" className="crm-modal-close" onClick={() => setDocsModal({ open: false, staffId: null, staffName: "", staffTier: null })} aria-label="Close">
                <FiX size={18} />
              </button>
            </div>
            <div style={{ padding: "16px 20px", maxHeight: "60vh", overflowY: "auto" }}>
              {docsLoading ? (
                <CrmSkeleton name="tier3-staff-documents" loading layout="tier3-staff-documents">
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
                <p style={{ textAlign: "center", color: "#6B7280", fontSize: "13px", padding: "24px" }}>No documents uploaded</p>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
                    <button onClick={() => handleDownloadDocsZip(docsModal.staffId, docsModal.staffName)} style={{ display: "flex", alignItems: "center", gap: "6px", padding: "8px 16px", background: "#FF7A00", color: "white", border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600", cursor: "pointer" }}>
                      <FiDownload size={14} /> Download All (ZIP)
                    </button>
                  </div>
                  {staffDocs.map((doc) => (
                    <div key={doc.id} style={{ display: "flex", alignItems: "center", padding: "10px 12px", background: "#F9F9F9", border: "1px solid #E5E5E5", borderRadius: "8px", marginBottom: "8px" }}>
                      <div style={{ width: "32px", height: "32px", borderRadius: "6px", background: "#FFF3E6", color: "#FF7A00", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginRight: "10px" }}>
                        <FiDownload size={14} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: "13px", fontWeight: "600", color: "#1A1A1A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.original_file_name}</p>
                        <p style={{ margin: "2px 0 0 0", fontSize: "11px", color: "#6B7280" }}>{doc.document_type} &bull; {(doc.file_size / 1024).toFixed(1)} KB &bull; {new Date(doc.created_at).toLocaleDateString()}</p>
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

const styles = {
  th: { padding: "12px 16px", textAlign: "left", fontSize: "11px", fontWeight: "600", color: "#4B4B4B", textTransform: "uppercase", letterSpacing: "0.02em" },
  td: { padding: "12px 16px", fontSize: "13px", color: "#1A1A1A", verticalAlign: "middle" },
  avatar: { width: "36px", height: "36px", borderRadius: "6px", background: theme.cards, color: "#1A1A1A", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: "14px", border: "1px solid #E5E5E5" },
  badge: { display: "inline-block", background: "#f3f4f6", padding: "2px 8px", borderRadius: "4px", fontSize: "11px", border: "1px solid #e5e7eb", color: "#374151" },
  actionBtn: { padding: "6px", background: "white", border: "1px solid #D0D5DD", borderRadius: "4px", cursor: "pointer", color: "#344054", display: "flex", alignItems: "center", justifyContent: "center" },
  viewBtn: { padding: "6px", background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "4px", cursor: "pointer", color: "#2563eb", display: "flex", alignItems: "center", justifyContent: "center" },

  // Modal Styles
  modalOverlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 1000 },
  modalContent: { background: "white", borderRadius: "8px", width: "100%", maxWidth: "600px", maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 10px 25px rgba(0,0,0,0.1)", padding: 0 },
  formBody: { padding: "24px", overflowY: "auto", flex: 1, minHeight: 0 },
  modalHeader: { padding: "20px", borderBottom: `1px solid ${theme.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { margin: 0, fontSize: "18px", fontWeight: 700, color: theme.textPrimary },
  closeBtn: { background: "none", border: "none", cursor: "pointer", color: theme.textSecondary },
  formRow: { display: "flex", gap: "16px", marginBottom: "16px" },
  inputGroup: { flex: 1, marginBottom: "16px" },
  label: { display: "block", marginBottom: "6px", fontSize: "12px", fontWeight: 600, color: theme.textSecondary },
  input: { width: "100%", padding: "10px", borderRadius: "6px", border: `1px solid ${theme.border}`, fontSize: "14px", outline: "none", boxSizing: "border-box" },
  inputDisabled: {
    width: "100%",
    padding: "10px",
    borderRadius: "6px",
    border: `1px solid ${theme.border}`,
    fontSize: "14px",
    outline: "none",
    boxSizing: "border-box",
    background: "#F3F4F6",
    color: "#9CA3AF",
    cursor: "not-allowed",
    userSelect: "none",
  },
  cancelBtn: { minWidth: 130, padding: "10px 20px", borderRadius: "6px", border: `1px solid ${theme.border}`, background: "white", cursor: "pointer", fontWeight: 600, fontSize: 14 },
  submitBtn: { minWidth: 130, padding: "10px 20px", borderRadius: "6px", border: "none", background: theme.primary, color: "white", cursor: "pointer", fontWeight: 600, fontSize: 14 }
};
