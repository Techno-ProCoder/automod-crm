import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTabFromUrl } from "../../hooks/useTabFromUrl";
import axios from "axios";
import { getApiUrl } from "../../utils/apiPrefix";
import {
  FiCheckCircle, FiXCircle, FiClock, FiCalendar, FiUser,
  FiFilter, FiMapPin, FiAlertCircle, FiLogIn,
  FiLogOut, FiEdit, FiTrendingUp, FiUsers, FiUserCheck, FiUserX, FiX, FiCheck
} from "react-icons/fi";

// ✅ Constants
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
import { showSuccess, showError } from "../../components/shared/NotificationContainer";
import SearchableEmployeeSelect from "../../components/shared/SearchableEmployeeSelect";
import CrmSkeleton from "../../components/shared/CrmSkeleton";
import { TIER1_TABLE_SCROLL, TIER1_STATS_GRID } from "../../utils/tier1Responsive";
import {
  localDayToUtcBoundsISO,
  localDateRangeToUtcBoundsISO,
  todayLocalDateStr,
  localDateTimeToISO,
  nowLocalTimeString,
  timeInputToLocalTimeString,
} from "../../utils/attendanceLocalDay";
import AttendancePendingReviewModal, { AttendanceViewEyeButton } from "../../components/attendance/AttendancePendingReviewModal";
import AttendanceEditModal from "../../components/attendance/AttendanceEditModal";
import AttendanceAuditHistoryModal from "../../components/attendance/AttendanceAuditHistoryModal";
import AttendanceApprovalPendingLabel, { isAttendanceApprovalPending } from "../../components/attendance/AttendanceApprovalPendingLabel";
import AttendanceListFilters from "../../components/attendance/AttendanceListFilters";
import LeaveAbsenteeTab from "../../components/attendance/LeaveAbsenteeTab";
import {
  filterAttendanceRecords,
  hasAttendanceListFilters,
} from "../../utils/attendanceRecordFilters";
import TablePagination, { usePagedSlice, STAFF_TABLE_PAGE_SIZE } from "../../components/shared/TablePagination";
import { staffTableScrollWrap } from "../../components/shared/staffTableUi";
import {
  CRM_FILTER_DATE_ROW,
  crmFilterDateInputStyle,
} from "../../utils/tableDateRangeFilter";

function attendanceCalendarKey(record) {
  const t = record.in_time || record.out_time;
  if (t) return new Date(t).toISOString().split("T")[0];
  if (record.created_at) return new Date(record.created_at).toISOString().split("T")[0];
  return "";
}

function attendanceDisplayDate(record) {
  const t = record.in_time || record.out_time;
  if (t) return new Date(t).toLocaleDateString();
  if (record.created_at) return new Date(record.created_at).toLocaleDateString();
  return "—";
}

const colors = {
  bg: "#F9F9F9",
  cardBg: "#FFFFFF",
  primary: "#FF7A00",
  primaryHover: "#E06D00",
  textPrimary: "#1A1A1A",
  textSecondary: "#4B4B4B",
  textTertiary: "#666666",
  border: "#E5E5E5",
  sidebarBg: "#1A1A1A",
  success: "#22C55E",
  warning: "#F97316",
  error: "#EF4444",
  info: "#3B82F6",
  tableHeaderBg: "#F5F5F5",
  rowHover: "#FFF5EB",
  rowAlternate: "#FAFAFA"
};

// ✅ Component
export default function Tier1Attendance() {
  const [records, setRecords] = useState([]);
  const [pendingRecords, setPendingRecords] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showMarkModal, setShowMarkModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editOpenedFromReview, setEditOpenedFromReview] = useState(false);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewRecord, setReviewRecord] = useState(null);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditRecord, setAuditRecord] = useState(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterLocation, setFilterLocation] = useState("");
  const [filterTier, setFilterTier] = useState("");
  const [locations, setLocations] = useState([]);
  const [stats, setStats] = useState(null);
  const [userLocation, setUserLocation] = useState(null);
  const [activeTab, setActiveTab] = useState("all");
  useTabFromUrl(setActiveTab, ["all", "pending", "late-checkins", "leaves"]);
  const [lateCheckins, setLateCheckins] = useState([]);
  const [reviewingLateId, setReviewingLateId] = useState(null);
  const [listPage, setListPage] = useState(1);
  const [latePage, setLatePage] = useState(1);
  const currentUserId = useMemo(() => {
    try {
      const user = JSON.parse(localStorage.getItem("userData") || "{}");
      return user.id ?? user.user_id ?? null;
    } catch {
      return null;
    }
  }, []);

  const [formData, setFormData] = useState({
    staff_id: "",
    date: todayLocalDateStr(),
    status: "present",
    check_in_time: new Date().toTimeString().slice(0, 5),
    check_out_time: "",
    notes: ""
  });

  const [editFormData, setEditFormData] = useState({
    check_in_time: "",
    check_out_time: "",
    status: "",
    notes: ""
  });

  // ✅ Fetch attendance data
  const fetchAttendance = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const token = localStorage.getItem("accessToken");
      const params = new URLSearchParams();
      const rangeBounds = localDateRangeToUtcBoundsISO(startDate, endDate);
      if (rangeBounds) {
        if (startDate && endDate && startDate === endDate) {
          params.append("date", startDate);
        } else if (startDate && !endDate) {
          params.append("date", startDate);
        } else if (!startDate && endDate) {
          params.append("date", endDate);
        }
        params.append("day_start", rangeBounds.start);
        params.append("day_end", rangeBounds.end);
      }
      if (filterStatus !== 'all') params.append('status', filterStatus);

      const response = await axios.get(
        getApiUrl(`attendance?${params.toString()}`),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        let attendanceRecords = response.data.attendance || [];

        // If no date filter is selected and viewing my attendance, add today's entry at the top if it doesn't exist
        if (!startDate && !endDate && activeTab === 'my-attendance') {
          const todayYmd = todayLocalDateStr();
          const hasTodayRecord = attendanceRecords.some((record) => {
            const t = record.in_time || record.out_time || record.created_at;
            if (!t) return false;
            const d = new Date(t);
            const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            return ymd === todayYmd;
          });

          // If today's record doesn't exist, add a placeholder
          if (!hasTodayRecord) {
            const user = JSON.parse(localStorage.getItem('userData') || '{}');
            const placeholderRecord = {
              id: 'today-placeholder',
              status: 'absent',
              created_at: new Date().toISOString(),
              in_time: null,
              out_time: null,
              staff: {
                first_name: user.first_name || 'You',
                last_name: user.last_name || '',
                role: user.role || 'Staff',
                tier_level: 1
              },
              locations: {
                name: user.location_name || 'Your Location'
              },
              isPlaceholder: true
            };
            attendanceRecords = [placeholderRecord, ...attendanceRecords];
          }
        }

        setRecords(attendanceRecords);
      }
    } catch (err) {
      console.error("Error fetching attendance:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [startDate, endDate, filterStatus, activeTab]);

  // ✅ Fetch pending
  const fetchPendingAttendance = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const response = await axios.get(
        getApiUrl('attendance/pending'),
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.data.success) {
        setPendingRecords(response.data.attendance);
      }
    } catch (err) {
      console.error("Error fetching pending:", err);
    }
  }, []);

  const fetchLocations = useCallback(async () => {
    try {
      const token = localStorage.getItem("accessToken");
      if (!token) return;
      const user = JSON.parse(localStorage.getItem("userData") || "{}");
      const res = await axios.get(getApiUrl("locations"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data?.success) {
        let filteredLocations = res.data.locations || [];
        if (user.company_id) {
          filteredLocations = filteredLocations.filter(
            (loc) => String(loc.company_id) === String(user.company_id)
          );
        }
        setLocations(filteredLocations);
      }
    } catch (err) {
      console.error("Error fetching locations:", err);
    }
  }, []);

  // ✅ Fetch staff
  const fetchStaff = useCallback(async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const res = await axios.get(`${API_URL}/staff`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setStaff(res.data || []);
    } catch (err) {
      console.error("Error fetching staff:", err);
    }
  }, []);

  // ✅ Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const statsDate = startDate || endDate || todayLocalDateStr();
      const bounds = localDayToUtcBoundsISO(statsDate);
      const response = await axios.get(getApiUrl('attendance/stats'), {
        headers: { Authorization: `Bearer ${token}` },
        params: {
          date: statsDate,
          day_start: bounds.start,
          day_end: bounds.end,
        },
      });

      if (response.data.success) {
        setStats(response.data.stats);
      }
    } catch (err) {
      console.error("Error fetching stats:", err);
    }
  }, [startDate, endDate]);

  // ✅ Fetch late check-ins
  const fetchLateCheckins = useCallback(async () => {
    try {
      const token = localStorage.getItem('accessToken');
      const params = {};
      if (startDate || endDate) {
        params.start_date = startDate || endDate;
        params.end_date = endDate || startDate;
      }

      const response = await axios.get(getApiUrl('attendance/late-checkins'), {
        headers: { Authorization: `Bearer ${token}` },
        params
      });

      if (response.data.success) {
        setLateCheckins(response.data.late_checkins || []);
      }
    } catch (err) {
      console.error("Error fetching late check-ins:", err);
    }
  }, [startDate, endDate]);

  const handleLateCheckinReview = async (lateCheckinId, decision) => {
    try {
      const token = localStorage.getItem("accessToken");
      if (!token) {
        showError("Error", "Please log in again.");
        return;
      }
      setReviewingLateId(lateCheckinId);
      const res = await axios.post(
        getApiUrl(`attendance/late-checkins/${lateCheckinId}/review`),
        { decision },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        showSuccess("Updated", res.data.message || "Late check-in updated.");
        await fetchLateCheckins();
      } else {
        showError("Error", res.data.message || "Could not update.");
      }
    } catch (err) {
      console.error("Late check-in review error:", err);
      showError("Error", err.response?.data?.message || "Could not update late check-in.");
    } finally {
      setReviewingLateId(null);
    }
  };

  // ✅ Combined (silent: no full-page loading — mutations + background poll)
  const fetchData = useCallback(
    async ({ silent = false } = {}) => {
      await Promise.all([
        fetchAttendance(silent),
        fetchPendingAttendance(),
        fetchStaff(),
        fetchStats(),
      ]);
      if (activeTab === "late-checkins") {
        await fetchLateCheckins();
      }
    },
    [fetchAttendance, fetchPendingAttendance, fetchStaff, fetchStats, activeTab, fetchLateCheckins]
  );

  const fetchDataRef = useRef(fetchData);
  fetchDataRef.current = fetchData;

  const listFilters = useMemo(
    () => ({ searchQuery, filterLocation, filterTier }),
    [searchQuery, filterLocation, filterTier]
  );
  const filteredRecords = useMemo(
    () => filterAttendanceRecords(records, listFilters),
    [records, listFilters]
  );
  const filteredPendingRecords = useMemo(
    () => filterAttendanceRecords(pendingRecords, listFilters),
    [pendingRecords, listFilters]
  );
  const filteredLateCheckins = useMemo(
    () => filterAttendanceRecords(lateCheckins, listFilters),
    [lateCheckins, listFilters]
  );
  const activeList = activeTab === "all" ? filteredRecords : filteredPendingRecords;
  const {
    slice: pagedList,
    total: listTotal,
    safePage: safeListPage,
  } = usePagedSlice(activeList, listPage, STAFF_TABLE_PAGE_SIZE);
  const {
    slice: pagedLate,
    total: lateTotal,
    safePage: safeLatePage,
  } = usePagedSlice(filteredLateCheckins, latePage, STAFF_TABLE_PAGE_SIZE);
  const hasListFilters = hasAttendanceListFilters(listFilters);
  const clearListFilters = () => {
    setSearchQuery("");
    setFilterLocation("");
    setFilterTier("");
  };
  const hasDateRange = Boolean(startDate || endDate);
  const dateRangeLabel = (() => {
    if (startDate && endDate && startDate !== endDate) {
      return `${new Date(startDate + "T12:00:00").toLocaleDateString(undefined, { dateStyle: "medium" })} – ${new Date(endDate + "T12:00:00").toLocaleDateString(undefined, { dateStyle: "medium" })}`;
    }
    const one = startDate || endDate;
    return one
      ? new Date(one + "T12:00:00").toLocaleDateString(undefined, { dateStyle: "medium" })
      : "";
  })();

  useEffect(() => {
    setListPage(1);
  }, [activeTab, startDate, endDate, filterStatus, searchQuery, filterLocation, filterTier]);

  useEffect(() => {
    setLatePage(1);
  }, [startDate, endDate, searchQuery, filterLocation, filterTier]);

  // ✅ Load on mount / filters (shows loading)
  useEffect(() => {
    const user = JSON.parse(localStorage.getItem("userData") || "{}");
    setUserLocation(user.location_name || "All Locations");
    fetchLocations();
    fetchData({ silent: false });
  }, [startDate, endDate, filterStatus, fetchData, fetchLocations]);

  // ✅ Background refresh so other staff check-ins / leave approvals appear without manual reload
  useEffect(() => {
    const POLL_MS = 10000;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      fetchDataRef.current({ silent: true });
    }, POLL_MS);
    const onVisible = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        fetchDataRef.current({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const selectedStaffOnLeave = useMemo(() => {
    if (!formData.staff_id || !formData.date) return false;
    const day = formData.date;
    return [...records, ...pendingRecords].some((r) => {
      if (String(r.employee_id || r.staff?.id) !== String(formData.staff_id)) return false;
      if (r.confirmation_status === "rejected") return false;
      const t = r.in_time || r.out_time;
      if (!t) return false;
      const d = new Date(t);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (ymd !== day) return false;
      const leaveReq = r.logs?.leave_request === true || r.logs?.leave_request === "true";
      if (r.status === "half_day") return false;
      if (leaveReq && (r.logs?.day_portion === "first_half" || r.logs?.day_portion === "second_half")) return false;
      return leaveReq || r.status === "on_leave";
    });
  }, [formData.staff_id, formData.date, records, pendingRecords]);

  // ✅ Mark attendance
  const handleMarkAttendance = async (e) => {
    e.preventDefault();
    if (!formData.staff_id) {
      showError("Error", "Please select an employee");
      return;
    }
    if (selectedStaffOnLeave) {
      showError("On leave", "This staff member is on leave/absentee for this date. Mark Attendance is disabled.");
      return;
    }
    try {
      const token = localStorage.getItem('accessToken');
      const bounds = localDayToUtcBoundsISO(formData.date);
      const in_time_iso = localDateTimeToISO(formData.date, formData.check_in_time) || localDateTimeToISO(formData.date, null);
      const out_time_iso = formData.check_out_time ? localDateTimeToISO(formData.date, formData.check_out_time) : null;
      const local_in_time = formData.check_in_time ? timeInputToLocalTimeString(formData.check_in_time) : nowLocalTimeString();
      const local_out_time = formData.check_out_time ? timeInputToLocalTimeString(formData.check_out_time) : null;
      await axios.post(
        getApiUrl('attendance'),
        {
          ...formData,
          in_time_iso,
          out_time_iso,
          local_in_time,
          local_out_time,
          day_start: bounds.start,
          day_end: bounds.end,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await fetchData({ silent: true });
      setShowMarkModal(false);
      resetForm();
      showSuccess("Success", "Attendance marked successfully");
    } catch (err) {
      console.error("Error marking attendance:", err);
      showError("Error", err.response?.data?.message || "Failed to mark attendance");
    }
  };

  // ✅ Approve/Reject
  const handleApproveAttendance = async (id, notes = "") => {
    try {
      setReviewBusy(true);
      const token = localStorage.getItem('accessToken');
      await axios.post(
        getApiUrl(`attendance/${id}/approve`),
        { notes },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await fetchData({ silent: true });
      setShowReviewModal(false);
      setReviewRecord(null);
      showSuccess("Success", "Attendance approved successfully");
    } catch (err) {
      console.error("Error approving:", err);
      showError("Error", err.response?.data?.message || "Failed to approve attendance");
    } finally {
      setReviewBusy(false);
    }
  };

  const handleRejectAttendance = async (id, reason = "") => {
    const reasonTrim = String(reason || "").trim();
    if (!reasonTrim) {
      showError("Notes required", "Please enter notes explaining the rejection.");
      return;
    }
    try {
      setReviewBusy(true);
      const token = localStorage.getItem('accessToken');
      await axios.post(
        getApiUrl(`attendance/${id}/reject`),
        { reason: reasonTrim },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await fetchData({ silent: true });
      setShowReviewModal(false);
      setReviewRecord(null);
      showSuccess("Success", "Attendance rejected successfully");
    } catch (err) {
      console.error("Error rejecting:", err);
      showError("Error", err.response?.data?.message || "Failed to reject attendance");
    } finally {
      setReviewBusy(false);
    }
  };

  const handleOpenReviewModal = (record) => {
    setReviewRecord(record);
    setShowReviewModal(true);
  };

  const handleOpenAuditModal = (record) => {
    setAuditRecord(record);
    setShowAuditModal(true);
  };

  // ✅ Edit Attendance Modal
  const handleOpenEditModal = (record, fromReview = false) => {
    setSelectedRecord(record);
    setEditOpenedFromReview(!!fromReview);
    const checkIn = record.in_time ? new Date(record.in_time).toTimeString().slice(0, 5) : "";
    const checkOut = record.out_time ? new Date(record.out_time).toTimeString().slice(0, 5) : "";
    setEditFormData({
      check_in_time: checkIn,
      check_out_time: checkOut,
      status: record.status || "present",
      notes: fromReview ? "" : (record.logs?.notes || ""),
    });
    setShowEditModal(true);
  };

  const handleCloseEditModal = () => {
    setShowEditModal(false);
    setSelectedRecord(null);
    setEditOpenedFromReview(false);
  };

  const handleEditAttendance = async (e) => {
    e.preventDefault();
    if (!selectedRecord) return;

    const editReason = String(editFormData.notes || "").trim();
    if (editOpenedFromReview && !editReason) {
      showError("Notes required", "Please enter a reason for the edit.");
      return;
    }

    try {
      setEditBusy(true);
      const token = localStorage.getItem("accessToken");
      const recordDate =
        attendanceCalendarKey(selectedRecord) ||
        new Date(selectedRecord.created_at).toISOString().split("T")[0];
      const updateData = {
        status: editFormData.status,
        notes: editOpenedFromReview ? editReason : editFormData.notes,
      };
      if (editFormData.check_in_time) {
        updateData.check_in_time = localDateTimeToISO(recordDate, editFormData.check_in_time);
        updateData.local_in_time = timeInputToLocalTimeString(editFormData.check_in_time);
      }
      if (editFormData.check_out_time) {
        updateData.check_out_time = localDateTimeToISO(recordDate, editFormData.check_out_time);
        updateData.local_out_time = timeInputToLocalTimeString(editFormData.check_out_time);
      }

      await axios.patch(
        getApiUrl(`attendance/${selectedRecord.id}`),
        updateData,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (editOpenedFromReview) {
        await axios.post(
          getApiUrl(`attendance/${selectedRecord.id}/approve`),
          { notes: editReason },
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }

      await fetchData({ silent: true });
      handleCloseEditModal();
      if (editOpenedFromReview) {
        setShowReviewModal(false);
        setReviewRecord(null);
      }
      showSuccess(
        "Success",
        editOpenedFromReview ? "Attendance updated and approved successfully" : "Attendance updated successfully"
      );
    } catch (err) {
      console.error("Error updating attendance:", err);
      showError("Error", err.response?.data?.message || "Failed to update attendance");
    } finally {
      setEditBusy(false);
    }
  };

  const resetForm = () => {
    setFormData({
      staff_id: "",
      date: todayLocalDateStr(),
      status: "present",
      check_in_time: new Date().toTimeString().slice(0, 5),
      check_out_time: "",
      notes: ""
    });
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case "present":
        return <FiCheckCircle />;
      case "absent":
        return <FiXCircle />;
      case "late":
        return <FiClock />;
      default:
        return <FiUser />;
    }
  };

  if (loading && !records.length) {
    return (
      <CrmSkeleton name="tier1-attendance" loading layout="tier1-attendance">
        <div style={{ minHeight: 240, width: "100%" }} />
      </CrmSkeleton>
    );
  }

  // ✅ Main Return Start
  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.headerContainer}>
        <div style={styles.headerTop} className="attendance-header-top page-header-row">
          <div>
            <h1 style={styles.title}>Attendance Management</h1>
            <p style={styles.subtitle}>Manage and track staff attendance efficiently</p>
          </div>
          <div style={styles.locationBadge}>
            <FiMapPin size={14} />
            <span>{userLocation}</span>
          </div>
        </div>

        {/* Tabs */}
        <div style={styles.tabs} className="tier1-tabs-scroll">
          <button
            style={{
              ...styles.tab,
              ...(activeTab === "all" ? styles.tabActive : {})
            }}
            onClick={() => setActiveTab("all")}
          >
            Company Attendance
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === "pending" ? styles.tabActive : {})
            }}
            onClick={() => setActiveTab("pending")}
          >
            Pending Approval
            {pendingRecords.length > 0 && (
              <span style={styles.pendingBadge}>{pendingRecords.length}</span>
            )}
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === "late-checkins" ? styles.tabActive : {})
            }}
            onClick={() => {
              setActiveTab("late-checkins");
              fetchLateCheckins();
            }}
          >
            <FiAlertCircle size={14} />
            Late Check-ins
            {lateCheckins.length > 0 && (
              <span style={styles.pendingBadge}>{lateCheckins.length}</span>
            )}
          </button>
          <button
            style={{
              ...styles.tab,
              ...(activeTab === "leaves" ? styles.tabActive : {})
            }}
            onClick={() => setActiveTab("leaves")}
          >
            <FiCalendar size={14} />
            Leaves & Absentees
          </button>
        </div>
      </div>

      {/* Stats Section — counts for selected calendar day (in_time / out_time), default today */}
      {stats && activeTab !== "leaves" && (
        <div style={styles.statsContainer}>
          <div style={styles.statsGrid} className="attendance-stats-grid">
            <div style={styles.statCard}>
              <div style={styles.statIcon}><FiUsers size={16} /></div>
              <div>
                <div style={styles.statLabel}>
                  {hasDateRange
                    ? `Records (${dateRangeLabel})`
                    : "Today's Records"}
                </div>
                <div style={styles.statValue}>{stats.total_records}</div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={{ ...styles.statIcon, backgroundColor: "#DCFCE7" }}>
                <FiUserCheck size={16} color={colors.success} />
              </div>
              <div>
                <div style={styles.statLabel}>
                  {hasDateRange ? "Present" : "Today's Present"}
                </div>
                <div style={{ ...styles.statValue, color: colors.success }}>
                  {stats.by_status?.present || 0}
                </div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={{ ...styles.statIcon, backgroundColor: "#FEE2E2" }}>
                <FiUserX size={16} color={colors.error} />
              </div>
              <div>
                <div style={styles.statLabel}>
                  {hasDateRange ? "Absent" : "Today's Absent"}
                </div>
                <div style={{ ...styles.statValue, color: colors.error }}>
                  {stats.by_status?.absent || 0}
                </div>
              </div>
            </div>
            <div style={styles.statCard}>
              <div style={{ ...styles.statIcon, backgroundColor: "#FFF5EB" }}>
                <FiTrendingUp size={16} color={colors.primary} />
              </div>
              <div>
                <div style={styles.statLabel}>
                  {hasDateRange ? "Company rate" : "Today's Company Rate"}
                </div>
                <div style={{ ...styles.statValue, color: colors.primary }}>
                  {stats.attendance_rate}%
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Controls */}
      {activeTab !== "leaves" && (
      <div style={styles.controlsContainer}>
        <AttendanceListFilters
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filterLocation={filterLocation}
          onLocationChange={setFilterLocation}
          filterTier={filterTier}
          onTierChange={setFilterTier}
          locations={locations}
          onClear={clearListFilters}
          hasActiveFilters={hasListFilters}
          disabled={loading}
        >
          {activeTab === "all" && (
            <>
              <div style={{ ...styles.controlGroup, ...CRM_FILTER_DATE_ROW }}>
                <FiCalendar style={styles.controlIcon} />
                <input
                  type="date"
                  value={startDate}
                  max={endDate || undefined}
                  onChange={(e) => {
                    const v = e.target.value;
                    setStartDate(v);
                    if (endDate && v && endDate < v) setEndDate(v);
                  }}
                  style={crmFilterDateInputStyle(styles.dateInput)}
                  title="From date"
                  aria-label="From date"
                />
                <span style={{ fontSize: 11, color: colors.textTertiary }}>to</span>
                <input
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEndDate(v);
                    if (startDate && v && startDate > v) setStartDate(v);
                  }}
                  style={crmFilterDateInputStyle(styles.dateInput)}
                  title="To date"
                  aria-label="To date"
                />
                {hasDateRange && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                    }}
                    style={styles.clearDateBtn}
                    title="Clear date range"
                  >
                    ×
                  </button>
                )}
              </div>

              <div style={styles.controlGroup}>
                <FiFilter style={styles.controlIcon} />
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  style={styles.filterSelect}
                >
                  <option value="all">All Status</option>
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late</option>
                  <option value="on_leave">On Leave</option>
                  <option value="half_day">Half Day</option>
                </select>
              </div>

              <button
                onClick={() => {
                  resetForm();
                  setShowMarkModal(true);
                }}
                style={styles.markButton}
              >
                <FiCheckCircle /> Mark Attendance
              </button>
            </>
          )}
        </AttendanceListFilters>

        {activeTab === "pending" && pendingRecords.length > 0 && (
          <div style={styles.pendingAlert}>
            <div style={styles.pendingAlertContent}>
              <FiAlertCircle size={14} />
              <div>
                <strong>
                  {pendingRecords.length} attendance records pending approval
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>
      )}

      {activeTab === "leaves" && (
        <div style={{ marginTop: 4 }}>
          <LeaveAbsenteeTab />
        </div>
      )}

      {/* Late Check-ins Tab */}
      {activeTab === "late-checkins" && (
        <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
          <div className={TIER1_TABLE_SCROLL} style={{ ...styles.tableContent, ...staffTableScrollWrap }}>
            <table style={styles.table}>
              <thead style={styles.tableHeader}>
                <tr>
                  <th style={styles.tableHeaderCell}>Employee</th>
                  <th style={styles.tableHeaderCell}>Date</th>
                  <th style={styles.tableHeaderCell}>Scheduled Time</th>
                  <th style={styles.tableHeaderCell}>Actual Time</th>
                  <th style={styles.tableHeaderCell}>Late By</th>
                  <th style={styles.tableHeaderCell}>Location</th>
                  <th style={styles.tableHeaderCell}>Counter actions</th>
                </tr>
              </thead>
              <tbody>
                {lateTotal === 0 ? (
                  <tr>
                    <td colSpan={7} style={styles.emptyState}>
                      <div style={styles.emptyStateContent}>
                        <FiClock size={32} style={{ color: "#9CA3AF", marginBottom: "8px" }} />
                        <div style={styles.emptyStateText}>No late check-ins found</div>
                        <div style={styles.emptyStateSubtext}>
                          {hasListFilters
                            ? "Try adjusting your search or filters."
                            : "Late check-ins will appear here when staff members check in after their scheduled time"}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagedLate.map((checkin, index) => (
                    <tr
                      key={checkin.id}
                      style={{
                        ...styles.tableRow,
                        backgroundColor: index % 2 === 0 ? colors.cardBg : colors.rowAlternate,
                      }}
                    >
                      <td style={styles.tableCell}>
                        <div style={styles.employeeInfo}>
                          <div style={styles.employeeAvatar}>
                            {checkin.staff?.first_name?.charAt(0) || "U"}
                          </div>
                          <div>
                            <div style={styles.employeeName}>
                              {checkin.staff?.first_name} {checkin.staff?.last_name}
                            </div>
                            <div style={styles.employeeRole}>
                              {checkin.staff?.role} (Tier {checkin.staff?.tier_level})
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={styles.tableCell}>
                        {new Date(checkin.created_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}
                      </td>
                      <td style={styles.tableCell}>
                        <span style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "4px 8px",
                          background: "#F0F9FF",
                          color: "#0369A1",
                          borderRadius: "4px",
                          fontSize: "11px",
                          fontWeight: 600,
                          border: "1px solid #BAE6FD"
                        }}>
                          <FiClock size={10} />
                          {(checkin.scheduled_check_in_time || "").slice(0, 5) || "—"}
                        </span>
                      </td>
                      <td style={styles.tableCell}>
                        {new Date(checkin.actual_check_in_time).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td style={styles.tableCell}>
                        <span style={{
                          ...styles.statusBadge,
                          background: "#FEE2E2",
                          color: "#991B1B",
                          border: "1px solid #FECACA"
                        }}>
                          {checkin.late_by_minutes} min late
                        </span>
                      </td>
                      <td style={styles.tableCell}>
                        {checkin.locations?.name || (
                          <span style={{ color: "#9CA3AF", fontStyle: "italic", fontSize: "11px" }}>Not specified</span>
                        )}
                      </td>
                      <td style={styles.tableCell}>
                        {(() => {
                          const st = checkin.late_count_status || "pending";
                          const busy = reviewingLateId === checkin.id;
                          if (st === "counted") {
                            return (
                              <span style={{
                                ...styles.statusBadge,
                                background: "#DCFCE7",
                                color: "#166534",
                                border: "1px solid #BBF7D0",
                              }}>
                                <FiCheck size={10} style={{ marginRight: "4px" }} />
                                Counts (+1)
                              </span>
                            );
                          }
                          if (st === "excused") {
                            return (
                              <span style={{
                                ...styles.statusBadge,
                                background: "#EEF2FF",
                                color: "#4338CA",
                                border: "1px solid #C7D2FE",
                              }}>
                                <FiX size={10} style={{ marginRight: "4px" }} />
                                Excused
                              </span>
                            );
                          }
                          return (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleLateCheckinReview(checkin.id, "count")}
                                style={{
                                  padding: "4px 10px",
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  borderRadius: "6px",
                                  border: "1px solid #FECACA",
                                  background: "#FEE2E2",
                                  color: "#991B1B",
                                  cursor: busy ? "wait" : "pointer",
                                  opacity: busy ? 0.6 : 1,
                                }}
                              >
                                Count late
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleLateCheckinReview(checkin.id, "excuse")}
                                style={{
                                  padding: "4px 10px",
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  borderRadius: "6px",
                                  border: "1px solid #BFDBFE",
                                  background: "#EFF6FF",
                                  color: "#1D4ED8",
                                  cursor: busy ? "wait" : "pointer",
                                  opacity: busy ? 0.6 : 1,
                                }}
                              >
                                Excuse
                              </button>
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={safeLatePage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={lateTotal}
            onPageChange={setLatePage}
            itemLabel="late check-ins"
          />
        </div>
      )}

      {/* Table */}
      {activeTab !== "late-checkins" && activeTab !== "leaves" && (
        <div className={TIER1_TABLE_SCROLL} style={styles.tableContainer}>
          <div className={TIER1_TABLE_SCROLL} style={{ ...styles.tableContent, ...staffTableScrollWrap }}>
            <table style={styles.table}>
              <thead style={styles.tableHeader}>
                <tr>
                  <th style={styles.tableHeaderCell}>Employee</th>
                  <th style={styles.tableHeaderCell}>Date</th>
                  <th style={styles.tableHeaderCell}>Status</th>
                  <th style={styles.tableHeaderCell}>Check In</th>
                  <th style={styles.tableHeaderCell}>Check Out</th>
                  <th style={styles.tableHeaderCell}>Day rating</th>
                  <th style={styles.tableHeaderCell}>Location</th>
                  <th style={styles.tableHeaderCell}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {listTotal === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      style={styles.emptyState}
                    >
                      {hasListFilters
                        ? "No records match your search or filters."
                        : activeTab === "all"
                        ? "No attendance records found for the selected date range"
                        : "No pending attendance records found"}
                    </td>
                  </tr>
                ) : (
                  pagedList.map(
                    (record, index) => (
                      <tr
                        key={record.id}
                        style={{
                          ...styles.tableRow,
                          backgroundColor: record.isPlaceholder
                            ? '#FEF3E2'
                            : (index % 2 === 0
                              ? colors.cardBg
                              : colors.rowAlternate),
                        }}
                      >
                        <td style={styles.tableCell}>
                          <div style={styles.employeeInfo}>
                            <div style={styles.employeeAvatar}>
                              {record.staff?.first_name?.charAt(0)}
                            </div>
                            <div>
                              <div style={styles.employeeNameRow}>
                                <span style={styles.employeeName}>
                                  {record.staff?.first_name}{" "}
                                  {record.staff?.last_name}
                                </span>
                                {activeTab === "all" && isAttendanceApprovalPending(record) ? (
                                  <AttendanceApprovalPendingLabel />
                                ) : null}
                              </div>
                              <div style={styles.employeeRole}>
                                {record.staff?.role} (Tier{" "}
                                {record.staff?.tier_level})
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={styles.tableCell}>
                          {attendanceDisplayDate(record)}
                          {record.isPlaceholder && (
                            <span style={{ marginLeft: '8px', fontSize: '0.7rem', padding: '2px 8px', background: '#F59E0B', color: 'white', borderRadius: '4px', fontWeight: 600 }}>TODAY</span>
                          )}
                        </td>
                        <td style={styles.tableCell}>
                          <div
                            style={{
                              ...styles.statusBadge,
                              ...(record.isPlaceholder ? { background: '#FFE5CC', color: '#F59E0B' } : styles[record.status]),
                            }}
                          >
                            {getStatusIcon(record.status)}
                            {record.isPlaceholder ? 'NOT MARKED YET' : record.status.replace("_", " ").toUpperCase()}
                          </div>
                        </td>
                        <td style={styles.tableCell}>
                          {record.local_in_time
                            ? record.local_in_time
                            : record.in_time
                              ? new Date(record.in_time).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                              : "-"}
                        </td>
                        <td style={styles.tableCell}>
                          {record.local_out_time
                            ? record.local_out_time
                            : record.out_time
                              ? new Date(record.out_time).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                              : "-"}
                        </td>
                        <td style={styles.tableCell}>
                          {record.checkout_rating != null ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span title={`${record.checkout_rating}/5`}>
                                {"★".repeat(record.checkout_rating)}
                                {"☆".repeat(5 - record.checkout_rating)}
                              </span>
                              {record.checkout_rating < 4 ? (
                                <span style={{ fontSize: "0.65rem", fontWeight: 700, color: "#B91C1C", background: "#FEE2E2", padding: "2px 6px", borderRadius: "4px" }}>Low</span>
                              ) : null}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={styles.tableCell}>
                          {record.locations?.name || "-"}
                        </td>
                        <td style={styles.tableCell}>
                          {activeTab === "pending" ? (
                            <AttendanceViewEyeButton
                              variant="review"
                              title="Review attendance"
                              onClick={() => handleOpenReviewModal(record)}
                            />
                          ) : (
                            <AttendanceViewEyeButton
                              title="View attendance activity"
                              onClick={() => handleOpenAuditModal(record)}
                            />
                          )}
                        </td>
                      </tr>
                    )
                  )
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={safeListPage}
            pageSize={STAFF_TABLE_PAGE_SIZE}
            total={listTotal}
            onPageChange={setListPage}
            itemLabel="records"
          />
        </div>
      )}

      <AttendanceEditModal
        isOpen={showEditModal}
        record={selectedRecord}
        formData={editFormData}
        onChange={setEditFormData}
        onClose={handleCloseEditModal}
        onSubmit={handleEditAttendance}
        requireEditReason={editOpenedFromReview}
        displayDate={attendanceDisplayDate}
        busy={editBusy}
        zIndex={editOpenedFromReview ? 1100 : undefined}
      />

      <AttendancePendingReviewModal
        isOpen={showReviewModal}
        record={reviewRecord}
        onClose={() => {
          setShowReviewModal(false);
          setReviewRecord(null);
        }}
        onApprove={handleApproveAttendance}
        onReject={handleRejectAttendance}
        onEdit={(record) => handleOpenEditModal(record, true)}
        busy={reviewBusy}
        displayDate={attendanceDisplayDate}
        isOwnRecord={
          currentUserId != null &&
          reviewRecord?.staff?.user_id != null &&
          String(reviewRecord.staff.user_id) === String(currentUserId)
        }
      />

      <AttendanceAuditHistoryModal
        isOpen={showAuditModal}
        record={auditRecord}
        onClose={() => {
          setShowAuditModal(false);
          setAuditRecord(null);
        }}
        displayDate={attendanceDisplayDate}
      />

      {/* ✳️ Mark Attendance Modal */}
      {showMarkModal && (
        <div style={styles.modalOverlay}>
          <div className="crm-modal-panel" style={styles.modalPanel}>
              <div className="crm-modal-header">
                <div className="crm-modal-header-center">
                  <FiUserCheck size={18} />
                  <h2>Mark Attendance</h2>
                </div>
                <button type="button" className="crm-modal-close" onClick={() => setShowMarkModal(false)} aria-label="Close">
                  <FiX />
                </button>
              </div>

              <div className="crm-modal-body-pad" style={{ flex: 1, minHeight: 0 }}>
              <form id="mark-attendance-form" onSubmit={handleMarkAttendance} style={styles.form}>
                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Employee *</label>
                  <SearchableEmployeeSelect
                    staff={staff}
                    value={formData.staff_id}
                    onChange={(id) =>
                      setFormData({ ...formData, staff_id: id })
                    }
                    inputStyle={styles.formInput}
                  />
                </div>

                <div style={styles.formGroupRow}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Date *</label>
                    <input
                      type="date"
                      required
                      value={formData.date}
                      onChange={(e) =>
                        setFormData({ ...formData, date: e.target.value })
                      }
                      style={styles.formInput}
                    />
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Status *</label>
                    <select
                      required
                      value={formData.status}
                      onChange={(e) =>
                        setFormData({ ...formData, status: e.target.value })
                      }
                      style={styles.formInput}
                    >
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="late">Late</option>
                      <option value="on_leave">On Leave</option>
                      <option value="half_day">Half Day</option>
                    </select>
                  </div>
                </div>

                <div style={styles.formGroupRow}>
                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Check In Time</label>
                    <div style={styles.timeInputGroup}>
                      <input
                        type="time"
                        value={formData.check_in_time}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            check_in_time: e.target.value,
                          })
                        }
                        style={styles.formInput}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            check_in_time: new Date()
                              .toTimeString()
                              .slice(0, 5),
                          })
                        }
                        style={styles.timeNowBtn}
                      >
                        Now
                      </button>
                    </div>
                  </div>

                  <div style={styles.formGroup}>
                    <label style={styles.formLabel}>Check Out Time</label>
                    <div style={styles.timeInputGroup}>
                      <input
                        type="time"
                        value={formData.check_out_time}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            check_out_time: e.target.value,
                          })
                        }
                        style={styles.formInput}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            check_out_time: new Date()
                              .toTimeString()
                              .slice(0, 5),
                          })
                        }
                        style={styles.timeNowBtn}
                      >
                        Now
                      </button>
                    </div>
                  </div>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.formLabel}>Notes</label>
                  <textarea
                    value={formData.notes}
                    onChange={(e) =>
                      setFormData({ ...formData, notes: e.target.value })
                    }
                    style={styles.formTextarea}
                    rows="3"
                    placeholder="Add remarks..."
                  />
                </div>
                {selectedStaffOnLeave ? (
                  <div style={{ fontSize: 12, color: "#92400E", background: "#FEF3C7", border: "1px solid #F59E0B", borderRadius: 6, padding: "8px 10px", fontWeight: 600 }}>
                    This staff member is on leave/absentee for this date. Mark Attendance is disabled.
                  </div>
                ) : null}
              </form>
              </div>

              <div className="crm-modal-footer">
                <button
                  type="button"
                  className="crm-modal-btn crm-modal-btn-cancel"
                  onClick={() => setShowMarkModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="mark-attendance-form"
                  className="crm-modal-btn crm-modal-btn-primary"
                  disabled={selectedStaffOnLeave}
                  style={selectedStaffOnLeave ? { opacity: 0.55, cursor: "not-allowed" } : undefined}
                >
                  Mark Attendance
                </button>
              </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ✳️ Inline Styles – Compact Layout */
const styles = {
  container: {
    backgroundColor: "#FFFFFF",
    minHeight: "100vh",
    padding: "8px",
    fontFamily: "'Inter', sans-serif",
  },
  headerContainer: {
    backgroundColor: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    padding: "12px 16px",
    marginBottom: "8px",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  },
  headerTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "8px",
  },
  title: { color: "#000000", fontSize: "18px", fontWeight: 700, margin: 0 },
  subtitle: { color: "#4B4B4B", fontSize: "12px", margin: 0 },
  locationBadge: {
    display: "flex",
    alignItems: "center",
    gap: "4px",
    fontSize: "11px",
    padding: "4px 8px",
    borderRadius: "4px",
    border: "1px solid #E5E5E5",
    color: "#4B4B4B",
  },
  tabs: {
    display: "flex",
    gap: "0",
    borderBottom: "1px solid #E5E5E5"
  },
  tab: {
    background: "transparent",
    border: "none",
    marginBottom: "-1px",
    padding: "6px 12px",
    fontSize: "12px",
    color: "#4B4B4B",
    cursor: "pointer",
    transition: "color 0.2s ease, box-shadow 0.2s ease",
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: "4px",
    boxShadow: "inset 0 -2px 0 transparent",
  },
  tabActive: {
    color: "#FF7A00",
    fontWeight: 600,
    boxShadow: "inset 0 -2px 0 #FF7A00",
  },
  pendingBadge: {
    background: "#EF4444",
    color: "#fff",
    borderRadius: "8px",
    padding: "1px 4px",
    fontSize: "9px",
    fontWeight: 600,
  },
  statsContainer: {
    backgroundColor: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    padding: "12px",
    marginBottom: "8px",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
    gap: "8px",
  },
  statCard: {
    background: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "4px",
    padding: "10px",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    transition: "all 0.2s ease",
  },
  statIcon: {
    width: "28px",
    height: "28px",
    borderRadius: "4px",
    background: "#FFF5EB",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#FF7A00",
  },
  statLabel: {
    fontSize: "10px",
    color: "#4B4B4B",
    fontWeight: 500,
  },
  statValue: {
    fontSize: "16px",
    fontWeight: 700,
    color: "#1A1A1A",
  },
  controlsContainer: {
    backgroundColor: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    padding: "10px 12px",
    marginBottom: "8px",
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    gap: "8px",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  },
  controlGroup: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    background: "#F9F9F9",
    padding: "4px 8px",
    borderRadius: "4px",
    border: "1px solid #E5E5E5",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  controlIcon: { color: "#4B4B4B", fontSize: "12px" },
  dateInput: {
    border: "none",
    background: "transparent",
    fontSize: "11px",
    color: "#1A1A1A",
    outline: "none",
    width: "100px",
  },
  clearDateBtn: {
    background: "transparent",
    border: "none",
    color: "#4B4B4B",
    cursor: "pointer",
    fontSize: "12px",
  },
  filterSelect: {
    border: "none",
    background: "transparent",
    fontSize: "11px",
    color: "#1A1A1A",
    outline: "none",
    cursor: "pointer",
  },
  markButton: {
    background: "#FF7A00",
    color: "#fff",
    border: "none",
    padding: "6px 12px",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 600,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    gap: "4px",
    transition: "all 0.2s ease",
    marginLeft: "auto",
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  pendingAlert: {
    background: "#FEF3C7",
    border: "1px solid #F59E0B",
    borderRadius: "4px",
    padding: "8px",
    width: "100%",
  },
  pendingAlertContent: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    color: "#92400E",
    fontSize: "11px",
  },
  tableContainer: {
    backgroundColor: "#FFFFFF",
    border: "1px solid #E5E5E5",
    borderRadius: "6px",
    overflow: "hidden",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  },
  tableContent: { overflowX: "auto" },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "11px",
  },
  tableHeader: {
    background: "#F5F5F5",
    borderBottom: "1px solid #E5E5E5",
  },
  tableHeaderCell: {
    padding: "8px 10px",
    textAlign: "left",
    fontSize: "10px",
    fontWeight: 600,
    color: "#4B4B4B",
    textTransform: "uppercase",
    letterSpacing: "0.5px",
  },
  tableRow: {
    borderBottom: "1px solid #E5E5E5",
    transition: "all 0.2s ease",
  },
  tableCell: {
    padding: "8px 10px",
    color: "#1A1A1A",
  },
  employeeInfo: { display: "flex", alignItems: "center", gap: "6px" },
  employeeNameRow: {
    display: "flex",
    alignItems: "center",
    gap: "6px",
    flexWrap: "wrap",
  },
  employeeAvatar: {
    width: "24px",
    height: "24px",
    borderRadius: "50%",
    background: "#FF7A00",
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "10px",
    fontWeight: 600,
  },
  employeeName: { fontSize: "11px", fontWeight: 600, color: "#1A1A1A" },
  employeeRole: { fontSize: "9px", color: "#4B4B4B" },
  statusBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "3px",
    padding: "3px 6px",
    borderRadius: "10px",
    fontSize: "9px",
    fontWeight: 600,
    textTransform: "capitalize",
  },
  present: {
    background: "#DCFCE7",
    color: "#166534",
  },
  absent: {
    background: "#FEE2E2",
    color: "#991B1B",
  },
  late: {
    background: "#FEF3C7",
    color: "#92400E",
  },
  on_leave: {
    background: "#DBEAFE",
    color: "#1E40AF",
  },
  half_day: {
    background: "#F3E8FF",
    color: "#7C3AED",
  },
  approvalActions: {
    display: "flex",
    gap: "4px",
    justifyContent: "center",
  },
  approveBtn: {
    background: "#22C55E",
    color: "#fff",
    border: "none",
    width: "22px",
    height: "22px",
    borderRadius: "3px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontSize: "10px",
    transition: "all 0.2s ease",
  },
  rejectBtn: {
    background: "#EF4444",
    color: "#fff",
    border: "none",
    width: "22px",
    height: "22px",
    borderRadius: "3px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontSize: "10px",
    transition: "all 0.2s ease",
  },
  editBtn: {
    background: "#3B82F6",
    color: "#fff",
    border: "none",
    width: "22px",
    height: "22px",
    borderRadius: "3px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
    fontSize: "10px",
    transition: "all 0.2s ease",
  },
  emptyState: {
    textAlign: "center",
    padding: "40px 20px",
    color: "#4B4B4B",
    fontSize: "11px",
  },
  emptyStateContent: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center"
  },
  emptyStateText: {
    fontSize: "14px",
    fontWeight: 600,
    color: "#1A1A1A",
    marginBottom: "4px"
  },
  emptyStateSubtext: {
    fontSize: "12px",
    color: "#6B7280",
    marginTop: "4px"
  },
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: "rgba(0,0,0,0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "16px",
  },
  modalPanel: {
    width: "100%",
    maxWidth: "480px",
    maxHeight: "90vh",
  },
  modalContainer: {
    background: "#FFFFFF",
    borderRadius: "6px",
    width: "100%",
    maxWidth: "480px",
    maxHeight: "90vh",
    overflow: "auto",
    boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
  },
  modalContent: { padding: "16px" },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "12px",
  },
  modalTitle: { fontSize: "15px", fontWeight: 700, color: "#1A1A1A", margin: 0 },
  modalClose: {
    background: "transparent",
    border: "none",
    fontSize: "18px",
    cursor: "pointer",
    color: "#4B4B4B",
    transition: "all 0.2s ease",
    width: "28px",
    height: "28px",
    borderRadius: "3px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  modalInfo: {
    background: "#F9F9F9",
    padding: "8px",
    borderRadius: "4px",
    marginBottom: "12px",
    fontSize: "11px",
  },
  form: { display: "flex", flexDirection: "column", gap: "10px" },
  formGroup: { display: "flex", flexDirection: "column", gap: "4px" },
  formGroupRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px",
  },
  formLabel: {
    fontSize: "11px",
    fontWeight: 600,
    color: "#1A1A1A",
  },
  formInput: {
    padding: "6px 8px",
    border: "1px solid #E5E5E5",
    borderRadius: "4px",
    fontSize: "11px",
    background: "#FFFFFF",
    transition: "all 0.2s ease",
  },
  formTextarea: {
    padding: "6px 8px",
    border: "1px solid #E5E5E5",
    borderRadius: "4px",
    fontSize: "11px",
    background: "#FFFFFF",
    resize: "vertical",
    fontFamily: "inherit",
    transition: "all 0.2s ease",
  },
  timeInputGroup: {
    display: "flex",
    gap: "4px",
  },
  timeNowBtn: {
    background: "#F9F9F9",
    border: "1px solid #E5E5E5",
    borderRadius: "4px",
    padding: "0 6px",
    fontSize: "9px",
    cursor: "pointer",
    transition: "all 0.2s ease",
    whiteSpace: "nowrap",
  },
  modalActions: {
    display: "flex",
    gap: "8px",
    justifyContent: 'center',
    marginTop: "12px",
  },
  cancelButton: {
    background: "transparent",
    border: "1px solid #E5E5E5",
    padding: "6px 12px",
    borderRadius: "4px",
    fontSize: "11px",
    cursor: "pointer",
    color: "#1A1A1A",
    transition: "all 0.2s ease",
  },
  saveButton: {
    background: "#FF7A00",
    color: "#fff",
    border: "none",
    padding: "6px 12px",
    borderRadius: "4px",
    fontSize: "11px",
    fontWeight: 600,
    cursor: "pointer",
    transition: "all 0.2s ease",
  },
  loadingContainer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "200px",
    gap: "8px",
  },
  spinner: {
    width: "28px",
    height: "28px",
    border: "3px solid #E5E5E5",
    borderTop: "3px solid #FF7A00",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },
  loadingText: {
    color: "#4B4B4B",
    fontSize: "11px",
  },
};

// Add CSS for animations
const style = document.createElement('style');
style.textContent = `
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
`;
document.head.appendChild(style);